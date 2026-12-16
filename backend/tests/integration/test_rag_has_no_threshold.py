"""One test per scenario of "RAG has no threshold" in specs/rag-metrics/spec.md."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import add_rag_metric, rag_status_type, type_thresholds_of
from tests.integration.metrics_api import thresholds_of
from tests.integration.teams_api import LEADER_EMAIL, register

VERSION = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "100",
    "green_pct": "5",
    "amber_pct": "10",
}


def test_a_threshold_on_a_rag_type(client: TestClient) -> None:
    """Scenario: A threshold on a RAG type."""
    standard = rag_status_type(client)

    response = client.post(f"/metric-types/{standard['id']}/thresholds", json=VERSION)

    assert response.status_code == 409
    assert error_of(response) == (None, "threshold.rag_type")
    assert type_thresholds_of(client, standard["id"]) == []


def test_a_threshold_on_a_rag_metric(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A threshold on a RAG metric."""
    team = register(client)
    metric = add_rag_metric(client, team["id"])

    response = client_as(LEADER_EMAIL).post(
        f"/teams/{team['id']}/metrics/{metric['id']}/thresholds", json=VERSION
    )

    assert response.status_code == 409
    assert error_of(response) == (None, "metric.type_linked")
    assert thresholds_of(client, team["id"], metric["id"]) == []
