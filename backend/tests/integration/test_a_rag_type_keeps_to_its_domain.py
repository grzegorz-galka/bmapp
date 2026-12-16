"""One test per scenario of "A RAG type keeps to its domain" in specs/metric-types/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    RAG_STATUS,
    add_linked_metric,
    add_rag_type,
    catalogue,
    rag_status_type,
)
from tests.integration.teams_api import register


@pytest.mark.parametrize(
    ("field", "value"), [("unit", "%"), ("decimals", 1), ("direction", "higher_is_better")]
)
def test_a_unit_is_refused_later(client: TestClient, field: str, value: object) -> None:
    """Scenario: A unit is refused later. As decimals and a direction are."""
    before = rag_status_type(client)

    response = client.patch(f"/metric-types/{before['id']}", json={"name": "Health", field: value})

    assert response.status_code == 409
    assert error_of(response) == (field, "metric_type.rag_definition")
    assert rag_status_type(client) == before


def test_a_second_rag_type(client: TestClient) -> None:
    """Scenario: A second RAG type."""
    team = register(client)

    schedule = add_rag_type(client, "Schedule status")

    standard = rag_status_type(client)
    assert [(t["name"], t["value_domain"]) for t in catalogue(client)] == [
        (RAG_STATUS, "rag"),
        ("Schedule status", "rag"),
    ]
    linked = [add_linked_metric(client, team["id"], t["id"]) for t in (standard, schedule)]
    assert [(m["metric_type"]["id"], m["value_domain"]) for m in linked] == [
        (standard["id"], "rag"),
        (schedule["id"], "rag"),
    ]
