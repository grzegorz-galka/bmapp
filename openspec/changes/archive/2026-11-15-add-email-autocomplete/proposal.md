# Proposal

## Why

Every place that names a person by email (registering a team's leader, adding a member, naming a project manager or a product owner) makes the user type the full address from memory. A typo either fails validation or, worse, records a second, wrong employee. BMAPP already knows most of the people being named, because it records an employee the first time they are assigned or named, but it offers nothing to pick from.

## What Changes

- A new read endpoint, `GET /employees?q=…`, returns up to 10 recorded employees whose email, name or surname contains the query, case-insensitive, each with `id`, `email` and `display_name`. A query shorter than 2 characters after trimming is rejected with `employee_search.too_short`, and one longer than 254 with `employee_search.too_long`. Any signed-in person may call it.
- The email fields for a team's leader on registration, a new member, a project's manager and a product's owner suggest matching recorded employees as the user types, showing each by display name and email.
- A suggestion is only a suggestion. Any well-formed address can still be typed and submitted, and an address BMAPP has never seen is recorded on assignment exactly as today.
- The add-member field leaves out people who are already members of the team.

Not in scope: suggesting people BMAPP has never recorded. That would need the company directory (ADFS or the identity broker), which BMAPP does not query. The metric owner is already chosen from a list of the team's members and is unchanged. The dev login window is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-membership`: adds searching the recorded employees, and email fields that suggest them while still accepting any address.

## Impact

- Backend: a new router `app/api/employees.py`, a search function in `app/services/employees.py`, a response schema in `app/schemas/employee.py`, and two new error codes. No schema change or migration; the search reads the existing `employees` table.
- Frontend: `api/employees.ts`, one shared email input with suggestions in `components/`, used by `TeamsPage.tsx`, `TeamMembersPage.tsx` and `ProjectsAndProductsPage.tsx`. Two error-code translations go in `en.ts` and `pl.ts`.
- Privacy: any signed-in person can find a recorded employee's email by searching. This matches the existing rule that a valid token reads everything, including the members pages, which already show emails, but it makes the addresses easier to discover. See design.md.
- No new dependency: suggestions use the native `<datalist>`.
