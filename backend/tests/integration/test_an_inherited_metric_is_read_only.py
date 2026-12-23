"""One test per scenario of "An inherited metric is read-only".

In specs/inherited-metrics/spec.md.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metrics_api import (
    ZARZAD_LEADER,
    add_group,
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
    placement,
    thresholds_of,
)
from tests.integration.teams_api import add, member_id

JAN = "jan@example.com"
ANNA = "anna@example.com"
THRESHOLD = {
    "effective_from": "2026-10-01",
    "reason": "Plan",
    "target_value": "95",
    "green_pct": "2",
    "amber_pct": "5",
}


@dataclass(frozen=True)
class _Inherited:
    """CKI-P's "OTIF-Etap", owned there by Anna, inherited by Zarząd into "Delivery"."""

    ckip: str
    zarzad: str
    metric: str
    delivery: str
    #: How CKI-P's board lists its metrics before anything is tried.
    owning_board: list[Any]


@pytest.fixture
def inherited(client: TestClient) -> _Inherited:
    ckip, zarzad = owning_and_inheriting(client)
    anna = member_id(add(client, ckip, ANNA), ANNA)
    otif = add_metric(client, ckip, "OTIF-Etap", owner_employee_id=anna)
    delivery = add_group(client, zarzad, "Delivery")["id"]
    inherit(client, zarzad, otif["id"], group_id=delivery)
    return _Inherited(ckip, zarzad, otif["id"], delivery, metrics_of(client, ckip))


def _patch(client: TestClient, at: _Inherited, **fields: Any) -> Any:
    return client.patch(f"/teams/{at.zarzad}/metrics/{at.metric}", json=fields)


def test_moved_and_hidden(
    client: TestClient, client_as: Callable[[str], TestClient], inherited: _Inherited
) -> None:
    """Scenario: Moved and hidden."""
    people = add_group(client, inherited.zarzad, "People")

    response = _patch(client_as(ZARZAD_LEADER), inherited, group_id=people["id"], hidden=True)

    assert response.status_code == 200, response.json()
    assert (placement(response.json()), response.json()["hidden"]) == (("People", 0), True)
    assert metrics_of(client, inherited.ckip) == inherited.owning_board


def test_an_owner_on_the_inheriting_board(
    client: TestClient, client_as: Callable[[str], TestClient], inherited: _Inherited
) -> None:
    """Scenario: An owner on the inheriting board."""
    jan = member_id(add(client, inherited.zarzad, JAN), JAN)

    response = _patch(client_as(ZARZAD_LEADER), inherited, owner_employee_id=jan)

    assert response.status_code == 200, response.json()
    assert response.json()["owner"]["email"] == JAN
    [owning] = metrics_of(client, inherited.ckip)
    assert owning["owner"]["email"] == ANNA
    assert metrics_of(client, inherited.ckip) == inherited.owning_board


def test_an_owner_from_outside_the_inheriting_team(
    client: TestClient, client_as: Callable[[str], TestClient], inherited: _Inherited
) -> None:
    """Scenario: An owner from outside the inheriting team."""
    [owning] = inherited.owning_board

    response = _patch(client_as(ZARZAD_LEADER), inherited, owner_employee_id=owning["owner"]["id"])

    assert (response.status_code, error_of(response)) == (
        409,
        ("owner_employee_id", "metric_owner.not_member"),
    )
    assert [m["owner"] for m in metrics_of(client, inherited.zarzad)] == [None]


def test_renaming_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient], inherited: _Inherited
) -> None:
    """Scenario: Renaming is refused.

    The name repeated unchanged is refused too: the receiving board sends none.
    """
    leader = client_as(ZARZAD_LEADER)

    responses = [
        _patch(leader, inherited, name="OTIF"),
        _patch(leader, inherited, name="OTIF-Etap", hidden=True),
    ]

    assert [(r.status_code, error_of(r)) for r in responses] == [
        (409, ("name", "metric.inherited"))
    ] * 2
    assert metrics_of(client, inherited.ckip) == inherited.owning_board
    assert [(m["name"], m["hidden"]) for m in metrics_of(client, inherited.zarzad)] == [
        ("OTIF-Etap", False)
    ]


def test_a_threshold_version_is_refused(client: TestClient, inherited: _Inherited) -> None:
    """Scenario: A threshold version is refused.

    The default client is an administrator.
    """
    response = client.post(
        f"/teams/{inherited.zarzad}/metrics/{inherited.metric}/thresholds", json=THRESHOLD
    )

    assert (response.status_code, error_of(response)) == (409, (None, "metric.inherited"))
    assert thresholds_of(client, inherited.ckip, inherited.metric) == []


def test_retiring_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient], inherited: _Inherited
) -> None:
    """Scenario: Retiring is refused."""
    response = _patch(client_as(ZARZAD_LEADER), inherited, retired=True)

    assert (response.status_code, error_of(response)) == (409, ("retired", "metric.inherited"))
    assert [m["retired"] for m in metrics_of(client, inherited.zarzad)] == [False]
    assert metrics_of(client, inherited.ckip) == inherited.owning_board
