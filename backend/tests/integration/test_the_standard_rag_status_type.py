"""One test per scenario of "The standard RAG Status type" in specs/metric-types/spec.md.

Migration 0016 is run against a database of its own, migrated to 0015 and
seeded in SQL. What it must also keep to, refusing a downgrade that would
lose RAG metrics and being reversible otherwise, is tested here too.
"""

import uuid
from collections.abc import Iterator

import pytest
import sqlalchemy as sa
from alembic.config import Config
from sqlalchemy.engine import Engine

from alembic import command
from tests.integration.metric_types_api import RAG_STATUS, add_rag_metric, catalogue
from tests.integration.migration_db import (
    api_on,
    database_at,
    insert,
    revision_of,
    schema_of,
)
from tests.integration.teams_api import register


@pytest.fixture
def at_0015() -> Iterator[tuple[Config, Engine]]:
    with database_at("0015", "rag_migration") as database:
        yield database


def test_the_type_is_there_after_the_upgrade(at_0015: tuple[Config, Engine]) -> None:
    """Scenario: The type is there after the upgrade."""
    config, engine = at_0015
    with engine.begin() as connection:
        insert(
            connection,
            "metric_types",
            id=uuid.uuid4(),
            name="Availability",
            unit="%",
            decimals=1,
            direction="higher_is_better",
            retired=False,
        )

    command.upgrade(config, "head")

    with api_on(engine) as client:
        [availability, standard] = catalogue(client)
    assert availability["name"] == "Availability"
    assert {k: v for k, v in standard.items() if k != "id"} == {
        "name": RAG_STATUS,
        "unit": "",
        "decimals": 0,
        "value_domain": "rag",
        "direction": None,
        "green_meaning": None,
        "amber_meaning": None,
        "red_meaning": None,
        "retired": False,
        "threshold": None,
        "linked_metrics": 0,
    }


def test_the_name_is_already_taken(at_0015: tuple[Config, Engine]) -> None:
    """Scenario: The name is already taken."""
    config, engine = at_0015
    taken = {
        "id": uuid.uuid4(),
        "name": "rag status",
        "unit": "pts",
        "decimals": 1,
        "direction": "lower_is_better",
        "retired": True,
    }
    with engine.begin() as connection:
        insert(connection, "metric_types", **taken)

    command.upgrade(config, "head")

    with api_on(engine) as client:
        [only] = catalogue(client)
    assert {key: only[key] for key in taken} == {**taken, "id": str(taken["id"])}
    assert only["value_domain"] == "number"


def test_the_upgrade_is_undone_and_made_again(at_0015: tuple[Config, Engine]) -> None:
    """Not a scenario: on an empty database the downgrade leaves nothing behind."""
    config, engine = at_0015
    before = schema_of(engine)
    command.upgrade(config, "0016")
    upgraded = schema_of(engine)

    command.downgrade(config, "0015")

    assert schema_of(engine) == before
    with engine.connect() as connection:
        assert connection.scalar(sa.text("SELECT count(*) FROM metric_types")) == 0

    command.upgrade(config, "0016")

    assert schema_of(engine) == upgraded
    with engine.connect() as connection:
        names = connection.scalars(sa.text("SELECT name FROM metric_types")).all()
    assert names == [RAG_STATUS]


def test_a_downgrade_refuses_while_a_rag_metric_exists(at_0015: tuple[Config, Engine]) -> None:
    """Not a scenario: the older schema has no place for a RAG metric's values."""
    config, engine = at_0015
    command.upgrade(config, "head")
    with api_on(engine) as client:
        add_rag_metric(client, register(client)["id"])
    # Later revisions, when there are any, may be undone first.
    command.downgrade(config, "0016")

    with pytest.raises(RuntimeError, match="hold a RAG status"):
        command.downgrade(config, "0015")

    assert revision_of(engine) == "0016"
    with engine.connect() as connection:
        rag = connection.scalar(sa.text("SELECT count(*) FROM metrics WHERE value_domain = 'rag'"))
    assert rag == 1
