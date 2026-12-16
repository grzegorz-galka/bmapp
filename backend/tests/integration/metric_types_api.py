"""Calls the metric type tests share, made through the HTTP API."""

from typing import Any

from fastapi.testclient import TestClient

from tests.integration.metrics_api import record

#: The metric type the migrations put in every catalogue.
RAG_STATUS = "RAG Status"


def add_type(client: TestClient, name: str = "Service availability", **fields: Any) -> Any:
    """Add a metric type and return it, failing the test if that is refused.

    `client` must be an administrator's.
    """
    body = {"name": name, "unit": "%", "decimals": 2, "direction": "higher_is_better", **fields}
    response = client.post("/metric-types", json=body)
    assert response.status_code == 201, response.json()
    return response.json()


def catalogue(client: TestClient) -> Any:
    response = client.get("/metric-types")
    assert response.status_code == 200, response.json()
    return response.json()


def rag_status_type(client: TestClient) -> Any:
    """The standard RAG type, as the catalogue lists it."""
    [metric_type] = [t for t in catalogue(client) if t["name"] == RAG_STATUS]
    return metric_type


def add_rag_type(client: TestClient, name: str = "Delivery confidence", **meanings: Any) -> Any:
    """Add a RAG type and return it, failing the test if that is refused."""
    response = client.post("/metric-types", json={"name": name, "value_domain": "rag", **meanings})
    assert response.status_code == 201, response.json()
    return response.json()


def add_rag_metric(client: TestClient, team_id: str, name: str = "Health", **fields: Any) -> Any:
    """Create a board's metric linked to the standard RAG type and return it."""
    return add_linked_metric(client, team_id, rag_status_type(client)["id"], name=name, **fields)


def record_rag(
    client: TestClient,
    team_id: str,
    meeting_id: str,
    metric_id: str,
    rag: str,
    comment: str = "Why",
) -> Any:
    """Record a RAG value, with a comment as Red and Amber need, and return it."""
    return record(client, team_id, meeting_id, metric_id, rag=rag, comment=comment)


def linked_type(metric_type_id: str, name: str, **meanings: str) -> dict[str, Any]:
    """A type as a metric linked to it names it; a colour without a meaning given has none."""
    none = {"green_meaning": None, "amber_meaning": None, "red_meaning": None}
    return {"id": metric_type_id, "name": name, **none, **meanings}


def type_thresholds_of(client: TestClient, metric_type_id: str) -> Any:
    response = client.get(f"/metric-types/{metric_type_id}/thresholds")
    assert response.status_code == 200, response.json()
    return response.json()


def add_type_threshold(
    client: TestClient,
    metric_type_id: str,
    effective_from: str = "2026-01-01",
    reason: str = "Plan",
    **bounds: Any,
) -> Any:
    """Add a threshold version to a metric type, failing the test if that is refused.

    Without a `target_value` the version is a range: the target value 0 and
    the boundaries given.
    """
    body = {"effective_from": effective_from, "reason": reason, "target_value": "0", **bounds}
    response = client.post(f"/metric-types/{metric_type_id}/thresholds", json=body)
    assert response.status_code == 201, response.json()
    return response.json()


def change_type(client: TestClient, metric_type_id: str, **fields: Any) -> Any:
    """Change a metric type and return it, failing the test if that is refused."""
    response = client.patch(f"/metric-types/{metric_type_id}", json=fields)
    assert response.status_code == 200, response.json()
    return response.json()


def add_linked_metric(client: TestClient, team_id: str, metric_type_id: str, **fields: Any) -> Any:
    """Create a board's metric linked to a type and return it, failing the test if refused."""
    response = client.post(
        f"/teams/{team_id}/metrics", json={"metric_type_id": metric_type_id, **fields}
    )
    assert response.status_code == 201, response.json()
    return response.json()


def detach(client: TestClient, team_id: str, metric_id: str) -> Any:
    """Detach a metric from its type; returns the raw response, as some tests expect a refusal."""
    return client.delete(f"/teams/{team_id}/metrics/{metric_id}/type")
