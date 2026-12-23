"""One test per scenario of "An inherited metric's earlier values" in
specs/inherited-metrics/spec.md.

Today is Monday 2026-10-12; Zarząd meets on Wednesdays, CKI-P on Tuesdays.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    inherit,
    owning_and_inheriting,
    record,
    tile,
)


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str, str]:
    """CKI-P, Zarząd, and CKI-P's "OTIF-Etap", which Zarząd inherits."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    inherit(client, zarzad, otif)
    return ckip, zarzad, str(otif)


def test_the_previous_number(client: TestClient, boards: tuple[str, str, str]) -> None:
    """Scenario: The previous number."""
    ckip, zarzad, otif = boards
    for date, value in (("2026-10-06", "89"), ("2026-10-13", "92")):
        record(client, ckip, open_meeting(client, ckip, date)["id"], otif, value=value)
    open_meeting(client, zarzad, "2026-10-07")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    entry = tile(board_of(client, zarzad, wednesday), otif)

    assert (entry["value"], entry["previous"], entry["change"]) == ("92", "89", "3")
    assert [(p["date"], p["value"]) for p in entry["sparkline"]] == [
        ("2026-10-07", "89"),
        ("2026-10-14", "92"),
    ]


def test_a_week_the_owning_team_skipped(client: TestClient, boards: tuple[str, str, str]) -> None:
    """Scenario: A week the owning team skipped.

    CKI-P's value of the week before that is not shifted onto the skipped week.
    """
    ckip, zarzad, otif = boards
    for date, value in (("2026-09-29", "85"), ("2026-10-13", "92")):
        record(client, ckip, open_meeting(client, ckip, date)["id"], otif, value=value)
    open_meeting(client, zarzad, "2026-09-30")
    open_meeting(client, zarzad, "2026-10-07")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    entry = tile(board_of(client, zarzad, wednesday), otif)

    assert [(p["date"], p["value"]) for p in entry["sparkline"]] == [
        ("2026-09-30", "85"),
        ("2026-10-07", None),
        ("2026-10-14", "92"),
    ]
    assert (entry["previous"], entry["change"]) == (None, None)
