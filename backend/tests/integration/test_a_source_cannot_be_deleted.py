"""One test per scenario of "A source cannot be deleted" in specs/derived-metrics/spec.md."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.derivations_api import (
    derive,
    derived,
    derived_metric,
    errors_of,
    weighted,
)
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import add_linked_metric, add_type, detach
from tests.integration.metrics_api import add_metric, freeze_today, metrics_of, record
from tests.integration.teams_api import register

LEADER = "lead.zarzad@pse.pl"


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """The team Zarząd, led by LEADER; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client, "Zarząd", LEADER)["id"])


@pytest.mark.parametrize("kind", ["delta", "weighted_mean"])
def test_deleting_a_source_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient], team: str, kind: str
) -> None:
    """Scenario: Deleting a source is refused."""
    source = add_metric(client, team, "Zatrudnienie")
    pair = (team, source["id"])
    delta = derived_metric(
        client,
        team,
        "Zatrudnienie delta",
        kind,
        *(weighted(pair) if kind == "weighted_mean" else [pair]),
    )
    before = metrics_of(client, team)

    response = client_as(LEADER).delete(f"/teams/{team}/metrics/{source['id']}")

    assert response.status_code == 409
    assert errors_of(response) == [(None, "metric.derivation_source")]
    assert metrics_of(client, team) == before
    # Once the derivation no longer reads it, it goes.
    client.delete(f"/teams/{team}/metrics/{delta['id']}")
    assert client_as(LEADER).delete(f"/teams/{team}/metrics/{source['id']}").status_code == 204


def test_a_retired_source_leaves_the_derivation_missing_a_number(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A retired source leaves the derivation missing a number."""
    kept = add_metric(client, team, "Kept")
    retired = add_metric(client, team, "Retired")
    total = derived_metric(client, team, "Total", "sum", (team, kept["id"]), (team, retired["id"]))
    meeting = open_meeting(client, team, "2026-10-14")
    record(client, team, meeting["id"], kept["id"], value="1")
    # Recorded before it was retired: a retired metric still gives no number.
    record(client, team, meeting["id"], retired["id"], value="2")

    retiring = client_as(LEADER).patch(
        f"/teams/{team}/metrics/{retired['id']}", json={"retired": True}
    )
    response = derive(client, team, meeting["id"], total["id"])

    assert retiring.status_code == 200
    assert response.status_code == 409
    assert errors_of(response) == [("sources[1]", "derivation.source_missing")]


def test_detaching_a_source_keeps_the_derivation(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: Detaching a source keeps the derivation."""
    availability = add_type(client, "Availability")
    source = add_linked_metric(client, team, availability["id"])
    mean = derived_metric(client, team, "Availability mean", "mean", (team, source["id"]))
    meeting = open_meeting(client, team, "2026-10-14")
    record(client, team, meeting["id"], source["id"], value="99.5")

    response = detach(client_as(LEADER), team, source["id"])

    assert response.status_code == 200, response.json()
    [kept] = [m for m in metrics_of(client, team) if m["id"] == mean["id"]]
    assert kept["derivation"] == mean["derivation"]
    assert derived(client, team, meeting["id"], mean["id"])["value"] == "99.5"
