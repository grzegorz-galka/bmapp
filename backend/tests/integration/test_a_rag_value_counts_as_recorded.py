"""One test per scenario of "A RAG value counts as recorded" in specs/rag-metrics/spec.md.

Today is pinned to Monday 12 October 2026; the meeting is on the Wednesday after.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.dashboard_api import dashboard_of, freeze_today, team_with
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_rag_metric
from tests.integration.metrics_api import add_metric, board_of, record
from tests.integration.pulse_api import answer
from tests.integration.teams_api import LEADER_EMAIL, member_id

ClientAs = Callable[[str], TestClient]

ANNA = "anna@example.com"


@pytest.fixture(autouse=True)
def _monday(monkeypatch: pytest.MonkeyPatch) -> None:
    freeze_today(monkeypatch)


def test_a_rag_value_completes_the_recording(client: TestClient, client_as: ClientAs) -> None:
    """Scenario: A RAG value completes the recording."""
    team = team_with(client, "Platform", ANNA)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    number = add_metric(client, team["id"], "Lead time")
    health = add_rag_metric(client, team["id"], owner_employee_id=member_id(team, ANNA))
    record(client, team["id"], meeting["id"], number["id"], value="3")
    for email in (LEADER_EMAIL, ANNA):
        answer(client_as(email), team["id"], meeting["id"])

    def progress() -> list[tuple[int, int, int]]:
        """Recorded, total and owing, from the board and from the dashboard."""
        [row] = dashboard_of(client_as(ANNA))["meetings"]
        completeness = board_of(client, team["id"], meeting["id"])["completeness"]
        return [(read["recorded"], read["total"], read["owing"]) for read in (completeness, row)]

    assert progress() == [(1, 2, 1)] * 2

    record(client_as(ANNA), team["id"], meeting["id"], health["id"], rag="green")

    assert progress() == [(2, 2, 0)] * 2
    assert board_of(client, team["id"], meeting["id"])["completeness"]["missing"] == []


def test_a_comment_alone_leaves_it_missing(client: TestClient, client_as: ClientAs) -> None:
    """Scenario: A comment alone leaves it missing. To the dashboard too."""
    team = team_with(client, "Platform", ANNA)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    health = add_rag_metric(client, team["id"])

    note = {"rag": None, "comment": "Waiting for the review"}
    record(client, team["id"], meeting["id"], health["id"], **note)

    completeness = board_of(client, team["id"], meeting["id"])["completeness"]
    assert (completeness["recorded"], completeness["total"]) == (0, 1)
    assert [m["metric_id"] for m in completeness["missing"]] == [health["id"]]
    [row] = dashboard_of(client_as(ANNA))["meetings"]
    assert (row["recorded"], row["total"]) == (0, 1)
