"""One test per scenario of "List and read the metric types" in specs/metric-types/spec.md."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    RAG_STATUS,
    add_linked_metric,
    add_type,
    add_type_threshold,
    catalogue,
)
from tests.integration.metrics_api import MONDAY
from tests.integration.teams_api import register


def test_the_catalogue_is_listed(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: The catalogue is listed."""
    monkeypatch.setattr("app.api.metric_types.today", lambda: MONDAY)
    security = add_type(client, "Security findings", direction="lower_is_better")
    availability = add_type(client, "Availability")
    add_type_threshold(client, availability["id"], "2026-01-01", green="99", amber="98")
    # Not yet in force today, so not the one listed.
    add_type_threshold(client, availability["id"], "2026-11-01", green="99.5", amber="99")
    for name in ("Alpha", "Beta"):
        team = register(client, name, f"lead.{name.lower()}@example.com")
        add_linked_metric(client, team["id"], availability["id"])

    listing = catalogue(client)

    assert [(t["name"], t["linked_metrics"]) for t in listing] == [
        ("Availability", 2),
        (RAG_STATUS, 0),
        ("Security findings", 0),
    ]
    threshold = listing[0]["threshold"]
    assert (threshold["effective_from"], threshold["green_lo"], threshold["amber_lo"]) == (
        "2026-01-01",
        "99",
        "98",
    )
    assert listing[2]["threshold"] is None
    assert listing[2]["id"] == security["id"]
    # One type reads the same as it is listed.
    one = client.get(f"/metric-types/{availability['id']}")
    assert (one.status_code, one.json()) == (200, listing[0])


def test_an_unknown_type(client: TestClient) -> None:
    """Scenario: An unknown type."""
    response = client.get(f"/metric-types/{uuid.uuid4()}")

    assert response.status_code == 404
    assert error_of(response) == (None, "metric_type.not_found")
