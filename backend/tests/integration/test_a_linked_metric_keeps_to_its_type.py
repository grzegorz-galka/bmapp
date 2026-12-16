"""One test per scenario of "A linked metric keeps to its type" in specs/metric-types/spec.md."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    linked_type,
    type_thresholds_of,
)
from tests.integration.metrics_api import add_group, add_metric, metrics_of, placement
from tests.integration.teams_api import add, member_id, register

LEADER = "lead@pse.pl"
MEMBER = "member@pse.pl"
THRESHOLD = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "100",
    "green_pct": "0.5",
    "amber_pct": "1",
}


def test_a_linked_metric_is_renamed_and_regrouped(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A linked metric is renamed and regrouped."""
    team = register(client, "Platform", LEADER)
    owner = member_id(add(client, team["id"], MEMBER), MEMBER)
    metric_type = add_type(client, "Availability", unit="%", decimals=2)
    ops = add_group(client, team["id"], "Ops")
    operations = add_group(client, team["id"], "Operations")
    add_metric(client, team["id"], "Incidents", group_id=operations["id"])
    metric = add_linked_metric(client, team["id"], metric_type["id"], group_id=ops["id"])

    response = client_as(LEADER).patch(
        f"/teams/{team['id']}/metrics/{metric['id']}",
        json={
            "name": "Availability (prod)",
            "group_id": operations["id"],
            "owner_employee_id": owner,
            "hidden": True,
            # Repeating the inherited definition is no change, so it is accepted.
            "unit": "%",
            "decimals": 2,
            "direction": "higher_is_better",
        },
    )

    assert response.status_code == 200, response.json()
    changed = response.json()
    assert (changed["name"], placement(changed), changed["hidden"]) == (
        "Availability (prod)",
        ("Operations", 1),
        True,
    )
    assert changed["owner"]["email"] == MEMBER
    assert changed["metric_type"] == linked_type(metric_type["id"], "Availability")


@pytest.mark.parametrize(("field", "value"), [("unit", "pct"), ("decimals", 1)])
def test_changing_a_linked_metrics_unit_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient], field: str, value: object
) -> None:
    """Scenario: Changing a linked metric's unit is refused."""
    team = register(client, "Platform", LEADER)
    metric_type = add_type(client, "Availability", unit="%", decimals=2)
    add_linked_metric(client, team["id"], metric_type["id"])
    before = metrics_of(client, team["id"])

    response = client_as(LEADER).patch(
        f"/teams/{team['id']}/metrics/{before[0]['id']}", json={"name": "Uptime", field: value}
    )

    assert response.status_code == 409
    assert error_of(response) == (field, "metric.type_linked")
    assert metrics_of(client, team["id"]) == before


@pytest.mark.parametrize("who", ["leader", "administrator"])
def test_a_threshold_through_the_board_is_refused_while_linked(
    client: TestClient, client_as: Callable[[str], TestClient], who: str
) -> None:
    """Scenario: A threshold through the board is refused while linked."""
    team = register(client, "Platform", LEADER)
    metric_type = add_type(client, "Availability")
    version = add_type_threshold(client, metric_type["id"], green="99", amber="98")
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    caller = client_as(LEADER) if who == "leader" else client

    response = caller.post(f"/teams/{team['id']}/metrics/{metric['id']}/thresholds", json=THRESHOLD)

    assert response.status_code == 409
    assert error_of(response) == (None, "metric.type_linked")
    assert type_thresholds_of(client, metric_type["id"]) == [version]
    listed = client.get(f"/teams/{team['id']}/metrics/{metric['id']}/thresholds").json()
    assert listed == [version]
