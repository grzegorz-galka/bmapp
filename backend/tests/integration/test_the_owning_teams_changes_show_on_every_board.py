"""One test per scenario of "The owning team's changes show on every board"
in specs/inherited-metrics/spec.md.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    inherit,
    metrics_of,
    owning_and_inheriting,
)
from tests.integration.project_metrics_api import add_metric_of, change_metric, set_active
from tests.integration.projects_api import add_project


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str, str]:
    """CKI-P, Zarząd, and Zarząd's meeting of 2026-10-14."""
    freeze_today(monkeypatch)
    ckip, zarzad = owning_and_inheriting(client)
    return ckip, zarzad, str(open_meeting(client, zarzad, "2026-10-14")["id"])


def _shown(client: TestClient, team: str, meeting: str) -> list[str]:
    return [entry["metric"]["name"] for entry in board_of(client, team, meeting)["metrics"]]


def test_a_rename_shows(client: TestClient, boards: tuple[str, str, str]) -> None:
    """Scenario: A rename shows."""
    ckip, zarzad, meeting = boards
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    inherit(client, zarzad, otif)

    change_metric(client, ckip, otif, name="OTIF Etap II")

    assert _shown(client, zarzad, meeting) == ["OTIF Etap II"]


def test_retired_by_its_owning_team(client: TestClient, boards: tuple[str, str, str]) -> None:
    """Scenario: Retired by its owning team."""
    ckip, zarzad, meeting = boards
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    inherit(client, zarzad, otif)

    change_metric(client, ckip, otif, retired=True)

    assert [(m["name"], m["retired"]) for m in metrics_of(client, zarzad)] == [("OTIF-Etap", True)]
    assert _shown(client, zarzad, meeting) == []


def test_an_inactive_project(client: TestClient, boards: tuple[str, str, str]) -> None:
    """Scenario: An inactive project."""
    ckip, zarzad, meeting = boards
    project = add_project(client, ckip, code="PRJ-042")["id"]
    budget = add_metric_of(client, ckip, "Budget consumed", project_id=project)["id"]
    inherit(client, zarzad, budget)

    set_active(client, ckip, "projects", project, False)
    while_inactive = (
        [m["retired"] for m in metrics_of(client, zarzad)],
        _shown(client, zarzad, meeting),
    )
    set_active(client, ckip, "projects", project, True)

    assert while_inactive == ([True], [])
    assert [m["retired"] for m in metrics_of(client, zarzad)] == [False]
    assert _shown(client, zarzad, meeting) == ["Budget consumed"]
