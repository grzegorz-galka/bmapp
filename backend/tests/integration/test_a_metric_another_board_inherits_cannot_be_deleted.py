"""One test per scenario of "A metric another board inherits cannot be deleted".

In specs/inherited-metrics/spec.md.
"""

from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metrics_api import (
    CKIP_LEADER,
    ZARZAD_LEADER,
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
)


def test_deleting_an_inherited_metric_is_refused(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: Deleting an inherited metric is refused."""
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")
    inherited = inherit(client, zarzad, otif["id"])

    response = client_as(CKIP_LEADER).delete(f"/teams/{ckip}/metrics/{otif['id']}")

    assert (response.status_code, error_of(response)) == (
        409,
        (None, "metric.inherited_elsewhere"),
    )
    assert metrics_of(client, ckip) == [otif]
    assert metrics_of(client, zarzad) == [inherited]


def test_deleting_once_no_longer_inherited(
    client: TestClient, client_as: Callable[[str], TestClient]
) -> None:
    """Scenario: Deleting once no longer inherited."""
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")
    inherit(client, zarzad, otif["id"])
    owning_leader = client_as(CKIP_LEADER)
    refused = owning_leader.delete(f"/teams/{ckip}/metrics/{otif['id']}")
    client_as(ZARZAD_LEADER).delete(f"/teams/{zarzad}/metrics/{otif['id']}")

    response = owning_leader.delete(f"/teams/{ckip}/metrics/{otif['id']}")

    assert refused.status_code == 409
    assert response.status_code == 204
    assert metrics_of(client, ckip) == []
