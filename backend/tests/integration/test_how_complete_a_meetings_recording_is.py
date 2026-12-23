"""One test per scenario of "How complete a meeting's recording is"
in specs/metric-values/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_rag_metric
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    inherit,
    owning_and_inheriting,
    record,
)
from tests.integration.teams_api import add, member_id, register

OWNER = "owner@example.com"


def test_recording_is_partly_done(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: Recording is partly done."""
    freeze_today(monkeypatch)
    team = register(client)
    owner = member_id(add(client, team["id"], OWNER), OWNER)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    metrics = [add_metric(client, team["id"], f"Metric {i:02}") for i in range(12)]
    owned = add_metric(client, team["id"], "Owned", owner_employee_id=owner)
    unowned = add_metric(client, team["id"], "Unowned")
    for metric in metrics:
        record(client, team["id"], meeting["id"], metric["id"], value="1")
    # A comment alone is not a number.
    record(client, team["id"], meeting["id"], unowned["id"], comment="Waiting for data")

    completeness = board_of(client, team["id"], meeting["id"])["completeness"]

    assert (completeness["recorded"], completeness["total"]) == (12, 14)
    assert completeness["missing"] == [
        {
            "metric_id": owned["id"],
            "name": "Owned",
            "owner": {"id": owner, "email": OWNER, "display_name": "Owner"},
            "project": None,
            "product": None,
        },
        {
            "metric_id": unowned["id"],
            "name": "Unowned",
            "owner": None,
            "project": None,
            "product": None,
        },
    ]


def test_a_hidden_metric_counts_towards_completeness(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A hidden metric counts towards completeness."""
    freeze_today(monkeypatch)
    team = register(client)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    for name in ("Revenue", "Costs", "Margin"):
        shown = add_metric(client, team["id"], name)
        record(client, team["id"], meeting["id"], shown["id"], value="1")
    hidden = add_metric(client, team["id"], "Zatrudnienie", hidden=True)

    board = board_of(client, team["id"], meeting["id"])

    completeness = board["completeness"]
    assert (completeness["recorded"], completeness["total"]) == (3, 4)
    assert completeness["missing"] == [
        {
            "metric_id": hidden["id"],
            "name": "Zatrudnienie",
            "owner": None,
            "project": None,
            "product": None,
        }
    ]
    # The board still returns it, marked, for the recording view to list.
    assert [m["metric"]["hidden"] for m in board["metrics"]].count(True) == 1


def test_a_rag_metric_without_a_value_is_missing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A RAG metric without a value is missing."""
    freeze_today(monkeypatch)
    team = register(client)
    meeting = open_meeting(client, team["id"], "2026-10-14")
    revenue = add_metric(client, team["id"], "Revenue")
    health = add_rag_metric(client, team["id"], "Health")
    record(client, team["id"], meeting["id"], revenue["id"], value="1")

    completeness = board_of(client, team["id"], meeting["id"])["completeness"]

    assert (completeness["recorded"], completeness["total"]) == (1, 2)
    assert completeness["missing"] == [
        {
            "metric_id": health["id"],
            "name": "Health",
            "owner": None,
            "project": None,
            "product": None,
        }
    ]


def test_an_inherited_metric_is_not_counted(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: An inherited metric is not counted."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    open_meeting(client, ckip, "2026-10-13")
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]
    for name in ("Revenue", "Costs"):
        record(client, zarzad, meeting, add_metric(client, zarzad, name)["id"], value="1")
    inherit(client, zarzad, add_metric(client, ckip, "OTIF-Etap")["id"])

    board = board_of(client, zarzad, meeting)

    completeness = board["completeness"]
    assert (completeness["recorded"], completeness["total"]) == (2, 2)
    assert completeness["missing"] == []
    assert len(board["metrics"]) == 3
