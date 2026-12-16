"""One test per scenario of "A RAG metric's definition" in specs/rag-metrics/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    RAG_STATUS,
    add_linked_metric,
    add_rag_metric,
    linked_type,
    rag_status_type,
)
from tests.integration.metrics_api import metrics_of
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register


def test_a_rag_metric_is_added_to_a_project(client: TestClient) -> None:
    """Scenario: A RAG metric is added to a project."""
    team = register(client)
    project = add_project(client, team["id"], code="PRJ-042")

    metric = add_rag_metric(client, team["id"], "Health", project_id=project["id"])

    keys = ("name", "value_domain", "unit", "decimals", "direction", "threshold", "hidden")
    assert {key: metric[key] for key in keys} == {
        "name": "Health",
        "value_domain": "rag",
        "unit": "",
        "decimals": 0,
        "direction": None,
        "threshold": None,
        "hidden": True,
    }
    assert (metric["project"]["id"], metric["project"]["code"]) == (project["id"], "PRJ-042")
    assert metrics_of(client, team["id"]) == [metric]


def test_a_rag_metric_takes_its_types_name(client: TestClient) -> None:
    """Scenario: A RAG metric takes its type's name."""
    team = register(client)
    standard = rag_status_type(client)

    metric = add_linked_metric(client, team["id"], standard["id"])

    assert (metric["name"], metric["value_domain"]) == (RAG_STATUS, "rag")
    assert metric["metric_type"] == linked_type(standard["id"], RAG_STATUS)


@pytest.mark.parametrize("direction", [{}, {"direction": "higher_is_better"}])
def test_a_rag_metric_without_a_type_is_refused(
    client: TestClient, direction: dict[str, str]
) -> None:
    """Scenario: A RAG metric without a type is refused."""
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"name": "Health", "value_domain": "rag", **direction}
    )

    assert response.status_code == 409
    assert error_of(response) == ("metric_type_id", "metric.rag_type_required")
    assert metrics_of(client, team["id"]) == []
