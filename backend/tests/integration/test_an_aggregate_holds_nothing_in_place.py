"""One test per scenario of "An aggregate holds nothing in place".

In specs/derived-metrics/spec.md.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import (
    aggregate_metric,
    budget_type,
    found,
    project_metric,
    read_metric,
)
from tests.integration.derivations_api import derived
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import rag_status_type, record_rag
from tests.integration.metrics_api import board_of, freeze_today, record, tile
from tests.integration.project_metrics_api import set_active
from tests.integration.teams_api import register


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A team; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client)["id"])


def test_a_source_an_aggregate_found_is_deleted(client: TestClient, team: str) -> None:
    """Scenario: A source an aggregate found is deleted. So is a project, with its metric."""
    budget = budget_type(client)
    _, metric = project_metric(client, team, "PRJ-1", budget)
    project, _ = project_metric(client, team, "PRJ-2", budget)
    project_metric(client, team, "PRJ-3", budget)
    total = aggregate_metric(client, team, "sum", budget)["id"]

    assert client.delete(f"/teams/{team}/metrics/{metric}").status_code == 204
    assert client.delete(f"/teams/{team}/projects/{project}").status_code == 204

    assert found(read_metric(client, team, total)["derivation"]) == [("PRJ-3", "Health")]


def test_a_project_closes_after_the_value_was_recorded(client: TestClient, team: str) -> None:
    """Scenario: A project closes after the value was recorded."""
    rag = rag_status_type(client)["id"]
    meeting = open_meeting(client, team, "2026-10-14")["id"]
    closing, first = project_metric(client, team, "PRJ-1", rag)
    _, second = project_metric(client, team, "PRJ-2", rag)
    for metric in (first, second):
        record_rag(client, team, meeting, metric, "red")
    count = aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]
    record(client, team, meeting, count, value=derived(client, team, meeting, count)["value"])

    set_active(client, team, "projects", closing, False)

    assert tile(board_of(client, team, meeting), count)["value"] == "2"
    assert derived(client, team, meeting, count)["value"] == "1"
