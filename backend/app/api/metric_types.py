"""Metric type catalogue endpoints. Validate input, delegate, and return."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser, CurrentUserDependency, require
from app.core.db import get_session
from app.schemas import (
    MetricTypeChange,
    MetricTypeCreate,
    MetricTypeRead,
    ThresholdCreate,
    ThresholdRead,
)
from app.services import today
from app.services.authz import may_define_metric_types
from app.services.metric_types import (
    MetricTypeEntry,
    add_metric_type,
    change_metric_type,
    delete_metric_type,
    get_metric_type,
    list_metric_types,
    list_type_thresholds,
    metric_type_entry,
    record_type_threshold,
)
from app.services.metrics import read_threshold

router = APIRouter(prefix="/metric-types", tags=["metric-types"])

SessionDependency = Annotated[Session, Depends(get_session)]


def _require_definer(current_user: CurrentUser) -> None:
    """An administrator: a standard many boards follow is the organization's."""
    require(may_define_metric_types(is_admin=current_user.is_admin))


def _read(entry: MetricTypeEntry) -> MetricTypeRead:
    metric_type = entry.metric_type
    return MetricTypeRead(
        id=metric_type.id,
        name=metric_type.name,
        unit=metric_type.unit,
        decimals=metric_type.decimals,
        value_domain=metric_type.value_domain,
        direction=metric_type.direction,
        green_meaning=metric_type.green_meaning,
        amber_meaning=metric_type.amber_meaning,
        red_meaning=metric_type.red_meaning,
        retired=metric_type.retired,
        threshold=(
            read_threshold(entry.threshold, metric_type.direction) if entry.threshold else None
        ),
        linked_metrics=entry.linked_metrics,
    )


@router.get("", response_model=list[MetricTypeRead])
def get_metric_types(session: SessionDependency, _: CurrentUserDependency) -> list[MetricTypeRead]:
    """Return the catalogue by name, retired types included, each with its threshold today."""
    return [_read(entry) for entry in list_metric_types(session, today())]


@router.post("", response_model=MetricTypeRead, status_code=status.HTTP_201_CREATED)
def create_metric_type(
    payload: MetricTypeCreate, session: SessionDependency, current_user: CurrentUserDependency
) -> MetricTypeRead:
    """Add a metric type to the catalogue."""
    _require_definer(current_user)
    metric_type = add_metric_type(session, payload, current_user.email)
    return _read(MetricTypeEntry(metric_type, None, 0))


@router.get("/{metric_type_id}", response_model=MetricTypeRead)
def get_one_metric_type(
    metric_type_id: uuid.UUID, session: SessionDependency, _: CurrentUserDependency
) -> MetricTypeRead:
    """Return one metric type as the catalogue lists it."""
    return _read(metric_type_entry(session, get_metric_type(session, metric_type_id), today()))


@router.patch("/{metric_type_id}", response_model=MetricTypeRead)
def update_metric_type(
    metric_type_id: uuid.UUID,
    payload: MetricTypeChange,
    session: SessionDependency,
    current_user: CurrentUserDependency,
) -> MetricTypeRead:
    """Change a metric type, retire it or bring it back. A key left out is left alone."""
    _require_definer(current_user)
    metric_type = change_metric_type(session, metric_type_id, payload, current_user.email)
    return _read(metric_type_entry(session, metric_type, today()))


@router.delete("/{metric_type_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_metric_type(
    metric_type_id: uuid.UUID, session: SessionDependency, current_user: CurrentUserDependency
) -> Response:
    """Delete a metric type no metric is linked to."""
    _require_definer(current_user)
    delete_metric_type(session, metric_type_id, current_user.email)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{metric_type_id}/thresholds", response_model=list[ThresholdRead])
def get_type_thresholds(
    metric_type_id: uuid.UUID, session: SessionDependency, _: CurrentUserDependency
) -> list[ThresholdRead]:
    """Return every threshold version of the metric type, the most recent first."""
    return list_type_thresholds(session, metric_type_id)


@router.post(
    "/{metric_type_id}/thresholds",
    response_model=ThresholdRead,
    status_code=status.HTTP_201_CREATED,
)
def create_type_threshold(
    metric_type_id: uuid.UUID,
    payload: ThresholdCreate,
    session: SessionDependency,
    current_user: CurrentUserDependency,
) -> ThresholdRead:
    """Add a threshold version to the metric type, effective from a date that may be past."""
    _require_definer(current_user)
    return record_type_threshold(session, metric_type_id, payload, current_user.email)
