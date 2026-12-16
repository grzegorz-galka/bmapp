"""One test per scenario of "Define a board's metric" in specs/metrics/spec.md."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.integration.meetings_api import error_of
from tests.integration.metrics_api import add_group, add_metric, metrics_of, placement
from tests.integration.project_metrics_api import add_metric_of
from tests.integration.projects_api import add_project
from tests.integration.teams_api import add, member_id, register

MEMBER = "member@example.com"


def test_a_metric_is_added(client: TestClient) -> None:
    """Scenario: A metric is added."""
    team = register(client)
    finance = add_group(client, team["id"], "Finance")

    metric = add_metric(
        client,
        team["id"],
        "Revenue",
        unit="mln zł",
        decimals=1,
        direction="higher_is_better",
        group_id=finance["id"],
    )

    uuid.UUID(metric["id"])
    assert {k: metric[k] for k in ("name", "unit", "decimals", "direction", "group")} == {
        "name": "Revenue",
        "unit": "mln zł",
        "decimals": 1,
        "direction": "higher_is_better",
        "group": {"id": finance["id"], "name": "Finance", "position": 0},
    }
    assert (metric["threshold"], metric["retired"], metric["team_id"]) == (None, False, team["id"])
    # Linked to no metric type.
    assert metric["metric_type"] is None


def test_a_new_metric_is_placed_last_in_its_group(client: TestClient) -> None:
    """Scenario: A new metric is placed last in its group."""
    team = register(client)
    quality = add_group(client, team["id"], "Quality")
    add_metric(client, team["id"], "Bugs", group_id=quality["id"])
    add_metric(client, team["id"], "Defects", group_id=quality["id"])
    add_metric(client, team["id"], "Morale")

    grouped = add_metric(client, team["id"], "Incidents", group_id=quality["id"])
    ungrouped = add_metric(client, team["id"], "Revenue")

    assert placement(grouped) == ("Quality", 2)
    assert placement(ungrouped) == (None, 1)
    assert [m["name"] for m in metrics_of(client, team["id"])] == [
        "Bugs",
        "Defects",
        "Incidents",
        "Morale",
        "Revenue",
    ]


@pytest.mark.parametrize("whose", ["missing", "another board's"])
def test_the_group_is_not_the_boards(client: TestClient, whose: str) -> None:
    """Scenario: The group is not the board's."""
    team = register(client, "Alpha", "lead.alpha@example.com")
    other = register(client, "Beta", "lead.beta@example.com")
    group_id = (
        str(uuid.uuid4()) if whose == "missing" else add_group(client, other["id"], "Q")["id"]
    )

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"name": "Revenue", "direction": "higher_is_better", "group_id": group_id},
    )

    assert response.status_code == 404
    assert error_of(response) == ("group_id", "metric_group.not_found")
    assert metrics_of(client, team["id"]) == []


@pytest.mark.parametrize(
    ("name", "status", "code"),
    [
        ("   ", 422, "metric_name.blank"),
        ("x" * 201, 422, "metric_name.too_long"),
        ("REVENUE", 409, "metric_name.duplicate"),
    ],
)
def test_name_is_blank_too_long_or_taken(
    client: TestClient, name: str, status: int, code: str
) -> None:
    """Scenario: Name is blank, too long or taken."""
    team = register(client)
    add_metric(client, team["id"], "Revenue")

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"name": name, "direction": "higher_is_better"}
    )

    assert response.status_code == status
    assert error_of(response) == ("name", code)
    assert len(metrics_of(client, team["id"])) == 1


def test_a_projects_metric_does_not_take_the_boards_name(client: TestClient) -> None:
    """Scenario: A project's metric does not take the board's name."""
    team = register(client)
    project = add_project(client, team["id"])
    add_metric_of(client, team["id"], "Budget consumed", project_id=project["id"])

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"name": "Budget consumed", "direction": "lower_is_better"},
    )

    assert response.status_code == 201, response.json()
    assert response.json()["project"] is None
    assert [m["name"] for m in metrics_of(client, team["id"])] == ["Budget consumed"] * 2


def test_two_boards_use_the_same_metric_name(client: TestClient) -> None:
    """Scenario: Two boards use the same metric name."""
    alpha = register(client, "Alpha", "lead.alpha@example.com")
    beta = register(client, "Beta", "lead.beta@example.com")

    add_metric(client, alpha["id"], "Revenue")
    add_metric(client, beta["id"], "Revenue")

    assert [m["name"] for m in metrics_of(client, beta["id"])] == ["Revenue"]


@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        ({"unit": "x" * 21}, ("unit", "metric_unit.too_long")),
        ({"decimals": 7}, ("decimals", "metric_decimals.out_of_range")),
    ],
)
def test_unit_or_decimals_out_of_bounds(
    client: TestClient, fields: dict[str, object], expected: tuple[str, str]
) -> None:
    """Scenario: Unit or decimals out of bounds."""
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"name": "Revenue", "direction": "higher_is_better", **fields},
    )

    assert response.status_code == 422
    assert error_of(response) == expected


def test_owner_outside_the_team(client: TestClient) -> None:
    """Scenario: Owner outside the team."""
    team = register(client, "Alpha", "lead.alpha@example.com")
    other = register(client, "Beta", "lead.beta@example.com")
    outsider = member_id(add(client, other["id"], MEMBER), MEMBER)

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"name": "Revenue", "direction": "higher_is_better", "owner_employee_id": outsider},
    )

    assert response.status_code == 409
    assert error_of(response) == ("owner_employee_id", "metric_owner.not_member")
    assert metrics_of(client, team["id"]) == []


def test_a_member_is_named_owner(client: TestClient) -> None:
    team = register(client)
    owner = member_id(add(client, team["id"], MEMBER), MEMBER)

    metric = add_metric(client, team["id"], owner_employee_id=owner)

    assert metric["owner"] == {"id": owner, "email": MEMBER, "display_name": "Member"}


def test_unknown_direction(client: TestClient) -> None:
    """Scenario: Unknown direction."""
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics", json={"name": "Revenue", "direction": "sideways"}
    )

    assert response.status_code == 422
    assert error_of(response) == ("direction", "request.invalid_field")


def test_neither_a_direction_nor_a_type(client: TestClient) -> None:
    """Scenario: Neither a direction nor a type."""
    team = register(client)

    response = client.post(f"/teams/{team['id']}/metrics", json={"name": "Revenue"})

    assert response.status_code == 422
    assert error_of(response) == ("direction", "request.invalid_field")
    assert metrics_of(client, team["id"]) == []


def test_a_metric_holds_a_number_by_default(client: TestClient) -> None:
    """Scenario: A metric holds a number by default."""
    team = register(client)

    metric = add_metric(client, team["id"], unit="%", direction="higher_is_better")

    assert (metric["value_domain"], metric["metric_type"]) == ("number", None)
    assert metrics_of(client, team["id"]) == [metric]


def test_a_team_that_does_not_exist(client: TestClient) -> None:
    response = client.post(
        f"/teams/{uuid.uuid4()}/metrics", json={"name": "Revenue", "direction": "within_band"}
    )

    assert response.status_code == 404
    assert error_of(response) == (None, "team.not_found")
