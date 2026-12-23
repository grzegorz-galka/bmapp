"""One test per scenario of "Inherit another team's metric" in specs/inherited-metrics/spec.md."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate_metric, budget_type, found, project_metric
from tests.integration.derivations_api import derived_metric, named_sources
from tests.integration.metrics_api import (
    ZARZAD_LEADER,
    add_group,
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
    placement,
)
from tests.integration.project_metrics_api import add_metric_of
from tests.integration.projects_api import add_project


@pytest.fixture
def boards(client: TestClient) -> tuple[str, str]:
    """CKI-P, which owns the metrics, and Zarząd, which inherits them."""
    return owning_and_inheriting(client)


def test_a_regular_metric_is_inherited(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: A regular metric is inherited."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")
    delivery = add_group(client, zarzad, "Delivery")
    add_metric(client, zarzad, "Lead time", group_id=delivery["id"])

    inherited = inherit(client_as(ZARZAD_LEADER), zarzad, otif["id"], group_id=delivery["id"])

    assert (inherited["id"], inherited["team_id"], inherited["inherited"]) == (
        otif["id"],
        zarzad,
        True,
    )
    assert inherited["team"] == {"id": ckip, "name": "CKI-P"}
    listed = metrics_of(client, zarzad)
    assert [(m["name"], placement(m), m["inherited"]) for m in listed] == [
        ("Lead time", ("Delivery", 0), False),
        ("OTIF-Etap", ("Delivery", 1), True),
    ]
    assert listed[0]["team"] == {"id": zarzad, "name": "Zarząd"}
    assert listed[1] == inherited


def test_a_derived_metric_is_inherited(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: A derived metric is inherited."""
    ckip, zarzad = boards
    units = [add_metric(client, ckip, f"OTIF E: {unit}")["id"] for unit in ("A", "B", "C")]
    otif = derived_metric(client, ckip, "OTIF E", "mean", *((ckip, unit) for unit in units))

    inherited = inherit(client_as(ZARZAD_LEADER), zarzad, otif["id"])

    assert (inherited["inherited"], inherited["team"]["name"]) == (True, "CKI-P")
    assert inherited["derivation"] == otif["derivation"]
    assert named_sources(inherited) == [
        ("CKI-P", "OTIF E: A"),
        ("CKI-P", "OTIF E: B"),
        ("CKI-P", "OTIF E: C"),
    ]


def test_an_aggregate_is_inherited_beside_the_boards_own(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """An inherited aggregate finds its sources among its owning team's projects.

    Read on a board with an aggregate of its own, over the same type.
    """
    ckip, zarzad = boards
    budget = budget_type(client)
    project_metric(client, ckip, "PRJ-042", budget)
    project_metric(client, zarzad, "PRJ-050", budget)
    owning = aggregate_metric(client, ckip, "sum", budget, name="Budget (CKI-P)")
    aggregate_metric(client, zarzad, "sum", budget, name="Budget (Zarząd)")

    inherit(client_as(ZARZAD_LEADER), zarzad, owning["id"])

    listed = {m["name"]: m for m in metrics_of(client, zarzad)}
    assert listed["Budget (CKI-P)"]["derivation"] == owning["derivation"]
    assert found(listed["Budget (CKI-P)"]["derivation"]) == [("PRJ-042", "Health")]
    assert found(listed["Budget (Zarząd)"]["derivation"]) == [("PRJ-050", "Health")]


def test_a_projects_metric_is_inherited(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: A project's metric is inherited."""
    ckip, zarzad = boards
    project = add_project(client, ckip, code="PRJ-042")
    budget = add_metric_of(client, ckip, "Budget consumed", project_id=project["id"])

    inherited = inherit(client_as(ZARZAD_LEADER), zarzad, budget["id"])

    assert (inherited["inherited"], inherited["team"]["name"]) == (True, "CKI-P")
    assert (inherited["project"]["id"], inherited["project"]["code"]) == (project["id"], "PRJ-042")
    # Shown, as asked by default, though it arrived hidden on its own board.
    assert (budget["hidden"], inherited["hidden"]) == (True, False)


def test_a_metric_inherited_hidden(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: A metric inherited hidden."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")

    inherited = inherit(client_as(ZARZAD_LEADER), zarzad, otif["id"], hidden=True)

    assert inherited["hidden"] is True
    assert [m["hidden"] for m in metrics_of(client, zarzad)] == [True]
    assert [m["hidden"] for m in metrics_of(client, ckip)] == [False]
