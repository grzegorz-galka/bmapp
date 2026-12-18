"""Calls the aggregate tests share, made through the HTTP API, and what they read back."""

import datetime
import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import event, update
from sqlalchemy.orm import Session

from app.models import Metric, Product, Project
from tests.integration.metric_types_api import add_linked_metric, add_type
from tests.integration.metrics_api import add_metric, metrics_of
from tests.integration.projects_api import add_product, add_project


def budget_type(client: TestClient, name: str = "Budget consumed") -> str:
    """Add a number type and return its identifier. `client` must be an administrator's."""
    return str(add_type(client, name, direction="lower_is_better")["id"])


def aggregate(
    kind: str, metric_type_id: str, scope: str = "projects", colour: str | None = None
) -> dict[str, Any]:
    """A derivation over all projects or products, as a request gives it."""
    body: dict[str, Any] = {"scope": scope, "metric_type_id": metric_type_id}
    if colour is not None:
        body["colour"] = colour
    return {"kind": kind, "aggregate": body}


def aggregate_metric(
    client: TestClient,
    team_id: str,
    kind: str,
    metric_type_id: str,
    scope: str = "projects",
    colour: str | None = None,
    name: str = "Overall",
) -> Any:
    """Add a metric that is an aggregate and return it, failing the test if that is refused."""
    derivation = aggregate(kind, metric_type_id, scope, colour)
    return add_metric(client, team_id, name, derivation=derivation)


def project_metric(
    client: TestClient, team_id: str, code: str, metric_type_id: str, name: str = "Health"
) -> tuple[str, str]:
    """Add a project with one metric linked to the type; returns (project id, metric id)."""
    project = add_project(client, team_id, code=code)["id"]
    metric = add_linked_metric(client, team_id, metric_type_id, name=name, project_id=project)
    return project, metric["id"]


def product_metric(
    client: TestClient, team_id: str, product: str, metric_type_id: str, name: str = "Health"
) -> tuple[str, str]:
    """Add a product with one metric linked to the type; returns (product id, metric id)."""
    product_id = add_product(client, team_id, name=product)["id"]
    metric = add_linked_metric(client, team_id, metric_type_id, name=name, product_id=product_id)
    return product_id, metric["id"]


def read_metric(client: TestClient, team_id: str, metric_id: str) -> Any:
    """One of the board's metrics, as the settings list it."""
    [metric] = [m for m in metrics_of(client, team_id) if m["id"] == metric_id]
    return metric


def _label(read: Any) -> str:
    """A project's code or a product's name."""
    return str(read["project"]["code"] if read["project"] else read["product"]["name"])


def found(derivation: Any) -> list[tuple[str, str]]:
    """The sources found, as (project code or product name, metric name), in order."""
    return [(_label(s["metric"]), s["metric"]["name"]) for s in derivation["sources"]]


def gaps(derivation: Any) -> list[str]:
    """The projects' codes or products' names without a metric of the type, in order."""
    return [_label(gap) for gap in derivation["aggregate"]["without_metric"]]


def added_on(
    session: Session,
    model: type[Metric] | type[Project] | type[Product],
    row_id: str,
    instant: str,
) -> None:
    """Say a row was added at an ISO 8601 instant: no request can set that."""
    when = datetime.datetime.fromisoformat(instant)
    session.execute(update(model).where(model.id == uuid.UUID(row_id)).values(created_at=when))
    session.commit()


def statements(session: Session, call: Any) -> int:
    """How many statements a call sends."""
    count = 0

    def counted(*_: Any) -> None:
        nonlocal count
        count += 1

    connection = session.connection()
    event.listen(connection, "before_cursor_execute", counted)
    try:
        call()
    finally:
        event.remove(connection, "before_cursor_execute", counted)
    return count
