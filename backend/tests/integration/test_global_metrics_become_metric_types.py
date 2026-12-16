"""One test per scenario of "Global metrics become metric types" in specs/metric-types/spec.md.

Migration 0015 is run against a database of its own: migrated to 0014, loaded
in SQL with global metrics shaped as the deployed data has them, and then
upgraded. What each board showed before is worked out from the 0014 rows by
the same status rule the application uses; what it shows after is read
through the API, bound to that database and so upgraded on to head, whose
schema the application expects. The shared test database is never
touched, so it stays at head for the rest of the suite.
"""

import datetime
import uuid
from collections.abc import Callable, Iterator
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pytest
import sqlalchemy as sa
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.engine import Connection, Engine, make_url
from sqlalchemy.orm import Session

from alembic import command
from app.core.metric_enums import Direction
from app.services.metric_status import bounds_of, status_of, threshold_in_force
from tests.conftest import _test_database_url
from tests.integration.metric_types_api import linked_type

ACTOR = "seed@pse.pl"
DATES = ("2026-09-23", "2026-09-30", "2026-10-07", "2026-10-14")


@pytest.fixture
def migration_url() -> Iterator[str]:
    """A fresh database next to the test database, dropped afterwards."""
    url = make_url(_test_database_url())
    target = url.set(database=f"{url.database}_types_migration")
    admin = sa.create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(sa.text(f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)'))
        connection.execute(sa.text(f'CREATE DATABASE "{target.database}"'))
    try:
        yield target.render_as_string(hide_password=False)
    finally:
        with admin.connect() as connection:
            connection.execute(sa.text(f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)'))
        admin.dispose()


@pytest.fixture
def at_0014(migration_url: str) -> Iterator[tuple[Config, Engine]]:
    """The migration database at 0014, with an engine on it."""
    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", migration_url)
    command.upgrade(config, "0014")
    engine = sa.create_engine(migration_url)
    try:
        yield config, engine
    finally:
        engine.dispose()


@pytest.fixture
def api_on(
    headers_for: Callable[[str], dict[str, str]],
) -> Iterator[Callable[[Engine], TestClient]]:
    """An administrator's API client reading the database an engine points at."""
    from app.core.db import get_session
    from app.main import app

    opened: list[tuple[TestClient, Session]] = []

    def build(engine: Engine) -> TestClient:
        session = Session(bind=engine)
        app.dependency_overrides[get_session] = lambda: session
        client = TestClient(app, headers=headers_for("admin@pse.pl"))
        client.__enter__()
        opened.append((client, session))
        return client

    try:
        yield build
    finally:
        for client, session in opened:
            client.__exit__(None, None, None)
            session.close()
        app.dependency_overrides.clear()


# --- Seeding at 0014, in SQL ----------------------------------------------------


def _insert(connection: Connection, table: str, **row: object) -> None:
    columns = ", ".join(row)
    values = ", ".join(f":{name}" for name in row)
    connection.execute(sa.text(f"INSERT INTO {table} ({columns}) VALUES ({values})"), row)


def _team(connection: Connection, name: str) -> uuid.UUID:
    team = uuid.uuid4()
    _insert(connection, "teams", id=team, name=name)
    _insert(connection, "board_definitions", id=uuid.uuid4(), team_id=team, name=name)
    return team


def _employee(connection: Connection, team: uuid.UUID, email: str) -> uuid.UUID:
    employee = uuid.uuid4()
    _insert(connection, "employees", id=employee, email=email)
    _insert(connection, "team_members", team_id=team, employee_id=employee, is_leader=True)
    return employee


def _meeting(connection: Connection, team: uuid.UUID, date: str) -> uuid.UUID:
    meeting = uuid.uuid4()
    _insert(
        connection,
        "meetings",
        id=meeting,
        team_id=team,
        starts_at=f"{date} 09:00+02",
        created_by_email=ACTOR,
    )
    return meeting


def _metric(
    connection: Connection,
    team: uuid.UUID | None,
    name: str,
    *,
    retired: bool = False,
    derivation_kind: str | None = None,
) -> uuid.UUID:
    metric = uuid.uuid4()
    _insert(
        connection,
        "metrics",
        id=metric,
        team_id=team,
        name=name,
        unit="%",
        decimals=1,
        direction="higher_is_better",
        retired=retired,
        derivation_kind=derivation_kind,
    )
    return metric


def _place(
    connection: Connection,
    team: uuid.UUID,
    metric: uuid.UUID,
    *,
    position: int = 0,
    group: uuid.UUID | None = None,
    owner: uuid.UUID | None = None,
    hidden: bool = False,
) -> None:
    _insert(
        connection,
        "board_metrics",
        team_id=team,
        metric_id=metric,
        position=position,
        group_id=group,
        owner_employee_id=owner,
        hidden=hidden,
        retired=False,
    )


def _value(connection: Connection, metric: uuid.UUID, meeting: uuid.UUID, value: str) -> None:
    _insert(
        connection,
        "metric_values",
        metric_id=metric,
        meeting_id=meeting,
        value=Decimal(value),
        recorded_by_email=ACTOR,
    )


def _two_versions(connection: Connection, metric: uuid.UUID) -> None:
    """Green from 99 and amber from 98, then from October a target value of 100 -0.5% -1%."""
    _insert(
        connection,
        "metric_thresholds",
        id=uuid.uuid4(),
        metric_id=metric,
        effective_from=datetime.date(2026, 1, 1),
        target_value=Decimal(0),
        green_lo=Decimal(99),
        amber_lo=Decimal(98),
        reason="Plan",
        recorded_by_email=ACTOR,
    )
    _insert(
        connection,
        "metric_thresholds",
        id=uuid.uuid4(),
        metric_id=metric,
        effective_from=datetime.date(2026, 10, 1),
        target_value=Decimal(100),
        green_pct=Decimal("0.5"),
        amber_pct=Decimal(1),
        reason="Plan for Q4",
        recorded_by_email=ACTOR,
    )


def _statuses_before(connection: Connection, team: uuid.UUID, metric: uuid.UUID) -> list[str]:
    """Each of a team's values of a metric, judged at 0014 by the application's status rule."""
    versions = [
        SimpleNamespace(**row._mapping)
        for row in connection.execute(
            sa.text(
                "SELECT effective_from, recorded_at, target_value, green_pct, amber_pct,"
                " green_lo, green_hi, amber_lo, amber_hi"
                " FROM metric_thresholds WHERE metric_id = :metric"
            ),
            {"metric": metric},
        )
    ]
    rows = connection.execute(
        sa.text(
            "SELECT (m.starts_at AT TIME ZONE 'Europe/Warsaw')::date, v.value"
            " FROM metric_values v JOIN meetings m ON m.id = v.meeting_id"
            " WHERE v.metric_id = :metric AND m.team_id = :team ORDER BY m.starts_at"
        ),
        {"metric": metric, "team": team},
    ).all()
    statuses = []
    for date, value in rows:
        version = threshold_in_force(versions, date)
        bounds = bounds_of(Direction.HIGHER_IS_BETTER, version) if version else None
        statuses.append(status_of(Direction.HIGHER_IS_BETTER, value, None, bounds).value)
    return statuses


# --- Reading after the upgrade, through the API -----------------------------------


def _get(client: TestClient, url: str) -> Any:
    response = client.get(url)
    assert response.status_code == 200, response.json()
    return response.json()


def _numeric_types(client: TestClient) -> list[Any]:
    """The catalogue without the RAG type a later migration adds."""
    return [t for t in _get(client, "/metric-types") if t["value_domain"] == "number"]


def _metric_named(client: TestClient, team: uuid.UUID, name: str) -> Any:
    [metric] = [m for m in _get(client, f"/teams/{team}/metrics") if m["name"] == name]
    return metric


def test_a_global_metric_on_two_boards(
    at_0014: tuple[Config, Engine], api_on: Callable[[Engine], TestClient]
) -> None:
    """Scenario: A global metric on two boards.

    With a correction and a linked task on one of the boards.
    """
    config, engine = at_0014
    with engine.begin() as connection:
        platform = _team(connection, "Platform")
        billing = _team(connection, "Billing")
        owner = _employee(connection, platform, "owner@pse.pl")
        ops = uuid.uuid4()
        _insert(connection, "metric_groups", id=ops, team_id=platform, name="Ops", position=0)
        incidents = _metric(connection, platform, "Incidents")
        _place(connection, platform, incidents, group=ops)
        availability = _metric(connection, None, "Availability")
        _two_versions(connection, availability)
        _place(connection, platform, availability, position=1, group=ops, owner=owner)
        _place(connection, billing, availability, hidden=True)
        meetings = {
            team: [_meeting(connection, team, d) for d in DATES] for team in (platform, billing)
        }
        # Green, amber against the first version; amber, red against the second.
        for meeting, value in zip(meetings[platform], ("99.2", "98.5", "99.2", "98"), strict=True):
            _value(connection, availability, meeting, value)
        for meeting, value in zip(meetings[billing], ("97", "99", "99.6", "99.1"), strict=True):
            _value(connection, availability, meeting, value)
        _insert(
            connection,
            "metric_value_corrections",
            id=uuid.uuid4(),
            metric_id=availability,
            meeting_id=meetings[platform][0],
            old_value=Decimal("99.0"),
            new_value=Decimal("99.2"),
            reason="Typo",
            corrected_by_email=ACTOR,
        )
        task = uuid.uuid4()
        _insert(
            connection,
            "tasks",
            id=task,
            team_id=platform,
            summary="Raise availability",
            metric_id=availability,
            raised_at=datetime.datetime(2026, 10, 7, 9, tzinfo=datetime.UTC),
        )
        before = {
            team: _statuses_before(connection, team, availability) for team in (platform, billing)
        }
    assert before == {
        platform: ["green", "amber", "amber", "red"],
        billing: ["red", "green", "green", "amber"],
    }

    command.upgrade(config, "head")
    client = api_on(engine)

    [metric_type] = _numeric_types(client)
    assert (metric_type["id"], metric_type["name"], metric_type["retired"]) == (
        str(availability),
        "Availability",
        False,
    )
    assert (metric_type["unit"], metric_type["decimals"], metric_type["linked_metrics"]) == (
        "%",
        1,
        2,
    )
    versions = _get(client, f"/metric-types/{availability}/thresholds")
    assert [(v["effective_from"], v["reason"]) for v in versions] == [
        ("2026-10-01", "Plan for Q4"),
        ("2026-01-01", "Plan"),
    ]
    ours = _metric_named(client, platform, "Availability")
    theirs = _metric_named(client, billing, "Availability")
    assert len({ours["id"], theirs["id"], str(availability)}) == 3
    for metric in (ours, theirs):
        assert metric["metric_type"] == linked_type(str(availability), "Availability")
    assert (ours["group"]["name"], ours["position"], ours["owner"]["email"], ours["hidden"]) == (
        "Ops",
        1,
        "owner@pse.pl",
        False,
    )
    assert (theirs["group"], theirs["position"], theirs["owner"], theirs["hidden"]) == (
        None,
        0,
        None,
        True,
    )
    for team, metric in ((platform, ours), (billing, theirs)):
        trend = _get(client, f"/teams/{team}/metrics/{metric['id']}/trend")
        assert [p["status"] for p in trend["points"]] == before[team]
        boards = [_get(client, f"/teams/{team}/meetings/{m}/board") for m in meetings[team]]
        tiles = [
            next(t for t in board["metrics"] if t["metric"]["id"] == metric["id"])
            for board in boards
        ]
        assert [t["status"] for t in tiles] == before[team]
        assert _get(client, f"/teams/{team}/metrics/{metric['id']}/thresholds") == versions
    trend = _get(client, f"/teams/{platform}/metrics/{ours['id']}/trend")
    assert [(c["meeting_id"], c["reason"]) for c in trend["corrections"]] == [
        (str(meetings[platform][0]), "Typo")
    ]
    assert _get(client, f"/teams/{billing}/metrics/{theirs['id']}/trend")["corrections"] == []
    [linked] = _get(client, f"/teams/{platform}/tasks")
    assert (linked["id"], linked["metric"]) == (
        str(task),
        {"id": ours["id"], "name": "Availability"},
    )


def test_a_global_metric_retired_in_the_catalogue(
    at_0014: tuple[Config, Engine], api_on: Callable[[Engine], TestClient]
) -> None:
    """Scenario: A global metric retired in the catalogue."""
    config, engine = at_0014
    with engine.begin() as connection:
        platform = _team(connection, "Platform")
        legacy = _metric(connection, None, "Legacy uptime", retired=True)
        _place(connection, platform, legacy)

    command.upgrade(config, "head")
    client = api_on(engine)

    [metric_type] = _numeric_types(client)
    assert (metric_type["id"], metric_type["retired"]) == (str(legacy), True)
    metric = _metric_named(client, platform, "Legacy uptime")
    assert (metric["retired"], metric["metric_type"]["id"]) == (True, str(legacy))
    # Retired on its board, so its own switch brings it back.
    response = client.patch(f"/teams/{platform}/metrics/{metric['id']}", json={"retired": False})
    assert (response.status_code, response.json()["retired"]) == (200, False)


def test_a_derivation_reading_another_teams_global_metric(
    at_0014: tuple[Config, Engine], api_on: Callable[[Engine], TestClient]
) -> None:
    """Scenario: A derivation reading another team's global metric."""
    config, engine = at_0014
    with engine.begin() as connection:
        zarzad = _team(connection, "Zarząd")
        ckip = _team(connection, "CKI-P")
        availability = _metric(connection, None, "Availability")
        _place(connection, ckip, availability)
        _place(connection, zarzad, availability, position=1)
        derived = _metric(connection, zarzad, "Availability (CKI-P)", derivation_kind="sum")
        _place(connection, zarzad, derived)
        _insert(
            connection,
            "metric_derivation_sources",
            metric_id=derived,
            position=0,
            source_team_id=ckip,
            source_metric_id=availability,
        )
        theirs = _meeting(connection, ckip, "2026-10-13")
        ours = _meeting(connection, zarzad, "2026-10-14")
        _value(connection, availability, theirs, "99.4")
        # Zarząd's own value of the same global metric is not what CKI-P's source reads.
        _value(connection, availability, ours, "12")
        before = connection.execute(
            sa.text(
                "SELECT v.value FROM metric_derivation_sources s"
                " JOIN metric_values v ON v.metric_id = s.source_metric_id"
                " JOIN meetings m ON m.id = v.meeting_id AND m.team_id = s.source_team_id"
                " WHERE s.metric_id = :derived"
            ),
            {"derived": derived},
        ).scalar_one()

    command.upgrade(config, "head")
    client = api_on(engine)

    source = _metric_named(client, ckip, "Availability")
    [derived_metric] = [m for m in _get(client, f"/teams/{zarzad}/metrics") if m["derivation"]]
    [named] = derived_metric["derivation"]["sources"]
    assert (named["team"]["id"], named["metric"]["id"]) == (str(ckip), source["id"])
    assert source["metric_type"]["id"] == str(availability)
    reading = _get(client, f"/teams/{zarzad}/meetings/{ours}/metrics/{derived}/derivation")
    assert Decimal(reading["value"]) == before == Decimal("99.4")
    assert reading["sources"][0]["meeting_id"] == str(theirs)


def test_a_name_taken_on_a_board_rolls_the_upgrade_back(
    at_0014: tuple[Config, Engine],
) -> None:
    """Not a scenario: a guard refuses, and nothing is changed."""
    config, engine = at_0014
    with engine.begin() as connection:
        platform = _team(connection, "Platform")
        availability = _metric(connection, None, "Availability")
        _place(connection, platform, availability)
        # A clash the old cross-table check would have refused; put in by hand.
        _metric(connection, platform, "AVAILABILITY")

    with pytest.raises(RuntimeError, match="already has a metric of the same name"):
        command.upgrade(config, "0015")

    with engine.connect() as connection:
        revision = connection.execute(sa.text("SELECT version_num FROM alembic_version")).scalar()
        globals_left = connection.execute(
            sa.text("SELECT count(*) FROM metrics WHERE team_id IS NULL")
        ).scalar()
    assert (revision, globals_left) == ("0014", 1)


def test_a_downgrade_refuses_while_a_metric_type_exists(
    at_0014: tuple[Config, Engine],
) -> None:
    """Not a scenario: a linked metric has no global metric to go back to."""
    config, engine = at_0014
    with engine.begin() as connection:
        platform = _team(connection, "Platform")
        _place(connection, platform, _metric(connection, None, "Availability"))
    command.upgrade(config, "0015")

    with pytest.raises(RuntimeError, match="while a metric type exists"):
        command.downgrade(config, "0014")

    with engine.connect() as connection:
        revision = connection.execute(sa.text("SELECT version_num FROM alembic_version")).scalar()
    assert revision == "0015"
