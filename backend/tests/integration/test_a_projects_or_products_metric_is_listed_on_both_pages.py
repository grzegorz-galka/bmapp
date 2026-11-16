"""One test per scenario of "A project's or product's metric is listed on both pages".

In specs/projects-and-products/spec.md (change guided-metric-creation). Both
pages read the board's metrics from `GET /teams/:id/metrics`: the settings
page lists them all, the project's page those of its project. So whichever
page created a metric, and whichever changed it, both read the same record.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.metrics_api import add_metric, metrics_of
from tests.integration.project_metrics_api import add_metric_of, change_metric
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register

pytestmark = pytest.mark.integration


def _of_project(metrics: list[Any], project_id: str) -> list[Any]:
    """What the project's page lists: the board's metrics of that project."""
    return [m for m in metrics if m["project"] and m["project"]["id"] == project_id]


def test_created_on_the_project_page_seen_on_the_settings_page(client: TestClient) -> None:
    """Scenario: Created on the project page, seen on the settings page."""
    team = register(client)
    project = add_project(client, team["id"], code="PRJ-042")
    add_metric(client, team["id"], "Lead time")

    # The project's page sends no `hidden`: the metric arrives hidden.
    created = add_metric_of(client, team["id"], "Scope change", project_id=project["id"])

    listed = {m["id"]: m for m in metrics_of(client, team["id"])}
    assert created["id"] in listed
    seen = listed[created["id"]]
    assert (seen["name"], seen["project"]["code"], seen["hidden"]) == (
        "Scope change",
        "PRJ-042",
        True,
    )
    # No derivation: the settings page draws it with the project icon.
    assert (seen["derivation"], seen["product"]) == (None, None)


def test_hidden_on_the_settings_page_seen_on_the_project_page(client: TestClient) -> None:
    """Scenario: Hidden on the settings page, seen on the project page."""
    team = register(client)
    project = add_project(client, team["id"], code="PRJ-042")
    budget = add_metric_of(
        client, team["id"], "Budget consumed", project_id=project["id"], hidden=False
    )

    change_metric(client, team["id"], budget["id"], hidden=True)

    on_project_page = _of_project(metrics_of(client, team["id"]), project["id"])
    assert [(m["name"], m["hidden"]) for m in on_project_page] == [("Budget consumed", True)]
