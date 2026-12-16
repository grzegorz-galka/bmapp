"""One test per scenario of "The value domain is fixed" in specs/rag-metrics/spec.md.

The migration scenario runs 0016 against a database of its own, migrated to
0015 and seeded in SQL.
"""

import datetime
import uuid
from decimal import Decimal

import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine

from alembic import command
from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import (
    RAG_STATUS,
    add_rag_metric,
    add_type,
    catalogue,
    rag_status_type,
)
from tests.integration.metrics_api import add_metric, metrics_of, trend_of
from tests.integration.migration_db import api_on, database_at, insert
from tests.integration.teams_api import register

ACTOR = "seed@pse.pl"


def test_changing_the_domain_is_refused(client: TestClient) -> None:
    """Scenario: Changing the domain is refused.

    In either direction, and for a metric type too. Repeating the domain is
    no change, so it is accepted.
    """
    team = register(client)
    number = add_metric(client, team["id"], "Revenue")
    rag = add_rag_metric(client, team["id"])
    numeric_type = add_type(client, "Availability")
    before = (metrics_of(client, team["id"]), catalogue(client))
    metrics = f"/teams/{team['id']}/metrics"
    domains = {
        f"{metrics}/{number['id']}": ("number", "rag"),
        f"{metrics}/{rag['id']}": ("rag", "number"),
        f"/metric-types/{numeric_type['id']}": ("number", "rag"),
        f"/metric-types/{rag_status_type(client)['id']}": ("rag", "number"),
    }

    for url, (own, other) in domains.items():
        response = client.patch(url, json={"name": "Renamed", "value_domain": other})
        repeated = client.patch(url, json={"value_domain": own})

        assert response.status_code == 409
        assert error_of(response) == ("value_domain", "metric_domain.immutable")
        assert repeated.status_code == 200, repeated.json()
    assert (metrics_of(client, team["id"]), catalogue(client)) == before


def _recorded(engine: Engine) -> list[tuple[object, ...]]:
    with engine.connect() as connection:
        rows = connection.execute(
            sa.text(
                "SELECT metric_id, meeting_id, value, manual_status, comment,"
                " recorded_by_email, recorded_at FROM metric_values ORDER BY metric_id, meeting_id"
            )
        )
        return [tuple(row) for row in rows]


def test_existing_metrics_hold_numbers() -> None:
    """Scenario: Existing metrics hold numbers.

    A metric of the board's own and one linked to a type, each with a number
    in every zone, a colour set by hand and a comment alone.
    """
    team, own, linked, metric_type = (uuid.uuid4() for _ in range(4))
    definition = {"unit": "%", "decimals": 1, "direction": "higher_is_better"}
    values: list[tuple[str | None, str | None, str | None]] = [
        ("96", None, None),
        ("90", None, None),
        ("84", None, None),
        ("96", "red", "The source was wrong"),
        (None, None, "Waiting for data"),
    ]
    with database_at("0015", "domain_migration") as (config, engine):
        with engine.begin() as connection:
            insert(connection, "teams", id=team, name="Platform")
            insert(connection, "board_definitions", id=uuid.uuid4(), team_id=team, name="Platform")
            insert(
                connection,
                "metric_types",
                id=metric_type,
                name="Availability",
                retired=False,
                **definition,
            )
            insert(connection, "metrics", id=own, team_id=team, name="Revenue", **definition)
            insert(
                connection,
                "metrics",
                id=linked,
                team_id=team,
                name="Availability",
                metric_type_id=metric_type,
                **definition,
            )
            for position, metric in enumerate((own, linked)):
                insert(
                    connection,
                    "board_metrics",
                    team_id=team,
                    metric_id=metric,
                    position=position,
                    hidden=False,
                    retired=False,
                )
            for owner in ({"metric_id": own}, {"metric_type_id": metric_type}):
                insert(
                    connection,
                    "metric_thresholds",
                    id=uuid.uuid4(),
                    effective_from=datetime.date(2026, 1, 1),
                    target_value=Decimal(0),
                    green_lo=Decimal(95),
                    amber_lo=Decimal(85),
                    reason="Plan",
                    recorded_by_email=ACTOR,
                    **owner,
                )
            for week, (value, colour, comment) in enumerate(values):
                meeting = uuid.uuid4()
                day = datetime.date(2026, 9, 2) + datetime.timedelta(weeks=week)
                insert(
                    connection,
                    "meetings",
                    id=meeting,
                    team_id=team,
                    starts_at=f"{day} 09:00+02",
                    created_by_email=ACTOR,
                )
                for metric in (own, linked):
                    insert(
                        connection,
                        "metric_values",
                        metric_id=metric,
                        meeting_id=meeting,
                        value=Decimal(value) if value else None,
                        manual_status=colour,
                        comment=comment,
                        recorded_by_email=ACTOR,
                    )
        before = _recorded(engine)

        command.upgrade(config, "head")

        assert _recorded(engine) == before
        with api_on(engine) as client:
            metrics = metrics_of(client, str(team))
            types = catalogue(client)
            trends = [trend_of(client, str(team), str(m))["points"] for m in (own, linked)]
    assert [(m["id"], m["value_domain"], m["direction"]) for m in metrics] == [
        (str(own), "number", "higher_is_better"),
        (str(linked), "number", "higher_is_better"),
    ]
    assert [(t["name"], t["value_domain"]) for t in types] == [
        ("Availability", "number"),
        (RAG_STATUS, "rag"),
    ]
    for points in trends:
        assert [(p["value"], p["status"], p["rag"]) for p in points] == [
            ("96", "green", None),
            ("90", "amber", None),
            ("84", "red", None),
            ("96", "red", None),
            (None, "no_data", None),
        ]
