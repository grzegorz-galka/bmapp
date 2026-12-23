"""One test per scenario of "The type an aggregate names" in specs/derived-metrics/spec.md."""

import uuid
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import (
    aggregate,
    aggregate_metric,
    budget_type,
    project_metric,
)
from tests.integration.derivations_api import derived, errors_of, set_derivation
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import change_type
from tests.integration.metrics_api import add_metric, freeze_today, metrics_of, record
from tests.integration.teams_api import LEADER_EMAIL, register

FIELD = "derivation.aggregate.metric_type_id"


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A team led by LEADER_EMAIL; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client)["id"])


def test_an_unknown_type(client: TestClient, team: str) -> None:
    """Scenario: An unknown type."""
    metric = add_metric(client, team)

    response = set_derivation(client, team, metric["id"], aggregate("sum", str(uuid.uuid4())))

    assert response.status_code == 404
    assert errors_of(response) == [(FIELD, "metric_type.not_found")]
    assert metrics_of(client, team) == [metric]


def test_a_retired_type_is_refused(client: TestClient, team: str) -> None:
    """Scenario: A retired type is refused. Also in place of the type an aggregate names now."""
    retired, current = budget_type(client, "Old"), budget_type(client, "Current")
    change_type(client, retired, retired=True)
    typed = add_metric(client, team)
    other = aggregate_metric(client, team, "sum", current)

    for metric in (typed, other):
        response = set_derivation(client, team, metric["id"], aggregate("sum", retired))

        assert response.status_code == 409
        assert errors_of(response) == [(FIELD, "metric_type.retired")]
    assert metrics_of(client, team) == [typed, other]


def test_a_type_retired_afterwards(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A type retired afterwards."""
    budget = budget_type(client)
    _, first = project_metric(client, team, "PRJ-042", budget)
    _, second = project_metric(client, team, "PRJ-051", budget)
    metric = aggregate_metric(client, team, "sum", budget)["id"]
    meeting = open_meeting(client, team, "2026-10-14")["id"]
    record(client, team, meeting, first, value="10")
    record(client, team, meeting, second, value="20")
    change_type(client, budget, retired=True)

    response = set_derivation(client_as(LEADER_EMAIL), team, metric, aggregate("mean", budget))

    assert response.status_code == 200, response.json()
    assert response.json()["derivation"]["kind"] == "mean"
    assert derived(client, team, meeting, metric)["value"] == "15"
