"""One test per scenario of "An inherited metric's trend" in specs/inherited-metrics/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    add_metric,
    add_threshold,
    freeze_today,
    inherit,
    owning_and_inheriting,
    record,
    trend_of,
)


def test_the_trend_of_an_inherited_metric(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: The trend of an inherited metric.

    With the threshold in force on CKI-P's meeting date, and its correction log.
    """
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    add_threshold(client, ckip, otif, "2026-01-01", green="90", amber="80")
    add_threshold(client, ckip, otif, "2026-10-14", green="99", amber="95")
    inherit(client, zarzad, otif)
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, tuesday, otif, value="92")
    first, second = (open_meeting(client, zarzad, d)["id"] for d in ("2026-10-07", "2026-10-14"))

    trend = trend_of(client, zarzad, otif)

    assert (trend["metric"]["inherited"], trend["metric"]["team"]["name"]) == (True, "CKI-P")
    assert [(p["meeting_id"], p["date"], p["value"], p["read_at"]) for p in trend["points"]] == [
        (first, "2026-10-07", None, None),
        (second, "2026-10-14", "92", {"meeting_id": tuesday, "date": "2026-10-13"}),
    ]
    latest = trend["points"][1]
    assert (latest["status"], latest["threshold"]["green_lo"]) == ("green", "90")
    assert trend["corrections"] == []
