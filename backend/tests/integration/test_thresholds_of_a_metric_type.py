"""One test per scenario of "Thresholds of a metric type" in specs/metric-types/spec.md."""

import datetime

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    type_thresholds_of,
)
from tests.integration.metrics_api import freeze_today, record, thresholds_of, trend_of
from tests.integration.teams_api import register


def test_one_threshold_judges_every_linked_metric(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: One threshold judges every linked metric."""
    freeze_today(monkeypatch, datetime.date(2026, 11, 2))
    metric_type = add_type(client, "OTIF", direction="higher_is_better")
    version = add_type_threshold(
        client, metric_type["id"], "2026-10-01", target_value="100", green_pct="5", amber_pct="10"
    )
    statuses = []
    for name in ("Alpha", "Beta"):
        team = register(client, name, f"lead.{name.lower()}@example.com")
        metric = add_linked_metric(client, team["id"], metric_type["id"])
        assert metric["threshold"] == version
        meeting = open_meeting(client, team["id"], "2026-11-04")
        statuses.append(
            record(client, team["id"], meeting["id"], metric["id"], value="92")["status"]
        )
        assert thresholds_of(client, team["id"], metric["id"]) == [version]

    assert statuses == ["amber", "amber"]
    assert (version["green_lo"], version["amber_lo"]) == ("95", "90")
    assert type_thresholds_of(client, metric_type["id"]) == [version]


def test_a_back_dated_type_version_rejudges_linked_metrics(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A back-dated type version rejudges linked metrics."""
    freeze_today(monkeypatch)
    metric_type = add_type(client, "Availability")
    team = register(client)
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    meeting = open_meeting(client, team["id"], "2026-10-07")
    record(client, team["id"], meeting["id"], metric["id"], value="98.5")
    before = trend_of(client, team["id"], metric["id"])["points"]

    add_type_threshold(client, metric_type["id"], "2026-09-01", green="99", amber="98")

    after = trend_of(client, team["id"], metric["id"])["points"]
    assert [p["status"] for p in before] == ["no_threshold"]
    assert [p["status"] for p in after] == ["amber"]


@pytest.mark.parametrize(
    ("body", "error"),
    [
        (
            {"target_value": "0", "green": "99", "amber": "99.5", "reason": "Plan"},
            (None, "threshold.order_invalid"),
        ),
        (
            {"target_value": "100", "green_pct": "1", "amber_pct": "0.5", "reason": "Plan"},
            (None, "threshold.order_invalid"),
        ),
        (
            {"green_pct": "0.5", "amber_pct": "1", "reason": "Plan"},
            ("target_value", "request.invalid_field"),
        ),
        (
            {"target_value": "0", "green": "99.5", "amber": "99", "reason": "  "},
            ("reason", "threshold_reason.blank"),
        ),
    ],
)
def test_invalid_versions_are_refused_as_for_a_boards_metric(
    client: TestClient, body: dict[str, str], error: tuple[str | None, str]
) -> None:
    """Scenario: Invalid versions are refused as for a board's metric."""
    metric_type = add_type(client, "Service availability", direction="higher_is_better")

    response = client.post(
        f"/metric-types/{metric_type['id']}/thresholds",
        json={"effective_from": "2026-10-01", **body},
    )

    assert response.status_code == 422
    assert error_of(response) == error
    assert type_thresholds_of(client, metric_type["id"]) == []
