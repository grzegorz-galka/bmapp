"""A board whose aggregate falls back to the week before, for the fallback tests.

Today is Monday 2026-10-12. Zarząd's percentage of Red covers CKI-P's "PRJ-042",
whose "RAG Status" it inherits; CKI-P recorded Green at its meeting of
2026-10-06 and met on 2026-10-13 without recording it.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate_metric, project_metric
from tests.integration.derivations_api import derived
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import rag_status_type, record_rag
from tests.integration.metrics_api import freeze_today, inherit, owning_and_inheriting, record
from tests.integration.teams_api import add

MEMBER = "member.zarzad@pse.pl"


def falling_back(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """The teams, the inherited metric, the aggregate and the meetings named above."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    add(client, zarzad, MEMBER)
    rag = str(rag_status_type(client)["id"])
    _, inherited = project_metric(client, ckip, "PRJ-042", rag, "RAG Status")
    inherit(client, zarzad, inherited)
    red = aggregate_metric(client, zarzad, "colour_percentage", rag, colour="red")["id"]
    week_before = open_meeting(client, ckip, "2026-10-06")["id"]
    record_rag(client, ckip, week_before, inherited, "green")
    tuesday = open_meeting(client, ckip, "2026-10-13")["id"]
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]
    return {
        "ckip": ckip,
        "zarzad": zarzad,
        "rag": rag,
        "inherited": inherited,
        "red": red,
        "week_before": week_before,
        "tuesday": tuesday,
        "meeting": meeting,
    }


def save_derived(client: TestClient, boards: dict[str, str]) -> Any:
    """Derive the percentage and save it with the fallbacks of the answer."""
    zarzad, meeting, red = boards["zarzad"], boards["meeting"], boards["red"]
    answer = derived(client, zarzad, meeting, red)
    fallback = [
        {"metric_id": s["metric"]["id"], "meeting_id": s["meeting_id"]}
        for s in answer["sources"]
        if s["fallback"]
    ]
    return record(client, zarzad, meeting, red, value=answer["value"], fallback=fallback)


def clear_rag(client: TestClient, team_id: str, meeting_id: str, metric_id: str) -> None:
    """Remove a RAG metric's value at a meeting."""
    response = client.put(
        f"/teams/{team_id}/meetings/{meeting_id}/values/{metric_id}",
        json={"value": None, "manual_status": None, "rag": None, "comment": None},
    )
    assert response.status_code == 200, response.json()
