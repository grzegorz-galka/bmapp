"""Migration 0017, aggregates, run against a database of its own, and the checks it adds.

No scenarios: what the interface and the API do with an aggregate is in the
files named after the requirements of specs/derived-metrics/spec.md.
"""

from collections.abc import Iterator

import pytest
import sqlalchemy as sa
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from alembic import command
from app.core.db import Base
from tests.integration.aggregates_api import aggregate_metric, budget_type
from tests.integration.metric_types_api import rag_status_type
from tests.integration.metrics_api import add_metric
from tests.integration.migration_db import api_on, database_at, revision_of, schema_of
from tests.integration.teams_api import register


@pytest.fixture
def at_0016() -> Iterator[tuple[Config, Engine]]:
    with database_at("0016", "aggregate_migration") as database:
        yield database


def test_the_upgrade_is_undone_and_made_again(at_0016: tuple[Config, Engine]) -> None:
    config, engine = at_0016
    before = schema_of(engine)
    command.upgrade(config, "0017")
    upgraded = schema_of(engine)
    assert upgraded != before

    command.downgrade(config, "0016")

    assert schema_of(engine) == before

    command.upgrade(config, "0017")

    assert schema_of(engine) == upgraded


@pytest.mark.parametrize("kind", ["sum", "colour_count"])
def test_a_downgrade_refuses_while_an_aggregate_exists(
    at_0016: tuple[Config, Engine], kind: str
) -> None:
    """The older schema has no place for what it covers."""
    config, engine = at_0016
    command.upgrade(config, "head")
    with api_on(engine) as client:
        team = register(client)["id"]
        if kind == "sum":
            aggregate_metric(client, team, kind, budget_type(client))
        else:
            aggregate_metric(client, team, kind, rag_status_type(client)["id"], colour="red")
    # Later revisions, when there are any, may be undone first.
    command.downgrade(config, "0017")

    with pytest.raises(RuntimeError, match="over all projects or products"):
        command.downgrade(config, "0016")

    assert revision_of(engine) == "0017"
    with engine.connect() as connection:
        kept = connection.scalar(sa.text("SELECT derivation_kind FROM metrics"))
    assert kept == kind


def test_the_models_and_the_schema_agree(at_0016: tuple[Config, Engine]) -> None:
    """On `metrics`, its checks included, which Alembic's own comparison does not look at."""
    config, engine = at_0016
    command.upgrade(config, "head")
    migrated = _table(engine, "metrics")
    with engine.begin() as connection:
        connection.execute(sa.text("DROP SCHEMA public CASCADE"))
        connection.execute(sa.text("CREATE SCHEMA public"))

    Base.metadata.create_all(engine)

    assert _table(engine, "metrics") == migrated


def _table(engine: Engine, name: str) -> list[set[tuple[object, ...]]]:
    return [{row for row in part if row[0] == name} for part in schema_of(engine)]


@pytest.mark.parametrize(
    ("assignments", "check"),
    [
        ("derivation_kind = 'sum', aggregate_scope = 'projects'", "ck_metrics_aggregate_whole"),
        ("aggregate_metric_type_id = :type", "ck_metrics_aggregate_whole"),
        (
            "aggregate_scope = 'projects', aggregate_metric_type_id = :type",
            "ck_metrics_aggregate_kind",
        ),
        (
            "derivation_kind = 'delta', aggregate_scope = 'projects',"
            " aggregate_metric_type_id = :type",
            "ck_metrics_aggregate_kind",
        ),
        (
            "derivation_kind = 'colour_count', aggregate_colour = 'red'",
            "ck_metrics_aggregate_kind",
        ),
        (
            "derivation_kind = 'colour_count', aggregate_scope = 'projects',"
            " aggregate_metric_type_id = :type",
            "ck_metrics_aggregate_colour",
        ),
        (
            "derivation_kind = 'sum', aggregate_scope = 'projects',"
            " aggregate_metric_type_id = :type, aggregate_colour = 'red'",
            "ck_metrics_aggregate_colour",
        ),
        ("aggregate_colour = 'red'", "ck_metrics_aggregate_colour"),
        (
            "derivation_kind = 'sum', aggregate_scope = 'teams', aggregate_metric_type_id = :type",
            "metric_aggregate_scope",
        ),
    ],
)
def test_the_database_refuses_an_aggregate_that_is_not_whole(
    client: TestClient, session: Session, assignments: str, check: str
) -> None:
    """Behind the service's own checks."""
    metric_type = budget_type(client)
    add_metric(client, register(client)["id"])
    # A statement that names no type takes no such parameter.
    parameters = {"type": metric_type} if ":type" in assignments else {}

    with pytest.raises(IntegrityError, match=f'"{check}"'), session.begin_nested():
        session.execute(sa.text(f"UPDATE metrics SET {assignments}"), parameters)


def test_the_database_keeps_a_type_an_aggregate_names(client: TestClient, session: Session) -> None:
    """Behind the service's refusal, as for a type a metric is linked to."""
    metric_type = budget_type(client)
    aggregate_metric(client, register(client)["id"], "sum", metric_type)

    with pytest.raises(IntegrityError, match="fk_metrics_aggregate_type"), session.begin_nested():
        session.execute(sa.text("DELETE FROM metric_types WHERE id = :id"), {"id": metric_type})
