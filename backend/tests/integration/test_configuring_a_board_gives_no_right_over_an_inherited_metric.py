"""One test per scenario of "Configuring a board gives no right over an inherited metric".

In specs/authorization/spec.md.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import MetricValue
from tests.integration.derivations_api import derivation
from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import add_linked_metric, add_type, detach
from tests.integration.metrics_api import (
    CKIP_LEADER,
    ZARZAD_LEADER,
    add_metric,
    add_threshold,
    board_of,
    freeze_today,
    inherit,
    metrics_of,
    owning_and_inheriting,
    put_value,
    record,
    thresholds_of,
    tile,
)
from tests.integration.teams_api import add

MEMBER = "member.zarzad@pse.pl"
THRESHOLD = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "95",
    "green_pct": "2",
    "amber_pct": "5",
}


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """CKI-P and Zarząd, neither of whose leaders belongs to the other; today is the 12th."""
    freeze_today(monkeypatch)
    return owning_and_inheriting(client)


def test_zarzads_leader_cannot_change_ckips_metric(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: Zarząd's leader cannot change CKI-P's metric."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap", unit="%")
    source = add_metric(client, ckip, "OTIF E: A")
    linked = add_linked_metric(client, ckip, add_type(client, "Availability")["id"])
    for metric in (otif, linked):
        inherit(client, zarzad, metric["id"])
    before = metrics_of(client, ckip)
    leader = client_as(ZARZAD_LEADER)
    base = f"/teams/{zarzad}/metrics"

    responses = [
        leader.patch(f"{base}/{otif['id']}", json={"unit": "pp"}),
        leader.post(f"{base}/{otif['id']}/thresholds", json=THRESHOLD),
        leader.patch(
            f"{base}/{otif['id']}", json={"derivation": derivation("mean", (ckip, source["id"]))}
        ),
        detach(leader, zarzad, linked["id"]),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (409, ("unit", "metric.inherited")),
        (409, (None, "metric.inherited")),
        (409, ("derivation", "metric.inherited")),
        (409, (None, "metric.inherited")),
    ]
    assert metrics_of(client, ckip) == before
    assert thresholds_of(client, ckip, otif["id"]) == []


def test_zarzads_member_cannot_record_ckips_value(
    client: TestClient,
    client_as: Callable[[str], TestClient],
    session: Session,
    boards: tuple[str, str],
) -> None:
    """Scenario: Zarząd's member cannot record CKI-P's value."""
    ckip, zarzad = boards
    add(client, zarzad, MEMBER)
    otif = inherit(client, zarzad, add_metric(client, ckip, "OTIF-Etap")["id"])
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    response = put_value(client_as(MEMBER), zarzad, meeting, otif["id"], value="92")

    assert (response.status_code, error_of(response)) == (409, (None, "metric.inherited"))
    session.expire_all()
    assert session.query(MetricValue).count() == 0


def test_stopping_inheriting_deletes_nothing(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: Stopping inheriting deletes nothing."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")
    add_threshold(client, ckip, otif["id"], target_value="95", green_pct="2", amber_pct="5")
    meeting = open_meeting(client, ckip, "2026-10-13")["id"]
    record(client, ckip, meeting, otif["id"], value="92")
    inherit(client, zarzad, otif["id"])
    before = (metrics_of(client, ckip), thresholds_of(client, ckip, otif["id"]))

    response = client_as(ZARZAD_LEADER).delete(f"/teams/{zarzad}/metrics/{otif['id']}")

    assert response.status_code == 204
    assert metrics_of(client, zarzad) == []
    assert (metrics_of(client, ckip), thresholds_of(client, ckip, otif["id"])) == before
    assert tile(board_of(client, ckip, meeting), otif["id"])["value"] == "92"


def test_the_owning_teams_leader_keeps_every_right(
    client: TestClient, client_as: Callable[[str], TestClient], boards: tuple[str, str]
) -> None:
    """Scenario: The owning team's leader keeps every right."""
    ckip, zarzad = boards
    otif = add_metric(client, ckip, "OTIF-Etap")
    inherit(client, zarzad, otif["id"])

    response = client_as(CKIP_LEADER).patch(
        f"/teams/{ckip}/metrics/{otif['id']}", json={"name": "OTIF"}
    )

    assert response.status_code == 200, response.json()
    assert [(m["name"], m["inherited"]) for m in metrics_of(client, zarzad)] == [("OTIF", True)]
