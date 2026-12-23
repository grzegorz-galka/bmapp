"""One test per scenario of "An inherited metric's values are not recorded from the board that
inherits it" in specs/inherited-metrics/spec.md.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import MetricValue, MetricValueCorrection
from tests.integration.derivations_api import derive, derived_metric, errors_of
from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metrics_api import (
    add_metric,
    freeze_today,
    inherit,
    owning_and_inheriting,
    put_value,
)
from tests.integration.teams_api import add

MEMBER = "member.zarzad@pse.pl"


@pytest.fixture
def boards(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> tuple[str, str]:
    """CKI-P and Zarząd; today is Monday 2026-10-12."""
    freeze_today(monkeypatch)
    return owning_and_inheriting(client)


def test_a_member_records_an_inherited_metric(
    client: TestClient,
    client_as: Callable[[str], TestClient],
    session: Session,
    boards: tuple[str, str],
) -> None:
    """Scenario: A member records an inherited metric."""
    ckip, zarzad = boards
    add(client, zarzad, MEMBER)
    otif = inherit(client, zarzad, add_metric(client, ckip, "OTIF-Etap")["id"])
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    response = put_value(client_as(MEMBER), zarzad, meeting, otif["id"], value="92")

    assert (response.status_code, error_of(response)) == (409, (None, "metric.inherited"))
    session.expire_all()
    assert session.query(MetricValue).count() == 0


def test_an_administrator_corrects_an_inherited_metric(
    client: TestClient, session: Session, boards: tuple[str, str]
) -> None:
    """Scenario: An administrator corrects an inherited metric.

    The meeting of 30.09 is frozen by the 12th, when the 7th and the 14th
    are still open; the default client is an administrator.
    """
    ckip, zarzad = boards
    otif = inherit(client, zarzad, add_metric(client, ckip, "OTIF-Etap")["id"])
    frozen = open_meeting(client, zarzad, "2026-09-30")["id"]
    open_meeting(client, zarzad, "2026-10-07")
    open_meeting(client, zarzad, "2026-10-14")

    response = put_value(client, zarzad, frozen, otif["id"], value="94", reason="Typo")

    assert (response.status_code, error_of(response)) == (409, (None, "metric.inherited"))
    session.expire_all()
    assert session.query(MetricValue).count() == 0
    assert session.query(MetricValueCorrection).count() == 0


def test_deriving_an_inherited_derived_metric(client: TestClient, boards: tuple[str, str]) -> None:
    """Scenario: Deriving an inherited derived metric."""
    ckip, zarzad = boards
    source = add_metric(client, ckip, "OTIF E: A")["id"]
    otif = derived_metric(client, ckip, "OTIF E", "mean", (ckip, source))
    inherit(client, zarzad, otif["id"])
    meeting = open_meeting(client, zarzad, "2026-10-14")["id"]

    response = derive(client, zarzad, meeting, otif["id"])

    assert (response.status_code, errors_of(response)) == (409, [(None, "metric.inherited")])
