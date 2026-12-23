"""One test per scenario of "An inherited source falls back to the week before"
in specs/derived-metrics/spec.md.

Today is Monday 2026-10-12. Zarząd meets on Wednesdays, CKI-P on Tuesdays;
Zarząd's percentage of Red covers its own projects and CKI-P's "PRJ-042",
whose "RAG Status" it inherits.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate_metric, project_metric
from tests.integration.derivations_api import derive, derived, derived_metric, errors_of
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import rag_status_type, record_rag
from tests.integration.metrics_api import (
    add_metric,
    freeze_today,
    inherit,
    owning_and_inheriting,
    record,
)


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """The two teams, the type, CKI-P's inherited metric and Zarząd's percentage of Red."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    rag = str(rag_status_type(client)["id"])
    _, inherited = project_metric(client, ckip, "PRJ-042", rag, "RAG Status")
    inherit(client, zarzad, inherited)
    red = aggregate_metric(client, zarzad, "colour_percentage", rag, colour="red")["id"]
    return {"ckip": ckip, "zarzad": zarzad, "rag": rag, "inherited": inherited, "red": red}


def _source(answer: Any, metric_id: str) -> Any:
    [source] = [s for s in answer["sources"] if s["metric"]["id"] == metric_id]
    return source


def test_a_value_of_the_same_week(client: TestClient, boards: dict[str, str]) -> None:
    """Scenario: A value of the same week. The week before is not read instead."""
    ckip, zarzad, inherited = boards["ckip"], boards["zarzad"], boards["inherited"]
    record_rag(client, ckip, open_meeting(client, ckip, "2026-10-06")["id"], inherited, "green")
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    record_rag(client, ckip, tuesday, inherited, "red")
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    answer = derived(client, zarzad, meeting, boards["red"])

    source = _source(answer, inherited)
    assert (source["rag"], source["meeting_id"], source["date"]) == ("red", tuesday, "2026-10-13")
    assert (source["fallback"], source["team"]["name"]) == (False, "CKI-P")
    assert answer["value"] == "100"


def test_the_week_before(client: TestClient, boards: dict[str, str]) -> None:
    """Scenario: The week before. CKI-P met that week but recorded nothing."""
    ckip, zarzad, inherited = boards["ckip"], boards["zarzad"], boards["inherited"]
    week_before = open_meeting(client, ckip, "2026-10-06")["id"]
    record_rag(client, ckip, week_before, inherited, "green")
    open_meeting(client, ckip, "2026-10-13")
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    answer = derived(client, zarzad, meeting, boards["red"])

    source = _source(answer, inherited)
    assert (source["rag"], source["meeting_id"], source["date"]) == (
        "green",
        week_before,
        "2026-10-06",
    )
    assert source["fallback"] is True
    assert answer["value"] == "0"


def test_the_boards_own_source_does_not_fall_back(
    client: TestClient, boards: dict[str, str]
) -> None:
    """Scenario: The board's own source does not fall back."""
    ckip, zarzad, inherited = boards["ckip"], boards["zarzad"], boards["inherited"]
    _, own = project_metric(client, zarzad, "PRJ-050", boards["rag"], "RAG Status")
    record_rag(client, zarzad, open_meeting(client, zarzad, "2026-10-07")["id"], own, "green")
    record_rag(client, ckip, open_meeting(client, ckip, "2026-10-13")["id"], inherited, "red")
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    response = derive(client, zarzad, meeting, boards["red"])

    assert response.status_code == 409
    assert errors_of(response) == [(f"sources[{own}]", "derivation.source_missing")]


def test_a_named_source_of_another_team_does_not_fall_back(
    client: TestClient, boards: dict[str, str]
) -> None:
    """Scenario: A named source of another team does not fall back."""
    ckip, zarzad = boards["ckip"], boards["zarzad"]
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    record(client, ckip, open_meeting(client, ckip, "2026-10-06")["id"], otif, value="90")
    open_meeting(client, ckip, "2026-10-13")
    mean = derived_metric(client, zarzad, "OTIF", "mean", (ckip, otif))["id"]
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    response = derive(client, zarzad, meeting, mean)

    assert response.status_code == 409
    assert errors_of(response) == [("sources[0]", "derivation.source_missing")]


def test_a_closed_meeting_with_nothing_in_either_week(
    client: TestClient, boards: dict[str, str]
) -> None:
    """Scenario: A closed meeting with nothing in either week.

    Zarząd's meeting of 2026-09-30 is closed by the 12th; one with a value the
    week before is kept, as a fallback.
    """
    ckip, zarzad, inherited = boards["ckip"], boards["zarzad"], boards["inherited"]
    _, own = project_metric(client, zarzad, "PRJ-050", boards["rag"], "RAG Status")
    _, kept = project_metric(client, ckip, "PRJ-043", boards["rag"], "RAG Status")
    inherit(client, zarzad, kept)
    closed = open_meeting(client, zarzad, "2026-09-30")["id"]
    for date in ("2026-10-07", "2026-10-14"):
        open_meeting(client, zarzad, date)
    record(client, zarzad, closed, own, rag="red", comment="Late", reason="Recorded late")
    september = open_meeting(client, ckip, "2026-09-22")["id"]
    record(client, ckip, september, kept, rag="green", comment=None, reason="Recorded late")

    answer = derived(client, zarzad, closed, boards["red"])

    assert [(s["metric"]["id"], s["fallback"]) for s in answer["sources"]] == [
        (kept, True),
        (own, False),
    ]
    assert inherited not in {s["metric"]["id"] for s in answer["sources"]}
    assert answer["value"] == "50"
