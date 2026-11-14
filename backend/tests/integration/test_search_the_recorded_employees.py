"""One test per scenario of "Search the recorded employees".

In specs/team-membership/spec.md.
"""

from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Employee
from tests.integration.meetings_api import error_of

pytestmark = pytest.mark.integration

ClientAs = Callable[[str], TestClient]


def _record(
    session: Session, *emails: str, name: str | None = None, surname: str | None = None
) -> None:
    for email in emails:
        session.add(Employee(email=email, name=name, surname=surname))
    session.flush()


def _search(client: TestClient, query: str) -> Any:
    response = client.get("/employees", params={"q": query})
    assert response.status_code == 200, response.json()
    return response.json()


def test_employees_are_found_by_part_of_their_email(client: TestClient, session: Session) -> None:
    """Scenario: Employees are found by part of their email."""
    _record(session, "janina.nowak@example.com", "jan.kowalski@example.com", "ewa@example.com")

    found = _search(client, "JAN")

    assert [person["email"] for person in found] == [
        "jan.kowalski@example.com",
        "janina.nowak@example.com",
    ]
    assert found[0]["display_name"] == "Jan Kowalski"
    jan = session.query(Employee).filter_by(email="jan.kowalski@example.com").one()
    assert found[0]["id"] == str(jan.id)


def test_an_employee_is_found_by_name(client: TestClient, session: Session) -> None:
    """Scenario: An employee is found by name."""
    _record(session, "jk@example.com", name="Jan", surname="Kowalski")

    by_surname = _search(client, "kowal")
    by_full_name = _search(client, "jan kow")

    assert by_surname == [
        {"id": by_surname[0]["id"], "email": "jk@example.com", "display_name": "Jan Kowalski"}
    ]
    assert [person["email"] for person in by_full_name] == ["jk@example.com"]


def test_at_most_ten_are_returned(client: TestClient, session: Session) -> None:
    """Scenario: At most ten are returned."""
    _record(session, *(f"tester{index:02d}@example.com" for index in range(12)))

    found = _search(client, "tester")

    assert [person["email"] for person in found] == [
        f"tester{index:02d}@example.com" for index in range(10)
    ]


def test_nothing_matches(client: TestClient, session: Session) -> None:
    """Scenario: Nothing matches."""
    _record(session, "ewa@example.com")

    assert _search(client, "zzz-nobody") == []


def test_wildcard_characters_match_literally(client: TestClient, session: Session) -> None:
    """Scenario: Wildcard characters match literally."""
    _record(session, "a_b@example.com", "axb@example.com", "a%b@example.com", "azzb@example.com")

    assert [person["email"] for person in _search(client, "a_b")] == ["a_b@example.com"]
    assert [person["email"] for person in _search(client, "a%b")] == ["a%b@example.com"]


def test_a_query_too_short(client: TestClient) -> None:
    """Scenario: A query too short."""
    response = client.get("/employees", params={"q": " j "})

    assert (response.status_code, error_of(response)) == (
        422,
        ("q", "employee_search.too_short"),
    )


def test_a_query_too_long(client: TestClient) -> None:
    """Scenario: A query too long."""
    response = client.get("/employees", params={"q": "a" * 255})

    assert (response.status_code, error_of(response)) == (422, ("q", "employee_search.too_long"))


def test_any_signed_in_person_may_search(client_as: ClientAs, session: Session) -> None:
    """Scenario: Any signed-in person may search."""
    _record(session, "ewa@example.com")
    stranger = client_as("stranger@example.com")

    assert [person["email"] for person in _search(stranger, "ewa")] == ["ewa@example.com"]


def test_searching_needs_a_session(anonymous_client: TestClient) -> None:
    """Scenario: Searching needs a session."""
    response = anonymous_client.get("/employees", params={"q": "ewa"})

    assert response.status_code == 401
