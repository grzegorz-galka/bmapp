"""Requirement: A team's leader configures its board's metrics."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    detach,
    linked_type,
)
from tests.integration.metrics_api import (
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
    post_inherited,
    thresholds_of,
)
from tests.integration.teams_api import add, appoint, member_id, register

LEADER = "lead@pse.pl"
MEMBER = "member@pse.pl"
DEPUTY = "deputy@pse.pl"
THRESHOLD = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "100",
    "green_pct": "5",
    "amber_pct": "15",
}


def test_a_leader_adds_a_metric_and_its_threshold(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A leader adds a metric and its threshold."""
    team = register(client, "Platform", LEADER)
    leader = client_as(LEADER)

    metric = add_metric(leader, team["id"])
    response = leader.post(f"/teams/{team['id']}/metrics/{metric['id']}/thresholds", json=THRESHOLD)

    assert response.status_code == 201
    assert [v["recorded_by_email"] for v in thresholds_of(client, team["id"], metric["id"])] == [
        LEADER
    ]


def test_an_ordinary_member_cannot_configure_metrics(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: An ordinary member cannot configure metrics.

    The member neither leads the team nor is its deputy.
    """
    team = register(client, "Platform", LEADER)
    add(client, team["id"], MEMBER)
    metric = add_metric(client, team["id"])
    availability = add_type(client, "Availability")
    linked = add_linked_metric(client, team["id"], availability["id"])
    member = client_as(MEMBER)
    base = f"/teams/{team['id']}/metrics"

    responses = [
        member.post(base, json={"name": "Costs", "direction": "lower_is_better"}),
        member.patch(f"{base}/{metric['id']}", json={"name": "Renamed"}),
        member.patch(f"{base}/{metric['id']}", json={"retired": True}),
        member.delete(f"{base}/{metric['id']}"),
        member.post(f"{base}/{metric['id']}/thresholds", json=THRESHOLD),
        member.post(base, json={"metric_type_id": availability["id"], "name": "Uptime"}),
        detach(member, team["id"], linked["id"]),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (403, (None, "auth.forbidden"))
    ] * 7
    assert metrics_of(client, team["id"]) == [metric, linked]
    assert thresholds_of(client, team["id"], metric["id"]) == []


def test_an_administrator_configures_any_teams_metrics(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: An administrator configures any team's metrics."""
    team = register(client, "Platform", LEADER)
    metric = add_metric(client_as(LEADER), team["id"])

    response = client.post(f"/teams/{team['id']}/metrics/{metric['id']}/thresholds", json=THRESHOLD)

    assert response.status_code == 201


def test_a_leader_creates_and_detaches_a_linked_metric(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A leader creates and detaches a linked metric."""
    team = register(client, "Platform", LEADER)
    availability = add_type(client, "Availability")
    leader = client_as(LEADER)

    linked = add_linked_metric(leader, team["id"], availability["id"])
    detached = detach(leader, team["id"], linked["id"])

    assert linked["metric_type"] == linked_type(availability["id"], "Availability")
    assert detached.status_code == 200, detached.json()
    assert detached.json()["metric_type"] is None
    assert metrics_of(client, team["id"]) == [detached.json()]


def test_a_deputy_inherits_a_metric_without_the_owning_team(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A deputy inherits a metric without the owning team.

    The deputy belongs to Zarząd alone, and CKI-P's board is left as it was.
    """
    ckip, zarzad = owning_and_inheriting(client)
    appoint(client, zarzad, member_id(add(client, zarzad, DEPUTY), DEPUTY))
    otif = add_metric(client, ckip, "OTIF-Etap")

    response = post_inherited(client_as(DEPUTY), zarzad, otif["id"])

    assert response.status_code == 201, response.json()
    assert [(m["id"], m["inherited"]) for m in metrics_of(client, zarzad)] == [(otif["id"], True)]
    assert metrics_of(client, ckip) == [otif]


def test_an_ordinary_member_cannot_inherit(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: An ordinary member cannot inherit."""
    ckip, zarzad = owning_and_inheriting(client)
    add(client, zarzad, MEMBER)
    otif = add_metric(client, ckip, "OTIF-Etap")
    lead_time = add_metric(client, ckip, "Lead time")
    inherited = inherit(client, zarzad, lead_time["id"])
    member = client_as(MEMBER)

    responses = [
        post_inherited(member, zarzad, otif["id"]),
        member.delete(f"/teams/{zarzad}/metrics/{lead_time['id']}"),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (403, (None, "auth.forbidden"))
    ] * 2
    assert metrics_of(client, zarzad) == [inherited]
