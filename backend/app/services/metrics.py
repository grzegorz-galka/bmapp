"""Business logic for a board's metric definitions and their threshold versions.

No HTTP, and no session lifecycle beyond the commit each write ends with.
"""

import datetime
import logging
import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import ColumnElement, and_, exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased, contains_eager
from sqlalchemy.orm.attributes import set_committed_value

from app.core.exceptions import (
    DerivationProductMetricError,
    DerivationProjectMetricError,
    DerivationRagMetricError,
    DuplicateMetricGroupNameError,
    DuplicateMetricNameError,
    MetricDirectionImmutableError,
    MetricDomainImmutableError,
    MetricGroupNotFoundError,
    MetricHasValuesError,
    MetricInheritDuplicateError,
    MetricInheritedElsewhereError,
    MetricInheritedError,
    MetricInheritOwnTeamError,
    MetricInheritRetiredError,
    MetricLayoutStaleError,
    MetricNotFoundError,
    MetricNotTypeLinkedError,
    MetricOwnerNotMemberError,
    MetricProjectAndProductError,
    MetricRagDetachError,
    MetricRagTypeRequiredError,
    MetricTypeLinkedError,
    MetricTypeNotFoundError,
    MetricTypeRetiredError,
    ProductNotFoundError,
    ProjectNotFoundError,
    TeamNotFoundError,
)
from app.core.metric_enums import Direction, ValueDomain
from app.models import (
    BoardMetric,
    Metric,
    MetricGroup,
    MetricThreshold,
    MetricType,
    MetricValue,
    Product,
    Project,
    Team,
    TeamMember,
)
from app.schemas.metric import (
    MetricChange,
    MetricCreate,
    MetricGroupCreate,
    MetricGroupRename,
    MetricInherit,
    MetricLayout,
    ThresholdCreate,
    ThresholdRead,
)
from app.services.derivations import (
    check_derivation,
    load_derivations,
    refuse_removing_a_source,
    set_derivation,
)
from app.services.metric_status import TargetVersion, bounds_of, threshold_in_force

logger = logging.getLogger(__name__)

METRIC_NAME_UNIQUE_INDEX = "uq_metrics_team_name_lower"
#: A project's or product's metric is named uniquely within it instead.
METRIC_PARENT_NAME_UNIQUE_INDEXES = (
    "uq_metrics_project_name_lower",
    "uq_metrics_product_name_lower",
)
METRIC_GROUP_NAME_UNIQUE_INDEX = "uq_metric_groups_team_name_lower"

#: The board's order, wherever a board's metrics are listed: its groups in
#: their order, the ungrouped metrics last, and within each by position.
BOARD_ORDER = (
    MetricGroup.position.asc().nulls_last(),
    BoardMetric.position,
    func.lower(Metric.name),
)


def own_placement() -> ColumnElement[bool]:
    """Whether a placement is on its metric's owning team's board, as SQL.

    Over `BoardMetric` and `Metric`; any other placement is inherited.
    `BoardMetric.inherited` is its Python twin, negated.
    """
    return BoardMetric.team_id == Metric.team_id


def inherited_placement() -> ColumnElement[bool]:
    """Whether a board only inherits the metric, as SQL: `own_placement()` negated."""
    return BoardMetric.team_id != Metric.team_id


def active_placement() -> ColumnElement[bool]:
    """Whether a placement is active on its board, as SQL over `BoardMetric` and `Metric`.

    Not retired on the board, nor on its owning team's board, and not of an
    inactive project or product. For an own placement the owning team's
    placement is itself; an inherited one is retired by its owning team
    alone. A retired metric type retires nothing: its linked metrics carry
    on. Every reader that counts, shows or chases a board's active metrics
    filters by this, so they cannot disagree;
    `BoardMetric.retired` is its Python twin. The parent's status is read,
    never copied onto the placement, so reactivating a project leaves a
    metric retired by hand retired.
    """
    owning = aliased(BoardMetric)
    return and_(
        BoardMetric.retired_on_board.is_(False),
        ~exists().where(
            owning.metric_id == Metric.id,
            owning.team_id == Metric.team_id,
            owning.retired_on_board.is_(True),
        ),
        ~exists().where(Project.id == Metric.project_id, Project.active.is_(False)),
        ~exists().where(Product.id == Metric.product_id, Product.active.is_(False)),
    )


@dataclass(frozen=True, slots=True)
class MetricWithThreshold:
    """A metric on a board and the threshold version in force on the day asked about."""

    placement: BoardMetric
    threshold: MetricThreshold | None


def add_metric(
    session: Session, team_id: uuid.UUID, payload: MetricCreate, actor_email: str
) -> BoardMetric:
    """Add a metric of the board's own, not retired, with no threshold of its own.

    Linked to a metric type when one is given: the type's value domain, unit,
    decimals and direction are taken, the type's name too unless one is given, and the
    type's thresholds judge it. With a derivation, when one is given. A metric of one of the team's
    projects or products is never derived, arrives hidden unless asked to
    show, is owned by the manager or product owner when no owner is given
    and they are a member, and is named uniquely within its project or
    product rather than on the board.
    """
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    parent = _parent(session, team_id, payload.project_id, payload.product_id)
    metric_type = _linkable_type(session, payload)
    if payload.derivation is not None:
        _refuse_a_derivation_with_a_parent(payload.project_id, payload.product_id)
        if metric_type is not None and metric_type.value_domain is ValueDomain.RAG:
            raise DerivationRagMetricError()
    owner_id = payload.owner_employee_id
    _require_member_owner(session, team_id, owner_id)
    if owner_id is None and parent is not None:
        owner_id = _member_or_none(session, team_id, _parent_person(parent))
    _require_group(session, team_id, payload.group_id)
    if payload.derivation is not None:
        check_derivation(session, team_id, None, payload.derivation)
    name = payload.name if payload.name is not None else _type_name(metric_type)
    if parent is None:
        lock_board_and_check_name(session, team_id, name)
    else:
        # Named within its project or product, where the index decides; the
        # position is still the board's, so additions take turns.
        _lock_board(session, team_id)
    metric = Metric(
        team_id=team_id,
        project_id=payload.project_id,
        product_id=payload.product_id,
        name=name,
        **_definition(payload, metric_type),
    )
    set_derivation(session, metric, payload.derivation)
    placement = BoardMetric(
        team_id=team_id,
        metric=metric,
        group_id=payload.group_id,
        position=_next_position(session, team_id, payload.group_id),
        owner_employee_id=owner_id,
        hidden=payload.hidden_on_arrival,
    )
    session.add(placement)
    _commit(session, name)
    # Set by their columns only, so the project, product and types are read on
    # the way out.
    session.expire(metric, ["project", "product", "metric_type", "aggregate_metric_type"])
    logger.info("Metric %s of team %s added by %s", metric.id, team_id, actor_email)
    if metric_type is not None:
        logger.info(
            "Metric %s of team %s linked to metric type %s by %s",
            metric.id,
            team_id,
            metric_type.id,
            actor_email,
        )
    return placement


def load_owning_placements(session: Session, placements: Iterable[BoardMetric]) -> None:
    """Load the placements of every inherited metric among these, in one statement.

    `BoardMetric.retired` reads an inherited metric's placement on its owning
    team's board; loaded lazily, a board would cost a statement per inherited
    metric. No statement when none is inherited.
    """
    metrics = {
        placement.metric_id: placement.metric for placement in placements if placement.inherited
    }
    if not metrics:
        return
    grouped: defaultdict[uuid.UUID, list[BoardMetric]] = defaultdict(list)
    for placement in session.scalars(select(BoardMetric).where(BoardMetric.metric_id.in_(metrics))):
        grouped[placement.metric_id].append(placement)
    for metric_id, metric in metrics.items():
        set_committed_value(metric, "placements", grouped[metric_id])


def inherit_metric(
    session: Session, team_id: uuid.UUID, payload: MetricInherit, actor_email: str
) -> BoardMetric:
    """Place another team's metric on this board, last in the group asked for.

    Always from the team that owns it, since the request names a metric and
    never a board, so no chain can form. Refused for a metric of the board's
    own team, one already on the board, and one not active on its owning
    team's board. The owning team is not asked: anyone may read every board.
    """
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    # Before the checks, so two requests to inherit the same metric take turns
    # and the second finds the first's placement.
    _lock_board(session, team_id)
    metric = session.get(Metric, payload.metric_id)
    if metric is None:
        raise MetricNotFoundError(payload.metric_id, field="metric_id")
    if metric.team_id == team_id:
        raise MetricInheritOwnTeamError(metric.id)
    if session.get(BoardMetric, (team_id, metric.id)) is not None:
        raise MetricInheritDuplicateError(metric.id)
    owning = session.get(BoardMetric, (metric.team_id, metric.id))
    if owning is None or owning.retired:
        raise MetricInheritRetiredError(metric.id)
    _require_member_owner(session, team_id, payload.owner_employee_id)
    _require_group(session, team_id, payload.group_id)
    placement = BoardMetric(
        team_id=team_id,
        metric=metric,
        group_id=payload.group_id,
        position=_next_position(session, team_id, payload.group_id),
        owner_employee_id=payload.owner_employee_id,
        hidden=payload.hidden,
    )
    session.add(placement)
    session.commit()
    logger.info(
        "Metric %s of team %s inherited by team %s, by %s",
        metric.id,
        metric.team_id,
        team_id,
        actor_email,
    )
    return placement


#: What a linked metric takes from its type, and so may not be given beside it.
_TYPE_KEYS = ("unit", "decimals", "direction", "value_domain")


def _linkable_type(session: Session, payload: MetricCreate) -> MetricType | None:
    """The active metric type a new metric is linked to, or none.

    Locked for share, so the type cannot be retired, deleted or changed
    between this check and the commit. A definition field sent beside it is
    refused: the type gives the definition. A RAG metric is refused without one.
    """
    if payload.metric_type_id is None:
        if payload.value_domain is ValueDomain.RAG:
            raise MetricRagTypeRequiredError()
        return None
    metric_type = session.scalar(
        select(MetricType).where(MetricType.id == payload.metric_type_id).with_for_update(read=True)
    )
    if metric_type is None:
        raise MetricTypeNotFoundError(payload.metric_type_id, field="metric_type_id")
    if metric_type.retired:
        raise MetricTypeRetiredError(metric_type.id)
    for key in _TYPE_KEYS:
        if key in payload.model_fields_set:
            raise MetricTypeLinkedError(key)
    return metric_type


def _type_name(metric_type: MetricType | None) -> str:
    """The name a linked metric takes when none is given; the schema saw one is."""
    assert metric_type is not None  # MetricCreate requires a name without a type
    return metric_type.name


def _definition(payload: MetricCreate, metric_type: MetricType | None) -> dict[str, object]:
    """The value domain, unit, decimals and direction of a new metric: its type's, or as given."""
    if metric_type is not None:
        return {
            "metric_type_id": metric_type.id,
            "value_domain": metric_type.value_domain,
            "unit": metric_type.unit,
            "decimals": metric_type.decimals,
            "direction": metric_type.direction,
        }
    assert payload.direction is not None  # MetricCreate requires one without a type
    return {"unit": payload.unit, "decimals": payload.decimals, "direction": payload.direction}


def _parent(
    session: Session,
    team_id: uuid.UUID,
    project_id: uuid.UUID | None,
    product_id: uuid.UUID | None,
) -> Project | Product | None:
    """The team's project or product a new metric belongs to, or none.

    Another team's is as unknown as a missing one. Both at once is refused
    by the request schema already; this repeats it for any other caller.
    """
    if project_id is not None and product_id is not None:
        raise MetricProjectAndProductError()
    if project_id is not None:
        project = session.get(Project, project_id)
        if project is None or project.team_id != team_id:
            raise ProjectNotFoundError(project_id)
        return project
    if product_id is not None:
        product = session.get(Product, product_id)
        if product is None or product.team_id != team_id:
            raise ProductNotFoundError(product_id)
        return product
    return None


def _parent_person(parent: Project | Product) -> uuid.UUID:
    """The project's manager or the product's owner."""
    return parent.manager_employee_id if isinstance(parent, Project) else parent.owner_employee_id


def _member_or_none(
    session: Session, team_id: uuid.UUID, employee_id: uuid.UUID
) -> uuid.UUID | None:
    """The employee when they are a member of the team now; otherwise no one."""
    return employee_id if session.get(TeamMember, (team_id, employee_id)) is not None else None


def _refuse_a_derivation_with_a_parent(
    project_id: uuid.UUID | None, product_id: uuid.UUID | None
) -> None:
    """A project's or product's metric is never derived, though it may be a source."""
    if project_id is not None:
        raise DerivationProjectMetricError()
    if product_id is not None:
        raise DerivationProductMetricError()


def list_metrics(
    session: Session, team_id: uuid.UUID, today: datetime.date
) -> list[MetricWithThreshold]:
    """A board's metrics, retired ones included, in the board's order.

    Each with its threshold in force today. A fixed number of statements
    however many metrics there are: the placements with their definitions,
    the inherited ones' placements on their owning boards, then every
    version of every one of them.
    """
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    placements = list(
        session.scalars(
            select(BoardMetric)
            .join(BoardMetric.metric)
            .outerjoin(BoardMetric.group)
            .options(contains_eager(BoardMetric.metric), contains_eager(BoardMetric.group))
            .where(BoardMetric.team_id == team_id)
            .order_by(*BOARD_ORDER)
        )
    )
    load_derivations(session, (placement.metric for placement in placements))
    load_owning_placements(session, placements)
    versions = versions_by_metric(session, [placement.metric_id for placement in placements])
    return [
        MetricWithThreshold(placement, threshold_in_force(versions[placement.metric_id], today))
        for placement in placements
    ]


def with_threshold(
    session: Session, placement: BoardMetric, today: datetime.date
) -> MetricWithThreshold:
    """A metric on a board with its threshold in force today, and its derivation loaded."""
    load_derivations(session, [placement.metric])
    versions = versions_by_metric(session, [placement.metric_id])[placement.metric_id]
    return MetricWithThreshold(placement, threshold_in_force(versions, today))


#: What a change touches on the definition, and what on the board's placement.
_DEFINITION_KEYS = frozenset({"name", "unit", "decimals"})
_PLACEMENT_KEYS = frozenset({"group_id", "owner_employee_id", "hidden"})


def change_metric(
    session: Session,
    team_id: uuid.UUID,
    metric_id: uuid.UUID,
    payload: MetricChange,
    actor_email: str,
) -> BoardMetric:
    """Change a metric's properties, hide it on the board, retire it or bring it back.

    Only the keys the request carried change. The direction may be repeated
    but not changed: every threshold version is read through it. A
    derivation given replaces the metric's, and null removes it. Of an
    inherited metric only the receiving board's group, hiding and owner
    change; any other key is refused, even with the value it has.
    """
    placement = get_board_metric(session, team_id, metric_id)
    metric = placement.metric
    changes = payload.model_dump(exclude_unset=True)
    if placement.inherited:
        _refuse_a_change_of_an_inherited_metric(metric_id, changes)
    if metric.metric_type_id is not None:
        _refuse_a_change_of_the_type(metric, changes)
    if changes.pop("value_domain", metric.value_domain) != metric.value_domain:
        raise MetricDomainImmutableError()
    direction = changes.pop("direction", metric.direction)
    if direction != metric.direction:
        raise MetricDirectionImmutableError()
    changing_derivation = "derivation" in changes
    changes.pop("derivation", None)
    if changing_derivation and payload.derivation is not None:
        _refuse_a_derivation_with_a_parent(metric.project_id, metric.product_id)
        if metric.value_domain is ValueDomain.RAG:
            raise DerivationRagMetricError()
        check_derivation(session, team_id, metric, payload.derivation)
    if changes.get("owner_employee_id") is not None:
        _require_member_owner(session, team_id, changes["owner_employee_id"])
    has_parent = metric.project_id is not None or metric.product_id is not None
    if "name" in changes and changes["name"] != metric.name and not has_parent:
        # A project's or product's metric is named within it, where the index decides.
        lock_board_and_check_name(session, team_id, changes["name"], exclude_metric_id=metric_id)
    if "group_id" in changes and changes["group_id"] != placement.group_id:
        # Moved to another group, or out of every group: last there.
        _require_group(session, team_id, changes["group_id"])
        _lock_board(session, team_id)
        placement.position = _next_position(session, team_id, changes["group_id"])
    if changing_derivation:
        set_derivation(session, metric, payload.derivation)
    retired_before = placement.retired
    for key, value in changes.items():
        if key in _DEFINITION_KEYS:
            setattr(metric, key, value)
        elif key in _PLACEMENT_KEYS:
            setattr(placement, key, value)
        elif key == "retired":
            placement.retired_on_board = value
    _commit(session, metric.name)
    session.refresh(placement)
    logger.info("Metric %s of team %s changed by %s", metric_id, team_id, actor_email)
    if placement.retired != retired_before:
        event = "retired" if placement.retired else "brought back"
        logger.info("Metric %s of team %s %s by %s", metric_id, team_id, event, actor_email)
    return placement


def _refuse_a_change_of_an_inherited_metric(
    metric_id: uuid.UUID, changes: dict[str, object]
) -> None:
    """The receiving board sets where it shows an inherited metric, and nothing of the metric."""
    for key in changes:
        if key not in _PLACEMENT_KEYS:
            raise MetricInheritedError(metric_id, key)


def _refuse_a_change_of_the_type(metric: Metric, changes: dict[str, object]) -> None:
    """A linked metric's unit and decimals are its type's until it is detached.

    Repeating the current value is no change, so it is accepted and dropped,
    as an unchanged direction is.
    """
    for key in ("unit", "decimals"):
        if key in changes:
            if changes[key] != getattr(metric, key):
                raise MetricTypeLinkedError(key)
            del changes[key]


def delete_metric(
    session: Session, team_id: uuid.UUID, metric_id: uuid.UUID, actor_email: str
) -> None:
    """Delete a metric no value was ever recorded for, with its threshold versions.

    Refused while a derivation on any board reads it, or another board
    inherits it. A metric type it is linked to stays, with its versions. On a
    board that only inherits the metric, that placement alone is removed,
    whatever values its owning team has recorded.
    """
    placement = get_board_metric(session, team_id, metric_id)
    if placement.inherited:
        session.delete(placement)
        session.commit()
        # Read again when next asked for, without the placement just removed.
        session.expire(placement.metric, ["placements"])
        logger.info(
            "Metric %s no longer inherited by team %s, by %s", metric_id, team_id, actor_email
        )
        return
    if session.scalar(select(exists().where(MetricValue.metric_id == metric_id))):
        raise MetricHasValuesError(metric_id)
    refuse_removing_a_source(session, metric_id)
    refuse_deleting_an_inherited_metric(session, Metric.id == metric_id, metric_id)
    session.delete(placement)
    session.delete(placement.metric)
    session.commit()
    logger.info("Metric %s of team %s deleted by %s", metric_id, team_id, actor_email)


def record_threshold(
    session: Session,
    team_id: uuid.UUID,
    metric_id: uuid.UUID,
    payload: ThresholdCreate,
    actor_email: str,
) -> ThresholdRead:
    """Add a threshold version to a metric. Back-dating is allowed and intended.

    Versions are never edited: what a past meeting was judged against stays
    on record, and a mistake is corrected by a newer version.
    """
    placement = get_own_metric(session, team_id, metric_id)
    if placement.metric.metric_type_id is not None:
        # Whoever asks, an administrator included: a linked metric's versions
        # are its type's, recorded in the catalogue, so the board is no back door.
        raise MetricTypeLinkedError()
    direction = placement.metric.direction
    assert direction is not None  # only a RAG metric has none, and it is linked
    version = new_threshold_version(direction, payload, actor_email)
    version.metric_id = metric_id
    session.add(version)
    session.commit()
    session.refresh(version)
    logger.info(
        "Threshold %s of metric %s of team %s recorded by %s",
        version.id,
        metric_id,
        team_id,
        actor_email,
    )
    return read_threshold(version, direction)


def new_threshold_version(
    direction: Direction, payload: ThresholdCreate, actor_email: str
) -> MetricThreshold:
    """A version for a metric or a metric type of this direction, its owner set by the caller."""
    bounds = payload.bounds(direction)
    return MetricThreshold(
        effective_from=payload.effective_from,
        target_value=bounds.target_value,
        green_pct=bounds.green_pct,
        amber_pct=bounds.amber_pct,
        green_lo=bounds.green_lo,
        green_hi=bounds.green_hi,
        amber_lo=bounds.amber_lo,
        amber_hi=bounds.amber_hi,
        reason=payload.reason,
        recorded_by_email=actor_email,
    )


def list_thresholds(
    session: Session, team_id: uuid.UUID, metric_id: uuid.UUID
) -> list[ThresholdRead]:
    """Every threshold version of a metric, the most recent first."""
    metric = get_board_metric(session, team_id, metric_id).metric
    return threshold_history(session, metric)


def threshold_history(session: Session, metric: Metric) -> list[ThresholdRead]:
    """Every version that judges a metric, most recent first, with the boundaries it amounts to.

    A linked metric's are its type's.
    """
    owner = (
        MetricThreshold.metric_id == metric.id
        if metric.metric_type_id is None
        else MetricThreshold.metric_type_id == metric.metric_type_id
    )
    return _history(session, owner, metric.direction)


def type_threshold_history(
    session: Session, metric_type_id: uuid.UUID, direction: Direction | None
) -> list[ThresholdRead]:
    """Every version of a metric type, most recent first."""
    return _history(session, MetricThreshold.metric_type_id == metric_type_id, direction)


def _history(
    session: Session, owner: ColumnElement[bool], direction: Direction | None
) -> list[ThresholdRead]:
    versions = session.scalars(
        select(MetricThreshold)
        .where(owner)
        .order_by(MetricThreshold.effective_from.desc(), MetricThreshold.recorded_at.desc())
    )
    return [read_threshold(version, direction) for version in versions]


def versions_by_metric(
    session: Session, metric_ids: Iterable[uuid.UUID]
) -> defaultdict[uuid.UUID, list[MetricThreshold]]:
    """Every threshold version that judges these metrics, keyed by the metric asked about.

    A linked metric is judged by its type's versions, so two metrics linked
    to one type each get the type's list. One statement however many
    metrics: each asking metric joined to its own versions, or to its type's.
    """
    ids = list(metric_ids)
    grouped: defaultdict[uuid.UUID, list[MetricThreshold]] = defaultdict(list)
    if not ids:
        return grouped
    judges = or_(
        and_(Metric.metric_type_id.is_(None), MetricThreshold.metric_id == Metric.id),
        MetricThreshold.metric_type_id == Metric.metric_type_id,
    )
    rows = session.execute(
        select(Metric.id, MetricThreshold).join(MetricThreshold, judges).where(Metric.id.in_(ids))
    ).tuples()
    for metric_id, version in rows:
        grouped[metric_id].append(version)
    return grouped


def detach_metric(
    session: Session, team_id: uuid.UUID, metric_id: uuid.UUID, actor_email: str
) -> BoardMetric:
    """Detach a metric from its type, for good, copying the type's versions onto it.

    Each version keeps its effective date, values, reason, who recorded it and
    when, so every value keeps its status and same-date versions keep their
    order. The definition is already the metric's own. Under a lock on the
    metric row, so two detachments cannot both copy.
    """
    placement = get_own_metric(session, team_id, metric_id)
    metric = session.scalars(
        select(Metric)
        .where(Metric.id == metric_id)
        .with_for_update(of=Metric)
        .execution_options(populate_existing=True)
    ).one()
    type_id = metric.metric_type_id
    if type_id is None:
        raise MetricNotTypeLinkedError(metric_id)
    if metric.value_domain is ValueDomain.RAG:
        # A type has nothing a RAG metric could want to change for itself,
        # and an aggregate would lose sight of a metric without one.
        raise MetricRagDetachError(metric_id)
    versions = session.scalars(
        select(MetricThreshold).where(MetricThreshold.metric_type_id == type_id)
    ).all()
    session.add_all(
        MetricThreshold(
            metric_id=metric_id,
            effective_from=version.effective_from,
            target_value=version.target_value,
            green_pct=version.green_pct,
            amber_pct=version.amber_pct,
            green_lo=version.green_lo,
            green_hi=version.green_hi,
            amber_lo=version.amber_lo,
            amber_hi=version.amber_hi,
            reason=version.reason,
            recorded_by_email=version.recorded_by_email,
            recorded_at=version.recorded_at,
        )
        for version in versions
    )
    metric.metric_type_id = None
    session.commit()
    session.refresh(placement)
    logger.info(
        "Metric %s of team %s detached from metric type %s by %s; %d versions copied",
        metric_id,
        team_id,
        type_id,
        actor_email,
        len(versions),
    )
    return placement


def read_threshold(version: TargetVersion, direction: Direction | None) -> ThresholdRead:
    """A version as read, its boundaries resolved for a metric of this direction.

    Every reader that returns a version builds it here, so none of them can
    hand out the raw columns of a version recorded by target value.
    """
    assert direction is not None  # only RAG has none, and it takes no versions
    bounds = bounds_of(direction, version)
    return ThresholdRead.model_validate(version).model_copy(
        update={
            "green_lo": bounds.green_lo,
            "green_hi": bounds.green_hi,
            "amber_lo": bounds.amber_lo,
            "amber_hi": bounds.amber_hi,
        }
    )


def list_groups(session: Session, team_id: uuid.UUID) -> list[MetricGroup]:
    """A board's groups in their order, empty ones included."""
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    return list(
        session.scalars(
            select(MetricGroup)
            .where(MetricGroup.team_id == team_id)
            .order_by(MetricGroup.position, func.lower(MetricGroup.name))
        )
    )


def add_group(
    session: Session, team_id: uuid.UUID, payload: MetricGroupCreate, actor_email: str
) -> MetricGroup:
    """Add a group to a board, after its other groups, holding no metric yet."""
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    _lock_board(session, team_id)
    last = session.scalar(
        select(func.max(MetricGroup.position)).where(MetricGroup.team_id == team_id)
    )
    group = MetricGroup(
        team_id=team_id, name=payload.name, position=0 if last is None else last + 1
    )
    session.add(group)
    _commit_group(session, payload.name)
    logger.info("Metric group %s of team %s added by %s", group.id, team_id, actor_email)
    return group


def rename_group(
    session: Session,
    team_id: uuid.UUID,
    group_id: uuid.UUID,
    payload: MetricGroupRename,
    actor_email: str,
) -> MetricGroup:
    """Rename a board's group; its metrics stay in it, in their order."""
    group = get_group(session, team_id, group_id)
    group.name = payload.name
    _commit_group(session, payload.name)
    logger.info("Metric group %s of team %s renamed by %s", group_id, team_id, actor_email)
    return group


def delete_group(
    session: Session, team_id: uuid.UUID, group_id: uuid.UUID, actor_email: str
) -> None:
    """Delete a board's group; its metrics follow the ungrouped ones, in their order.

    Moved here rather than left to `ON DELETE SET NULL`, which would give them
    positions that clash with the ungrouped metrics already there. The groups
    after it close the gap.
    """
    group = get_group(session, team_id, group_id)
    _lock_board(session, team_id)
    start = _next_position(session, team_id, None)
    members = session.scalars(
        select(BoardMetric)
        .join(BoardMetric.metric)
        .where(BoardMetric.team_id == team_id, BoardMetric.group_id == group_id)
        .order_by(BoardMetric.position, func.lower(Metric.name))
    ).all()
    for offset, placement in enumerate(members):
        placement.group_id = None
        placement.position = start + offset
    session.flush()
    session.execute(
        update(MetricGroup)
        .where(MetricGroup.team_id == team_id, MetricGroup.position > group.position)
        .values(position=MetricGroup.position - 1)
    )
    session.delete(group)
    session.commit()
    logger.info(
        "Metric group %s of team %s deleted by %s; %d metrics ungrouped",
        group_id,
        team_id,
        actor_email,
        len(members),
    )


def arrange_layout(
    session: Session, team_id: uuid.UUID, payload: MetricLayout, actor_email: str
) -> None:
    """Replace a board's layout as one: its groups' order and every metric's place.

    The layout must name each of the board's groups and metrics, retired ones
    included, exactly once; anything else means the board changed since the
    client read it, and nothing is applied.
    """
    if session.get(Team, team_id) is None:
        raise TeamNotFoundError(team_id)
    _lock_board(session, team_id)
    groups = {
        group.id: group
        for group in session.scalars(
            select(MetricGroup).where(MetricGroup.team_id == team_id).with_for_update()
        )
    }
    placements = {
        placement.metric_id: placement
        for placement in session.scalars(
            # Only the placements: their owner and group are joined eagerly,
            # and a row on the nullable side of an outer join cannot be locked.
            select(BoardMetric)
            .where(BoardMetric.team_id == team_id)
            .with_for_update(of=BoardMetric)
        )
    }
    group_ids = [entry.id for entry in payload.groups]
    metric_ids = [
        *(metric_id for entry in payload.groups for metric_id in entry.metric_ids),
        *payload.ungrouped,
    ]
    if not (_exactly(group_ids, groups.keys()) and _exactly(metric_ids, placements.keys())):
        raise MetricLayoutStaleError()
    for group_position, entry in enumerate(payload.groups):
        groups[entry.id].position = group_position
        for position, metric_id in enumerate(entry.metric_ids):
            placements[metric_id].group_id = entry.id
            placements[metric_id].position = position
    for position, metric_id in enumerate(payload.ungrouped):
        placements[metric_id].group_id = None
        placements[metric_id].position = position
    session.commit()
    logger.info("Metric layout of team %s arranged by %s", team_id, actor_email)


def _exactly(submitted: list[uuid.UUID], present: Iterable[uuid.UUID]) -> bool:
    """Whether each identifier present is submitted once, and nothing else is."""
    return len(submitted) == len(set(submitted)) and set(submitted) == set(present)


def get_group(session: Session, team_id: uuid.UUID, group_id: uuid.UUID) -> MetricGroup:
    """A group of this board; another board's is as unknown as a missing one."""
    group = session.get(MetricGroup, group_id)
    if group is None or group.team_id != team_id:
        raise MetricGroupNotFoundError(group_id)
    return group


def _require_group(session: Session, team_id: uuid.UUID, group_id: uuid.UUID | None) -> None:
    """A metric is placed only in a group of its own board, reported against `group_id`."""
    if group_id is None:
        return
    group = session.get(MetricGroup, group_id)
    if group is None or group.team_id != team_id:
        raise MetricGroupNotFoundError(group_id, field="group_id")


def _next_position(session: Session, team_id: uuid.UUID, group_id: uuid.UUID | None) -> int:
    """The position after the last metric of a group, or of the ungrouped metrics."""
    in_container = (
        BoardMetric.group_id.is_(None) if group_id is None else BoardMetric.group_id == group_id
    )
    last = session.scalar(
        select(func.max(BoardMetric.position)).where(BoardMetric.team_id == team_id, in_container)
    )
    return 0 if last is None else last + 1


def _lock_board(session: Session, team_id: uuid.UUID) -> None:
    """Make writes that place metrics or groups on this board take turns.

    The same team row the name check locks, so an addition and a layout
    cannot interleave into an order neither saw.
    """
    session.execute(select(Team.id).where(Team.id == team_id).with_for_update())


def get_board_metric(session: Session, team_id: uuid.UUID, metric_id: uuid.UUID) -> BoardMetric:
    """A metric's placement on this board, own or inherited, with its definition loaded.

    For reading, and for what a receiving board may do with an inherited
    metric: place, hide and stop inheriting it. Every write to the metric or
    its values goes through `get_own_metric` instead. `MetricNotFoundError`
    when the board has no such placement: another team's metric alike.
    """
    placement = session.get(BoardMetric, (team_id, metric_id))
    if placement is None:
        raise MetricNotFoundError(metric_id)
    return placement


def get_own_metric(session: Session, team_id: uuid.UUID, metric_id: uuid.UUID) -> BoardMetric:
    """A metric's placement on its owning team's board, which is the board in the path.

    What permits a write to the metric or its values: a board that only
    inherits it is refused with `MetricInheritedError`, whoever asks, and a
    board with neither with `MetricNotFoundError`.
    """
    placement = get_board_metric(session, team_id, metric_id)
    if placement.inherited:
        raise MetricInheritedError(metric_id)
    return placement


def refuse_deleting_an_inherited_metric(
    session: Session, whose: ColumnElement[bool], owner_id: uuid.UUID
) -> None:
    """Refuse while another team's board inherits a metric that `whose` selects.

    `whose` is over `Metric`: one metric, or a project's or product's. The
    foreign key from a placement cascades, so this is the only guard.
    """
    inherited_elsewhere = exists().where(
        BoardMetric.metric_id == Metric.id, inherited_placement(), whose
    )
    if session.scalar(select(inherited_elsewhere)):
        raise MetricInheritedElsewhereError(owner_id)


def lock_board_and_check_name(
    session: Session,
    team_id: uuid.UUID,
    name: str,
    *,
    exclude_metric_id: uuid.UUID | None = None,
) -> None:
    """Refuse a name another metric of the board already has, ignoring case.

    Retired ones too, but not a project's or product's metric: it is named
    within its project or product, and may repeat the board's names. The
    unique index decides in the end; this reports the clash before anything
    is written, and locks the board's team row so that additions take turns.
    `exclude_metric_id` is the metric being renamed, which may keep its name
    in another letter case.
    """
    _lock_board(session, team_id)
    clash = select(Metric.id).where(
        Metric.team_id == team_id,
        func.lower(Metric.name) == name.lower(),
        Metric.project_id.is_(None),
        Metric.product_id.is_(None),
    )
    if exclude_metric_id is not None:
        clash = clash.where(Metric.id != exclude_metric_id)
    if session.scalar(select(exists(clash))):
        raise DuplicateMetricNameError(name)


def _require_member_owner(
    session: Session, team_id: uuid.UUID, employee_id: uuid.UUID | None
) -> None:
    if employee_id is not None and session.get(TeamMember, (team_id, employee_id)) is None:
        raise MetricOwnerNotMemberError(employee_id)


def _commit_group(session: Session, name: str) -> None:
    """Commit, turning a clash on the unique group name index into its error."""
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        if METRIC_GROUP_NAME_UNIQUE_INDEX in str(error.orig):
            raise DuplicateMetricGroupNameError(name) from error
        raise


def _commit(session: Session, name: str) -> None:
    """Commit, turning a clash on a unique name index into its error.

    The board's index, or a project's or product's.
    """
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        reason = str(error.orig)
        indexes = (METRIC_NAME_UNIQUE_INDEX, *METRIC_PARENT_NAME_UNIQUE_INDEXES)
        if any(index in reason for index in indexes):
            raise DuplicateMetricNameError(name) from error
        raise
