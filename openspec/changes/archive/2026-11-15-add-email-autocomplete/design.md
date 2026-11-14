# Design

## Context

See proposal.md for why. What the existing code gives us:

- `employees` holds `id`, a normalised `email` (unique, lower-cased), and an optional `name` and `surname`. The display name is computed by `app/services/names.py` when read and is never stored.
- The four fields are plain `<input type="email" autoComplete="off">`: the leader field in `TeamsPage.tsx`'s registration section, the member field in `TeamMembersPage.tsx`, and the manager and owner fields in `ProjectsAndProductsPage.tsx`'s add and edit dialogs. Each submits a string, and the server records an unknown address on assignment.
- No endpoint lists employees. Reading is open to any valid token (authorization spec), and the members page already shows each member's email.

## Goals / Non-Goals

**Goals:**
- Suggest recorded employees in those four fields, from the second character, without restricting what can be submitted.
- Add no dependency and no migration.

**Non-Goals:**
- Suggesting people BMAPP has never recorded. The company directory sits behind the broker and ADFS, and BMAPP does not query it.
- A custom combobox with its own keyboard handling. The native control is enough for picking one email.
- Changing the metric owner's member list, or the dev login window.

## Decisions

### `GET /employees?q=` as a read of its own
A new `employees` router, registered in `main.py`, with one route. It validates `q` and calls `search_employees(session, query, limit=10)` in `app/services/employees.py`. The response is `list[EmployeeSuggestion]` (`id`, `email`, `display_name`).

The match runs in SQL: `lower(email)`, `lower(name)`, `lower(surname)` and `lower(name || ' ' || surname)` each `LIKE '%' || :q || '%'`, with `%` and `_` in the query escaped (SQLAlchemy's `autoescape`), ordered by email in byte order (`COLLATE "C"`, because the database locale's collation skips punctuation and would put `janina.nowak` before `jan.kowalski`), `LIMIT 10`. Searching the combined name makes "jan kow" find Jan Kowalski. A derived display name is not searched, since it is not stored. It comes from the email, though, so searching the email covers it.

The query is validated by a Pydantic model or `Query` with a validator that trims it and raises `PydanticCustomError("employee_search.too_short" | "employee_search.too_long", …)`. Those codes are published from here on and are translated in both catalogues.

*Alternatives:*
- Search in the frontend over every team's members: misses managers and owners who are no team's members, and reads every team.
- `pg_trgm` fuzzy matching: needs an extension and a migration for little gain at this table's size.
- Returning `[]` for a short query instead of rejecting it: hides a client bug. The frontend never sends one, so the rejection costs nothing.

### Privacy: open to any signed-in person, capped at ten
This follows the existing rule that a valid token reads everything. The members pages already list emails to anyone signed in, so search exposes no new data, only an easier way to find it. Three things keep it from becoming a dump of the table: the 10-result cap, the 2-character minimum, and the absence of a "list everything" form. Searches are not logged with their query (no personal data in logs).

*Alternative:* restrict it to people who may manage some team. Rejected for now: it adds an authorization rule for a read that the members pages already allow. Revisit if the employee table ever holds more than people named in BMAPP.

### Frontend: one `EmailInput` with a native `<datalist>`
`components/EmailInput.tsx` renders the existing `<input type="email">` plus `<datalist id=…>` and sets `list=` on the input. Props are the input's own plus an optional `exclude` (emails to leave out). The four call sites swap their `<input>` for it and keep their labels, errors and `aria-describedby`.

The component debounces the typed value (about 250 ms), and `useEmployeeSearch(query)` in `api/employees.ts` queries through TanStack Query (`enabled` when the trimmed value is at least 2 characters, with `staleTime` so retyping reuses results). Each `<option>` has `value={email}` and the display name as its label.

`<datalist>` is chosen because it only suggests: the input keeps any typed text, so "a nonexistent email can still be entered" holds with no extra code. Browsers also handle the keyboard and screen readers for it. `autoComplete="off"` stays on, so the browser's own history doesn't mix into the list.

*Alternatives:* a custom ARIA combobox (more code, our own accessibility testing, no gain for picking one email), or a component library (a dependency the guidelines reject for this).

### Excluding current members
`TeamMembersPage` passes `exclude={members.map(m => m.email)}` and the component filters client-side. Filtering on the server would need the endpoint to know about teams, and a team's member list is already loaded on that page.

## Risks / Trade-offs

- [Browsers render a `<datalist>`'s label differently (Chrome shows value and label, Firefox mostly the value)] → The email is always visible, which is what is filled in, so the worst case is a less descriptive list.
- [With 10 results and a substring match, a common fragment like "an" may not show the wanted person] → They keep typing, and the list narrows.
- [Emails are easier to discover] → Covered under Privacy: capped, minimum length, no listing form, consistent with existing reads.
- [Seq scan on `employees`] → The table holds people named in BMAPP, so it stays small. Add a trigram index only if it shows up in timings.
