"""One test per scenario of "An aggregate at a closed meeting" in specs/derived-metrics/spec.md."""

import datetime
from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Metric, Product, Project
from tests.integration.aggregates_api import (
    added_on,
    aggregate_metric,
    budget_type,
    found,
    gaps,
    product_metric,
    project_metric,
)
from tests.integration.derivations_api import derive, derived, errors_of
from tests.integration.meetings_api import open_meeting
from tests.integration.metrics_api import board_of, freeze_today, record
from tests.integration.projects_api import add_product, add_project
from tests.integration.teams_api import register


@dataclass(frozen=True)
class _Closed:
    """A sum over two projects recorded as 10 and 20 at the meeting of 7.10, closed by now."""

    team: str
    meeting: str
    budget: str
    total: str


@pytest.fixture
def closed(client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch) -> _Closed:
    """The team has since met on 14.10 and 21.10; today is the 22nd."""
    team = register(client)["id"]
    meeting = open_meeting(client, team, "2026-10-07")["id"]
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]
    freeze_today(monkeypatch, datetime.date(2026, 10, 7))
    for code, number in (("PRJ-1", "10"), ("PRJ-2", "20")):
        project, metric = project_metric(client, team, code, budget)
        added_on(session, Project, project, "2026-09-01T10:00+02:00")
        added_on(session, Metric, metric, "2026-09-01T10:00+02:00")
        record(client, team, meeting, metric, value=number)
    open_meeting(client, team, "2026-10-14")
    open_meeting(client, team, "2026-10-21")
    freeze_today(monkeypatch, datetime.date(2026, 10, 22))
    return _Closed(team, meeting, budget, total)


def test_a_project_added_after_a_closed_meeting(
    client: TestClient, session: Session, closed: _Closed
) -> None:
    """Scenario: A project added after a closed meeting."""
    project, metric = project_metric(client, closed.team, "PRJ-3", closed.budget)
    added_on(session, Project, project, "2026-10-20T10:00+02:00")
    added_on(session, Metric, metric, "2026-10-20T10:00+02:00")

    result = derived(client, closed.team, closed.meeting, closed.total)

    assert result["value"] == "30"
    assert [code for code, _ in found(result)] == ["PRJ-1", "PRJ-2"]
    assert gaps(result) == []


def test_a_metric_added_later_that_has_a_value_there(
    client: TestClient, session: Session, closed: _Closed
) -> None:
    """Scenario: A metric added later that has a value there."""
    _, metric = project_metric(client, closed.team, "PRJ-3", closed.budget)
    added_on(session, Metric, metric, "2026-10-20T10:00+02:00")
    record(client, closed.team, closed.meeting, metric, value="5", reason="Found in the minutes")

    result = derived(client, closed.team, closed.meeting, closed.total)

    assert result["value"] == "35"
    assert [code for code, _ in found(result)] == ["PRJ-1", "PRJ-2", "PRJ-3"]


def test_an_older_metric_with_no_value_at_a_closed_meeting(
    client: TestClient, session: Session, closed: _Closed
) -> None:
    """Scenario: An older metric with no value at a closed meeting.

    Inactive then and active again now: nothing kept tells the two apart from a
    project active all along whose value was not recorded, and either is left out.
    """
    project, metric = project_metric(client, closed.team, "PRJ-3", closed.budget)
    added_on(session, Project, project, "2026-09-01T10:00+02:00")
    added_on(session, Metric, metric, "2026-09-01T10:00+02:00")
    url = f"/teams/{closed.team}/projects/{project}"
    assert client.patch(url, json={"active": False}).status_code == 200
    assert client.patch(url, json={"active": True}).status_code == 200

    result = derived(client, closed.team, closed.meeting, closed.total)

    assert result["value"] == "30"
    assert [code for code, _ in found(result)] == ["PRJ-1", "PRJ-2"]
    assert gaps(result) == []


def test_a_project_added_while_the_meeting_can_be_edited(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: A project added while the meeting can be edited."""
    tuesday = datetime.date(2026, 10, 13)
    freeze_today(monkeypatch, tuesday)
    team = register(client)["id"]
    monday = open_meeting(client, team, "2026-10-12")["id"]
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]
    _, earlier = project_metric(client, team, "PRJ-1", budget)
    added_on(session, Metric, earlier, "2026-09-01T10:00+02:00")
    record(client, team, monday, earlier, value="10")
    _, metric = project_metric(client, team, "PRJ-2", budget)
    added_on(session, Metric, metric, "2026-10-13T10:00+02:00")

    response = derive(client, team, monday, total)

    assert response.status_code == 409
    assert errors_of(response) == [(f"sources[{metric}]", "derivation.source_missing")]
    missing = board_of(client, team, monday)["completeness"]["missing"]
    assert [entry["metric_id"] for entry in missing] == [total, metric]


def test_a_later_project_is_not_a_gap(
    client: TestClient, session: Session, closed: _Closed
) -> None:
    """Scenario: A later project is not a gap. One that was there at the time still is."""
    earlier = add_project(client, closed.team, code="PRJ-3")["id"]
    added_on(session, Project, earlier, "2026-10-07T10:00+02:00")
    later = add_project(client, closed.team, code="PRJ-4")["id"]
    added_on(session, Project, later, "2026-10-20T10:00+02:00")

    result = derived(client, closed.team, closed.meeting, closed.total)

    assert (result["value"], gaps(result)) == ("30", ["PRJ-3"])


def test_a_later_product_is_not_a_gap_either(
    client: TestClient, session: Session, closed: _Closed
) -> None:
    """Not a scenario: the requirement says a project or product."""
    over_products = aggregate_metric(
        client, closed.team, "sum", closed.budget, "products", name="Over products"
    )["id"]
    _, metric = product_metric(client, closed.team, "Portal", closed.budget)
    record(client, closed.team, closed.meeting, metric, value="5", reason="Found in the minutes")
    later = add_product(client, closed.team, name="Gateway")["id"]
    added_on(session, Product, later, "2026-10-20T10:00+02:00")

    result = derived(client, closed.team, closed.meeting, over_products)

    assert (result["value"], gaps(result)) == ("5", [])


def test_everything_was_added_later(client: TestClient, session: Session, closed: _Closed) -> None:
    """Not a scenario: with every source left out there is nothing to derive from."""
    later = budget_type(client, "Later type")
    metric = aggregate_metric(client, closed.team, "sum", later, name="Later")["id"]
    _, source = project_metric(client, closed.team, "PRJ-3", later)
    added_on(session, Metric, source, "2026-10-20T10:00+02:00")

    response = derive(client, closed.team, closed.meeting, metric)

    assert response.status_code == 409
    assert errors_of(response) == [(None, "derivation.no_sources")]
