"""One test per scenario of "A RAG value is corrected like any other".

In specs/rag-metrics/spec.md.
"""

import datetime
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.conftest import ADMIN_EMAIL
from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import add_rag_metric
from tests.integration.metrics_api import (
    board_of,
    freeze_today,
    put_value,
    record,
    tile,
    trend_of,
)
from tests.integration.teams_api import LEADER_EMAIL, register


def test_a_frozen_rag_value_is_corrected(
    client: TestClient,
    client_as: Callable[[str], TestClient],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Scenario: A frozen RAG value is corrected.

    Recorded on 7.10 and frozen once the team met again on 14.10, so its
    leader can no longer change it.
    """
    team = register(client)["id"]
    metric = add_rag_metric(client, team)["id"]
    old = open_meeting(client, team, "2026-10-07")["id"]
    open_meeting(client, team, "2026-10-14")
    freeze_today(monkeypatch, datetime.date(2026, 10, 8))
    record(client, team, old, metric, rag="green")
    freeze_today(monkeypatch, datetime.date(2026, 10, 15))
    before = datetime.datetime.now(datetime.UTC) - datetime.timedelta(seconds=5)
    change = {"rag": "amber", "comment": "Two weeks late", "reason": "Reported too late"}

    by_the_leader = put_value(client_as(LEADER_EMAIL), team, old, metric, **change)
    response = put_value(client, team, old, metric, **change)

    assert (by_the_leader.status_code, error_of(by_the_leader)) == (
        409,
        (None, "metric_value.meeting_frozen"),
    )
    assert response.status_code == 200, response.json()
    corrected = tile(board_of(client, team, old), metric)
    assert (corrected["rag"], corrected["status"]) == ("amber", "amber")
    [correction] = trend_of(client, team, metric)["corrections"]
    expected = {
        "meeting_id": old,
        "old_rag": "green",
        "new_rag": "amber",
        "old_value": None,
        "new_value": None,
        "old_manual_status": None,
        "new_manual_status": None,
        "old_comment": None,
        "new_comment": "Two weeks late",
        "reason": "Reported too late",
        "corrected_by_email": ADMIN_EMAIL,
    }
    assert {key: correction[key] for key in expected} == expected
    assert datetime.datetime.fromisoformat(correction["corrected_at"]) >= before
