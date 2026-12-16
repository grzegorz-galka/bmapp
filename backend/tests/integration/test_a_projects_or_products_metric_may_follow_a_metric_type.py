"""One test per scenario of "A project's or product's metric may follow a metric type".

In specs/projects-and-products/spec.md. Today is pinned to Monday 12
October 2026, after the type's version takes effect.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_type,
    add_type_threshold,
    linked_type,
)
from tests.integration.metrics_api import freeze_today
from tests.integration.project_metrics_api import add_metric_of
from tests.integration.projects_api import add_product, add_project
from tests.integration.teams_api import register

pytestmark = pytest.mark.integration


def _create_from_type(client: TestClient, team_id: str, type_id: str, **fields: Any) -> Any:
    """Create a metric from a type, giving no name; returns the raw response."""
    return client.post(f"/teams/{team_id}/metrics", json={"metric_type_id": type_id, **fields})


def test_a_projects_metric_is_created_from_a_type(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A project's metric is created from a type."""
    freeze_today(monkeypatch)
    team = register(client)
    project = add_project(client, team["id"], code="PRJ-042")
    budget = add_type(client, "Budget consumed", unit="%", decimals=1, direction="lower_is_better")
    add_type_threshold(client, budget["id"], green="80", amber="95")

    response = _create_from_type(client, team["id"], budget["id"], project_id=project["id"])

    assert response.status_code == 201, response.json()
    metric = response.json()
    assert {k: metric[k] for k in ("name", "unit", "direction", "hidden")} == {
        "name": "Budget consumed",
        "unit": "%",
        "direction": "lower_is_better",
        "hidden": True,
    }
    assert metric["metric_type"] == linked_type(budget["id"], "Budget consumed")
    assert metric["project"]["code"] == "PRJ-042"
    assert (metric["threshold"]["green_hi"], metric["threshold"]["amber_hi"]) == ("80", "95")


def test_two_projects_follow_one_type(client: TestClient) -> None:
    """Scenario: Two projects follow one type."""
    team = register(client)
    first = add_project(client, team["id"], code="PRJ-042")
    second = add_project(client, team["id"], code="PRJ-050")
    budget = add_type(client, "Budget consumed", direction="lower_is_better")

    created = [
        _create_from_type(client, team["id"], budget["id"], project_id=project["id"])
        for project in (first, second)
    ]

    assert [response.status_code for response in created] == [201, 201]
    assert [(m["name"], m["project"]["code"]) for m in (r.json() for r in created)] == [
        ("Budget consumed", "PRJ-042"),
        ("Budget consumed", "PRJ-050"),
    ]


def test_the_types_name_is_taken_in_the_product(client: TestClient) -> None:
    """Scenario: The type's name is taken in the product."""
    team = register(client)
    product = add_product(client, team["id"], name="Customer portal")
    add_metric_of(client, team["id"], "nps", product_id=product["id"])
    nps = add_type(client, "NPS", unit="", decimals=0)

    response = _create_from_type(client, team["id"], nps["id"], product_id=product["id"])

    assert response.status_code == 409
    assert error_of(response) == ("name", "metric_name.duplicate")
    names = [m["name"] for m in client.get(f"/teams/{team['id']}/metrics").json()]
    assert names == ["nps"]
