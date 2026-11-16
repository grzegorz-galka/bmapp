"""One test per scenario of "Define a metric type" in specs/metric-types/spec.md."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import add_type, catalogue
from tests.integration.metrics_api import add_metric
from tests.integration.teams_api import register


def test_a_metric_type_is_added(client: TestClient) -> None:
    """Scenario: A metric type is added."""
    metric_type = add_type(
        client, "Service availability", unit="%", decimals=2, direction="higher_is_better"
    )

    uuid.UUID(metric_type["id"])
    assert {k: v for k, v in metric_type.items() if k != "id"} == {
        "name": "Service availability",
        "unit": "%",
        "decimals": 2,
        "direction": "higher_is_better",
        "retired": False,
        "threshold": None,
        "linked_metrics": 0,
    }
    # It is also listed in the company-wide catalogue.
    assert catalogue(client) == [metric_type]


def test_a_metric_type_name_is_taken(client: TestClient) -> None:
    """Scenario: A metric type name is taken."""
    add_type(client, "Service availability")

    response = client.post(
        "/metric-types", json={"name": "SERVICE Availability", "direction": "higher_is_better"}
    )

    assert response.status_code == 409
    assert error_of(response) == ("name", "metric_type_name.duplicate")
    assert [t["name"] for t in catalogue(client)] == ["Service availability"]


@pytest.mark.parametrize(
    ("fields", "field", "code"),
    [
        ({"name": "   "}, "name", "metric_name.blank"),
        ({"unit": "x" * 21}, "unit", "metric_unit.too_long"),
        ({"decimals": 7}, "decimals", "metric_decimals.out_of_range"),
        ({"direction": "sideways"}, "direction", "request.invalid_field"),
    ],
)
def test_invalid_properties_are_refused_as_for_a_boards_metric(
    client: TestClient, fields: dict[str, object], field: str, code: str
) -> None:
    """Scenario: Invalid properties are refused as for a board's metric."""
    body = {"name": "Service availability", "direction": "higher_is_better", **fields}

    response = client.post("/metric-types", json=body)

    assert response.status_code == 422
    assert error_of(response) == (field, code)
    assert catalogue(client) == []


def test_a_boards_metric_and_a_metric_type_share_a_name(client: TestClient) -> None:
    """Scenario: A board's metric and a metric type share a name."""
    team = register(client)
    add_metric(client, team["id"], "Availability")

    metric_type = add_type(client, "availability")

    assert [t["id"] for t in catalogue(client)] == [metric_type["id"]]


def test_a_renamed_type_cannot_take_another_types_name(client: TestClient) -> None:
    """Not a scenario: a rename is held to the same uniqueness as an addition."""
    add_type(client, "Availability")
    other = add_type(client, "Uptime")

    response = client.patch(f"/metric-types/{other['id']}", json={"name": "AVAILABILITY"})

    assert response.status_code == 409
    assert error_of(response) == ("name", "metric_type_name.duplicate")
    assert [t["name"] for t in catalogue(client)] == ["Availability", "Uptime"]


def test_a_boards_metric_is_not_a_metric_type(client: TestClient) -> None:
    """Not a scenario: the catalogue's routes refuse a board's metric as absent."""
    team = register(client)
    own = add_metric(client, team["id"], "Availability")
    url = f"/metric-types/{own['id']}"

    responses = [
        client.get(url),
        client.patch(url, json={"name": "Uptime"}),
        client.delete(url),
        client.get(f"{url}/thresholds"),
        client.post(
            f"{url}/thresholds",
            json={
                "effective_from": "2026-01-01",
                "reason": "x",
                "target_value": "1",
                "green_pct": "1",
                "amber_pct": "2",
            },
        ),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (404, (None, "metric_type.not_found"))
    ] * 5
    assert catalogue(client) == []
