"""One test per scenario of "A fallback is saved with the derived number"
in specs/derived-metrics/spec.md. The board is `fallbacks_api.falling_back`'s.
"""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import MetricValue, MetricValueFallback
from tests.integration.aggregates_api import project_metric
from tests.integration.derivations_api import derived, derived_metric
from tests.integration.fallbacks_api import MEMBER, clear_rag, falling_back, save_derived
from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import record_rag
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    put_value,
    record,
    tile,
    trend_of,
)


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    return falling_back(client, monkeypatch)


def _named(fallback: list[Any]) -> list[tuple[str, str, str | None, str, str]]:
    return [
        (
            f["metric"]["name"],
            f["team"]["name"],
            f["metric"]["project"]["code"],
            f["meeting_id"],
            f["date"],
        )
        for f in fallback
    ]


def test_a_fallback_is_saved(
    client: TestClient, client_as: Callable[[str], TestClient], boards: dict[str, str]
) -> None:
    """Scenario: A fallback is saved. And read back on the board and the trend."""
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    expected = [("RAG Status", "CKI-P", "PRJ-042", boards["week_before"], "2026-10-06")]

    saved = save_derived(client_as(MEMBER), boards)

    assert (saved["value"], _named(saved["fallback"])) == ("0", expected)
    assert _named(tile(board_of(client, zarzad, meeting), red)["fallback"]) == expected
    [point] = trend_of(client, zarzad, red)["points"]
    assert _named(point["fallback"]) == expected


def test_the_number_does_not_change_by_itself(client: TestClient, boards: dict[str, str]) -> None:
    """Scenario: The number does not change by itself."""
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    saved = save_derived(client, boards)

    record_rag(client, boards["ckip"], boards["tuesday"], boards["inherited"], "red")

    entry = tile(board_of(client, zarzad, meeting), red)
    assert (entry["value"], entry["fallback"]) == (saved["value"], saved["fallback"])
    assert derived(client, zarzad, meeting, red)["value"] == "100"


def test_a_typed_number_clears_the_fallback(
    client: TestClient, session: Session, boards: dict[str, str]
) -> None:
    """Scenario: A typed number clears the fallback."""
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    save_derived(client, boards)

    typed = record(client, zarzad, meeting, red, value="25")

    assert (typed["value"], typed["fallback"]) == ("25", [])
    assert tile(board_of(client, zarzad, meeting), red)["fallback"] == []
    session.expire_all()
    assert session.query(MetricValueFallback).count() == 0


def test_a_fallback_that_is_not_one(
    client: TestClient, session: Session, boards: dict[str, str]
) -> None:
    """Scenario: A fallback that is not one.

    A metric of Zarząd's own, CKI-P's meeting of the same week, the right one
    named twice, and the right one with no number to go with it.
    """
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    _, own = project_metric(client, zarzad, "PRJ-050", boards["rag"], "RAG Status")
    zarzad_week_before = open_meeting(client, zarzad, "2026-10-07")["id"]
    right = {"metric_id": boards["inherited"], "meeting_id": boards["week_before"]}
    refused = [
        [{"metric_id": own, "meeting_id": zarzad_week_before}],
        [{"metric_id": boards["inherited"], "meeting_id": boards["tuesday"]}],
        [right, right],
    ]

    responses = [put_value(client, zarzad, meeting, red, value="0", fallback=f) for f in refused]
    responses.append(put_value(client, zarzad, meeting, red, fallback=[right]))

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (422, ("fallback[0]", "metric_value.fallback_invalid")),
        (422, ("fallback[0]", "metric_value.fallback_invalid")),
        (422, ("fallback[1]", "metric_value.fallback_invalid")),
        (422, ("fallback[0]", "metric_value.fallback_invalid")),
    ]
    session.expire_all()
    assert session.query(MetricValue).count() == 1  # CKI-P's Green of 2026-10-06


def test_a_fallback_on_a_metric_that_is_not_an_aggregate(
    client: TestClient, boards: dict[str, str]
) -> None:
    """Scenario: A fallback on a metric that is not an aggregate."""
    zarzad, meeting = boards["zarzad"], boards["meeting"]
    source = add_metric(client, zarzad, "Lead time")["id"]
    mean = derived_metric(client, zarzad, "Mean lead time", "mean", (zarzad, source))["id"]
    fallback = [{"metric_id": boards["inherited"], "meeting_id": boards["week_before"]}]

    response = put_value(client, zarzad, meeting, mean, value="3", fallback=fallback)

    assert (response.status_code, error_of(response)) == (
        422,
        ("fallback[0]", "metric_value.fallback_invalid"),
    )


def test_a_fallback_that_was_not_read(client: TestClient, boards: dict[str, str]) -> None:
    """Scenario: A fallback that was not read.

    First with CKI-P's value of 2026-10-06 cleared, then with it back and CKI-P's
    status of 2026-10-13 recorded, which deriving would have read instead.
    """
    ckip, zarzad, meeting, red = boards["ckip"], boards["zarzad"], boards["meeting"], boards["red"]
    inherited, week_before = boards["inherited"], boards["week_before"]
    fallback = [{"metric_id": inherited, "meeting_id": week_before}]

    clear_rag(client, ckip, week_before, inherited)
    without_value = put_value(client, zarzad, meeting, red, value="0", fallback=fallback)
    record_rag(client, ckip, week_before, inherited, "green")
    record_rag(client, ckip, boards["tuesday"], inherited, "red")
    read_this_week = put_value(client, zarzad, meeting, red, value="0", fallback=fallback)

    assert [(r.status_code, error_of(r)) for r in (without_value, read_this_week)] == [
        (422, ("fallback[0]", "metric_value.fallback_invalid")),
    ] * 2


def test_a_stored_fallback_is_kept_with_its_number(
    client: TestClient, boards: dict[str, str]
) -> None:
    """Scenario: A stored fallback is kept with its number.

    A changed number with the same fallback is checked again, and refused now.
    """
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    saved = save_derived(client, boards)
    stored = [{"metric_id": boards["inherited"], "meeting_id": boards["week_before"]}]
    assert client.delete(f"/teams/{zarzad}/metrics/{boards['inherited']}").status_code == 204

    commented = record(
        client, zarzad, meeting, red, value=saved["value"], comment="Checked", fallback=stored
    )
    changed = put_value(client, zarzad, meeting, red, value="50", fallback=stored)

    assert (commented["comment"], commented["fallback"]) == ("Checked", saved["fallback"])
    assert (changed.status_code, error_of(changed)) == (
        422,
        ("fallback[0]", "metric_value.fallback_invalid"),
    )
