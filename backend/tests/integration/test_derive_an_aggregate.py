"""One test per scenario of "Derive an aggregate" in specs/derived-metrics/spec.md."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.integration.aggregates_api import (
    aggregate_metric,
    budget_type,
    found,
    gaps,
    product_metric,
    project_metric,
    statements,
)
from tests.integration.derivations_api import derived
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_linked_metric, rag_status_type, record_rag
from tests.integration.metrics_api import board_of, freeze_today, record, tile
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register


@pytest.fixture
def at_a_meeting(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """A team and its meeting of Wednesday the 14th; today is Monday the 12th."""
    freeze_today(monkeypatch)
    team = register(client)["id"]
    return team, open_meeting(client, team, "2026-10-14")["id"]


def _projects_are(client: TestClient, at_a_meeting: tuple[str, str], *colours: str) -> list[str]:
    """A project for each colour, its RAG metric recorded so; returns the metrics' ids."""
    team, meeting = at_a_meeting
    rag = rag_status_type(client)["id"]
    metrics = []
    for index, colour in enumerate(colours):
        _, metric = project_metric(client, team, f"PRJ-{index}", rag)
        record_rag(client, team, meeting, metric, colour)
        metrics.append(metric)
    return metrics


def test_the_sum_over_three_projects(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: The sum over three projects."""
    team, meeting = at_a_meeting
    budget = budget_type(client)
    metrics = []
    for code, number in (("PRJ-1", "10"), ("PRJ-2", "20.5"), ("PRJ-3", "5")):
        _, metric = project_metric(client, team, code, budget)
        record(client, team, meeting, metric, value=number)
        metrics.append(metric)
    add_project(client, team, code="PRJ-4")
    total = aggregate_metric(client, team, "sum", budget)

    result = derived(client, team, meeting, total["id"])

    assert (result["value"], result["kind"]) == ("35.5", "sum")
    assert [
        (s["metric"]["id"], s["team"]["id"], s["meeting_id"], s["date"], s["value"], s["rag"])
        for s in result["sources"]
    ] == [
        (metric, team, meeting, "2026-10-14", number, None)
        for metric, number in zip(metrics, ["10", "20.5", "5"], strict=True)
    ]
    assert {(s["previous"], s["weight"]) for s in result["sources"]} == {(None, None)}
    # The same shape as the metric's own derivation, and the gap with it.
    assert result["aggregate"] == total["derivation"]["aggregate"]
    assert gaps(result) == ["PRJ-4"]
    assert tile(board_of(client, team, meeting), total["id"])["value"] is None


def test_the_mean_over_all_products(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: The mean over all products."""
    team, meeting = at_a_meeting
    availability = budget_type(client, "Availability")
    for product, number in (("Portal", "90"), ("Gateway", "95")):
        _, metric = product_metric(client, team, product, availability)
        record(client, team, meeting, metric, value=number)
    mean = aggregate_metric(client, team, "mean", availability, "products")["id"]

    result = derived(client, team, meeting, mean)

    assert result["value"] == "92.5"
    assert [product for product, _ in found(result)] == ["Gateway", "Portal"]


def test_the_count_of_one_colour(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: The count of one colour."""
    team, meeting = at_a_meeting
    metrics = _projects_are(client, at_a_meeting, "red", "green", "red")
    rag = rag_status_type(client)["id"]
    count = aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]

    result = derived(client, team, meeting, count)

    assert (result["value"], result["kind"]) == ("2", "colour_count")
    assert [(s["metric"]["id"], s["rag"], s["value"]) for s in result["sources"]] == [
        (metric, colour, None)
        for metric, colour in zip(metrics, ["red", "green", "red"], strict=True)
    ]


def test_the_percentage_of_one_colour(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: The percentage of one colour."""
    team, meeting = at_a_meeting
    _projects_are(client, at_a_meeting, "red", "green", "amber")
    rag = rag_status_type(client)["id"]
    share = aggregate_metric(client, team, "colour_percentage", rag, colour="red")["id"]

    assert derived(client, team, meeting, share)["value"] == "33.333333"


@pytest.mark.parametrize("kind", ["colour_count", "colour_percentage"])
def test_none_has_the_colour(client: TestClient, at_a_meeting: tuple[str, str], kind: str) -> None:
    """Scenario: None has the colour."""
    team, meeting = at_a_meeting
    _projects_are(client, at_a_meeting, "green", "green")
    rag = rag_status_type(client)["id"]
    metric = aggregate_metric(client, team, kind, rag, colour="red")["id"]

    assert derived(client, team, meeting, metric)["value"] == "0"


def test_a_project_with_two_metrics_of_the_type(
    client: TestClient, at_a_meeting: tuple[str, str]
) -> None:
    """Scenario: A project with two metrics of the type."""
    team, meeting = at_a_meeting
    _projects_are(client, at_a_meeting, "green", "green", "green")
    rag = rag_status_type(client)["id"]
    project, first = project_metric(client, team, "PRJ-9", rag)
    second = add_linked_metric(client, team, rag, name="Supplier", project_id=project)["id"]
    record_rag(client, team, meeting, first, "green")
    record_rag(client, team, meeting, second, "red")
    share = aggregate_metric(client, team, "colour_percentage", rag, colour="red")["id"]

    result = derived(client, team, meeting, share)

    assert (result["value"], len(result["sources"])) == ("20", 5)


def test_deriving_an_aggregate_takes_a_fixed_number_of_statements(
    client: TestClient, session: Session, at_a_meeting: tuple[str, str]
) -> None:
    team, meeting = at_a_meeting
    _projects_are(client, at_a_meeting, "red")
    rag = rag_status_type(client)["id"]
    count = aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]

    def cost() -> int:
        session.expunge_all()
        return statements(session, lambda: derived(client, team, meeting, count))

    over_one = cost()
    for index in range(1, 6):
        _, metric = project_metric(client, team, f"PRJ-1{index}", rag)
        record_rag(client, team, meeting, metric, "green")

    # The caller's employee lookup, then the metric, the meeting, the sources,
    # the team's projects and products, its meetings up to this week, the
    # statuses and the meeting dates.
    assert over_one == cost() == 8
