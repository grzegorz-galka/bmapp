"""One test per scenario of "An aggregate fits its kind and its type".

In specs/derived-metrics/spec.md. Each refusal is tried on a new metric and on
an existing one, which it leaves unchanged.
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate, budget_type
from tests.integration.derivations_api import derivation, errors_of, set_derivation, sources
from tests.integration.metric_types_api import rag_status_type
from tests.integration.metrics_api import add_metric, metrics_of
from tests.integration.project_metrics_api import post_metric_of
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register


@pytest.fixture
def team(client: TestClient) -> str:
    return str(register(client)["id"])


def _refused(client: TestClient, team: str, body: dict[str, Any], field: str, code: str) -> None:
    target = add_metric(client, team, "Target")
    before = metrics_of(client, team)

    changed = set_derivation(client, team, target["id"], body)
    created = client.post(
        f"/teams/{team}/metrics",
        json={"name": "New", "direction": "higher_is_better", "derivation": body},
    )

    for response in (changed, created):
        assert response.status_code == 422
        assert errors_of(response) == [(field, code)]
    assert metrics_of(client, team) == before


def test_an_aggregate_beside_named_sources(client: TestClient, team: str) -> None:
    """Scenario: An aggregate beside named sources."""
    source = add_metric(client, team, "Source")["id"]
    body = aggregate("sum", budget_type(client)) | {"sources": sources((team, source))}

    _refused(client, team, body, "derivation.aggregate", "derivation_aggregate.with_sources")


@pytest.mark.parametrize("kind", ["weighted_mean", "delta"])
def test_no_weights_and_no_delta(client: TestClient, team: str, kind: str) -> None:
    """Scenario: No weights and no delta."""
    body = aggregate(kind, budget_type(client))

    _refused(client, team, body, "derivation.kind", "derivation_aggregate.kind")


@pytest.mark.parametrize(
    ("kind", "over_rag"),
    [("mean", True), ("sum", True), ("colour_count", False), ("colour_percentage", False)],
)
def test_the_kind_does_not_fit_the_type(
    client: TestClient, team: str, kind: str, over_rag: bool
) -> None:
    """Scenario: The kind does not fit the type."""
    metric_type = rag_status_type(client)["id"] if over_rag else budget_type(client)
    body = aggregate(kind, metric_type, colour=None if over_rag else "red")

    _refused(client, team, body, "derivation.kind", "derivation_aggregate.kind")


def test_a_colour_kind_with_named_sources(client: TestClient, team: str) -> None:
    """Scenario: A colour kind with named sources."""
    source = add_metric(client, team, "Source")["id"]
    body = derivation("colour_count", (team, source))

    _refused(client, team, body, "derivation.kind", "derivation_aggregate.kind")


@pytest.mark.parametrize("kind", ["colour_percentage", "colour_count"])
def test_a_colour_is_missing(client: TestClient, team: str, kind: str) -> None:
    """Scenario: A colour is missing."""
    body = aggregate(kind, rag_status_type(client)["id"])

    _refused(
        client, team, body, "derivation.aggregate.colour", "derivation_aggregate.colour_required"
    )


@pytest.mark.parametrize("kind", ["sum", "mean"])
def test_a_colour_that_has_no_meaning(client: TestClient, team: str, kind: str) -> None:
    """Scenario: A colour that has no meaning."""
    body = aggregate(kind, budget_type(client), colour="red")

    _refused(
        client, team, body, "derivation.aggregate.colour", "derivation_aggregate.colour_not_allowed"
    )


@pytest.mark.parametrize("kind", ["sum", "colour_count"])
def test_neither_an_aggregate_nor_sources(client: TestClient, team: str, kind: str) -> None:
    """Not a scenario: with nothing to work from, the number of sources is what is wrong."""
    _refused(client, team, {"kind": kind}, "derivation.sources", "derivation.source_count")


def test_a_projects_metric_is_no_aggregate(client: TestClient, team: str) -> None:
    """Not a scenario: so an aggregate can never find itself, or another derived metric."""
    project = add_project(client, team)["id"]

    response = post_metric_of(
        client, team, project_id=project, derivation=aggregate("sum", budget_type(client))
    )

    assert response.status_code == 409
    assert errors_of(response) == [("derivation", "derivation.project_metric")]
