"""One test per scenario of "Stop inheriting a metric" in specs/inherited-metrics/spec.md."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    ZARZAD_LEADER,
    add_metric,
    board_of,
    freeze_today,
    inherit,
    metrics_of,
    owning_and_inheriting,
    record,
    tile,
)


def test_an_inherited_metric_with_values_is_removed(
    client: TestClient, client_as: Callable[[str], TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: An inherited metric with values is removed."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")
    meeting = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, meeting, otif["id"], value="92")
    inherit(client, zarzad, otif["id"])
    owning_board = metrics_of(client, ckip)

    response = client_as(ZARZAD_LEADER).delete(f"/teams/{zarzad}/metrics/{otif['id']}")

    assert response.status_code == 204
    assert metrics_of(client, zarzad) == []
    assert metrics_of(client, ckip) == owning_board
    assert tile(board_of(client, ckip, meeting), otif["id"])["value"] == "92"
