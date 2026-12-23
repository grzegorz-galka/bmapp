"""A board's own metric worked out from other metrics recorded in the same week.

Setting a derivation checks its sources against the boards they are named
on. Deriving a number picks the meeting each source is read at and computes
it; those two rules are pure functions here, testable without a database,
and the service that reads the numbers lives beside the board's other reads
in `metric_values`.
"""

import datetime
import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Protocol

from sqlalchemy import UUID, cast, exists, func, null, or_, select, tuple_, union
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.core.exceptions import (
    AggregateColourNotAllowedError,
    AggregateColourRequiredError,
    AggregateKindError,
    AggregateWithSourcesError,
    DerivationSourceCountError,
    DerivationSourceDuplicateError,
    DerivationSourceNotFoundError,
    DerivationSourceRagMetricError,
    DerivationSourceSelfError,
    DerivationSourceWeightInvalidError,
    DerivationSourceWeightRequiredError,
    MetricDerivationSourceError,
    MetricTypeNotFoundError,
    MetricTypeRetiredError,
)
from app.core.metric_enums import (
    COLOUR_KINDS,
    AggregateScope,
    Colour,
    DerivationKind,
    ValueDomain,
)
from app.models import (
    AggregateFound,
    AggregateGap,
    BoardMetric,
    DerivationSourceRef,
    Metric,
    MetricDerivationSource,
    MetricType,
    Product,
    Project,
    Team,
)
from app.schemas.metric import AggregateWrite, DerivationWrite, fits_a_stored_number

#: The kinds an aggregate may have, by what its type's values are.
AGGREGATE_KINDS = {
    ValueDomain.NUMBER: frozenset({DerivationKind.SUM, DerivationKind.MEAN}),
    ValueDomain.RAG: COLOUR_KINDS,
}

#: A mean is kept to the scale a number is stored at, rounding half to even.
MEAN_QUANTUM = Decimal("0.000001")


class Dated(Protocol):
    """A meeting as these rules need it: which one, and its date on the organization's clock."""

    @property
    def id(self) -> uuid.UUID: ...

    @property
    def date(self) -> datetime.date: ...


def meeting_read_at[M: Dated](
    recorded: M, same_team: bool, source_team_meetings: Iterable[M]
) -> M | None:
    """The meeting a source is read at, for a value recorded at `recorded`.

    A source on the same team is read at the meeting being recorded. One on
    another team is read at that team's latest meeting in the same ISO week:
    a team that meets later in the week counts, last week's meeting never
    does. Meeting dates are already on the organization's clock, so the week
    is taken from the date alone.
    """
    if same_team:
        return recorded
    week = recorded.date.isocalendar()[:2]
    in_week = [m for m in source_team_meetings if m.date.isocalendar()[:2] == week]
    return max(in_week, key=lambda m: m.date, default=None)


def previous_meeting[M: Dated](meeting: M, team_meetings: Iterable[M]) -> M | None:
    """The team's meeting immediately before `meeting`, however long before; never further."""
    earlier = [m for m in team_meetings if m.date < meeting.date]
    return max(earlier, key=lambda m: m.date, default=None)


def derive(
    kind: DerivationKind,
    numbers: Sequence[Decimal],
    previous: Decimal | None,
    weights: Sequence[Decimal] = (),
) -> Decimal:
    """The number a derivation of this kind gives from its sources' numbers.

    A mean and a weighted mean are quantised to 6 places, half to even; a sum
    and a delta are exact. `previous` is a delta's earlier number and
    `weights` a weighted mean's, one per number in the same order; each is
    ignored by the other kinds.
    """
    if kind is DerivationKind.DELTA:
        assert previous is not None and len(numbers) == 1  # the caller found both
        return numbers[0] - previous
    if kind is DerivationKind.WEIGHTED_MEAN:
        assert len(weights) == len(numbers)  # checked when the derivation was set
        weighted = sum((w * x for w, x in zip(weights, numbers, strict=True)), Decimal(0))
        return (weighted / sum(weights, Decimal(0))).quantize(
            MEAN_QUANTUM, rounding=ROUND_HALF_EVEN
        )
    total = sum(numbers, Decimal(0))
    if kind is DerivationKind.SUM:
        return total
    return (total / len(numbers)).quantize(MEAN_QUANTUM, rounding=ROUND_HALF_EVEN)


def derive_colour(kind: DerivationKind, statuses: Sequence[Colour], colour: Colour) -> Decimal:
    """How many of these RAG statuses have the colour, or what percentage of them.

    Every status counts as one, also when a project has several. The
    percentage is kept to 6 places, half to even, as a mean is.
    """
    count = Decimal(sum(status is colour for status in statuses))
    if kind is DerivationKind.COLOUR_COUNT:
        return count
    return (100 * count / len(statuses)).quantize(MEAN_QUANTUM, rounding=ROUND_HALF_EVEN)


def check_derivation(
    session: Session,
    team_id: uuid.UUID,
    metric: Metric | None,
    derivation: DerivationWrite,
) -> None:
    """Refuse a derivation with the wrong number of sources, or a source that cannot be.

    Each source is checked in order - on its owning team's board, not the metric itself,
    not given before, holding a number, weighted if and only if the kind is a weighted mean -
    and the first that fails is reported against itself.
    `metric` is none for a metric not yet added, which cannot name itself.
    One statement however many sources there are. An aggregate is checked
    against its type instead.
    """
    # Here, as `metrics` imports this module.
    from app.services.metrics import own_placement

    sources = derivation.sources
    if derivation.aggregate is not None:
        if sources:
            raise AggregateWithSourcesError()
        named_now = metric.aggregate_metric_type_id if metric is not None else None
        _check_aggregate(session, derivation.kind, derivation.aggregate, named_now)
        return
    if len(sources) == 0 or (derivation.kind is DerivationKind.DELTA and len(sources) != 1):
        raise DerivationSourceCountError(derivation.kind, len(sources))
    if derivation.kind in COLOUR_KINDS:
        raise AggregateKindError(derivation.kind)
    metric_id = metric.id if metric is not None else None
    pairs = [(source.team_id, source.metric_id) for source in sources]
    placed = {
        (placed_team, placed_metric): domain
        for placed_team, placed_metric, domain in session.execute(
            select(BoardMetric.team_id, BoardMetric.metric_id, Metric.value_domain)
            .join(Metric, Metric.id == BoardMetric.metric_id)
            .where(
                tuple_(BoardMetric.team_id, BoardMetric.metric_id).in_(pairs),
                # On its owning team's board, never on one that only inherits it.
                own_placement(),
            )
        ).tuples()
    }
    seen: set[tuple[uuid.UUID, uuid.UUID]] = set()
    for index, pair in enumerate(pairs):
        if pair not in placed:
            raise DerivationSourceNotFoundError(index, *pair)
        if pair == (team_id, metric_id):
            raise DerivationSourceSelfError(index)
        if pair in seen:
            raise DerivationSourceDuplicateError(index)
        seen.add(pair)
        if placed[pair] is ValueDomain.RAG:
            raise DerivationSourceRagMetricError(index)
        _check_weight(derivation.kind, index, sources[index].weight)


def _check_aggregate(
    session: Session,
    kind: DerivationKind,
    aggregate: AggregateWrite,
    named_now: uuid.UUID | None,
) -> None:
    """Refuse an aggregate whose kind, type and colour do not go together.

    The type is locked for share, so it cannot be retired or deleted between
    this check and the commit. A retired one is accepted only when the metric
    names it already: the aggregate may then still change otherwise.
    """
    if not any(kind in kinds for kinds in AGGREGATE_KINDS.values()):
        raise AggregateKindError(kind)
    field = "derivation.aggregate.metric_type_id"
    metric_type = session.scalar(
        select(MetricType)
        .where(MetricType.id == aggregate.metric_type_id)
        .with_for_update(read=True)
        # The metric being changed may have brought it in before the lock.
        .execution_options(populate_existing=True)
    )
    if metric_type is None:
        raise MetricTypeNotFoundError(aggregate.metric_type_id, field)
    if metric_type.retired and metric_type.id != named_now:
        raise MetricTypeRetiredError(metric_type.id, field)
    if kind not in AGGREGATE_KINDS[metric_type.value_domain]:
        raise AggregateKindError(kind)
    if kind in COLOUR_KINDS and aggregate.colour is None:
        raise AggregateColourRequiredError()
    if kind not in COLOUR_KINDS and aggregate.colour is not None:
        raise AggregateColourNotAllowedError()


def _check_weight(kind: DerivationKind, index: int, weight: Decimal | None) -> None:
    """A weighted mean's source needs a storable weight above 0; any other kind's, none."""
    if kind is not DerivationKind.WEIGHTED_MEAN:
        if weight is not None:
            raise DerivationSourceWeightInvalidError(index)
        return
    if weight is None:
        raise DerivationSourceWeightRequiredError(index)
    if weight <= 0 or not fits_a_stored_number(weight):
        raise DerivationSourceWeightInvalidError(index)


def set_derivation(session: Session, metric: Metric, derivation: DerivationWrite | None) -> None:
    """Replace a metric's derivation with one already checked, or remove it.

    The old sources are deleted before the new ones go in, so reordering the
    same sources does not meet the uniqueness of a source on a metric. Named
    sources and an aggregate replace each other: neither leaves a trace.
    """
    if metric.derivation_sources:
        metric.derivation_sources.clear()
        session.flush()
    aggregate = derivation.aggregate if derivation is not None else None
    metric.aggregate_scope = aggregate.scope if aggregate else None
    metric.aggregate_metric_type_id = aggregate.metric_type_id if aggregate else None
    metric.aggregate_colour = aggregate.colour if aggregate else None
    if derivation is None:
        metric.derivation_kind = None
        return
    metric.derivation_kind = derivation.kind
    metric.derivation_sources.extend(
        MetricDerivationSource(
            position=position,
            source_team_id=source.team_id,
            source_metric_id=source.metric_id,
            weight=source.weight,
        )
        for position, source in enumerate(derivation.sources)
    )


def load_derivations(session: Session, metrics: Iterable[Metric]) -> None:
    """Load the sources of every derived metric among these, own or inherited.

    A list of a board's metrics reads each one's derivation; loading them
    one metric at a time would cost a statement per derived metric. Named
    sources take one statement and aggregates the two of `aggregate_sources`,
    each only when there is any. Everything that returns a metric goes
    through here: an aggregate never loaded cannot be read.
    """
    derived: dict[uuid.UUID, Metric] = {}
    aggregates: list[Metric] = []
    for metric in metrics:
        if metric.aggregate_scope is not None:
            aggregates.append(metric)
        elif metric.derivation_kind is not None:
            derived[metric.id] = metric
    found = aggregate_sources(session, aggregates)
    for metric in aggregates:
        metric.attach_aggregate(found[metric.id])
    if not derived:
        return
    grouped: defaultdict[uuid.UUID, list[MetricDerivationSource]] = defaultdict(list)
    for source in session.scalars(
        select(MetricDerivationSource)
        .where(MetricDerivationSource.metric_id.in_(derived))
        .order_by(MetricDerivationSource.metric_id, MetricDerivationSource.position)
    ):
        grouped[source.metric_id].append(source)
    for metric_id, metric in derived.items():
        set_committed_value(metric, "derivation_sources", grouped[metric_id])


def aggregate_sources(
    session: Session, metrics: Sequence[Metric]
) -> dict[uuid.UUID, AggregateFound]:
    """What each of these aggregates finds now, by the aggregate metric's identifier.

    The one place that knows which metrics an aggregate covers: those linked
    to its type that are active on its owning team's board, hidden or not,
    and belong to an active project, or product, of that team or are
    inherited with one. Each source names the team that owns it, so another
    team's is read at that team's meetings. By the project's code or the
    product's name, then by the metric's; beside them the active projects or
    products without one, the team's own and those it inherits a metric of.
    An aggregate a board inherits finds its sources on its owning team's
    board, as that team defined it. Two statements however many aggregates,
    of however many teams; none without any.
    """
    # Here, as `metrics` imports this module.
    from app.services.metrics import active_placement, inherited_placement

    if not metrics:
        return {}
    team_ids = {metric.team_id for metric in metrics}
    of_parent: defaultdict[
        tuple[uuid.UUID, uuid.UUID | None, uuid.UUID | None], list[DerivationSourceRef]
    ] = defaultdict(list)
    # The metric's own team comes joined with it: an inherited source names
    # its owning team, not the board it is placed on.
    for board, source in session.execute(
        select(BoardMetric.team_id, Metric)
        .join(Metric, Metric.id == BoardMetric.metric_id)
        .where(
            BoardMetric.team_id.in_(team_ids),
            Metric.metric_type_id.in_({metric.aggregate_metric_type_id for metric in metrics}),
            or_(Metric.project_id.is_not(None), Metric.product_id.is_not(None)),
            active_placement(),
        )
        .order_by(func.lower(Metric.name))
    ).tuples():
        of_parent[board, source.metric_type_id, source.project_id or source.product_id].append(
            DerivationSourceRef(source.team, source, None)
        )
    none = cast(null(), UUID)
    inherited = (
        select(BoardMetric.team_id, Metric.project_id, Metric.product_id)
        .join(Metric, Metric.id == BoardMetric.metric_id)
        .where(BoardMetric.team_id.in_(team_ids), inherited_placement())
        .subquery()
    )
    # UNION, not UNION ALL: a project the board inherits two metrics of is one.
    active = union(
        select(
            Project.team_id.label("board"),
            Project.id.label("project_id"),
            none.label("product_id"),
        ).where(Project.team_id.in_(team_ids), Project.active),
        select(Product.team_id, none, Product.id).where(
            Product.team_id.in_(team_ids), Product.active
        ),
        select(inherited.c.team_id, Project.id, none)
        .join(Project, Project.id == inherited.c.project_id)
        .where(Project.active),
        select(inherited.c.team_id, none, Product.id)
        .join(Product, Product.id == inherited.c.product_id)
        .where(Product.active),
    ).subquery()
    # Each row has one of the two, and the team that owns it.
    parents: Sequence[tuple[uuid.UUID, Project | None, Product | None, Team]] = (
        session.execute(
            select(active.c.board, Project, Product, Team)
            .select_from(active)
            .outerjoin(Project, Project.id == active.c.project_id)
            .outerjoin(Product, Product.id == active.c.product_id)
            .join(Team, Team.id == func.coalesce(Project.team_id, Product.team_id))
            .order_by(func.lower(Project.code), func.lower(Product.name), func.lower(Team.name))
        )
        .tuples()
        .all()
    )

    result: dict[uuid.UUID, AggregateFound] = {}
    for metric in metrics:
        found = AggregateFound(sources=[], without_metric=[])
        for board, project, product, team in parents:
            parent = project if metric.aggregate_scope is AggregateScope.PROJECTS else product
            if board != metric.team_id or parent is None:
                continue
            own = of_parent.get((board, metric.aggregate_metric_type_id, parent.id))
            if own:
                found.sources.extend(own)
            else:
                found.without_metric.append(AggregateGap(project, product, team))
        result[metric.id] = found
    return result


def refuse_removing_a_source(session: Session, metric_id: uuid.UUID) -> None:
    """Refuse when a derivation on any board reads this metric."""
    reads_it = exists().where(MetricDerivationSource.source_metric_id == metric_id)
    if session.scalar(select(reads_it)):
        raise MetricDerivationSourceError(metric_id)
