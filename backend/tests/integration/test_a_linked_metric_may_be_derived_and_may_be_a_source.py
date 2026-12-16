"""One test per scenario of "A linked metric may be derived and may be a source".

In specs/derived-metrics/spec.md.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.derivations_api import derivation, derived, named_sources, set_derivation
from tests.integration.meetings_api import open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    linked_type,
)
from tests.integration.metrics_api import add_metric, freeze_today, record
from tests.integration.teams_api import register

LEADER = "lead.zarzad@pse.pl"


@pytest.fixture
def team(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """The team Zarząd, led by LEADER; today is Monday the 12th."""
    freeze_today(monkeypatch)
    return str(register(client, "Zarząd", LEADER)["id"])


def test_a_derived_metric_linked_to_a_type(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A derived metric linked to a type."""
    availability = add_type(client, "Availability")
    add_type_threshold(client, availability["id"], green="99", amber="98")
    sources = []
    for name, value in (("CKI-P", "99.5"), ("CKI-S", "97.5")):
        other = register(client, name, f"lead.{name.lower()}@pse.pl")["id"]
        source = add_linked_metric(client, other, availability["id"])
        meeting = open_meeting(client, other, "2026-10-13")
        record(client, other, meeting["id"], source["id"], value=value)
        sources.append((other, source["id"]))

    response = client_as(LEADER).post(
        f"/teams/{team}/metrics",
        json={
            "metric_type_id": availability["id"],
            "name": "Availability (all units)",
            "derivation": derivation("mean", *sources),
        },
    )

    assert response.status_code == 201, response.json()
    metric = response.json()
    assert metric["metric_type"] == linked_type(availability["id"], "Availability")
    assert metric["derivation"]["kind"] == "mean"
    meeting = open_meeting(client, team, "2026-10-14")
    value = derived(client, team, meeting["id"], metric["id"])["value"]
    assert value == "98.5"
    # Saved as an ordinary value, it is judged by the type's threshold.
    assert record(client, team, meeting["id"], metric["id"], value=value)["status"] == "amber"


def test_a_linked_metric_as_a_source(
    client: TestClient, client_as: Callable[[str], TestClient], team: str
) -> None:
    """Scenario: A linked metric as a source."""
    availability = add_type(client, "Availability")
    ckip = register(client, "CKI-P", "lead.cki-p@pse.pl")["id"]
    source = add_linked_metric(client, ckip, availability["id"])
    own = add_metric(client, team, "Availability (CKI-P)")
    theirs = open_meeting(client, ckip, "2026-10-13")
    record(client, ckip, theirs["id"], source["id"], value="99.2")

    response = set_derivation(
        client_as(LEADER), team, own["id"], derivation("sum", (ckip, source["id"]))
    )

    assert response.status_code == 200, response.json()
    assert named_sources(response.json()) == [("CKI-P", "Availability")]
    meeting = open_meeting(client, team, "2026-10-14")
    reading = derived(client, team, meeting["id"], own["id"])
    assert (reading["value"], reading["sources"][0]["meeting_id"]) == ("99.2", theirs["id"])
