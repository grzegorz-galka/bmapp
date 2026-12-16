"""The create dialog's requests for a project's or product's metric, from the board.

Scenarios of "Create a project's or product's metric from the board" in
specs/projects-and-products/spec.md (change guided-metric-creation), at the
API: `POST /teams/:id/metrics` takes each combination the dialog sends with
no backend change. A derivation with a type is covered by
`test_a_derived_metric_linked_to_a_type`. Today is pinned to Monday 12
October 2026; the next meeting is on the Wednesday after.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    linked_type,
)
from tests.integration.metrics_api import board_of, freeze_today, tile
from tests.integration.project_metrics_api import add_metric_of
from tests.integration.projects_api import add_product, add_project
from tests.integration.teams_api import register

pytestmark = pytest.mark.integration


def test_a_projects_metric_is_created_shown(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A project's metric is created from the settings page, left shown."""
    freeze_today(monkeypatch)
    team = register(client)
    project = add_project(client, team["id"], code="PRJ-042")
    budget = add_type(client, "Budget consumed", unit="%", decimals=1, direction="lower_is_better")
    meeting = open_meeting(client, team["id"], "2026-10-14")

    metric = add_linked_metric(
        client, team["id"], budget["id"], project_id=project["id"], hidden=False
    )

    assert metric["hidden"] is False
    assert metric["project"]["code"] == "PRJ-042"
    assert metric["metric_type"] == linked_type(budget["id"], "Budget consumed")
    # The board gives it a tile; the frontend labels it "PRJ-042 · Budget consumed".
    entry = tile(board_of(client, team["id"], meeting["id"]), metric["id"])
    assert (entry["metric"]["name"], entry["metric"]["hidden"]) == ("Budget consumed", False)
    assert entry["metric"]["project"]["code"] == "PRJ-042"


def test_a_products_metric_with_a_type(client: TestClient) -> None:
    """A product's metric is created following a type, and with none, shown as asked."""
    team = register(client)
    product = add_product(client, team["id"], name="Customer portal")
    nps = add_type(client, "NPS", unit="", decimals=0)

    typed = add_linked_metric(client, team["id"], nps["id"], product_id=product["id"], hidden=False)
    own = add_metric_of(client, team["id"], "Churn", product_id=product["id"], hidden=False)

    assert (typed["name"], typed["metric_type"]) == ("NPS", linked_type(nps["id"], "NPS"))
    assert (own["name"], own["metric_type"]) == ("Churn", None)
    for metric in (typed, own):
        assert metric["product"]["name"] == "Customer portal"
        assert metric["hidden"] is False
