"""One test per scenario of "What can be inherited" in specs/inherited-metrics/spec.md."""

import uuid
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metrics_api import (
    ZARZAD_LEADER,
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
    post_inherited,
)
from tests.integration.project_metrics_api import add_metric_of, change_metric, set_active
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register

BPW_LEADER = "lead.bpw@pse.pl"


@pytest.fixture
def boards(client: TestClient) -> tuple[str, str]:
    """CKI-P, which owns the metrics, and Zarząd, which inherits them."""
    return owning_and_inheriting(client)


def test_the_boards_own_metric(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: The board's own metric."""
    _, zarzad = boards
    own = add_metric(client, zarzad, "OTIF E")

    response = post_inherited(client_as(ZARZAD_LEADER), zarzad, own["id"])

    assert (response.status_code, error_of(response)) == (
        422,
        ("metric_id", "metric_inherit.own_team"),
    )
    assert metrics_of(client, zarzad) == [own]


def test_inherited_twice(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: Inherited twice."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")
    leader = client_as(ZARZAD_LEADER)
    first = inherit(leader, zarzad, otif["id"])

    response = post_inherited(leader, zarzad, otif["id"], hidden=True)

    assert (response.status_code, error_of(response)) == (
        409,
        ("metric_id", "metric_inherit.duplicate"),
    )
    assert metrics_of(client, zarzad) == [first]


def test_a_retired_metric(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: A retired metric.

    A metric of an inactive project is retired on its owning board just the same.
    """
    ckip, zarzad = boards
    retired = add_metric(client, ckip, "Lead time")
    change_metric(client, ckip, retired["id"], retired=True)
    project = add_project(client, ckip, code="PRJ-042")
    budget = add_metric_of(client, ckip, "Budget consumed", project_id=project["id"])
    set_active(client, ckip, "projects", project["id"], False)
    leader = client_as(ZARZAD_LEADER)

    responses = [post_inherited(leader, zarzad, metric["id"]) for metric in (retired, budget)]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (409, ("metric_id", "metric_inherit.retired"))
    ] * 2
    assert metrics_of(client, zarzad) == []


def test_an_unknown_metric(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """An identifier that names no metric, or no team, is refused before anything else."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")

    response = post_inherited(client_as(ZARZAD_LEADER), zarzad, str(uuid.uuid4()))
    no_team = post_inherited(client, str(uuid.uuid4()), otif["id"])

    assert (response.status_code, error_of(response)) == (404, ("metric_id", "metric.not_found"))
    assert (no_team.status_code, error_of(no_team)) == (404, (None, "team.not_found"))


def test_no_chains(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: No chains."""
    ckip, zarzad = boards
    bpw = register(client, "BPW", BPW_LEADER)["id"]
    otif = add_metric(client, ckip, "OTIF-Etap")
    inherit(client_as(ZARZAD_LEADER), zarzad, otif["id"])

    inherited = inherit(client_as(BPW_LEADER), bpw, otif["id"])
    stopped = client_as(ZARZAD_LEADER).delete(f"/teams/{zarzad}/metrics/{otif['id']}")

    assert inherited["team"] == {"id": ckip, "name": "CKI-P"}
    assert stopped.status_code == 204
    assert metrics_of(client, zarzad) == []
    assert metrics_of(client, bpw) == [inherited]
