"""`active_placement()` and `own_placement()` against their Python twins.

No scenarios: the rule behind "The owning team's changes show on every board"
in specs/inherited-metrics/spec.md, read here where SQL and Python meet.
"""

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BoardMetric, Metric
from app.services.metrics import active_placement, own_placement
from tests.integration.metrics_api import add_metric, inherit, owning_and_inheriting
from tests.integration.project_metrics_api import change_metric


def _both(session: Session) -> set[tuple[str, str, bool, bool, bool, bool]]:
    """Each placement by board and metric name: what SQL says, then what Python says."""
    rows = session.execute(
        select(BoardMetric, active_placement(), own_placement()).join(
            Metric, Metric.id == BoardMetric.metric_id
        )
    ).tuples()
    return {
        (
            placement.team.name if not placement.inherited else "inheriting",
            placement.name,
            active,
            own,
            not placement.retired,
            not placement.inherited,
        )
        for placement, active, own in rows
    }


def test_the_twins_agree(client: TestClient, session: Session) -> None:
    """For an own placement, an inherited one, and one whose owning placement is retired."""
    ckip, zarzad = owning_and_inheriting(client)
    otif = add_metric(client, ckip, "OTIF-Etap")["id"]
    lead_time = add_metric(client, ckip, "Lead time")["id"]
    for metric in (otif, lead_time):
        inherit(client, zarzad, metric)
    change_metric(client, ckip, lead_time, retired=True)

    assert _both(session) == {
        ("CKI-P", "OTIF-Etap", True, True, True, True),
        ("inheriting", "OTIF-Etap", True, False, True, False),
        ("CKI-P", "Lead time", False, True, False, True),
        ("inheriting", "Lead time", False, False, False, False),
    }

    change_metric(client, ckip, lead_time, retired=False)

    assert ("inheriting", "Lead time", True, False, True, False) in _both(session)
