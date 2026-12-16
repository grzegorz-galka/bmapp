"""One test per scenario of "The board compares RAG values" in specs/rag-metrics/spec.md.

The team meets every Wednesday from 16 September to 14 October 2026, so the
last board's two comparisons are with the meetings of 7.10 and 16.9.
"""

import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_rag_metric, record_rag
from tests.integration.metrics_api import board_of, freeze_today, tile, trend_of
from tests.integration.teams_api import register

DATES = ("2026-09-16", "2026-09-23", "2026-09-30", "2026-10-07", "2026-10-14")


def _compared(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, *colours: str | None
) -> tuple[Any, Any]:
    """A RAG metric given a colour or none at each date; its last tile and its trend."""
    team = register(client)["id"]
    metric = add_rag_metric(client, team)["id"]
    meetings = [open_meeting(client, team, date)["id"] for date in DATES]
    for date, meeting, colour in zip(DATES, meetings, colours, strict=True):
        freeze_today(monkeypatch, datetime.date.fromisoformat(date))
        if colour is not None:
            record_rag(client, team, meeting, metric, colour)
    return tile(board_of(client, team, meetings[-1]), metric), trend_of(client, team, metric)


def _comparison(entry: Any) -> dict[str, Any]:
    keys = ("rag", "previous_rag", "improvement", "previous_4_rag", "improvement_4")
    # No number is compared, so none of these is ever returned.
    assert [entry[k] for k in ("value", "previous", "change", "previous_4", "change_4")] == [
        None
    ] * 5
    return {key: entry[key] for key in keys}


def test_better_since_the_previous_meeting(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: Better since the previous meeting.

    And worse than four meetings earlier. The sparkline and the trend carry
    every value.
    """
    colours = ("green", None, "green", "red", "amber")

    entry, trend = _compared(client, monkeypatch, *colours)

    assert _comparison(entry) == {
        "rag": "amber",
        "previous_rag": "red",
        "improvement": True,
        "previous_4_rag": "green",
        "improvement_4": False,
    }
    expected = list(zip(DATES, colours, [c or "no_data" for c in colours], strict=True))
    for points in (entry["sparkline"], trend["points"]):
        assert [(p["date"], p["rag"], p["status"]) for p in points] == expected
        assert {p["value"] for p in points} == {None}


@pytest.mark.parametrize(
    ("earlier", "now", "improvement"),
    [
        ("red", "amber", True),
        ("red", "green", True),
        ("amber", "green", True),
        ("green", "amber", False),
        ("green", "red", False),
        ("amber", "red", False),
    ],
)
def test_green_is_better_than_amber_and_amber_than_red(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, earlier: str, now: str, improvement: bool
) -> None:
    """Not a scenario: the whole order the requirement states."""
    entry, _ = _compared(client, monkeypatch, earlier, None, None, earlier, now)

    assert (entry["improvement"], entry["improvement_4"]) == (improvement, improvement)


def test_the_same_as_before(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: The same as before."""
    entry, _ = _compared(client, monkeypatch, "green", "red", "red", "green", "green")

    assert _comparison(entry) == {
        "rag": "green",
        "previous_rag": "green",
        "improvement": None,
        "previous_4_rag": "green",
        "improvement_4": None,
    }


def test_nothing_to_compare(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: Nothing to compare."""
    entry, _ = _compared(client, monkeypatch, None, None, "red", None, "green")

    assert _comparison(entry) == {
        "rag": "green",
        "previous_rag": None,
        "improvement": None,
        "previous_4_rag": None,
        "improvement_4": None,
    }
