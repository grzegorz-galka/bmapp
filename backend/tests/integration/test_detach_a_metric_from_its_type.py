"""One test per scenario of "Detach a metric from its type" in specs/metric-types/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_rag_metric,
    add_type,
    add_type_threshold,
    catalogue,
    detach,
    type_thresholds_of,
)
from tests.integration.metrics_api import (
    add_metric,
    add_threshold,
    freeze_today,
    metrics_of,
    record,
    thresholds_of,
    trend_of,
)
from tests.integration.teams_api import register


def _strip_owner(versions: list[dict[str, object]]) -> list[dict[str, object]]:
    """A version as copied: everything but its own identifier and owner."""
    return [
        {k: v for k, v in version.items() if k not in ("id", "metric_id")} for version in versions
    ]


def test_detaching_keeps_every_colour(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: Detaching keeps every colour."""
    freeze_today(monkeypatch)
    metric_type = add_type(client, "Availability")
    add_type_threshold(client, metric_type["id"], "2026-01-01", green="99", amber="98")
    add_type_threshold(client, metric_type["id"], "2026-10-01", green="99.5", amber="99")
    team = register(client)
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    for date, value in (("2026-09-23", "99.2"), ("2026-09-30", "98.5"), ("2026-10-07", "98.9")):
        meeting = open_meeting(client, team["id"], date)
        record(client, team["id"], meeting["id"], metric["id"], value=value)
    history = thresholds_of(client, team["id"], metric["id"])
    before = trend_of(client, team["id"], metric["id"])["points"]

    response = detach(client, team["id"], metric["id"])

    assert response.status_code == 200, response.json()
    detached = response.json()
    assert (detached["id"], detached["metric_type"]) == (metric["id"], None)
    assert (detached["unit"], detached["decimals"]) == (metric["unit"], metric["decimals"])
    copied = thresholds_of(client, team["id"], metric["id"])
    assert _strip_owner(copied) == _strip_owner(history)
    assert {version["metric_id"] for version in copied} == {metric["id"]}
    after = trend_of(client, team["id"], metric["id"])["points"]
    assert [p["status"] for p in before] == ["green", "amber", "red"]
    assert [(p["value"], p["status"]) for p in after] == [(p["value"], p["status"]) for p in before]


def test_a_detached_metric_is_changed_freely(client: TestClient) -> None:
    """Scenario: A detached metric is changed freely."""
    metric_type = add_type(client, "Availability", unit="%", decimals=2)
    version = add_type_threshold(client, metric_type["id"], green="99", amber="98")
    team = register(client, "Alpha", "lead.alpha@example.com")
    other = register(client, "Beta", "lead.beta@example.com")
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    theirs = add_linked_metric(client, other["id"], metric_type["id"])
    detach(client, team["id"], metric["id"])

    changed = client.patch(
        f"/teams/{team['id']}/metrics/{metric['id']}", json={"unit": "pct", "decimals": 1}
    )
    add_threshold(client, team["id"], metric["id"], "2026-10-01", green="95", amber="90")

    assert changed.status_code == 200, changed.json()
    assert (changed.json()["unit"], changed.json()["decimals"]) == ("pct", 1)
    [unchanged_type] = [t for t in catalogue(client) if t["id"] == metric_type["id"]]
    assert (unchanged_type["unit"], unchanged_type["decimals"]) == ("%", 2)
    assert type_thresholds_of(client, metric_type["id"]) == [version]
    assert metrics_of(client, other["id"])[0]["unit"] == "%"
    assert thresholds_of(client, other["id"], theirs["id"]) == [version]


def test_later_type_versions_no_longer_apply(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: Later type versions no longer apply."""
    freeze_today(monkeypatch)
    metric_type = add_type(client, "Availability")
    add_type_threshold(client, metric_type["id"], "2026-01-01", green="99", amber="98")
    team = register(client, "Alpha", "lead.alpha@example.com")
    other = register(client, "Beta", "lead.beta@example.com")
    detached = add_linked_metric(client, team["id"], metric_type["id"])
    linked = add_linked_metric(client, other["id"], metric_type["id"])
    detach(client, team["id"], detached["id"])
    for board, metric in ((team, detached), (other, linked)):
        meeting = open_meeting(client, board["id"], "2026-10-07")
        record(client, board["id"], meeting["id"], metric["id"], value="98.5")

    add_type_threshold(client, metric_type["id"], "2026-09-01", green="98", amber="97")

    assert [p["status"] for p in trend_of(client, team["id"], detached["id"])["points"]] == [
        "amber"
    ]
    assert [p["status"] for p in trend_of(client, other["id"], linked["id"])["points"]] == ["green"]
    assert len(thresholds_of(client, team["id"], detached["id"])) == 1


def test_a_metric_that_is_not_linked(client: TestClient) -> None:
    """Scenario: A metric that is not linked."""
    team = register(client)
    metric = add_metric(client, team["id"], "Revenue")

    response = detach(client, team["id"], metric["id"])
    # Detached once, a metric is not linked again, and so cannot be detached twice.
    metric_type = add_type(client, "Availability")
    linked = add_linked_metric(client, team["id"], metric_type["id"])
    detach(client, team["id"], linked["id"])
    again = detach(client, team["id"], linked["id"])

    assert response.status_code == 409
    assert error_of(response) == (None, "metric.not_type_linked")
    assert (again.status_code, error_of(again)) == (409, (None, "metric.not_type_linked"))
    assert metrics_of(client, team["id"])[0] == metric


def test_a_rag_metric_cannot_be_detached(client: TestClient) -> None:
    """Scenario: A RAG metric cannot be detached."""
    team = register(client)
    metric = add_rag_metric(client, team["id"])

    response = detach(client, team["id"], metric["id"])

    assert response.status_code == 409
    assert error_of(response) == (None, "metric.rag_detach")
    assert metrics_of(client, team["id"]) == [metric]
