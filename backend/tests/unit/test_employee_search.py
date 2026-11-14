"""The employee search query rule and how the search matches. No I/O."""

import pytest
from pydantic import TypeAdapter, ValidationError
from sqlalchemy.dialects import postgresql

from app.models import EMAIL_MAX_LENGTH, Employee
from app.schemas.employee import EmployeeSearch
from app.services.employees import search_employees

SEARCH = TypeAdapter(EmployeeSearch)


def _code(query: str) -> str:
    with pytest.raises(ValidationError) as caught:
        SEARCH.validate_python(query)
    return str(caught.value.errors()[0]["type"])


def test_trims_the_query() -> None:
    assert SEARCH.validate_python("  kowal ") == "kowal"


@pytest.mark.parametrize("query", ["jk", "a" * EMAIL_MAX_LENGTH])
def test_accepts_two_to_254_characters(query: str) -> None:
    assert SEARCH.validate_python(query) == query


@pytest.mark.parametrize("query", ["", "j", " j ", "   "])
def test_rejects_fewer_than_two_characters(query: str) -> None:
    assert _code(query) == "employee_search.too_short"


def test_rejects_more_than_254_characters() -> None:
    assert _code("a" * (EMAIL_MAX_LENGTH + 1)) == "employee_search.too_long"


class _Recorder:
    """Stands in for a session: keeps the statement and returns no rows."""

    def __init__(self) -> None:
        self.statement: object = None

    def scalars(self, statement: object) -> list[Employee]:
        self.statement = statement
        return []


def _compiled(query: str) -> tuple[str, list[object]]:
    """The search's SQL and the values bound into it."""
    recorder = _Recorder()
    search_employees(recorder, query, 10)  # type: ignore[arg-type]
    compiled = recorder.statement.compile(dialect=postgresql.dialect())  # type: ignore[attr-defined]
    return str(compiled), list(compiled.params.values())


def test_wildcards_in_the_query_are_escaped() -> None:
    sql, params = _compiled("a_b%c")

    assert "a/_b/%c" in params
    assert "ESCAPE '/'" in sql


def test_the_query_is_matched_in_lower_case_and_capped() -> None:
    _, params = _compiled("KOWAL")

    assert "kowal" in params
    assert "KOWAL" not in params
    assert 10 in params
