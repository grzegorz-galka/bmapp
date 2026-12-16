"""A database of its own for a migration test, seeded in SQL and read through the API.

The shared test database is never touched, so it stays at head for the rest
of the suite.
"""

from collections.abc import Iterator
from contextlib import contextmanager

import sqlalchemy as sa
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.engine import Connection, Engine, make_url
from sqlalchemy.orm import Session

from alembic import command
from app.core.security import issue_dev_token
from tests.conftest import ADMIN_EMAIL, _test_database_url


@contextmanager
def database_at(revision: str, suffix: str) -> Iterator[tuple[Config, Engine]]:
    """A fresh database next to the test database, migrated to `revision`, then dropped."""
    url = make_url(_test_database_url())
    target = url.set(database=f"{url.database}_{suffix}")
    drop = sa.text(f'DROP DATABASE IF EXISTS "{target.database}" WITH (FORCE)')
    admin = sa.create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(drop)
        connection.execute(sa.text(f'CREATE DATABASE "{target.database}"'))
    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", target.render_as_string(hide_password=False))
    engine = sa.create_engine(target)
    try:
        command.upgrade(config, revision)
        yield config, engine
    finally:
        engine.dispose()
        with admin.connect() as connection:
            connection.execute(drop)
        admin.dispose()


@contextmanager
def api_on(engine: Engine) -> Iterator[TestClient]:
    """An administrator's API client reading the database an engine points at."""
    from app.core.db import get_session
    from app.main import app

    headers = {"Authorization": f"Bearer {issue_dev_token(ADMIN_EMAIL)}"}
    with Session(bind=engine) as session:
        app.dependency_overrides[get_session] = lambda: session
        try:
            with TestClient(app, headers=headers) as client:
                yield client
        finally:
            app.dependency_overrides.clear()


def insert(connection: Connection, table: str, **row: object) -> None:
    """Insert a row in SQL: the models describe head, not the revision being seeded."""
    columns = ", ".join(row)
    values = ", ".join(f":{name}" for name in row)
    connection.execute(sa.text(f"INSERT INTO {table} ({columns}) VALUES ({values})"), row)


def revision_of(engine: Engine) -> str:
    with engine.connect() as connection:
        return str(connection.scalar(sa.text("SELECT version_num FROM alembic_version")))
