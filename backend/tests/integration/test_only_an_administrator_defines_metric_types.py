"""Requirement: Only an administrator defines metric types."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.conftest import ADMIN_EMAIL
from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_type,
    catalogue,
    rag_status_type,
    type_thresholds_of,
)
from tests.integration.teams_api import register

LEADER = "lead@pse.pl"
STRANGER = "stranger@pse.pl"
THRESHOLD = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "100",
    "green_pct": "0.5",
    "amber_pct": "1",
}


def test_an_administrator_defines_a_metric_type_and_its_threshold(client: TestClient) -> None:
    """Scenario: An administrator defines a metric type and its threshold."""
    metric_type = add_type(client, "Service availability")

    response = client.post(f"/metric-types/{metric_type['id']}/thresholds", json=THRESHOLD)

    assert response.status_code == 201
    assert [t["id"] for t in catalogue(client)] == [
        rag_status_type(client)["id"],
        metric_type["id"],
    ]
    assert [v["recorded_by_email"] for v in type_thresholds_of(client, metric_type["id"])] == [
        ADMIN_EMAIL
    ]


def test_a_leader_cannot_define_a_metric_type(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A leader cannot define a metric type."""
    register(client, "Platform", LEADER)
    metric_type = add_type(client, "Service availability")
    before = catalogue(client)
    leader = client_as(LEADER)
    url = f"/metric-types/{metric_type['id']}"

    responses = [
        leader.post("/metric-types", json={"name": "Latency", "direction": "lower_is_better"}),
        leader.patch(url, json={"name": "Uptime"}),
        leader.patch(url, json={"retired": True}),
        leader.delete(url),
        leader.post(f"{url}/thresholds", json=THRESHOLD),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (403, (None, "auth.forbidden"))
    ] * 5
    assert catalogue(client) == before
    assert type_thresholds_of(client, metric_type["id"]) == []


def test_anyone_signed_in_reads_the_metric_types(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: Anyone signed in reads the metric types."""
    metric_type = add_type(client, "Service availability")
    client.post(f"/metric-types/{metric_type['id']}/thresholds", json=THRESHOLD)
    stranger = client_as(STRANGER)

    assert catalogue(stranger) == catalogue(client)
    assert type_thresholds_of(stranger, metric_type["id"]) == type_thresholds_of(
        client, metric_type["id"]
    )
