"""Business logic for the values a board's metrics take at its meetings.

No HTTP, and no session lifecycle beyond the commit each write ends with.
Every status here comes from `status_of`; none is stored.
"""

import datetime
import logging
import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal

from sqlalchemy import ColumnElement, delete, exists, func, or_, select, tuple_, union
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager

from app.core.exceptions import (
    CorrectionReasonBlankError,
    DerivationIncompleteError,
    DerivationNoneError,
    DerivationNoSourcesError,
    DerivationPreviousMissingError,
    DerivationSourceMissingError,
    DerivedValueOutOfRangeError,
    DomainError,
    MeetingFrozenError,
    MetricRetiredError,
    MetricValueFallbackInvalidError,
    MetricValueWrongDomainError,
)
from app.core.metric_enums import (
    COLOUR_KINDS,
    Colour,
    DerivationKind,
    Direction,
    Status,
    ValueDomain,
)
from app.core.time import ORGANIZATION_TZ
from app.models import (
    Aggregate,
    Meeting,
    Metric,
    MetricDerivationSource,
    MetricThreshold,
    MetricValue,
    MetricValueCorrection,
    MetricValueFallback,
    PulseAnswer,
    Team,
    TeamMember,
)
from app.models import BoardMetric as Placement
from app.schemas.meeting import MeetingRead
from app.schemas.metric import (
    AggregateRead,
    BoardMetric,
    Completeness,
    CorrectionRead,
    DerivedReading,
    DerivedSource,
    DerivedValue,
    FallbackRead,
    MeetingBoard,
    MetricDefinitionRead,
    MetricProductRead,
    MetricProjectRead,
    MetricTrend,
    MetricValueRead,
    MetricValueWrite,
    MissingMetric,
    NamedMetricRead,
    NamedRead,
    OwnerRead,
    ReadAt,
    SparklinePoint,
    TrendPoint,
    fits_a_stored_number,
)
from app.services.derivations import (
    derive,
    derive_colour,
    load_derivations,
    meeting_read_at,
    previous_meeting,
)
from app.services.meetings import get_meeting
from app.services.metric_status import bounds_of, status_of, threshold_in_force
from app.services.metrics import (
    BOARD_ORDER,
    active_placement,
    get_board_metric,
    get_own_metric,
    load_owning_placements,
    own_placement,
    read_threshold,
    versions_by_metric,
)

logger = logging.getLogger(__name__)

#: How many of the team's meetings, up to the one shown, a tile's sparkline spans.
SPARKLINE_LENGTH = 12
#: How many meetings back the tile's second change indicator compares to.
#: It must stay inside the sparkline's window, whose values are already loaded.
COMPARE_BACK = 4


#: A RAG value's place from worst to best, to tell better from worse.
_RAG_ORDER = (Colour.RED, Colour.AMBER, Colour.GREEN)


def has_value() -> ColumnElement[bool]:
    """Whether a `MetricValue` row holds a value, as SQL: a number or a RAG value.

    A comment or a colour set by hand alone is none. Completeness, who owes
    data and the dashboard's counts all ask this, so they cannot disagree;
    `MetricValue.recorded` is its Python twin.
    """
    return or_(MetricValue.value.is_not(None), MetricValue.rag.is_not(None))


@dataclass(frozen=True, slots=True)
class Actor:
    """Who is recording a value, as far as the editing window cares."""

    email: str
    is_admin: bool


@dataclass(frozen=True, slots=True)
class MeetingDate:
    id: uuid.UUID
    date: datetime.date


def editable_meetings(
    meeting_dates: Iterable[datetime.date], today: datetime.date
) -> frozenset[datetime.date]:
    """The dates of the meetings whose values can still be recorded or changed.

    The latest meeting dated today or earlier - so the day after, a value that
    came in late can still go in - and the first dated after today, so values
    can be typed in before the meeting. Every other meeting is frozen: its
    record has been discussed and is no longer the team's to rewrite.
    """
    dates = set(meeting_dates)
    held = [date for date in dates if date <= today]
    coming = [date for date in dates if date > today]
    return frozenset({*([max(held)] if held else []), *([min(coming)] if coming else [])})


def record_value(
    session: Session,
    team_id: uuid.UUID,
    meeting_id: uuid.UUID,
    metric_id: uuid.UUID,
    payload: MetricValueWrite,
    actor: Actor,
    today: datetime.date,
) -> MetricValueRead:
    """Record what a metric shows at a meeting, replacing what was there.

    Within the editing window anyone permitted may write. Outside it only an
    administrator may, with a reason, and the change is logged as a
    correction in the same transaction. A RAG metric takes a RAG value in
    place of a number and a colour set by hand. A write that clears every
    property removes the entry, so the meeting no longer counts as having
    values. A metric is recorded on its owning team's board only: a board
    that inherits it is refused, an administrator's correction too. The
    fallbacks an aggregate's number was derived with replace those stored,
    in the same transaction; a write without them clears them.
    """
    placement = get_own_metric(session, team_id, metric_id)
    # The meeting is looked up by the team in the path, so a metric of one
    # team at a meeting of another reads as "no such meeting".
    meeting = get_meeting(session, team_id, meeting_id)
    if placement.retired:
        raise MetricRetiredError(metric_id)
    _require_the_metrics_domain(placement.metric, payload)
    correcting = meeting.date not in editable_meetings(_dates(session, team_id), today)
    if correcting:
        if not actor.is_admin:
            raise MeetingFrozenError(meeting_id)
        if payload.reason is None:
            raise CorrectionReasonBlankError()
    cleared = (payload.value, payload.manual_status, payload.rag, payload.comment) == (None,) * 4
    existing = session.get(MetricValue, (metric_id, meeting_id))
    if payload.fallback:
        if cleared:
            # No number to have read anything for.
            raise MetricValueFallbackInvalidError(0)
        if not _keeps_the_stored_fallbacks(session, existing, payload):
            recorded = MeetingDate(meeting.id, meeting.date)
            _check_fallbacks(session, placement.metric, recorded, payload)

    if correcting:
        session.add(
            MetricValueCorrection(
                metric_id=metric_id,
                meeting_id=meeting_id,
                old_value=existing.value if existing else None,
                old_manual_status=existing.manual_status if existing else None,
                old_rag=existing.rag if existing else None,
                old_comment=existing.comment if existing else None,
                new_value=payload.value,
                new_manual_status=payload.manual_status,
                new_rag=payload.rag,
                new_comment=payload.comment,
                reason=payload.reason,
                corrected_by_email=actor.email,
            )
        )
    # Replaced, not merged: the upsert keeps the value's row, so the old
    # fallbacks would outlive a number typed over a derived one.
    session.execute(
        delete(MetricValueFallback).where(
            MetricValueFallback.metric_id == metric_id,
            MetricValueFallback.meeting_id == meeting_id,
        )
    )
    if cleared:
        if existing is not None:
            session.delete(existing)
    else:
        _upsert(session, metric_id, meeting_id, payload, actor.email)
        session.add_all(
            MetricValueFallback(
                metric_id=metric_id,
                meeting_id=meeting_id,
                source_metric_id=entry.metric_id,
                source_meeting_id=entry.meeting_id,
            )
            for entry in payload.fallback
        )
    session.commit()
    if correcting:
        logger.info(
            "Value of metric %s at meeting %s of team %s corrected by %s",
            metric_id,
            meeting_id,
            team_id,
            actor.email,
        )

    session.expire_all()
    stored = session.get(MetricValue, (metric_id, meeting_id))
    threshold = threshold_in_force(
        versions_by_metric(session, [metric_id])[metric_id], meeting.date
    )
    return MetricValueRead(
        metric_id=metric_id,
        meeting_id=meeting_id,
        value=stored.value if stored else None,
        manual_status=stored.manual_status if stored else None,
        rag=stored.rag if stored else None,
        comment=stored.comment if stored else None,
        status=_status(placement.metric, stored, threshold),
        set_by_hand=bool(stored and stored.manual_status),
        recorded_by_email=stored.recorded_by_email if stored else None,
        recorded_by_display_name=stored.recorded_by_display_name if stored else None,
        recorded_at=stored.recorded_at if stored else None,
        fallback=_fallbacks(session, [(metric_id, meeting_id)])[metric_id, meeting_id]
        if placement.metric.aggregate_scope is not None
        else [],
    )


def _keeps_the_stored_fallbacks(
    session: Session, existing: MetricValue | None, payload: MetricValueWrite
) -> bool:
    """Whether a write repeats the stored fallbacks with the same number or status.

    The page sends them again when only the comment or the colour changes. They
    are kept unchecked then: the source may have dropped out of the aggregate or
    had its value come in since, and checking again would leave the value
    editable only by typing the number over it.
    """
    if existing is None or (payload.value, payload.rag) != (existing.value, existing.rag):
        return False
    stored = session.execute(
        select(MetricValueFallback.source_metric_id, MetricValueFallback.source_meeting_id).where(
            MetricValueFallback.metric_id == existing.metric_id,
            MetricValueFallback.meeting_id == existing.meeting_id,
        )
    ).tuples()
    sent = [(entry.metric_id, entry.meeting_id) for entry in payload.fallback]
    return len(sent) == len(set(sent)) and set(sent) == set(stored)


def _check_fallbacks(
    session: Session, metric: Metric, recorded: MeetingDate, payload: MetricValueWrite
) -> None:
    """Refuse a fallback the aggregate could not have derived with, against the first such.

    Each must name an inherited source the aggregate finds now, once, and a
    meeting of that source's owning team in the ISO week before the one
    recorded, where the source has a value, while it has none at that team's
    meeting of the recorded week: deriving would not have fallen back
    otherwise. The number itself is not checked, as no typed number is. Two
    statements for the sources, one for the meetings and one for the values.
    """
    inherited: dict[uuid.UUID, uuid.UUID] = {}
    if metric.aggregate_scope is not None:
        load_derivations(session, [metric])
        assert metric.derivation is not None  # an aggregate has one
        inherited = {
            source.metric.id: source.team.id
            for source in metric.derivation.sources
            if source.team.id != metric.team_id
        }
    week_before = (recorded.date - datetime.timedelta(days=7)).isocalendar()[:2]
    monday = recorded.date - datetime.timedelta(days=recorded.date.weekday())
    week_starts = datetime.datetime.combine(monday, datetime.time(), ORGANIZATION_TZ)
    week_ends = week_starts + datetime.timedelta(days=7)
    # The meetings named, and the owning teams' meetings of the recorded week.
    meetings: dict[uuid.UUID, tuple[uuid.UUID, datetime.date]] = {}
    this_week: defaultdict[uuid.UUID, list[MeetingDate]] = defaultdict(list)
    for meeting_id, team_id, starts_at in session.execute(
        select(Meeting.id, Meeting.team_id, Meeting.starts_at).where(
            or_(
                Meeting.id.in_({entry.meeting_id for entry in payload.fallback}),
                Meeting.team_id.in_(set(inherited.values()))
                & (Meeting.starts_at >= week_starts)
                & (Meeting.starts_at < week_ends),
            )
        )
    ).tuples():
        date = starts_at.astimezone(ORGANIZATION_TZ).date()
        meetings[meeting_id] = (team_id, date)
        if date.isocalendar()[:2] == recorded.date.isocalendar()[:2]:
            this_week[team_id].append(MeetingDate(meeting_id, date))
    read_this_week = {
        team_id: meeting_read_at(recorded, False, team_meetings)
        for team_id, team_meetings in this_week.items()
    }
    pairs = {(entry.metric_id, entry.meeting_id) for entry in payload.fallback} | {
        (entry.metric_id, at.id)
        for entry in payload.fallback
        if (owner := inherited.get(entry.metric_id)) and (at := read_this_week.get(owner))
    }
    with_value = set(
        session.execute(
            select(MetricValue.metric_id, MetricValue.meeting_id).where(
                tuple_(MetricValue.metric_id, MetricValue.meeting_id).in_(pairs), has_value()
            )
        ).tuples()
    )
    seen: set[uuid.UUID] = set()
    for index, entry in enumerate(payload.fallback):
        owning = inherited.get(entry.metric_id)
        team_and_date = meetings.get(entry.meeting_id)
        current = read_this_week.get(owning) if owning else None
        if (
            owning is None
            or entry.metric_id in seen
            or team_and_date is None
            or team_and_date[0] != owning
            or team_and_date[1].isocalendar()[:2] != week_before
            or (entry.metric_id, entry.meeting_id) not in with_value
            or (current is not None and (entry.metric_id, current.id) in with_value)
        ):
            raise MetricValueFallbackInvalidError(index)
        seen.add(entry.metric_id)


def _fallbacks(
    session: Session, pairs: Sequence[tuple[uuid.UUID, uuid.UUID]]
) -> defaultdict[tuple[uuid.UUID, uuid.UUID], list[FallbackRead]]:
    """The fallbacks saved with these (metric, meeting) values, each named. One statement.

    Ordered as an aggregate's sources are: by project code or product name,
    then by the metric's name. None for a pair without any.
    """
    found: defaultdict[tuple[uuid.UUID, uuid.UUID], list[FallbackRead]] = defaultdict(list)
    if not pairs:
        return found
    rows = session.execute(
        select(MetricValueFallback.metric_id, MetricValueFallback.meeting_id, Metric, Meeting)
        .join(Metric, Metric.id == MetricValueFallback.source_metric_id)
        .join(Meeting, Meeting.id == MetricValueFallback.source_meeting_id)
        .where(tuple_(MetricValueFallback.metric_id, MetricValueFallback.meeting_id).in_(pairs))
    ).tuples()
    for metric_id, meeting_id, source, at in sorted(rows, key=lambda row: _label(row[2])):
        found[metric_id, meeting_id].append(
            FallbackRead(
                team=NamedRead.model_validate(source.team),
                metric=named_metric(source),
                meeting_id=at.id,
                date=at.starts_at.astimezone(ORGANIZATION_TZ).date(),
            )
        )
    return found


def _label(metric: Metric) -> tuple[str, str]:
    """How a project's or product's metric sorts among an aggregate's sources."""
    parent = (
        metric.project.code if metric.project else metric.product.name if metric.product else ""
    )
    return parent.lower(), metric.name.lower()


def _require_the_metrics_domain(metric: Metric, payload: MetricValueWrite) -> None:
    """Refuse a number or a hand-set colour for a RAG metric, and a RAG value for a number.

    A RAG metric's write must name `rag`, null included: a client that does not
    know of it would otherwise clear the status by saving a comment.
    """
    if metric.value_domain is ValueDomain.RAG:
        refused = {"value": payload.value, "manual_status": payload.manual_status}
    else:
        refused = {"rag": payload.rag}
    for field, given in refused.items():
        if given is not None:
            raise MetricValueWrongDomainError(field)
    if metric.value_domain is ValueDomain.RAG and "rag" not in payload.model_fields_set:
        raise MetricValueWrongDomainError("rag", "A RAG metric's write must carry rag.")


def build_board(
    session: Session, team_id: uuid.UUID, meeting_id: uuid.UUID, today: datetime.date
) -> MeetingBoard:
    """A meeting's board: every active metric, its value, status, change and sparkline.

    A fixed number of statements however many metrics the board has: the
    meeting, the team's meeting dates, the metrics, their thresholds, their
    values over the sparkline's meetings, the fallbacks saved with them, and
    how many people owe data. With inherited metrics, also their placements
    on their owning boards and the owning teams' meetings in the sparkline's
    weeks, each one statement for all of them.

    An inherited metric is read at its owning team's latest meeting in the
    week of each of the board's meetings, and judged against the threshold
    in force on that meeting's date. "Previous", "four back" and the
    sparkline keep their places along the board's own meetings. It is
    recorded by its owning team, so it is neither counted nor missing here.
    """
    meeting = get_meeting(session, team_id, meeting_id)
    meetings = team_meeting_dates(session, team_id)
    position = next(i for i, m in enumerate(meetings) if m.id == meeting_id)
    window = meetings[max(0, position - SPARKLINE_LENGTH + 1) : position + 1]
    previous = meetings[position - 1] if position > 0 else None
    # By position, like `previous`: the trend runs along the meetings held,
    # so a skipped week does not shift the comparison onto a calendar date.
    four_back = meetings[position - COMPARE_BACK] if position >= COMPARE_BACK else None

    placements = list(
        session.scalars(
            select(Placement)
            .join(Placement.metric)
            .outerjoin(Placement.group)
            .options(contains_eager(Placement.metric), contains_eager(Placement.group))
            .where(Placement.team_id == team_id, active_placement())
            .order_by(*BOARD_ORDER)
        )
    )
    load_derivations(session, (placement.metric for placement in placements))
    load_owning_placements(session, placements)
    metric_ids = [placement.metric_id for placement in placements]
    versions = versions_by_metric(session, metric_ids)
    owning = _owning_meetings(session, placements, window)
    values = _values(
        session,
        metric_ids,
        [m.id for m in window] + [m.id for of_team in owning.values() for m in of_team],
    )
    read_at = {
        (placement.metric_id, m.id): _read_at(placement, m, owning)
        for placement in placements
        for m in window
    }
    # Only an aggregate's value is saved with fallbacks: a board without one
    # pays no statement for them.
    aggregates = {p.metric_id for p in placements if p.metric.aggregate_scope is not None}
    fallbacks = _fallbacks(
        session,
        [
            (metric_id, at.id)
            for (metric_id, m), at in read_at.items()
            if m == meeting_id
            and metric_id in aggregates
            and at is not None
            and (metric_id, at.id) in values
        ],
    )

    tiles: list[BoardMetric] = []
    missing: list[MissingMetric] = []
    own = 0
    for placement in placements:
        metric = placement.metric
        at = read_at[metric.id, meeting_id]
        threshold = threshold_in_force(versions[metric.id], (at or meeting).date)
        entry = _shown(values, read_at, metric.id, meetings[position])
        before = _shown(values, read_at, metric.id, previous)
        number = entry.value if entry else None
        previous_number = before.value if before else None
        change = _change(number, previous_number)
        earlier = _shown(values, read_at, metric.id, four_back)
        number_4 = earlier.value if earlier else None
        change_4 = _change(number, number_4)
        rag = entry.rag if entry else None
        previous_rag = before.rag if before else None
        rag_4 = earlier.rag if earlier else None
        if not placement.inherited:
            own += 1
            if entry is None or not entry.recorded:
                missing.append(
                    MissingMetric(
                        metric_id=metric.id,
                        name=metric.name,
                        owner=_owner(placement),
                        project=_project(metric),
                        product=_product(metric),
                    )
                )
        tiles.append(
            BoardMetric(
                metric=MetricDefinitionRead.model_validate(placement),
                threshold=read_threshold(threshold, metric.direction) if threshold else None,
                value=number,
                rag=rag,
                status=_status(metric, entry, threshold),
                set_by_hand=bool(entry and entry.manual_status),
                comment=entry.comment if entry else None,
                manual_status=entry.manual_status if entry else None,
                previous=previous_number,
                change=change,
                previous_rag=previous_rag,
                improvement=_improvement(metric.direction, change)
                if metric.value_domain is ValueDomain.NUMBER
                else _rag_improvement(rag, previous_rag),
                previous_4=number_4,
                change_4=change_4,
                previous_4_rag=rag_4,
                improvement_4=_improvement(metric.direction, change_4)
                if metric.value_domain is ValueDomain.NUMBER
                else _rag_improvement(rag, rag_4),
                sparkline=[
                    _sparkline_point(
                        metric, m, read_at[metric.id, m.id], values, versions[metric.id]
                    )
                    for m in window
                ],
                read_at=_read_at_read(placement, at),
                fallback=fallbacks[metric.id, at.id] if at else [],
            )
        )
    return MeetingBoard(
        meeting=MeetingRead.model_validate(meeting),
        editable=meeting.date in editable_meetings((m.date for m in meetings), today),
        completeness=Completeness(
            recorded=own - len(missing),
            total=own,
            missing=missing,
            owing=owing_by_meeting(session, [meeting_id])[meeting_id],
        ),
        metrics=tiles,
    )


def _shown(
    values: dict[tuple[uuid.UUID, uuid.UUID], MetricValue],
    read_at: dict[tuple[uuid.UUID, uuid.UUID], MeetingDate | None],
    metric_id: uuid.UUID,
    meeting: MeetingDate | None,
) -> MetricValue | None:
    """A metric's value shown at one of the board's meetings, wherever it was recorded."""
    at = read_at.get((metric_id, meeting.id)) if meeting else None
    return values.get((metric_id, at.id)) if at else None


def _owning_meetings(
    session: Session, placements: Iterable[Placement], meetings: Sequence[MeetingDate]
) -> defaultdict[uuid.UUID, list[MeetingDate]]:
    """The meetings of the teams owning these inherited placements, in these meetings' weeks.

    By team, earliest first: what `meeting_read_at` reads each of the board's
    meetings at. One statement for every owning team; none when nothing is
    inherited.
    """
    teams = {placement.metric.team_id for placement in placements if placement.inherited}
    if not teams or not meetings:
        return defaultdict(list)
    return _meetings_between(
        session,
        teams,
        _monday_of(meetings[0].date),
        _monday_of(meetings[-1].date) + datetime.timedelta(days=7),
    )


def _monday_of(date: datetime.date) -> datetime.date:
    return date - datetime.timedelta(days=date.isoweekday() - 1)


def _read_at(
    placement: Placement,
    meeting: MeetingDate,
    owning: dict[uuid.UUID, list[MeetingDate]],
) -> MeetingDate | None:
    """The meeting a placement's value at one of the board's meetings belongs to.

    The meeting itself for the board's own metric; for an inherited one, its
    owning team's latest meeting that ISO week, as a derivation's source is read.
    """
    return meeting_read_at(
        meeting, not placement.inherited, owning.get(placement.metric.team_id, [])
    )


def _read_at_read(placement: Placement, at: MeetingDate | None) -> ReadAt | None:
    """`read_at` as returned: only an inherited metric is read at another meeting."""
    if not placement.inherited or at is None:
        return None
    return ReadAt(meeting_id=at.id, date=at.date)


@dataclass(frozen=True, slots=True)
class _Source:
    """One source of a derivation as deriving reads it."""

    team: NamedRead
    metric: NamedMetricRead
    #: Not active on its board - retired there, or of an inactive project or
    #: product: it gives no number.
    retired: bool
    #: A weighted mean's weight for this source; none for every other kind.
    weight: Decimal | None
    #: An aggregate's source on another team, inherited by the board: read in
    #: the ISO week before when its week has no value. Never a named source.
    falls_back: bool = False


def derive_value(
    session: Session,
    team_id: uuid.UUID,
    meeting_id: uuid.UUID,
    metric_id: uuid.UUID,
    today: datetime.date,
) -> DerivedValue:
    """The number a metric's derivation gives at a meeting, and what it was worked out from.

    Records nothing. Refused, with one entry per missing piece, when a source
    has no value at the meeting it is read at - no meeting that week, none
    recorded, or retired - or a delta's previous meeting has none. An
    aggregate's inherited source without a value that week is read at its
    owning team's latest meeting of the week before, and marked a fallback.
    An aggregate is refused too when it finds no source at all. A fixed number of
    statements however many sources: the metric, the meeting, the sources,
    their teams' meetings up to the meeting's week, and the values; for an
    aggregate, also the team's projects and products and its meeting dates.
    """
    # Derived on its owning team's board only, which alone records the number.
    metric = get_own_metric(session, team_id, metric_id).metric
    kind = metric.derivation_kind
    if kind is None:
        raise DerivationNoneError(metric_id)
    meeting = get_meeting(session, team_id, meeting_id)
    recorded = MeetingDate(meeting.id, meeting.date)
    aggregate: Aggregate | None = None
    if metric.aggregate_scope is None:
        sources = _derivation_sources(session, metric_id)
    else:
        sources, aggregate = _aggregate(session, metric)
    meetings = _meetings_up_to_the_week_of(
        session, {source.team.id for source in sources}, recorded.date
    )

    # The same date a week earlier, to read a fallback at in that week.
    week_before = MeetingDate(recorded.id, recorded.date - datetime.timedelta(days=7))
    # Where each source is read, for a delta the meeting before that, and for
    # an inherited source of an aggregate where it falls back to.
    plan: list[tuple[_Source, MeetingDate | None, MeetingDate | None, MeetingDate | None]] = []
    for source in sources:
        team_meetings = meetings[source.team.id]
        at = meeting_read_at(recorded, source.team.id == team_id, team_meetings)
        prior = previous_meeting(at, team_meetings) if at and kind is DerivationKind.DELTA else None
        fallback = meeting_read_at(week_before, False, team_meetings) if source.falls_back else None
        plan.append((source, at, prior, fallback))
    pairs = [(source.metric.id, m.id) for source, *read in plan for m in read if m is not None]
    # One of the two is read: a kind computes with numbers or counts statuses.
    numbers = _numbers(session, pairs) if kind not in COLOUR_KINDS else {}
    statuses = _rag_statuses(session, pairs) if kind in COLOUR_KINDS else {}

    if aggregate is not None:
        if recorded.date not in editable_meetings(_dates(session, team_id), today):
            # What a closed meeting did not record was no part of it, and no
            # member may record it there now. Held to be missing, every new
            # project - and every one inactive then and active again since,
            # which keeps no history to tell - would leave it underivable.
            # An inherited source counts with a value in either week.
            recorded_there = numbers.keys() | statuses.keys()
            plan = [
                entry
                for entry in plan
                if any(
                    read is not None and (entry[0].metric.id, read.id) in recorded_there
                    for read in (entry[1], entry[3])
                )
            ]
            aggregate = _without_later_gaps(aggregate, recorded.date)
        if not plan:
            raise DerivationNoSourcesError(metric_id)

    missing: list[DomainError] = []
    used: list[DerivedSource] = []
    for index, (source, read_at, prior, fallback) in enumerate(plan):
        at = read_at
        number = numbers.get((source.metric.id, at.id)) if at and not source.retired else None
        rag = statuses.get((source.metric.id, at.id)) if at and not source.retired else None
        fell_back = False
        if number is None and rag is None and fallback is not None:
            at = fallback
            number = numbers.get((source.metric.id, at.id))
            rag = statuses.get((source.metric.id, at.id))
            fell_back = number is not None or rag is not None
        if number is None and rag is None:
            key = index if aggregate is None else source.metric.id
            missing.append(DerivationSourceMissingError(key, source.team.name, source.metric.name))
        previous: DerivedReading | None = None
        if kind is DerivationKind.DELTA and at is not None and not source.retired:
            earlier = numbers.get((source.metric.id, prior.id)) if prior else None
            if prior is None or earlier is None:
                missing.append(DerivationPreviousMissingError(source.team.name, source.metric.name))
            else:
                previous = DerivedReading(meeting_id=prior.id, date=prior.date, value=earlier)
        if at is not None and (number is not None or rag is not None):
            used.append(
                DerivedSource(
                    team=source.team,
                    metric=source.metric,
                    meeting_id=at.id,
                    date=at.date,
                    value=number,
                    rag=rag,
                    previous=previous,
                    weight=source.weight,
                    fallback=fell_back,
                )
            )
    if missing:
        raise DerivationIncompleteError(missing)
    if kind in COLOUR_KINDS:
        assert metric.aggregate_colour is not None  # set with the kind
        value = derive_colour(
            kind, [entry.rag for entry in used if entry.rag is not None], metric.aggregate_colour
        )
    else:
        value = derive(
            kind,
            [entry.value for entry in used if entry.value is not None],
            used[0].previous.value if used[0].previous else None,
            [entry.weight for entry in used if entry.weight is not None],
        )
    if not fits_a_stored_number(value):
        raise DerivedValueOutOfRangeError()
    return DerivedValue(
        value=value,
        kind=kind,
        sources=used,
        aggregate=AggregateRead.model_validate(aggregate) if aggregate else None,
    )


def _on_the_organizations_clock(instant: datetime.datetime) -> datetime.date:
    return instant.astimezone(ORGANIZATION_TZ).date()


def _aggregate(session: Session, metric: Metric) -> tuple[list[_Source], Aggregate]:
    """The sources an aggregate finds now, each active, and what it covers with its gaps."""
    load_derivations(session, [metric])
    derivation = metric.derivation
    assert derivation is not None and derivation.aggregate is not None  # the caller saw a scope
    return [
        _Source(
            team=NamedRead.model_validate(source.team),
            metric=named_metric(source.metric),
            retired=False,
            weight=None,
            # Found on another team, so the board inherits it.
            falls_back=source.team.id != metric.team_id,
        )
        for source in derivation.sources
    ], derivation.aggregate


def _without_later_gaps(aggregate: Aggregate, date: datetime.date) -> Aggregate:
    """An aggregate without the gaps left by projects and products added after a date."""
    gaps = []
    for gap in aggregate.without_metric:
        parent = gap.project or gap.product
        assert parent is not None  # a gap is one of the two
        if _on_the_organizations_clock(parent.created_at) <= date:
            gaps.append(gap)
    return replace(aggregate, without_metric=gaps)


def _derivation_sources(session: Session, metric_id: uuid.UUID) -> list[_Source]:
    """A derived metric's sources in order, named, and whether each is retired. One statement.

    Each metric comes with its project or product, joined, to label it.
    """
    rows = session.execute(
        select(Team.id, Team.name, Metric, active_placement(), MetricDerivationSource.weight)
        .select_from(MetricDerivationSource)
        .join(Team, Team.id == MetricDerivationSource.source_team_id)
        .join(Metric, Metric.id == MetricDerivationSource.source_metric_id)
        # Outer: a placement is kept while it is a source, but a missing one
        # must read as no number rather than lose the source from the list.
        .outerjoin(
            Placement,
            (Placement.team_id == MetricDerivationSource.source_team_id)
            & (Placement.metric_id == MetricDerivationSource.source_metric_id),
        )
        .where(MetricDerivationSource.metric_id == metric_id)
        .order_by(MetricDerivationSource.position)
    ).tuples()
    # With no placement the predicate is not true either: a missing
    # placement reads as no number rather than losing the source.
    return [
        _Source(
            team=NamedRead(id=team, name=team_name),
            metric=named_metric(metric),
            retired=active is not True,
            weight=weight,
        )
        for team, team_name, metric, active, weight in rows
    ]


def _meetings_up_to_the_week_of(
    session: Session, team_ids: set[uuid.UUID], date: datetime.date
) -> defaultdict[uuid.UUID, list[MeetingDate]]:
    """These teams' meetings up to the end of `date`'s ISO week, by team. One statement.

    Every earlier one too: a delta's previous meeting may lie any number of
    weeks back.
    """
    return _meetings_between(session, team_ids, None, _monday_of(date) + datetime.timedelta(days=7))


def _meetings_between(
    session: Session,
    team_ids: set[uuid.UUID],
    first: datetime.date | None,
    end: datetime.date,
) -> defaultdict[uuid.UUID, list[MeetingDate]]:
    """These teams' meetings dated from `first`, or from any time, to before `end`, by team.

    Earliest first, the dates on the organization's clock. One statement.
    """

    def instant(date: datetime.date) -> datetime.datetime:
        return datetime.datetime.combine(date, datetime.time(0), tzinfo=ORGANIZATION_TZ)

    grouped: defaultdict[uuid.UUID, list[MeetingDate]] = defaultdict(list)
    rows = session.execute(
        select(Meeting.team_id, Meeting.id, Meeting.starts_at)
        .where(
            Meeting.team_id.in_(team_ids),
            Meeting.starts_at < instant(end),
            *([Meeting.starts_at >= instant(first)] if first else []),
        )
        .order_by(Meeting.starts_at)
    ).tuples()
    for team_id, meeting_id, starts_at in rows:
        grouped[team_id].append(
            MeetingDate(meeting_id, starts_at.astimezone(ORGANIZATION_TZ).date())
        )
    return grouped


def _numbers(
    session: Session, pairs: Sequence[tuple[uuid.UUID, uuid.UUID]]
) -> dict[tuple[uuid.UUID, uuid.UUID], Decimal]:
    """The numbers recorded for these (metric, meeting) pairs, where there is one. One statement."""
    if not pairs:
        return {}
    rows = session.execute(
        select(MetricValue.metric_id, MetricValue.meeting_id, MetricValue.value).where(
            tuple_(MetricValue.metric_id, MetricValue.meeting_id).in_(pairs),
            MetricValue.value.is_not(None),
        )
    ).tuples()
    return {
        (metric_id, meeting_id): value for metric_id, meeting_id, value in rows if value is not None
    }


def _rag_statuses(
    session: Session, pairs: Sequence[tuple[uuid.UUID, uuid.UUID]]
) -> dict[tuple[uuid.UUID, uuid.UUID], Colour]:
    """The RAG statuses recorded for these pairs, as `_numbers` reads numbers. One statement."""
    if not pairs:
        return {}
    rows = session.execute(
        select(MetricValue.metric_id, MetricValue.meeting_id, MetricValue.rag).where(
            tuple_(MetricValue.metric_id, MetricValue.meeting_id).in_(pairs),
            MetricValue.rag.is_not(None),
        )
    ).tuples()
    return {(metric_id, meeting_id): rag for metric_id, meeting_id, rag in rows if rag is not None}


def owing_by_meeting(session: Session, meeting_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    """How many people owe data for each of these meetings. One statement.

    The distinct employees among the owners of the active metrics of the
    meeting's team's own on its board that have no value there, and the current
    members of the team who have not answered its pulse check. A metric
    without an owner adds no one; an owner counts whether or not they are
    still a member; a former member is not chased for the pulse check. The
    board and the dashboard both report this figure, so they cannot disagree.
    """
    owners = (
        select(Meeting.id.label("meeting_id"), Placement.owner_employee_id.label("employee_id"))
        .join(Placement, Placement.team_id == Meeting.team_id)
        .join(Metric, Metric.id == Placement.metric_id)
        .where(
            Meeting.id.in_(meeting_ids),
            Placement.owner_employee_id.is_not(None),
            active_placement(),
            # The owner of an inherited metric is a contact: they cannot
            # record it, so they never owe it.
            own_placement(),
            ~exists().where(
                MetricValue.meeting_id == Meeting.id,
                MetricValue.metric_id == Placement.metric_id,
                has_value(),
            ),
        )
    )
    unanswered = (
        select(Meeting.id.label("meeting_id"), TeamMember.employee_id.label("employee_id"))
        .join(TeamMember, TeamMember.team_id == Meeting.team_id)
        .where(
            Meeting.id.in_(meeting_ids),
            ~exists().where(
                PulseAnswer.meeting_id == Meeting.id,
                PulseAnswer.employee_id == TeamMember.employee_id,
            ),
        )
    )
    # UNION, not UNION ALL: a person with several gaps counts once.
    people = union(owners, unanswered).subquery()
    rows = session.execute(
        select(people.c.meeting_id, func.count()).group_by(people.c.meeting_id)
    ).tuples()
    counts = dict(rows.all())
    return {meeting_id: counts.get(meeting_id, 0) for meeting_id in meeting_ids}


def build_trend(session: Session, team_id: uuid.UUID, metric_id: uuid.UUID) -> MetricTrend:
    """A metric at every meeting of the board's team, earliest first, with its correction log.

    Each meeting is judged against the version in force on the date of the
    meeting its value belongs to, so a threshold change shows as a step. A
    week the team did not meet has no meeting and so no entry. An inherited
    metric is read at its owning team's latest meeting in each meeting's
    week, as the board reads it.
    """
    placement = get_board_metric(session, team_id, metric_id)
    metric = placement.metric
    load_derivations(session, [metric])
    meetings = team_meeting_dates(session, team_id)
    versions = versions_by_metric(session, [metric_id])[metric_id]
    owning = _owning_meetings(session, [placement], meetings)
    read_at = {meeting.id: _read_at(placement, meeting, owning) for meeting in meetings}
    values = _values(session, [metric_id], [at.id for at in read_at.values() if at is not None])
    fallbacks = _fallbacks(
        session,
        [(metric_id, at.id) for at in read_at.values() if at and (metric_id, at.id) in values]
        if metric.aggregate_scope is not None
        else [],
    )
    corrections = session.scalars(
        select(MetricValueCorrection)
        .where(MetricValueCorrection.metric_id == metric_id)
        .order_by(MetricValueCorrection.corrected_at.desc())
    )
    points = []
    for meeting in meetings:
        at = read_at[meeting.id]
        entry = values.get((metric_id, at.id)) if at else None
        threshold = threshold_in_force(versions, (at or meeting).date)
        points.append(
            TrendPoint(
                meeting_id=meeting.id,
                date=meeting.date,
                value=entry.value if entry else None,
                rag=entry.rag if entry else None,
                status=_status(metric, entry, threshold),
                set_by_hand=bool(entry and entry.manual_status),
                manual_status=entry.manual_status if entry else None,
                comment=entry.comment if entry else None,
                threshold=read_threshold(threshold, metric.direction) if threshold else None,
                read_at=_read_at_read(placement, at),
                fallback=fallbacks[metric_id, at.id] if at else [],
            )
        )
    return MetricTrend(
        metric=MetricDefinitionRead.model_validate(placement),
        points=points,
        corrections=[CorrectionRead.model_validate(c) for c in corrections],
    )


def _upsert(
    session: Session,
    metric_id: uuid.UUID,
    meeting_id: uuid.UUID,
    payload: MetricValueWrite,
    actor_email: str,
) -> None:
    """Insert or replace in one statement, so two first writes cannot collide."""
    fields = {
        "value": payload.value,
        "manual_status": payload.manual_status,
        "rag": payload.rag,
        "comment": payload.comment,
        "recorded_by_email": actor_email,
    }
    statement = insert(MetricValue).values(metric_id=metric_id, meeting_id=meeting_id, **fields)
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[MetricValue.metric_id, MetricValue.meeting_id],
            set_={**fields, "recorded_at": statement.excluded.recorded_at},
        )
    )


def _dates(session: Session, team_id: uuid.UUID) -> list[datetime.date]:
    return [meeting.date for meeting in team_meeting_dates(session, team_id)]


def team_meeting_dates(session: Session, team_id: uuid.UUID) -> list[MeetingDate]:
    """The team's meetings as identifiers and local dates, earliest first."""
    rows = session.execute(
        select(Meeting.id, Meeting.starts_at)
        .where(Meeting.team_id == team_id)
        .order_by(Meeting.starts_at)
    )
    return [
        MeetingDate(meeting_id, starts_at.astimezone(ORGANIZATION_TZ).date())
        for meeting_id, starts_at in rows
    ]


def _values(
    session: Session, metric_ids: Sequence[uuid.UUID], meeting_ids: Sequence[uuid.UUID]
) -> dict[tuple[uuid.UUID, uuid.UUID], MetricValue]:
    if not metric_ids or not meeting_ids:
        return {}
    rows = session.scalars(
        select(MetricValue).where(
            MetricValue.metric_id.in_(metric_ids), MetricValue.meeting_id.in_(meeting_ids)
        )
    )
    return {(row.metric_id, row.meeting_id): row for row in rows}


def _status(metric: Metric, entry: MetricValue | None, threshold: MetricThreshold | None) -> Status:
    """Judged against the boundaries the version amounts to, never its raw columns."""
    return status_of(
        metric.direction,
        entry.value if entry else None,
        entry.manual_status if entry else None,
        # A RAG metric has no direction, and no threshold to resolve by it.
        bounds_of(metric.direction, threshold) if threshold and metric.direction else None,
        entry.rag if entry else None,
    )


def _sparkline_point(
    metric: Metric,
    meeting: MeetingDate,
    at: MeetingDate | None,
    values: dict[tuple[uuid.UUID, uuid.UUID], MetricValue],
    versions: list[MetricThreshold],
) -> SparklinePoint:
    """A point at one of the board's meetings, read at `at` and judged on its date."""
    entry = values.get((metric.id, at.id)) if at else None
    return SparklinePoint(
        meeting_id=meeting.id,
        date=meeting.date,
        value=entry.value if entry else None,
        rag=entry.rag if entry else None,
        status=_status(metric, entry, threshold_in_force(versions, (at or meeting).date)),
    )


def _change(number: Decimal | None, earlier: Decimal | None) -> Decimal | None:
    """The difference since an earlier number, or None when either is missing."""
    return number - earlier if number is not None and earlier is not None else None


def _improvement(direction: Direction | None, change: Decimal | None) -> bool | None:
    """Whether a change is for the better: None for a band, or when nothing moved."""
    if change is None or change == 0 or direction is Direction.WITHIN_BAND:
        return None
    return change > 0 if direction is Direction.HIGHER_IS_BETTER else change < 0


def _rag_improvement(rag: Colour | None, earlier: Colour | None) -> bool | None:
    """Whether a RAG value is better than an earlier one: None when equal or either is missing."""
    if rag is None or earlier is None or rag == earlier:
        return None
    return _RAG_ORDER.index(rag) > _RAG_ORDER.index(earlier)


def _owner(placement: Placement) -> OwnerRead | None:
    return OwnerRead.model_validate(placement.owner) if placement.owner else None


def _project(metric: Metric) -> MetricProjectRead | None:
    """The project a metric belongs to, to label it among the board's metrics."""
    return MetricProjectRead.model_validate(metric.project) if metric.project else None


def _product(metric: Metric) -> MetricProductRead | None:
    """The product a metric belongs to, to label it among the board's metrics."""
    return MetricProductRead.model_validate(metric.product) if metric.product else None


def named_metric(metric: Metric) -> NamedMetricRead:
    """A metric named in a derivation, labelled with its project or product."""
    return NamedMetricRead.model_validate(metric)
