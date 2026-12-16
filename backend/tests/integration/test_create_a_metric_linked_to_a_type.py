"""One test per scenario of "Create a metric linked to a type" in specs/metric-types/spec.md."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    linked_type,
)
from tests.integration.metrics_api import MONDAY, add_metric, metrics_of
from tests.integration.teams_api import register


def test_a_metric_is_created_from_a_type(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A metric is created from a type."""
    monkeypatch.setattr("app.api.metrics.today", lambda: MONDAY)
    metric_type = add_type(
        client, "Service availability", unit="%", decimals=2, direction="higher_is_better"
    )
    version = add_type_threshold(client, metric_type["id"], green="99", amber="98")
    team = register(client)

    metric = add_linked_metric(client, team["id"], metric_type["id"])

    assert {k: metric[k] for k in ("name", "unit", "decimals", "direction", "metric_type")} == {
        "name": "Service availability",
        "unit": "%",
        "decimals": 2,
        "direction": "higher_is_better",
        "metric_type": linked_type(metric_type["id"], "Service availability"),
    }
    assert metric["threshold"] == version
    assert metrics_of(client, team["id"]) == [metric]


def test_a_linked_metric_under_its_own_name(client: TestClient) -> None:
    """Scenario: A linked metric under its own name."""
    metric_type = add_type(client, "Service availability")
    team = register(client)

    metric = add_linked_metric(client, team["id"], metric_type["id"], name=" Availability (prod) ")

    assert metric["name"] == "Availability (prod)"
    assert metric["metric_type"] == linked_type(metric_type["id"], "Service availability")


def test_two_metrics_of_one_board_follow_the_same_type(client: TestClient) -> None:
    """Scenario: Two metrics of one board follow the same type."""
    metric_type = add_type(client, "Open bugs", unit="", decimals=0, direction="lower_is_better")
    team = register(client)
    first = add_linked_metric(client, team["id"], metric_type["id"])

    second = add_linked_metric(client, team["id"], metric_type["id"], name="Open bugs (mobile)")

    assert [(m["id"], m["metric_type"]["id"]) for m in metrics_of(client, team["id"])] == [
        (first["id"], metric_type["id"]),
        (second["id"], metric_type["id"]),
    ]


def test_the_name_the_type_gives_is_taken_on_the_board(client: TestClient) -> None:
    """Scenario: The name the type gives is taken on the board."""
    metric_type = add_type(client, "Availability")
    team = register(client)
    add_metric(client, team["id"], "availability")

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"metric_type_id": metric_type["id"]}
    )

    assert response.status_code == 409
    assert error_of(response) == ("name", "metric_name.duplicate")
    assert [m["name"] for m in metrics_of(client, team["id"])] == ["availability"]


@pytest.mark.parametrize(
    ("field", "value"),
    [("unit", "%"), ("unit", ""), ("decimals", 0), ("direction", "higher_is_better")],
)
def test_definition_given_beside_a_type(client: TestClient, field: str, value: object) -> None:
    """Scenario: Definition given beside a type.

    Even a value equal to the type's, or to the default: the type gives it.
    """
    metric_type = add_type(client, "Availability", unit="%", decimals=0)
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"metric_type_id": metric_type["id"], field: value},
    )

    assert response.status_code == 409
    assert error_of(response) == (field, "metric.type_linked")
    assert metrics_of(client, team["id"]) == []


def test_an_unknown_type(client: TestClient) -> None:
    """Scenario: An unknown type."""
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"metric_type_id": str(uuid.uuid4())}
    )

    assert response.status_code == 404
    assert error_of(response) == ("metric_type_id", "metric_type.not_found")
    assert metrics_of(client, team["id"]) == []
