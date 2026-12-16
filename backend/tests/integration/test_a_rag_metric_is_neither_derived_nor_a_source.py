"""One test per scenario of "A RAG metric is neither derived nor a source".

In specs/derived-metrics/spec.md, but for the source picker's.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.derivations_api import derivation, errors_of, set_derivation
from tests.integration.metric_types_api import add_rag_metric, rag_status_type
from tests.integration.metrics_api import add_metric, metrics_of
from tests.integration.teams_api import LEADER_EMAIL, register


def test_a_derivation_on_a_rag_metric_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A derivation on a RAG metric is refused."""
    team = register(client)["id"]
    source = add_metric(client, team, "Revenue")
    health = add_rag_metric(client, team)

    response = set_derivation(
        client_as(LEADER_EMAIL), team, health["id"], derivation("mean", (team, source["id"]))
    )

    assert response.status_code == 409
    assert errors_of(response) == [("derivation", "derivation.rag_metric")]
    assert metrics_of(client, team) == [source, health]


def test_a_derived_metric_linked_to_a_rag_type_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: A derived metric linked to a RAG type is refused."""
    team = register(client)["id"]
    source = add_metric(client, team, "Revenue")

    response = client_as(LEADER_EMAIL).post(
        f"/teams/{team}/metrics",
        json={
            "metric_type_id": rag_status_type(client)["id"],
            "derivation": derivation("sum", (team, source["id"])),
        },
    )

    assert response.status_code == 409
    assert errors_of(response) == [("derivation", "derivation.rag_metric")]
    assert metrics_of(client, team) == [source]


@pytest.mark.parametrize("kind", ["mean", "sum", "weighted_mean"])
def test_a_rag_source_is_refused(client: TestClient, kind: str) -> None:
    """Scenario: A RAG source is refused. By every kind with two sources."""
    team = register(client)["id"]
    number = add_metric(client, team, "Revenue")
    health = add_rag_metric(client, team)
    target = add_metric(client, team, "Target")
    body = derivation(kind, (team, number["id"]), (team, health["id"]))
    if kind == "weighted_mean":
        body = derivation(kind, (team, number["id"], "1"), (team, health["id"], "1"))

    changed = set_derivation(client, team, target["id"], body)
    created = client.post(
        f"/teams/{team}/metrics",
        json={"name": "New", "direction": "higher_is_better", "derivation": body},
    )

    for response in (changed, created):
        assert response.status_code == 422
        assert errors_of(response) == [("derivation.sources[1]", "derivation_source.rag_metric")]
    assert metrics_of(client, team) == [number, health, target]


def test_a_delta_of_a_rag_metric_is_refused(client: TestClient) -> None:
    """Not a scenario: a delta has one source, so it has no second one to refuse."""
    team = register(client)["id"]
    health = add_rag_metric(client, team)
    target = add_metric(client, team, "Target")

    response = set_derivation(client, team, target["id"], derivation("delta", (team, health["id"])))

    assert response.status_code == 422
    assert errors_of(response) == [("derivation.sources[0]", "derivation_source.rag_metric")]
