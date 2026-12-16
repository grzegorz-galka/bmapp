"""One test per scenario of "Change a metric type" in specs/metric-types/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    catalogue,
    change_type,
    linked_type,
    rag_status_type,
)
from tests.integration.metrics_api import freeze_today, metrics_of, record, trend_of
from tests.integration.teams_api import register


def test_a_change_of_unit_shows_on_every_linked_metric(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A change of unit shows on every linked metric."""
    freeze_today(monkeypatch)
    metric_type = add_type(client, "Availability", unit="%", decimals=2)
    boards = []
    for name in ("Alpha", "Beta"):
        team = register(client, name, f"lead.{name.lower()}@example.com")
        metric = add_linked_metric(client, team["id"], metric_type["id"])
        meeting = open_meeting(client, team["id"], "2026-10-14")
        record(client, team["id"], meeting["id"], metric["id"], value="99.5")
        boards.append((team, metric))

    changed = change_type(client, metric_type["id"], unit="pct", decimals=1)

    assert (changed["unit"], changed["decimals"], changed["linked_metrics"]) == ("pct", 1, 2)
    for team, metric in boards:
        [listed] = metrics_of(client, team["id"])
        assert (listed["id"], listed["unit"], listed["decimals"]) == (metric["id"], "pct", 1)
        assert listed["metric_type"] == linked_type(metric_type["id"], "Availability")
        points = trend_of(client, team["id"], metric["id"])["points"]
        assert [p["value"] for p in points] == ["99.5"]


def test_a_rename_leaves_linked_metrics_names_alone(client: TestClient) -> None:
    """Scenario: A rename leaves linked metrics' names alone."""
    metric_type = add_type(client, "Availability")
    team = register(client)
    metric = add_linked_metric(client, team["id"], metric_type["id"])

    renamed = change_type(client, metric_type["id"], name="Service availability")

    assert renamed["name"] == "Service availability"
    [listed] = metrics_of(client, team["id"])
    assert (listed["id"], listed["name"]) == (metric["id"], "Availability")
    assert listed["metric_type"] == linked_type(metric_type["id"], "Service availability")


def test_changing_the_direction_of_a_metric_type_is_refused(client: TestClient) -> None:
    """Scenario: Changing the direction of a metric type is refused."""
    metric_type = add_type(client, "Availability", direction="higher_is_better")

    response = client.patch(
        f"/metric-types/{metric_type['id']}",
        json={"name": "Uptime", "direction": "lower_is_better"},
    )
    repeated = client.patch(
        f"/metric-types/{metric_type['id']}", json={"direction": "higher_is_better"}
    )

    assert response.status_code == 409
    assert error_of(response) == ("direction", "metric_direction.immutable")
    # Repeating the direction it has is no change.
    assert repeated.status_code == 200
    assert catalogue(client) == [metric_type, rag_status_type(client)]
