"""Business logic for employees, who are recorded on first assignment to a team.

No HTTP, and no session lifecycle: the caller provides the session.
"""

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Employee


def get_or_create_employee(session: Session, email: str) -> Employee:
    """Return the employee with this (already normalised) email, recording them if new.

    Inserts with ON CONFLICT DO NOTHING and then reads, rather than reading
    first: two concurrent first assignments of the same email both end up
    with the one row instead of one failing on the unique constraint.

    Never commits. The insert belongs to the caller's transaction, so a
    rejected registration or addition rolls the new employee back with it.
    """
    session.execute(
        insert(Employee).values(email=email).on_conflict_do_nothing(index_elements=["email"])
    )
    return session.scalars(select(Employee).where(Employee.email == email)).one()


def search_employees(session: Session, query: str, limit: int) -> list[Employee]:
    """The recorded employees whose email, name or surname contains `query`.

    Case-insensitive, matched literally: `%` and `_` in the query are escaped,
    so "a_b" finds only "a_b". The name and surname are searched together as
    well, so "jan kow" finds Jan Kowalski. A display name derived from the email
    is not searched - it is never stored - but the email it comes from is.
    Ordered by email and capped at `limit`, so a short query never reads out
    the whole table.
    """
    needle = query.lower()
    full_name = func.concat(Employee.name, " ", Employee.surname)
    matches = or_(
        *(
            func.lower(column).contains(needle, autoescape=True)
            for column in (Employee.email, Employee.name, Employee.surname, full_name)
        )
    )
    # Byte order, not the database locale's: a locale collation skips the
    # punctuation, so "janina.nowak" would sort before "jan.kowalski".
    by_email = Employee.email.collate("C")
    return list(session.scalars(select(Employee).where(matches).order_by(by_email).limit(limit)))
