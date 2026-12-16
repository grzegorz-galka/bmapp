"""One test per scenario of "A RAG type says what its colours mean" in specs/metric-types/spec.md.

Today is pinned to Monday 12 October 2026.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import (
    RAG_STATUS,
    add_rag_metric,
    add_type,
    catalogue,
    change_type,
    linked_type,
    rag_status_type,
    record_rag,
)
from tests.integration.metrics_api import board_of, freeze_today, metrics_of, tile, trend_of
from tests.integration.teams_api import register

MISSED = "The deadline or budget will be missed"


def test_the_meanings_are_set(client: TestClient) -> None:
    """Scenario: The meanings are set."""
    team = register(client)
    add_rag_metric(client, team["id"])
    standard = rag_status_type(client)

    changed = change_type(
        client, standard["id"], red_meaning=f"  {MISSED} ", green_meaning=None, amber_meaning="  "
    )

    assert changed == {**standard, "red_meaning": MISSED}
    assert rag_status_type(client) == changed
    [metric] = metrics_of(client, team["id"])
    assert metric["metric_type"] == linked_type(standard["id"], RAG_STATUS, red_meaning=MISSED)


@pytest.mark.parametrize(
    ("text", "shown"), [("We will miss it", "We will miss it"), (None, None), ("   ", None)]
)
def test_a_meaning_is_changed(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, text: str | None, shown: str | None
) -> None:
    """Scenario: A meaning is changed. Or cleared, by null or a blank text."""
    freeze_today(monkeypatch)
    team = register(client)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    metric = add_rag_metric(client, team["id"])
    standard = rag_status_type(client)
    change_type(client, standard["id"], red_meaning=MISSED, amber_meaning="At risk")
    record_rag(client, team["id"], meeting["id"], metric["id"], "red", "Supplier is late")
    before = trend_of(client, team["id"], metric["id"])["points"]

    changed = change_type(client, standard["id"], red_meaning=text)

    # The meaning not sent is left alone.
    assert (changed["red_meaning"], changed["amber_meaning"]) == (shown, "At risk")
    shown_on_the_board = tile(board_of(client, team["id"], meeting["id"]), metric["id"])
    for read in (metrics_of(client, team["id"])[0], shown_on_the_board["metric"]):
        assert read["metric_type"]["red_meaning"] == shown
        assert read["metric_type"]["amber_meaning"] == "At risk"
    after = trend_of(client, team["id"], metric["id"])["points"]
    assert after == before
    assert [(p["rag"], p["status"], p["comment"]) for p in after] == [
        ("red", "red", "Supplier is late")
    ]


def test_a_meaning_that_is_too_long(client: TestClient) -> None:
    """Scenario: A meaning that is too long."""
    before = rag_status_type(client)

    response = client.patch(f"/metric-types/{before['id']}", json={"amber_meaning": "x" * 201})

    assert response.status_code == 422
    assert error_of(response) == ("amber_meaning", "metric_type_meaning.too_long")
    assert rag_status_type(client) == before


def test_a_number_type_has_no_meanings(client: TestClient) -> None:
    """Scenario: A number type has no meanings. Neither later nor when it is added."""
    availability = add_type(client, "Availability")
    before = catalogue(client)

    changed = client.patch(f"/metric-types/{availability['id']}", json={"red_meaning": MISSED})
    added = client.post(
        "/metric-types",
        json={"name": "Uptime", "direction": "higher_is_better", "red_meaning": MISSED},
    )

    for response in (changed, added):
        assert response.status_code == 409
        assert error_of(response) == ("red_meaning", "metric_type_meaning.not_rag")
    assert catalogue(client) == before
