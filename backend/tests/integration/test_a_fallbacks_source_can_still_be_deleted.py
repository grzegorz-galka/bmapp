"""One test per scenario of "A fallback's source can still be deleted"
in specs/derived-metrics/spec.md. The board is `fallbacks_api.falling_back`'s.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.fallbacks_api import clear_rag, falling_back, save_derived
from tests.integration.metrics_api import board_of, tile


def test_the_source_meeting_is_deleted(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Scenario: The source meeting is deleted."""
    boards = falling_back(client, monkeypatch)
    ckip, zarzad, meeting, red = boards["ckip"], boards["zarzad"], boards["meeting"], boards["red"]
    saved = save_derived(client, boards)
    assert saved["fallback"]

    clear_rag(client, ckip, boards["week_before"], boards["inherited"])
    response = client.delete(f"/teams/{ckip}/meetings/{boards['week_before']}")

    assert response.status_code == 204
    entry = tile(board_of(client, zarzad, meeting), red)
    assert (entry["value"], entry["fallback"]) == (saved["value"], [])
