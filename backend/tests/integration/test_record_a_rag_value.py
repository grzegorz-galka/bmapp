"""One test per scenario of "Record a RAG value" in specs/rag-metrics/spec.md.

Recorded by a member, for the meeting of Wednesday 14 October 2026.
"""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import add_rag_metric
from tests.integration.metrics_api import board_of, freeze_today, put_value, record, tile
from tests.integration.teams_api import add, register

MEMBER = "member@example.com"


@pytest.fixture
def health(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str, str]:
    """A team, its coming meeting and its RAG metric."""
    freeze_today(monkeypatch)
    team = register(client)
    add(client, team["id"], MEMBER)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    return team["id"], meeting["id"], add_rag_metric(client, team["id"])["id"]


@pytest.fixture
def member(client_as: Callable[[str], TestClient]) -> TestClient:
    return client_as(MEMBER)


def _tile(client: TestClient, health: tuple[str, str, str]) -> Any:
    team_id, meeting_id, metric_id = health
    return tile(board_of(client, team_id, meeting_id), metric_id)


def _read(entry: Any) -> tuple[Any, ...]:
    """What was recorded, as both the recorded value and the board's tile read it."""
    keys = ("rag", "value", "manual_status", "status", "set_by_hand", "comment")
    return tuple(entry[key] for key in keys)


def test_green_without_a_comment(
    client: TestClient, member: TestClient, health: tuple[str, str, str]
) -> None:
    """Scenario: Green without a comment."""
    value = record(member, *health, rag="green")

    assert _read(value) == ("green", None, None, "green", False, None)
    assert value["recorded_by_email"] == MEMBER
    assert _read(_tile(client, health)) == _read(value)


def test_red_with_a_comment(
    client: TestClient, member: TestClient, health: tuple[str, str, str]
) -> None:
    """Scenario: Red with a comment."""
    comment = "Supplier is two weeks late"

    value = record(member, *health, rag="red", comment=comment)

    assert _read(value) == ("red", None, None, "red", False, comment)
    assert _read(_tile(client, health)) == _read(value)


@pytest.mark.parametrize("colour", ["red", "amber"])
@pytest.mark.parametrize("comment", [None, "   "])
def test_red_or_amber_without_a_comment(
    client: TestClient,
    member: TestClient,
    health: tuple[str, str, str],
    colour: str,
    comment: str | None,
) -> None:
    """Scenario: Red or Amber without a comment."""
    record(member, *health, rag="green")
    before = _tile(client, health)

    response = put_value(member, *health, rag=colour, comment=comment)

    assert response.status_code == 422
    assert error_of(response) == ("comment", "metric_value.comment_required")
    assert _tile(client, health) == before


def test_a_rag_value_is_cleared(
    client: TestClient, member: TestClient, health: tuple[str, str, str]
) -> None:
    """Scenario: A RAG value is cleared."""
    record(member, *health, rag="amber", comment="Waiting for a decision")

    cleared = record(member, *health, rag=None)

    assert _read(cleared) == (None, None, None, "no_data", False, None)
    assert cleared["recorded_by_email"] is None
    assert _read(_tile(client, health)) == _read(cleared)
    # Nothing is left there, so the meeting may be deleted again.
    response = client.delete(f"/teams/{health[0]}/meetings/{health[1]}")
    assert response.status_code == 204
