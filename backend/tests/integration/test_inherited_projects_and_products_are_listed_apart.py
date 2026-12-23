"""The API half of "Inherited projects and products are listed apart"
in specs/projects-and-products/spec.md: its first and third scenarios.
"""

from typing import Any

from fastapi.testclient import TestClient

from tests.integration.metrics_api import inherit, owning_and_inheriting
from tests.integration.project_metrics_api import add_metric_of, set_active
from tests.integration.projects_api import add_product, add_project, projects_of


def inherited_parents(client: TestClient, team_id: str) -> Any:
    response = client.get(f"/teams/{team_id}/inherited-parents")
    assert response.status_code == 200, response.json()
    return response.json()


def test_an_inherited_project_is_returned_apart(client: TestClient) -> None:
    """Scenario: An inherited project is returned apart.

    With its status, inactive included, beside a product inherited too.
    """
    ckip, zarzad = owning_and_inheriting(client)
    project = add_project(client, ckip, code="PRJ-042")["id"]
    for name in ("Budget consumed", "Schedule"):
        inherit(client, zarzad, add_metric_of(client, ckip, name, project_id=project)["id"])
    product = add_product(client, ckip, name="Customer portal")["id"]
    inherit(client, zarzad, add_metric_of(client, ckip, "NPS", product_id=product)["id"])
    set_active(client, ckip, "products", product, False)

    listed = inherited_parents(client, zarzad)

    [inherited] = listed["projects"]
    assert (inherited["id"], inherited["code"], inherited["active"]) == (project, "PRJ-042", True)
    assert (inherited["team_id"], inherited["team"]) == (ckip, {"id": ckip, "name": "CKI-P"})
    assert inherited["manager"]["display_name"] == "Anna"
    assert [(p["name"], p["active"], p["team"]["name"]) for p in listed["products"]] == [
        ("Customer portal", False, "CKI-P")
    ]
    assert projects_of(client, zarzad) == []
    assert inherited_parents(client, ckip) == {"projects": [], "products": []}


def test_a_project_no_longer_inherited(client: TestClient) -> None:
    """Scenario: A project no longer inherited."""
    ckip, zarzad = owning_and_inheriting(client)
    project = add_project(client, ckip, code="PRJ-042")["id"]
    budget = add_metric_of(client, ckip, "Budget consumed", project_id=project)["id"]
    inherit(client, zarzad, budget)

    assert client.delete(f"/teams/{zarzad}/metrics/{budget}").status_code == 204

    assert inherited_parents(client, zarzad) == {"projects": [], "products": []}
