"""Searching the recorded employees. Validate input, delegate, and return."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import AuthenticatedPersonDependency
from app.core.db import get_session
from app.schemas.employee import EmployeeSearch, EmployeeSuggestion
from app.services.employees import search_employees

router = APIRouter(prefix="/employees", tags=["employees"])

SessionDependency = Annotated[Session, Depends(get_session)]

#: The most a search returns: enough to pick from, too few to list everyone.
SEARCH_LIMIT = 10


@router.get(
    "",
    response_model=list[EmployeeSuggestion],
    summary="Search the recorded employees",
    description=(
        "Up to ten recorded employees whose email, name or surname contains `q`, "
        "ignoring case, ordered by email. For suggesting people while an email is "
        "typed: it never restricts what may be submitted. Open to anyone signed in, "
        "as every read is."
    ),
)
def search(
    session: SessionDependency,
    _: AuthenticatedPersonDependency,
    q: Annotated[EmployeeSearch, Query()],
) -> list[EmployeeSuggestion]:
    return [
        EmployeeSuggestion.model_validate(employee)
        for employee in search_employees(session, q, SEARCH_LIMIT)
    ]
