"""Business logic for the company-wide catalogue of metric types.

A metric type is a standard definition with its threshold history. A board's
own metric linked to it takes its unit, decimals and direction - kept equal
by the database - and is judged by its versions. No HTTP, and no session
lifecycle beyond the commit each write ends with.
"""

import datetime
import logging
import uuid
from dataclasses import dataclass

from sqlalchemy import exists, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    DuplicateMetricTypeNameError,
    MetricDirectionImmutableError,
    MetricDomainImmutableError,
    MetricTypeInUseError,
    MetricTypeMeaningNotRagError,
    MetricTypeNotFoundError,
    MetricTypeRagDefinitionError,
    ThresholdRagTypeError,
)
from app.core.metric_enums import ValueDomain
from app.models import Metric, MetricThreshold, MetricType
from app.schemas.metric import (
    MetricTypeChange,
    MetricTypeCreate,
    ThresholdCreate,
    ThresholdRead,
)
from app.services.metric_status import threshold_in_force
from app.services.metrics import new_threshold_version, read_threshold, type_threshold_history

logger = logging.getLogger(__name__)

METRIC_TYPE_NAME_UNIQUE_INDEX = "uq_metric_types_name_lower"


@dataclass(frozen=True, slots=True)
class MetricTypeEntry:
    """A metric type, its threshold in force on the day asked about, and its reach."""

    metric_type: MetricType
    threshold: MetricThreshold | None
    #: How many metrics are linked to it, retired ones included.
    linked_metrics: int


def add_metric_type(session: Session, payload: MetricTypeCreate, actor_email: str) -> MetricType:
    """Add a type to the catalogue, with no threshold, not retired and linked to nothing."""
    _refuse_the_other_domains_fields(
        payload.value_domain, payload.model_dump(exclude_unset=True), changing=False
    )
    metric_type = MetricType(
        name=payload.name,
        unit=payload.unit,
        decimals=payload.decimals,
        value_domain=payload.value_domain,
        direction=payload.direction,
        green_meaning=payload.green_meaning,
        amber_meaning=payload.amber_meaning,
        red_meaning=payload.red_meaning,
        retired=False,
    )
    session.add(metric_type)
    _commit(session, payload.name)
    logger.info("Metric type %s added by %s", metric_type.id, actor_email)
    return metric_type


def list_metric_types(session: Session, today: datetime.date) -> list[MetricTypeEntry]:
    """Every metric type, retired ones included, by name ignoring case.

    Two statements however many there are: the types with their linked
    metric counts, then every version of every one of them.
    """
    rows = session.execute(
        select(MetricType, func.count(Metric.id))
        .outerjoin(Metric, Metric.metric_type_id == MetricType.id)
        .group_by(MetricType.id)
        .order_by(func.lower(MetricType.name))
    ).all()
    versions = _versions_by_type(session, [metric_type.id for metric_type, _ in rows])
    return [
        MetricTypeEntry(metric_type, threshold_in_force(versions.get(metric_type.id, []), today), n)
        for metric_type, n in rows
    ]


def metric_type_entry(
    session: Session, metric_type: MetricType, today: datetime.date
) -> MetricTypeEntry:
    """One metric type as the catalogue lists it."""
    versions = _versions_by_type(session, [metric_type.id]).get(metric_type.id, [])
    linked = session.scalar(
        select(func.count()).select_from(Metric).where(Metric.metric_type_id == metric_type.id)
    )
    return MetricTypeEntry(metric_type, threshold_in_force(versions, today), linked or 0)


def get_metric_type(session: Session, metric_type_id: uuid.UUID) -> MetricType:
    """A metric type, or `MetricTypeNotFoundError`."""
    metric_type = session.get(MetricType, metric_type_id)
    if metric_type is None:
        raise MetricTypeNotFoundError(metric_type_id)
    return metric_type


def change_metric_type(
    session: Session, metric_type_id: uuid.UUID, payload: MetricTypeChange, actor_email: str
) -> MetricType:
    """Change a type's name, unit, decimals or colours' meanings, retire it or bring it back.

    Only the keys the request carried change. A new unit or decimals reaches
    every linked metric through `fk_metrics_type_definition`, in the same
    statement; a new name renames no linked metric, whose name is its own.
    """
    metric_type = get_metric_type(session, metric_type_id)
    changes = payload.model_dump(exclude_unset=True)
    if changes.pop("value_domain", metric_type.value_domain) != metric_type.value_domain:
        raise MetricDomainImmutableError()
    _refuse_the_other_domains_fields(metric_type.value_domain, changes, changing=True)
    direction = changes.pop("direction", metric_type.direction)
    if direction != metric_type.direction:
        raise MetricDirectionImmutableError()
    retired_before = metric_type.retired
    for key, value in changes.items():
        setattr(metric_type, key, value)
    _commit(session, metric_type.name)
    session.refresh(metric_type)
    logger.info("Metric type %s changed by %s", metric_type_id, actor_email)
    if metric_type.retired != retired_before:
        event = "retired" if metric_type.retired else "brought back"
        logger.info("Metric type %s %s by %s", metric_type_id, event, actor_email)
    return metric_type


_NUMBER_KEYS = ("unit", "decimals", "direction")
_MEANING_KEYS = ("green_meaning", "amber_meaning", "red_meaning")


def _refuse_the_other_domains_fields(
    domain: ValueDomain, given: dict[str, object], *, changing: bool
) -> None:
    """A RAG type takes no unit, decimals or direction, and a number type no meanings.

    Clearing a meaning a number type never had is no change, so it is let
    through, as repeating a RAG type's empty unit is when it is changed.
    """
    if domain is ValueDomain.RAG:
        for key in _NUMBER_KEYS:
            if key in given and not (changing and given[key] in ("", 0)):
                raise MetricTypeRagDefinitionError(key)
        return
    for key in _MEANING_KEYS:
        if given.get(key) is not None:
            raise MetricTypeMeaningNotRagError(key)


def delete_metric_type(session: Session, metric_type_id: uuid.UUID, actor_email: str) -> None:
    """Delete a type, with its versions, while no metric uses it, retired metrics included.

    A metric uses it when linked to it, or as an aggregate over it.
    """
    metric_type = get_metric_type(session, metric_type_id)
    uses_it = exists().where(
        or_(
            Metric.metric_type_id == metric_type_id,
            Metric.aggregate_metric_type_id == metric_type_id,
        )
    )
    if session.scalar(select(uses_it)):
        raise MetricTypeInUseError(metric_type_id)
    session.delete(metric_type)
    session.commit()
    logger.info("Metric type %s deleted by %s", metric_type_id, actor_email)


def record_type_threshold(
    session: Session, metric_type_id: uuid.UUID, payload: ThresholdCreate, actor_email: str
) -> ThresholdRead:
    """Add a threshold version to a type; it judges every metric linked to it."""
    metric_type = get_metric_type(session, metric_type_id)
    if metric_type.direction is None:
        raise ThresholdRagTypeError()
    version = new_threshold_version(metric_type.direction, payload, actor_email)
    version.metric_type_id = metric_type.id
    session.add(version)
    session.commit()
    session.refresh(version)
    logger.info(
        "Threshold %s of metric type %s recorded by %s", version.id, metric_type_id, actor_email
    )
    return read_threshold(version, metric_type.direction)


def list_type_thresholds(session: Session, metric_type_id: uuid.UUID) -> list[ThresholdRead]:
    """Every threshold version of a type, the most recent first."""
    metric_type = get_metric_type(session, metric_type_id)
    return type_threshold_history(session, metric_type.id, metric_type.direction)


def _versions_by_type(
    session: Session, metric_type_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[MetricThreshold]]:
    grouped: dict[uuid.UUID, list[MetricThreshold]] = {}
    if metric_type_ids:
        for version in session.scalars(
            select(MetricThreshold).where(MetricThreshold.metric_type_id.in_(metric_type_ids))
        ):
            assert version.metric_type_id is not None  # selected by it
            grouped.setdefault(version.metric_type_id, []).append(version)
    return grouped


def _commit(session: Session, name: str) -> None:
    """Commit, turning a clash on the type name index into its error."""
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        if METRIC_TYPE_NAME_UNIQUE_INDEX in str(error.orig):
            raise DuplicateMetricTypeNameError(name) from error
        raise
