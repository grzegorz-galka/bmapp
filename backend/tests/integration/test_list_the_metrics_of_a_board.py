"""One test per scenario of "List the metrics of a board" in specs/metrics/spec.md."""

import datetime
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models import BoardMetric
from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    linked_type,
)
from tests.integration.metrics_api import (
    add_group,
    add_metric,
    add_threshold,
    freeze_today,
    metrics_of,
    placement,
)
from tests.integration.teams_api import register


def test_metrics_are_returned_in_display_order(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: Metrics are returned in display order."""
    freeze_today(monkeypatch, datetime.date(2026, 10, 12))
    team = register(client)
    quality = add_group(client, team["id"], "Quality")
    finance = add_group(client, team["id"], "Finance")
    add_metric(client, team["id"], "Morale")
    revenue = add_metric(client, team["id"], "Revenue", group_id=finance["id"])
    add_metric(client, team["id"], "Bugs", group_id=quality["id"])
    add_metric(client, team["id"], "Defects", group_id=quality["id"])
    add_threshold(client, team["id"], revenue["id"], "2026-01-01", green="95", amber="85")
    add_threshold(client, team["id"], revenue["id"], "2026-10-13", green="99", amber="90")

    metrics = metrics_of(client, team["id"])

    assert [(m["name"], *placement(m)) for m in metrics] == [
        ("Bugs", "Quality", 0),
        ("Defects", "Quality", 1),
        ("Revenue", "Finance", 0),
        ("Morale", None, 0),
    ]
    assert {m["metric_type"] for m in metrics} == {None}
    assert [m["threshold"] for m in (metrics[0], metrics[1], metrics[3])] == [None, None, None]
    # In force today, not the one that takes effect tomorrow.
    assert (metrics[2]["threshold"]["green_lo"], metrics[2]["threshold"]["amber_lo"]) == (
        "95",
        "85",
    )


def test_equal_positions_are_ordered_by_name(client: TestClient, session: Session) -> None:
    team = register(client)
    add_metric(client, team["id"], "beta")
    add_metric(client, team["id"], "Alpha")
    # Two additions racing could share a position; the name then decides.
    session.execute(
        update(BoardMetric).where(BoardMetric.team_id == uuid.UUID(team["id"])).values(position=0)
    )
    session.commit()

    assert [m["name"] for m in metrics_of(client, team["id"])] == ["Alpha", "beta"]


def test_a_retired_metric_is_listed_as_retired(client: TestClient) -> None:
    """Scenario: A retired metric is listed as retired."""
    team = register(client)
    add_metric(client, team["id"], "Active")
    retired = add_metric(client, team["id"], "Retired")
    client.patch(f"/teams/{team['id']}/metrics/{retired['id']}", json={"retired": True})

    metrics = metrics_of(client, team["id"])

    assert {m["name"]: m["retired"] for m in metrics} == {"Active": False, "Retired": True}


def test_a_hidden_metric_is_listed_as_hidden(client: TestClient) -> None:
    """Scenario: A hidden metric is listed as hidden."""
    team = register(client)
    add_metric(client, team["id"], "Zatrudnienie delta")
    hidden = add_metric(client, team["id"], "Zatrudnienie")
    client.patch(f"/teams/{team['id']}/metrics/{hidden['id']}", json={"hidden": True})

    metrics = metrics_of(client, team["id"])

    assert [(m["name"], m["hidden"], m["retired"]) for m in metrics] == [
        ("Zatrudnienie delta", False, False),
        ("Zatrudnienie", True, False),
    ]


def test_linked_and_unlinked_metrics_are_listed_together(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: Linked and unlinked metrics are listed together."""
    freeze_today(monkeypatch, datetime.date(2026, 10, 12))
    team = register(client)
    operations = add_group(client, team["id"], "Operations")
    availability = add_type(client, "Availability")
    add_type_threshold(client, availability["id"], "2026-01-01", green="99.5", amber="99")
    add_type_threshold(client, availability["id"], "2026-10-13", green="99.9", amber="99.5")
    linked = add_linked_metric(client, team["id"], availability["id"], group_id=operations["id"])
    own = add_metric(client, team["id"], "Revenue", group_id=operations["id"])

    first, second = metrics_of(client, team["id"])

    assert (first["id"], first["team_id"]) == (linked["id"], team["id"])
    assert first["metric_type"] == linked_type(availability["id"], "Availability")
    assert placement(first) == ("Operations", 0)
    assert (first["threshold"]["green_lo"], first["threshold"]["amber_lo"]) == ("99.5", "99")
    assert (second["id"], second["metric_type"]) == (own["id"], None)
    assert placement(second) == ("Operations", 1)


def test_a_team_that_does_not_exist(client: TestClient) -> None:
    response = client.get(f"/teams/{uuid.uuid4()}/metrics")

    assert response.status_code == 404
    assert error_of(response) == (None, "team.not_found")
