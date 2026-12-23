"""One test per scenario of "An aggregate is strict about its sources".

In specs/derived-metrics/spec.md.
"""

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate_metric, budget_type, project_metric
from tests.integration.derivations_api import derive, errors_of
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import rag_status_type, record_rag
from tests.integration.metrics_api import CKIP_LEADER, freeze_today, inherit, record
from tests.integration.projects_api import add_project
from tests.integration.teams_api import register


@pytest.fixture
def at_a_meeting(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """A team and its meeting of Wednesday the 14th; today is Monday the 12th."""
    freeze_today(monkeypatch)
    team = register(client)["id"]
    return team, open_meeting(client, team, "2026-10-14")["id"]


def test_two_projects_without_a_value(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: Two projects without a value."""
    team, meeting = at_a_meeting
    budget = budget_type(client)
    metrics = [project_metric(client, team, f"PRJ-{n}", budget)[1] for n in range(4)]
    record(client, team, meeting, metrics[0], value="10")
    record(client, team, meeting, metrics[2], value="0")
    total = aggregate_metric(client, team, "sum", budget)["id"]

    response = derive(client, team, meeting, total)

    assert response.status_code == 409
    assert errors_of(response) == [
        (f"sources[{metrics[1]}]", "derivation.source_missing"),
        (f"sources[{metrics[3]}]", "derivation.source_missing"),
    ]
    assert "value" not in response.json()


def test_a_comment_is_not_a_value(client: TestClient, at_a_meeting: tuple[str, str]) -> None:
    """Scenario: A comment is not a value."""
    team, meeting = at_a_meeting
    rag = rag_status_type(client)["id"]
    _, recorded = project_metric(client, team, "PRJ-1", rag)
    _, commented = project_metric(client, team, "PRJ-2", rag)
    record_rag(client, team, meeting, recorded, "green")
    record(client, team, meeting, commented, rag=None, comment="Not in yet")
    count = aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]

    response = derive(client, team, meeting, count)

    assert response.status_code == 409
    assert errors_of(response) == [(f"sources[{commented}]", "derivation.source_missing")]


@pytest.mark.parametrize("kind", ["sum", "mean", "colour_count", "colour_percentage"])
def test_nothing_to_derive_from(
    client: TestClient, at_a_meeting: tuple[str, str], kind: str
) -> None:
    """Scenario: Nothing to derive from."""
    team, meeting = at_a_meeting
    add_project(client, team, code="PRJ-050")
    by_colour = kind.startswith("colour")
    metric_type = rag_status_type(client)["id"] if by_colour else budget_type(client)
    metric = aggregate_metric(client, team, kind, metric_type, colour="red" if by_colour else None)

    response = derive(client, team, meeting, metric["id"])

    assert response.status_code == 409
    assert errors_of(response) == [(None, "derivation.no_sources")]


def test_an_inherited_source_with_no_value_in_either_week(
    client: TestClient, at_a_meeting: tuple[str, str]
) -> None:
    """Scenario: An inherited source with no value in either week.

    CKI-P met in both weeks and recorded nothing for it.
    """
    team, meeting = at_a_meeting
    ckip = register(client, "CKI-P", CKIP_LEADER)["id"]
    rag = rag_status_type(client)["id"]
    _, own = project_metric(client, team, "PRJ-050", rag)
    record_rag(client, team, meeting, own, "green")
    _, inherited = project_metric(client, ckip, "PRJ-042", rag)
    inherit(client, team, inherited)
    for date in ("2026-10-06", "2026-10-13"):
        open_meeting(client, ckip, date)
    count = aggregate_metric(client, team, "colour_count", rag, colour="red")["id"]

    response = derive(client, team, meeting, count)

    assert response.status_code == 409
    assert errors_of(response) == [(f"sources[{inherited}]", "derivation.source_missing")]
