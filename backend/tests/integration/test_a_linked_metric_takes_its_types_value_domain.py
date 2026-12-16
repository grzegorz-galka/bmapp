"""One test per scenario of "A linked metric takes its type's value domain".

In specs/metric-types/spec.md.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.integration.meetings_api import error_of
from tests.integration.metric_types_api import add_rag_metric, catalogue, rag_status_type
from tests.integration.metrics_api import metrics_of
from tests.integration.teams_api import register


@pytest.mark.parametrize("domain", ["rag", "number"])
def test_a_value_domain_given_beside_a_type(client: TestClient, domain: str) -> None:
    """Scenario: A value domain given beside a type. Even the type's own."""
    team = register(client)

    response = client.post(
        f"/teams/{team['id']}/metrics",
        json={"metric_type_id": rag_status_type(client)["id"], "value_domain": domain},
    )

    assert response.status_code == 409
    assert error_of(response) == ("value_domain", "metric.type_linked")
    assert metrics_of(client, team["id"]) == []


def test_deleting_a_rag_type_in_use_is_refused(client: TestClient, session: Session) -> None:
    """Scenario: Deleting a RAG type in use is refused.

    By the database as well, whose key on the definition checks nothing for a
    metric without a direction.
    """
    team = register(client)
    metric = add_rag_metric(client, team["id"])
    before = catalogue(client)
    standard = rag_status_type(client)

    response = client.delete(f"/metric-types/{standard['id']}")

    assert response.status_code == 409
    assert error_of(response) == (None, "metric_type.in_use")
    with pytest.raises(IntegrityError, match="fk_metrics_type_domain"), session.begin_nested():
        session.execute(text("DELETE FROM metric_types WHERE id = :id"), {"id": standard["id"]})
    assert catalogue(client) == before
    assert metrics_of(client, team["id"]) == [metric]
