"""One test per scenario of "A meeting's figures leave inherited metrics out"
in specs/dashboard/spec.md.

Today is pinned to Monday 12 October 2026 in the organization's zone.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.dashboard_api import VIEWER, dashboard_of, freeze_today
from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    inherit,
    owning_and_inheriting,
    record,
)
from tests.integration.teams_api import add


def test_an_inherited_metric_on_a_dashboard_row(
    client: TestClient, client_as: Callable[[str], TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: An inherited metric on a dashboard row.

    One of the inherited metrics has a value at CKI-P's meeting of the same week.
    """
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    add(client, zarzad, VIEWER)
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    own = [add_metric(client, zarzad, f"Metric {i:02}")["id"] for i in range(14)]
    for metric in own[:12]:
        record(client, zarzad, meeting, metric, value="1")
    for index in range(3):
        inherited = add_metric(client, ckip, f"Inherited {index}")["id"]
        inherit(client, zarzad, inherited)
    record(client, ckip, tuesday, inherited, value="1")

    (row,) = [m for m in dashboard_of(client_as(VIEWER))["meetings"] if m["team"] == "Zarząd"]

    assert (row["recorded"], row["total"]) == (12, 14)
    completeness = board_of(client, zarzad, meeting)["completeness"]
    assert (completeness["recorded"], completeness["total"]) == (12, 14)
