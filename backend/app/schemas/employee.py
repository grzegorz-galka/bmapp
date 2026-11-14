"""The email rule every employee email is held to, and the employee search.

The rule applies wherever an email is submitted; the search is what the email
fields ask while one is typed.
"""

import uuid
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict
from pydantic_core import PydanticCustomError

from app.models import EMAIL_MAX_LENGTH


def normalise_email(value: str) -> str:
    """Trim and lower-case an email, then reject it if it breaks the rule.

    A short explicit rule rather than `EmailStr`: the addresses are corporate
    mail entered by colleagues, and the full RFC handling of `email-validator`
    would remove no code BMAPP needs. Lower-casing the whole address,
    local part included, keeps one spelling per person, which is what the
    identity broker's claim will be matched against.
    """
    email = value.strip().lower()
    if not email:
        raise PydanticCustomError("employee_email.blank", "Email must not be blank.")
    if len(email) > EMAIL_MAX_LENGTH:
        raise PydanticCustomError(
            "employee_email.too_long",
            "Email must be at most {max_length} characters after trimming.",
            {"max_length": EMAIL_MAX_LENGTH},
        )
    if not _is_well_formed(email):
        raise PydanticCustomError("employee_email.invalid", "Email is not a valid address.")
    return email


def _is_well_formed(email: str) -> bool:
    """One @, something before it, and a domain with a dot inside it."""
    if any(character.isspace() for character in email) or email.count("@") != 1:
        return False
    local, domain = email.split("@")
    return bool(local) and "." in domain[1:-1]


#: An email as every request model accepts it: trimmed, lower-cased, checked.
EmployeeEmail = Annotated[str, AfterValidator(normalise_email)]


#: The fewest characters a search takes: one would match nearly everyone.
SEARCH_MIN_LENGTH = 2


def checked_search(value: str) -> str:
    """Trim a search query and reject it if it is too short or too long."""
    query = value.strip()
    if len(query) < SEARCH_MIN_LENGTH:
        raise PydanticCustomError(
            "employee_search.too_short",
            "A search needs at least {min_length} characters.",
            {"min_length": SEARCH_MIN_LENGTH},
        )
    if len(query) > EMAIL_MAX_LENGTH:
        raise PydanticCustomError(
            "employee_search.too_long",
            "A search takes at most {max_length} characters.",
            {"max_length": EMAIL_MAX_LENGTH},
        )
    return query


#: A search query as the endpoint accepts it: trimmed, 2 to 254 characters.
EmployeeSearch = Annotated[str, AfterValidator(checked_search)]


class EmployeeSuggestion(BaseModel):
    """A recorded employee offered while an email is typed."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    #: How the interface names the person; see `app.services.names`.
    display_name: str
