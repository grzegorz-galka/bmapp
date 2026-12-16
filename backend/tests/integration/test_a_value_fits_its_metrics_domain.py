"""One test per scenario of "A value fits its metric's domain" in specs/rag-metrics/spec.md."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import add_rag_metric
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    put_value,
    record,
    tile,
)
from tests.integration.teams_api import register


@pytest.fixture
def meeting(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """A team and its coming meeting."""
    freeze_today(monkeypatch)
    team = register(client)
    return team["id"], open_meeting(client, team["id"], "2026-10-14")["id"]


def _refused(
    client: TestClient, meeting: tuple[str, str], metric_id: str, field: str, **fields: Any
) -> None:
    """Recording `fields` is refused against `field`, and the metric's tile does not change."""
    before = tile(board_of(client, *meeting), metric_id)

    response = put_value(client, *meeting, metric_id, **fields)

    assert response.status_code == 409
    assert error_of(response) == (field, "metric_value.wrong_domain")
    assert tile(board_of(client, *meeting), metric_id) == before


def test_a_number_for_a_rag_metric(client: TestClient, meeting: tuple[str, str]) -> None:
    """Scenario: A number for a RAG metric. Alone, or beside a RAG value."""
    metric = add_rag_metric(client, meeting[0])

    _refused(client, meeting, metric["id"], "value", value="3")
    _refused(client, meeting, metric["id"], "value", value="0", rag="green")

    assert tile(board_of(client, *meeting), metric["id"])["status"] == "no_data"


def test_a_colour_set_by_hand_for_a_rag_metric(
    client: TestClient, meeting: tuple[str, str]
) -> None:
    """Scenario: A colour set by hand for a RAG metric."""
    metric = add_rag_metric(client, meeting[0])

    _refused(client, meeting, metric["id"], "manual_status", manual_status="red", comment="Late")


def test_a_rag_value_for_a_number_metric(client: TestClient, meeting: tuple[str, str]) -> None:
    """Scenario: A RAG value for a number metric. The number recorded stays."""
    metric = add_metric(client, meeting[0])
    record(client, *meeting, metric["id"], value="12")

    _refused(client, meeting, metric["id"], "rag", rag="green")


def test_a_write_that_leaves_the_rag_value_out(
    client: TestClient, meeting: tuple[str, str]
) -> None:
    """Scenario: A write that leaves the RAG value out. Null clears; leaving it out does not."""
    metric = add_rag_metric(client, meeting[0])
    record(client, *meeting, metric["id"], rag="green")

    _refused(client, meeting, metric["id"], "rag", comment="Note")

    assert tile(board_of(client, *meeting), metric["id"])["rag"] == "green"
