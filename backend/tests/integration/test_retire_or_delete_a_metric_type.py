"""One test per scenario of "Retire or delete a metric type" in specs/metric-types/spec.md."""

import pytest
from fastapi.testclient import TestClient

from tests.integration.aggregates_api import aggregate_metric
from tests.integration.meetings_api import error_of, open_meeting
from tests.integration.metric_types_api import (
    add_linked_metric,
    add_type,
    add_type_threshold,
    catalogue,
    change_type,
    rag_status_type,
    type_thresholds_of,
)
from tests.integration.metrics_api import (
    board_of,
    freeze_today,
    metrics_of,
    record,
    tile,
)
from tests.integration.teams_api import register


def test_retiring_a_type_leaves_linked_metrics_alone(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Scenario: Retiring a type leaves linked metrics alone."""
    freeze_today(monkeypatch)
    metric_type = add_type(client, "Availability")
    add_type_threshold(client, metric_type["id"], green="99", amber="98")
    team = register(client)
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    meeting = open_meeting(client, team["id"], "2026-10-14")

    retired = change_type(client, metric_type["id"], retired=True)

    assert retired["retired"] is True
    [listed] = metrics_of(client, team["id"])
    assert (listed["id"], listed["retired"], listed["metric_type"]["id"]) == (
        metric["id"],
        False,
        metric_type["id"],
    )
    assert record(client, team["id"], meeting["id"], metric["id"], value="98.5")["status"] == (
        "amber"
    )
    assert tile(board_of(client, team["id"], meeting["id"]), metric["id"])["status"] == "amber"
    # Brought back, it is offered again.
    assert change_type(client, metric_type["id"], retired=False)["retired"] is False


def test_a_retired_type_cannot_be_chosen(client: TestClient) -> None:
    """Scenario: A retired type cannot be chosen."""
    metric_type = add_type(client, "Availability")
    change_type(client, metric_type["id"], retired=True)
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"metric_type_id": metric_type["id"]}
    )

    assert response.status_code == 409
    assert error_of(response) == ("metric_type_id", "metric_type.retired")
    assert metrics_of(client, team["id"]) == []


def test_an_unlinked_type_is_deleted(client: TestClient) -> None:
    """Scenario: An unlinked type is deleted."""
    metric_type = add_type(client, "Availability")
    add_type_threshold(client, metric_type["id"], green="99", amber="98")
    kept = add_type(client, "Latency", direction="lower_is_better")

    response = client.delete(f"/metric-types/{metric_type['id']}")

    assert response.status_code == 204
    assert catalogue(client) == [kept, rag_status_type(client)]
    gone = client.get(f"/metric-types/{metric_type['id']}/thresholds")
    assert (gone.status_code, error_of(gone)) == (404, (None, "metric_type.not_found"))


def test_deleting_a_linked_type_is_refused(client: TestClient) -> None:
    """Scenario: Deleting a linked type is refused."""
    metric_type = add_type(client, "Availability")
    version = add_type_threshold(client, metric_type["id"], green="99", amber="98")
    team = register(client)
    metric = add_linked_metric(client, team["id"], metric_type["id"])
    # Even while that metric is retired on its board.
    client.patch(f"/teams/{team['id']}/metrics/{metric['id']}", json={"retired": True})
    before = catalogue(client)

    response = client.delete(f"/metric-types/{metric_type['id']}")

    assert response.status_code == 409
    assert error_of(response) == (None, "metric_type.in_use")
    assert catalogue(client) == before
    assert type_thresholds_of(client, metric_type["id"]) == [version]


@pytest.mark.parametrize("retired", [False, True])
def test_deleting_a_type_an_aggregate_names_is_refused(client: TestClient, retired: bool) -> None:
    """Scenario: Deleting a type an aggregate names is refused. Even a metric retired since."""
    metric_type = add_type(client, "Availability")
    team = register(client)
    metric = aggregate_metric(client, team["id"], "sum", metric_type["id"])
    if retired:
        client.patch(f"/teams/{team['id']}/metrics/{metric['id']}", json={"retired": True})
    before = catalogue(client)

    response = client.delete(f"/metric-types/{metric_type['id']}")

    assert response.status_code == 409
    assert error_of(response) == (None, "metric_type.in_use")
    assert catalogue(client) == before
