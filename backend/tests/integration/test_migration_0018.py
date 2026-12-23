"""Migration 0018, inherited metrics, run against a database of its own.

No scenarios: what the API does with an inherited metric is in the files
named after the requirements of specs/inherited-metrics/spec.md.
"""

from collections.abc import Iterator

import pytest
import sqlalchemy as sa
from alembic.config import Config
from sqlalchemy.engine import Engine

from alembic import command
from app.core.db import Base
from tests.integration.metrics_api import add_metric, inherit, owning_and_inheriting
from tests.integration.migration_db import api_on, database_at, revision_of, schema_of

#: The tables this revision creates or that an inherited metric lives in.
TABLES = ("metric_value_fallbacks", "board_metrics")


@pytest.fixture
def at_0017() -> Iterator[tuple[Config, Engine]]:
    with database_at("0017", "inherited_migration") as database:
        yield database


def test_the_upgrade_is_undone_and_made_again(at_0017: tuple[Config, Engine]) -> None:
    config, engine = at_0017
    before = schema_of(engine)
    command.upgrade(config, "0018")
    upgraded = schema_of(engine)
    assert upgraded != before

    command.downgrade(config, "0017")

    assert schema_of(engine) == before

    command.upgrade(config, "0018")

    assert schema_of(engine) == upgraded


def test_a_downgrade_refuses_while_a_placement_is_inherited(
    at_0017: tuple[Config, Engine],
) -> None:
    """The older code would take it for the board's own."""
    config, engine = at_0017
    command.upgrade(config, "head")
    with api_on(engine) as client:
        ckip, zarzad = owning_and_inheriting(client)
        inherit(client, zarzad, add_metric(client, ckip, "OTIF-Etap")["id"])
    # Later revisions, when there are any, may be undone first.
    command.downgrade(config, "0018")

    with pytest.raises(RuntimeError, match="inherited onto another team's board"):
        command.downgrade(config, "0017")

    assert revision_of(engine) == "0018"
    with engine.connect() as connection:
        placements = connection.scalar(sa.text("SELECT count(*) FROM board_metrics"))
    assert placements == 2


def test_the_models_and_the_schema_agree(at_0017: tuple[Config, Engine]) -> None:
    """On the fallbacks and the placements, keys and indexes included."""
    config, engine = at_0017
    command.upgrade(config, "head")
    migrated = _tables(engine)
    with engine.begin() as connection:
        connection.execute(sa.text("DROP SCHEMA public CASCADE"))
        connection.execute(sa.text("CREATE SCHEMA public"))

    Base.metadata.create_all(engine)

    assert _tables(engine) == migrated


def _tables(engine: Engine) -> list[set[tuple[object, ...]]]:
    return [{row for row in part if row[0] in TABLES} for part in schema_of(engine)]
