# Tasks

## 1. Search the recorded employees (backend)

- [x] 1.1 Add `search_employees(session, query, limit)` to `app/services/employees.py`: a case-insensitive substring match on email, name, surname and "name surname", with LIKE wildcards escaped, ordered by email and limited. Verify with unit-level tests of the escaping and with `uv run mypy app`.
- [x] 1.2 Add the `EmployeeSuggestion` response schema (`id`, `email`, `display_name`) and the query validation raising `employee_search.too_short` / `employee_search.too_long` against `q`. Verify with unit tests of the validator: trims, 2 and 254 accepted, 1 and 255 rejected with their codes.
- [x] 1.3 Add `app/api/employees.py` with `GET /employees?q=`, behind the usual token dependency, and register it in `main.py`. Verify with `tests/integration/test_search_the_recorded_employees.py`, one test per scenario of "Search the recorded employees" (by email, by name, at most ten, nothing matches, wildcards literal, too short, too long, any signed-in person, needs a session), passing under `uv run pytest`.
- [x] 1.4 Run `uv run ruff check . && uv run ruff format --check . && uv run mypy app` and `uv run pytest --cov=app`. Verify that all pass and coverage does not drop.

## 2. Email fields suggest recorded employees (frontend)

- [x] 2.1 Add `api/employees.ts` (`searchEmployees(q)`; the query hook, enabled from 2 trimmed characters, lives beside `EmailInput` as hooks live beside their feature) and the translations for `employee_search.too_short` / `employee_search.too_long` in `en.ts` and `pl.ts`. Verify with an `api/employees.test.ts` covering the request URL and encoding, and with `npm run typecheck`.
- [x] 2.2 Add `components/EmailInput.tsx`: the email input with a linked `<datalist>`, a debounced query, options of email labelled by display name, and an `exclude` prop. Verify with `components/EmailInput.test.tsx` tests for "Nothing is suggested for one character", that suggestions appear as options, that `exclude` leaves people out, and that typed text is never replaced or restricted.
- [x] 2.3 Use `EmailInput` for the leader field in `TeamsPage.tsx`, the member field in `TeamMembersPage.tsx` (with `exclude` set to the current members), and the manager and owner fields in `ProjectsAndProductsPage.tsx`. Verify that the existing page tests still pass and that new tests cover "A member is added by choosing a suggestion", "An address with no suggestion is still accepted", "Current members are not suggested" (`TeamMembersPage.test.tsx`) and "A project manager is chosen from the suggestions" (`ProjectsAndProductsPage.test.tsx`).
- [x] 2.4 Extend `e2e/manage-team-members.spec.ts`: type part of a recorded employee's name, choose the suggestion, add, and see the member listed. Verify that it passes under `npm run test:e2e`.
- [x] 2.5 Run `npm run lint && npm run typecheck && npm run test`. Verify that all pass.

## 3. Documentation

- [x] 3.1 Note the employee search in CLAUDE.md's current-state section (the endpoint, its 2-character minimum and 10-result cap, and that suggestions never restrict entry). Verify that the text matches the behaviour.

## Workflow follow-up

- Sync the delta spec and archive the change once merged.
