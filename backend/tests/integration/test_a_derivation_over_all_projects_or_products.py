"""One test per scenario of "A derivation over all projects or products".

In specs/derived-metrics/spec.md. What must hold for every aggregate - that
each way of reading its metric loads it, and that it and named sources leave
no trace of each other - is tested here too.
"""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import BoardMetric, Metric, MetricDerivationSource
from app.schemas import MetricDefinitionRead
from tests.integration.aggregates_api import (
    aggregate,
    aggregate_metric,
    budget_type,
    found,
    gaps,
    project_metric,
    read_metric,
)
from tests.integration.derivations_api import derivation, derived_metric, set_derivation
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_linked_metric, detach, rag_status_type
from tests.integration.metrics_api import (
    add_metric,
    board_of,
    freeze_today,
    metrics_of,
    put_layout,
    record,
    tile,
    trend_of,
)
from tests.integration.project_metrics_api import change_metric
from tests.integration.projects_api import add_project
from tests.integration.teams_api import LEADER_EMAIL, register


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A team led by LEADER_EMAIL; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client)["id"])


def test_a_sum_over_all_projects(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A sum over all projects."""
    budget = budget_type(client)
    _, source = project_metric(client, team, "PRJ-042", budget, "Budget")
    total = add_metric(client, team, "Total budget")

    response = set_derivation(client_as(LEADER_EMAIL), team, total["id"], aggregate("sum", budget))

    assert response.status_code == 200, response.json()
    read = response.json()["derivation"]
    assert read["kind"] == "sum"
    assert read["aggregate"] == {
        "scope": "projects",
        "metric_type": {"id": budget, "name": "Budget consumed", "value_domain": "number"},
        "colour": None,
        "without_metric": [],
    }
    [only] = read["sources"]
    assert (only["team"]["id"], only["metric"]["id"], only["weight"]) == (team, source, None)
    assert only["metric"]["project"]["code"] == "PRJ-042"
    assert read_metric(client, team, total["id"])["derivation"] == read


def test_a_percentage_of_red_projects_statuses(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A percentage of red projects' statuses."""
    rag = rag_status_type(client)["id"]
    share = add_metric(client, team, "Red statuses")

    response = set_derivation(
        client_as(LEADER_EMAIL),
        team,
        share["id"],
        aggregate("colour_percentage", rag, colour="red"),
    )

    assert response.status_code == 200, response.json()
    read = response.json()["derivation"]
    assert (read["kind"], read["aggregate"]["scope"], read["aggregate"]["colour"]) == (
        "colour_percentage",
        "projects",
        "red",
    )
    assert read["aggregate"]["metric_type"] == {
        "id": rag,
        "name": "RAG Status",
        "value_domain": "rag",
    }


@pytest.mark.parametrize("scope", ["projects", "products"])
def test_an_aggregate_with_nothing_to_cover_yet(client: TestClient, team: str, scope: str) -> None:
    """Scenario: An aggregate with nothing to cover yet."""
    metric = aggregate_metric(client, team, "sum", budget_type(client), scope)

    assert (metric["derivation"]["sources"], gaps(metric["derivation"])) == ([], [])
    assert metric["derivation"]["aggregate"]["scope"] == scope


def test_named_sources_become_an_aggregate(
    client: TestClient, client_as: Callable[[str], TestClient], session: Session, team: str
) -> None:
    """Scenario: Named sources become an aggregate."""
    budget = budget_type(client)
    project_metric(client, team, "PRJ-042", budget, "Budget")
    first, second = (add_metric(client, team, name)["id"] for name in ("First", "Second"))
    total = derived_metric(client, team, "Total", "sum", (team, first), (team, second))
    meeting = open_meeting(client, team, "2026-10-14")
    record(client, team, meeting["id"], total["id"], value="12")
    before = trend_of(client, team, total["id"])["points"]

    response = set_derivation(client_as(LEADER_EMAIL), team, total["id"], aggregate("sum", budget))

    assert response.status_code == 200, response.json()
    assert found(response.json()["derivation"]) == [("PRJ-042", "Budget")]
    assert trend_of(client, team, total["id"])["points"] == before
    # The named sources are gone, so they hold nothing in place any more.
    assert session.query(MetricDerivationSource).count() == 0
    assert client.delete(f"/teams/{team}/metrics/{first}").status_code == 204


@pytest.mark.parametrize("to_named", [True, False])
def test_an_aggregate_is_replaced_or_removed_whole(
    client: TestClient, session: Session, team: str, to_named: bool
) -> None:
    """Not a scenario: the other direction, and removing it. Nothing of the aggregate stays."""
    rag = rag_status_type(client)["id"]
    source = add_metric(client, team, "Source")["id"]
    metric = aggregate_metric(client, team, "colour_count", rag, colour="red")

    body = derivation("sum", (team, source)) if to_named else None
    response = set_derivation(client, team, metric["id"], body)

    assert response.status_code == 200, response.json()
    read = response.json()["derivation"]
    if to_named:
        assert (read["kind"], read["aggregate"], len(read["sources"])) == ("sum", None, 1)
    else:
        assert read is None
    stored = session.query(Metric).filter_by(name="Overall").one()
    assert (stored.aggregate_scope, stored.aggregate_metric_type_id, stored.aggregate_colour) == (
        None,
        None,
        None,
    )


def test_another_change_leaves_the_aggregate(client: TestClient, team: str) -> None:
    """Not a scenario: a derivation left out of a change is left alone, as before."""
    metric = aggregate_metric(client, team, "sum", budget_type(client))

    renamed = change_metric(client, team, metric["id"], name="Renamed")

    assert renamed["derivation"] == metric["derivation"]


def test_every_way_of_reading_a_metric_loads_its_aggregate(
    client: TestClient, session: Session, team: str
) -> None:
    """Not a scenario: each starts with an empty session, as each request does in service."""
    budget = budget_type(client)
    project_metric(client, team, "PRJ-042", budget, "Budget")
    add_project(client, team, code="PRJ-050")
    meeting = open_meeting(client, team, "2026-10-14")["id"]
    session.expunge_all()
    created = add_linked_metric(
        client, team, budget, name="Mean budget", derivation=aggregate("mean", budget)
    )
    metric = created["id"]
    expected = created["derivation"]
    assert (found(expected), gaps(expected)) == ([("PRJ-042", "Budget")], ["PRJ-050"])

    def listed() -> Any:
        return read_metric(client, team, metric)

    def arranged() -> Any:
        ids = [m["id"] for m in metrics_of(client, team)]
        session.expunge_all()
        assert put_layout(client, team, [], ids[::-1]).status_code == 204
        session.expunge_all()
        return listed()

    reads: list[Callable[[], Any]] = [
        listed,
        arranged,
        lambda: tile(board_of(client, team, meeting), metric)["metric"],
        lambda: trend_of(client, team, metric)["metric"],
        lambda: change_metric(client, team, metric, name="Renamed"),
        lambda: change_metric(client, team, metric, hidden=True),
        lambda: change_metric(client, team, metric, derivation=aggregate("mean", budget)),
        lambda: change_metric(client, team, metric, retired=True),
        lambda: change_metric(client, team, metric, retired=False),
        lambda: detach(client, team, metric).json(),
    ]
    for read in reads:
        session.expunge_all()
        assert read()["derivation"] == expected


def test_an_aggregate_never_loaded_cannot_be_read(
    client: TestClient, session: Session, team: str
) -> None:
    """Not a scenario: it would otherwise read as no derivation, or one with no sources."""
    aggregate_metric(client, team, "sum", budget_type(client))
    session.expunge_all()
    placement = session.query(BoardMetric).one()

    with pytest.raises(ValueError, match="was never loaded"):
        MetricDefinitionRead.model_validate(placement)
