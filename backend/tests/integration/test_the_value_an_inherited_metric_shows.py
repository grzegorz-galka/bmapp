"""One test per scenario of "The value an inherited metric shows"
in specs/inherited-metrics/spec.md.

Today is Monday 2026-10-12 unless a test says otherwise; Zarząd meets on Wednesdays.
"""

import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.integration.aggregates_api import statements
from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    add_metric,
    add_threshold,
    board_of,
    freeze_today,
    inherit,
    owning_and_inheriting,
    record,
    tile,
)
from tests.integration.teams_api import register


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """CKI-P, which owns "OTIF-Etap", and Zarząd, which inherits it; today is 2026-10-12."""
    freeze_today(monkeypatch)
    return owning_and_inheriting(client)


def _otif(client: TestClient, ckip: str, zarzad: str) -> str:
    """CKI-P's "OTIF-Etap", inherited by Zarząd."""
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    inherit(client, zarzad, otif)
    return str(otif)


def test_the_owning_team_met_earlier_in_the_week(
    client: TestClient, boards: tuple[str, str]
) -> None:
    """Scenario: The owning team met earlier in the week."""
    ckip, zarzad = boards
    otif = _otif(client, ckip, zarzad)
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, tuesday, otif, value="92")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    entry = tile(board_of(client, zarzad, wednesday), otif)

    assert entry["value"] == "92"
    assert entry["read_at"] == {"meeting_id": tuesday, "date": "2026-10-13"}
    assert entry["metric"]["inherited"] is True


def test_the_owning_team_meets_later_in_the_week(
    client: TestClient, boards: tuple[str, str]
) -> None:
    """Scenario: The owning team meets later in the week."""
    ckip, zarzad = boards
    otif = _otif(client, ckip, zarzad)
    thursday = open_meeting(client, ckip, "2026-10-15")["id"]
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    before = tile(board_of(client, zarzad, wednesday), otif)
    record(client, ckip, thursday, otif, value="90")
    after = tile(board_of(client, zarzad, wednesday), otif)

    assert (before["value"], before["status"]) == (None, "no_data")
    assert (after["value"], after["read_at"]["date"]) == ("90", "2026-10-15")


def test_the_owning_team_did_not_meet_that_week(
    client: TestClient, boards: tuple[str, str]
) -> None:
    """Scenario: The owning team did not meet that week."""
    ckip, zarzad = boards
    otif = _otif(client, ckip, zarzad)
    week_before = open_meeting(client, ckip, "2026-10-06")["id"]
    record(client, ckip, week_before, otif, value="88")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    entry = tile(board_of(client, zarzad, wednesday), otif)

    assert (entry["value"], entry["status"], entry["read_at"]) == (None, "no_data", None)


def test_a_correction_shows_on_a_past_meeting(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, boards: tuple[str, str]
) -> None:
    """Scenario: A correction shows on a past meeting.

    By 2026-10-28 CKI-P's meeting of the 13th is frozen behind those of the
    20th and 27th; the default client is an administrator.
    """
    ckip, zarzad = boards
    otif = _otif(client, ckip, zarzad)
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, tuesday, otif, value="92")
    open_meeting(client, ckip, "2026-10-20")
    open_meeting(client, ckip, "2026-10-27")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]
    freeze_today(monkeypatch, datetime.date(2026, 10, 28))

    record(client, ckip, tuesday, otif, value="94", reason="Recount")

    assert tile(board_of(client, zarzad, wednesday), otif)["value"] == "94"


def test_the_threshold_of_its_own_meeting(client: TestClient, boards: tuple[str, str]) -> None:
    """Scenario: The threshold of its own meeting.

    A version from the 14th, Zarząd's meeting date, would judge 92 red; the
    one in force on the 13th judges it green.
    """
    ckip, zarzad = boards
    otif = _otif(client, ckip, zarzad)
    add_threshold(client, ckip, otif, "2026-01-01", green="90", amber="80")
    add_threshold(client, ckip, otif, "2026-10-13", green="91", amber="85")
    add_threshold(client, ckip, otif, "2026-10-14", green="99", amber="95")
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, tuesday, otif, value="92")
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]

    entry = tile(board_of(client, zarzad, wednesday), otif)

    assert entry["status"] == "green"
    assert (entry["threshold"]["effective_from"], entry["threshold"]["green_lo"]) == (
        "2026-10-13",
        "91",
    )


def test_inherited_metrics_add_a_fixed_number_of_statements(
    client: TestClient, session: Session, boards: tuple[str, str]
) -> None:
    """Not a scenario: three inherited metrics of two teams cost what one does."""
    ckip, zarzad = boards
    bpw = str(register(client, "BPW", "lead.bpw@pse.pl")["id"])
    wednesday = open_meeting(client, zarzad, "2026-10-14")["id"]
    tuesdays = {team: open_meeting(client, team, "2026-10-13")["id"] for team in (ckip, bpw)}
    first = _otif(client, ckip, zarzad)
    record(client, ckip, tuesdays[ckip], first, value="92")

    def cost() -> int:
        # As in service, where each request starts with nothing loaded.
        session.expunge_all()
        return statements(session, lambda: board_of(client, zarzad, wednesday))

    one = cost()
    for team, name in ((ckip, "Lead time"), (bpw, "NPS")):
        metric = add_metric(client, team, name)["id"]
        add_threshold(client, team, metric, green="95", amber="85")
        record(client, team, tuesdays[team], metric, value="90")
        inherit(client, zarzad, metric)

    three = cost()

    assert len(board_of(client, zarzad, wednesday)["metrics"]) == 3
    assert one == three
