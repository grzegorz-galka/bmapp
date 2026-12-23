"""One test per scenario of "A named source is on its owning team's board".

In specs/derived-metrics/spec.md.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from tests.integration.derivations_api import (
    derivation,
    errors_of,
    named_sources,
    set_derivation,
)
from tests.integration.metrics_api import (
    ZARZAD_LEADER,
    add_metric,
    inherit,
    metrics_of,
    owning_and_inheriting,
)


@pytest.fixture
def otif(client: TestClient) -> tuple[str, str, str, str]:
    """CKI-P's "OTIF-Etap", inherited by Zarząd, and Zarząd's own "OTIF E" to derive."""
    ckip, zarzad = owning_and_inheriting(client)
    otif_etap = add_metric(client, ckip, "OTIF-Etap")["id"]
    inherit(client, zarzad, otif_etap)
    otif_e = add_metric(client, zarzad, "OTIF E")["id"]
    return ckip, zarzad, otif_etap, otif_e


def test_an_inherited_placement_is_not_a_source(
    client: TestClient,
    client_as: Callable[[str], TestClient],
    otif: tuple[str, str, str, str],
) -> None:
    """Scenario: An inherited placement is not a source."""
    _, zarzad, otif_etap, otif_e = otif
    before = metrics_of(client, zarzad)

    response = set_derivation(
        client_as(ZARZAD_LEADER), zarzad, otif_e, derivation("mean", (zarzad, otif_etap))
    )

    assert (response.status_code, errors_of(response)) == (
        422,
        [("derivation.sources[0]", "derivation_source.not_found")],
    )
    assert metrics_of(client, zarzad) == before


def test_the_owning_teams_board_is(
    client_as: Callable[[str], TestClient], otif: tuple[str, str, str, str]
) -> None:
    """Scenario: The owning team's board is."""
    ckip, zarzad, otif_etap, otif_e = otif

    response = set_derivation(
        client_as(ZARZAD_LEADER), zarzad, otif_e, derivation("mean", (ckip, otif_etap))
    )

    assert response.status_code == 200, response.json()
    assert named_sources(response.json()) == [("CKI-P", "OTIF-Etap")]
