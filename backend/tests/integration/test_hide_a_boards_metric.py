"""One test per scenario of "Hide a board's metric" in specs/metrics/spec.md."""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import add_linked_metric, add_type
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    metrics_of,
    record,
    tile,
)
from tests.integration.teams_api import add, register

LEADER = "lead@pse.pl"
MEMBER = "member@pse.pl"


def _hide(client: TestClient, team_id: str, metric_id: str, hidden: bool = True) -> Any:
    return client.patch(f"/teams/{team_id}/metrics/{metric_id}", json={"hidden": hidden})


def test_a_metric_is_hidden(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: A metric is hidden."""
    freeze_today(monkeypatch)
    team = register(client)
    metric = add_metric(client, team["id"], "Zatrudnienie")
    meeting = open_meeting(client, team["id"], "2026-10-14")

    response = _hide(client, team["id"], metric["id"])

    assert response.status_code == 200, response.json()
    hidden = response.json()
    assert (hidden["hidden"], hidden["retired"]) == (True, False)
    assert record(client, team["id"], meeting["id"], metric["id"], value="376")["value"] == "376"
    on_board = tile(board_of(client, team["id"], meeting["id"]), metric["id"])
    assert (on_board["metric"]["hidden"], on_board["value"]) == (True, "376")


def test_a_hidden_metric_is_shown_again(client: TestClient) -> None:
    """Scenario: A hidden metric is shown again."""
    team = register(client)
    metric = add_metric(client, team["id"], "Zatrudnienie", hidden=True)

    response = _hide(client, team["id"], metric["id"], hidden=False)

    assert response.status_code == 200, response.json()
    assert response.json()["hidden"] is False
    assert [m["hidden"] for m in metrics_of(client, team["id"])] == [False]


def test_a_new_metric_is_shown_by_default(client: TestClient) -> None:
    """Scenario: A new metric is shown by default."""
    team = register(client)
    availability = add_type(client, "Availability")

    added = [
        add_metric(client, team["id"], "Zatrudnienie"),
        add_linked_metric(client, team["id"], availability["id"]),
    ]

    assert [metric["hidden"] for metric in added] == [False, False]


def test_a_metric_is_created_hidden(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: A metric is created hidden."""
    freeze_today(monkeypatch)
    team = register(client)
    meeting = open_meeting(client, team["id"], "2026-10-14")

    metric = add_metric(client, team["id"], "Zatrudnienie", hidden=True)

    assert (metric["hidden"], metric["retired"]) == (True, False)
    # The board returns it marked hidden, which is what leaves its tile out.
    assert tile(board_of(client, team["id"], meeting["id"]), metric["id"])["metric"]["hidden"]


def test_hiding_a_linked_metric_is_the_boards_alone(client: TestClient) -> None:
    """Scenario: Hiding a linked metric is the board's alone."""
    team = register(client)
    other = register(client, "Billing", "lead.billing@example.com")
    availability = add_type(client, "Availability")
    ours = add_linked_metric(client, team["id"], availability["id"])
    theirs = add_linked_metric(client, other["id"], availability["id"])

    response = _hide(client, team["id"], ours["id"])

    assert response.status_code == 200, response.json()
    assert (response.json()["hidden"], response.json()["metric_type"]["id"]) == (
        True,
        availability["id"],
    )
    assert [(m["id"], m["hidden"]) for m in metrics_of(client, other["id"])] == [
        (theirs["id"], False)
    ]


def test_only_whoever_configures_the_board_hides_a_metric(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: Only whoever configures the board hides a metric."""
    team = register(client, "Platform", LEADER)
    add(client, team["id"], MEMBER)
    metric = add_metric(client, team["id"], "Zatrudnienie")
    availability = add_type(client, "Availability")
    linked = add_linked_metric(client, team["id"], availability["id"])
    member = client_as(MEMBER)

    responses = [
        _hide(member, team["id"], metric["id"]),
        _hide(member, team["id"], linked["id"]),
        member.post(
            f"/teams/{team['id']}/metrics",
            json={"name": "Costs", "direction": "lower_is_better", "hidden": True},
        ),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (403, (None, "auth.forbidden"))
    ] * 3
    assert metrics_of(client, team["id"]) == [metric, linked]
