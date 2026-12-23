"""One test per scenario of "The sources an aggregate finds" in specs/derived-metrics/spec.md."""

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
    read_metric,
    statements,
)
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_linked_metric, detach, rag_status_type
from tests.integration.metrics_api import (
    board_of,
    freeze_today,
    inherit,
    metrics_of,
    owning_and_inheriting,
)
from tests.integration.project_metrics_api import change_metric, set_active
from tests.integration.projects_api import add_product, add_project
from tests.integration.teams_api import register


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A team; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client)["id"])


def test_a_new_project_is_counted(client: TestClient, team: str) -> None:
    """Scenario: A new project is counted."""
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]

    project_metric(client, team, "PRJ-042", budget)

    read = read_metric(client, team, total)["derivation"]
    assert found(read) == [("PRJ-042", "Health")]


def test_a_closed_project_drops_out(client: TestClient, team: str) -> None:
    """Scenario: A closed project drops out. Not even as one without a metric."""
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]
    # Found by the project's code, whatever the order they were added in or
    # its letter case.
    _, (closing, _), _ = (
        project_metric(client, team, code, budget) for code in ("PRJ-C", "PRJ-B", "prj-a")
    )
    assert [code for code, _ in found(read_metric(client, team, total)["derivation"])] == [
        "prj-a",
        "PRJ-B",
        "PRJ-C",
    ]

    set_active(client, team, "projects", closing, False)

    read = read_metric(client, team, total)["derivation"]
    assert [code for code, _ in found(read)] == ["prj-a", "PRJ-C"]
    assert gaps(read) == []


def test_a_retired_metric_drops_out(client: TestClient, team: str) -> None:
    """Scenario: A retired metric drops out."""
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]
    project_metric(client, team, "PRJ-042", budget)
    _, metric = project_metric(client, team, "PRJ-051", budget)

    change_metric(client, team, metric, retired=True)

    read = read_metric(client, team, total)["derivation"]
    assert found(read) == [("PRJ-042", "Health")]
    assert gaps(read) == ["PRJ-051"]


def test_a_detached_metric_drops_out(client: TestClient, team: str) -> None:
    """Scenario: A detached metric drops out."""
    budget = budget_type(client)
    total = aggregate_metric(client, team, "sum", budget)["id"]
    project_metric(client, team, "PRJ-042", budget)
    _, metric = project_metric(client, team, "PRJ-051", budget)

    assert detach(client, team, metric).status_code == 200

    read = read_metric(client, team, total)["derivation"]
    assert found(read) == [("PRJ-042", "Health")]


def test_a_hidden_metric_counts(client: TestClient, team: str) -> None:
    """Scenario: A hidden metric counts."""
    budget = budget_type(client)
    _, metric = project_metric(client, team, "PRJ-042", budget)
    assert read_metric(client, team, metric)["hidden"] is True

    total = aggregate_metric(client, team, "sum", budget)

    assert found(total["derivation"]) == [("PRJ-042", "Health")]


def test_only_the_scope_and_the_team(client: TestClient, team: str) -> None:
    """Scenario: Only the scope and the team. And the other way round, over all products."""
    budget = budget_type(client)
    other = register(client, "CKI-P", "lead.ckip@pse.pl")["id"]
    project_metric(client, team, "PRJ-042", budget)
    product_metric(client, team, "Customer portal", budget)
    add_linked_metric(client, team, budget, name="The board's own")
    project_metric(client, other, "PRJ-900", budget)

    over_projects = aggregate_metric(client, team, "sum", budget, name="Over projects")
    over_products = aggregate_metric(client, team, "sum", budget, "products", name="Over products")

    assert found(over_projects["derivation"]) == [("PRJ-042", "Health")]
    assert found(over_products["derivation"]) == [("Customer portal", "Health")]
    assert gaps(over_projects["derivation"]) == gaps(over_products["derivation"]) == []


def test_a_project_without_a_metric_of_the_type(client: TestClient, team: str) -> None:
    """Scenario: A project without a metric of the type. One of another type is none."""
    budget = budget_type(client)
    project_metric(client, team, "PRJ-042", budget)
    bare, _ = project_metric(client, team, "PRJ-050", budget_type(client, "Another type"))
    product = add_product(client, team, name="Customer portal")["id"]

    over_projects = aggregate_metric(client, team, "sum", budget, name="Over projects")
    over_products = aggregate_metric(client, team, "sum", budget, "products", name="Over products")

    assert found(over_projects["derivation"]) == [("PRJ-042", "Health")]
    assert over_projects["derivation"]["aggregate"]["without_metric"] == [
        {
            "project": {"id": bare, "code": "PRJ-050", "name": "Billing rewrite", "active": True},
            "product": None,
            "team": {"id": team, "name": "Platform"},
        }
    ]
    assert over_products["derivation"]["aggregate"]["without_metric"] == [
        {
            "project": None,
            "product": {"id": product, "name": "Customer portal", "active": True},
            "team": {"id": team, "name": "Platform"},
        }
    ]


def test_a_projects_metrics_are_ordered_by_name(client: TestClient, team: str) -> None:
    """Not a scenario: within the project, whatever the board's order is."""
    budget = budget_type(client)
    project, _ = project_metric(client, team, "PRJ-042", budget, "Phase two")
    add_linked_metric(client, team, budget, name="phase one", project_id=project)

    total = aggregate_metric(client, team, "sum", budget)

    assert found(total["derivation"]) == [("PRJ-042", "phase one"), ("PRJ-042", "Phase two")]


def test_aggregates_add_a_fixed_number_of_statements(
    client: TestClient, session: Session, team: str
) -> None:
    """Not a scenario: two for a board and for the settings, and none without an aggregate."""
    budget, rag = budget_type(client), rag_status_type(client)["id"]
    meeting = open_meeting(client, team, "2026-10-14")["id"]
    project_metric(client, team, "PRJ-001", budget)

    def cost() -> tuple[int, int]:
        costs = []
        for read in (
            lambda: board_of(client, team, meeting),
            lambda: metrics_of(client, team),
        ):
            # As in service, where each request starts with nothing loaded.
            session.expunge_all()
            costs.append(statements(session, read))
        return costs[0], costs[1]

    board, settings = cost()
    aggregate_metric(client, team, "sum", budget, name="One")
    with_one = cost()
    aggregate_metric(client, team, "mean", budget, "products", name="Two")
    aggregate_metric(client, team, "colour_count", rag, colour="red", name="Three")
    for index in range(2, 6):
        project_metric(client, team, f"PRJ-00{index}", budget)
        product_metric(client, team, f"Product {index}", budget)
        add_project(client, team, code=f"PRJ-10{index}")

    assert cost() == with_one == (board + 2, settings + 2)


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """CKI-P, whose projects' metrics Zarząd inherits; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return owning_and_inheriting(client)


def test_an_inherited_projects_metric_counts(client: TestClient, boards: tuple[str, str]) -> None:
    """Scenario: An inherited project's metric counts. Named with its owning team."""
    ckip, zarzad = boards
    rag = rag_status_type(client)["id"]
    for code in ("PRJ-050", "PRJ-010"):
        project_metric(client, zarzad, code, rag, "RAG Status")
    _, inherited = project_metric(client, ckip, "PRJ-042", rag, "RAG Status")
    project_metric(client, ckip, "PRJ-043", rag, "RAG Status")
    inherit(client, zarzad, inherited)

    red = aggregate_metric(client, zarzad, "colour_percentage", rag, colour="red")

    derivation = read_metric(client, zarzad, red["id"])["derivation"]
    assert [
        (code, s["team"]["name"])
        for (code, _), s in zip(found(derivation), derivation["sources"], strict=True)
    ] == [
        ("PRJ-010", "Zarząd"),
        ("PRJ-042", "CKI-P"),
        ("PRJ-050", "Zarząd"),
    ]
    assert gaps(derivation) == []


def test_an_inherited_project_without_a_metric_of_the_type(
    client: TestClient, boards: tuple[str, str]
) -> None:
    """Scenario: An inherited project without a metric of the type."""
    ckip, zarzad = boards
    rag = rag_status_type(client)["id"]
    project, budget = project_metric(
        client, ckip, "PRJ-042", budget_type(client), "Budget consumed"
    )
    inherit(client, zarzad, budget)

    red = aggregate_metric(client, zarzad, "colour_percentage", rag, colour="red")

    assert found(red["derivation"]) == []
    [gap] = red["derivation"]["aggregate"]["without_metric"]
    assert (gap["project"]["id"], gap["project"]["code"]) == (project, "PRJ-042")
    assert gap["team"] == {"id": ckip, "name": "CKI-P"}


def test_an_inherited_metric_retired_by_its_owning_team_drops_out(
    client: TestClient, boards: tuple[str, str]
) -> None:
    """Scenario: An inherited metric retired by its owning team drops out."""
    ckip, zarzad = boards
    rag = rag_status_type(client)["id"]
    project_metric(client, zarzad, "PRJ-050", rag, "RAG Status")
    _, inherited = project_metric(client, ckip, "PRJ-042", rag, "RAG Status")
    inherit(client, zarzad, inherited)
    red = aggregate_metric(client, zarzad, "colour_percentage", rag, colour="red")["id"]

    change_metric(client, ckip, inherited, retired=True)

    derivation = read_metric(client, zarzad, red)["derivation"]
    assert found(derivation) == [("PRJ-050", "RAG Status")]
    assert gaps(derivation) == ["PRJ-042"]


def test_inherited_sources_and_aggregates_add_a_fixed_number_of_statements(
    client: TestClient, session: Session, boards: tuple[str, str]
) -> None:
    """Not a scenario: aggregates of three teams find their sources in the same two statements.

    The board reads one more statement for any inherited metric at all, and
    one for the owning teams' meetings, whatever their number.
    """
    ckip, zarzad = boards
    bpw = str(register(client, "BPW", "lead.bpw@pse.pl")["id"])
    budget, rag = budget_type(client), rag_status_type(client)["id"]
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]
    aggregate_metric(client, zarzad, "sum", budget, name="One")
    inherit(client, zarzad, project_metric(client, ckip, "PRJ-001", budget)[1])

    def cost() -> tuple[int, int]:
        costs = []
        for read in (
            lambda: board_of(client, zarzad, meeting),
            lambda: metrics_of(client, zarzad),
        ):
            session.expunge_all()
            costs.append(statements(session, read))
        return costs[0], costs[1]

    with_one = cost()
    for index, team in enumerate((ckip, bpw)):
        inherit(
            client, zarzad, aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]
        )
        inherit(
            client, zarzad, project_metric(client, team, f"PRJ-01{index}", rag, "RAG Status")[1]
        )
        inherit(client, zarzad, product_metric(client, team, f"Product {index}", budget)[1])

    assert len(metrics_of(client, zarzad)) == 8
    assert cost() == with_one
