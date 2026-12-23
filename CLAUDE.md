# CLAUDE.md

BMAPP — Board Meetings Application. Keep this file short and current: when a
convention changes, update it in the same PR. What the system does is specified
in `openspec/specs/`; this file holds only what the specs and the code don't say.

## Project overview

BMAPP is a working application for the weekly team briefings ("board
meetings") the organization's software teams run along Kaizen / Lean lines. A
team's board shows its metrics, coloured green, amber or red against the
threshold in force at each meeting and charted along the sequence of meetings,
next to its problems and tasks. Members record values at a meeting, raise and
progress problems and tasks, and answer a weekly pulse check. The application
opens on a personal dashboard and reads in English or Polish.

Built: every capability in `openspec/specs/` (`openspec list --specs`). Agreed
but not built: **targets** (editable company and team declarations; the company
ones are constants in `app/services/dashboard.py` until then). Propose it
through the `openspec-propose` skill rather than adding it inline.

## Glossary

Use these exact terms in code, UI and tests. Polish translations of the domain
terms are fixed in the `add-i18n-en-pl` change's `design.md`.

- **Dashboard** (*Pulpit*) — the landing page at `/`: company declarations, the
  viewer's teams, board meetings and assigned items. The way into boards, not a
  board.
- **Board** — a team's page: metrics + problems + tasks.
- **Meeting** — one occurrence of a team's board meeting, opened explicitly by a
  member; a skipped week has none. Metric values belong to a meeting and have no
  date of their own.
- **Schedule** — the weekday and time a team meets, on the organization's clock
  (Europe/Warsaw). It proposes the next meeting's date; it never creates one.
- **Host** (*prowadzący*) — the member who runs one meeting. Rotates; not the
  team leader.
- **Leader deputy** (*zastępca lidera*, code `deputy`) — stands in for the team
  leader: configures the board and schedule and manages ordinary members. Only
  the leader or an administrator appoints, revokes or removes one.
- **Metric** — a named thing a team measures, with a unit and a fixed
  **direction**: higher is better, lower is better, or within a band; or a **RAG
  status** instead. A metric with values is **retired**, never deleted. A metric
  may be **hidden on the board**: it still takes values and counts as owed, but
  shows no tile.
- **Metric type** (*Typ wskaźnika*) — a standard definition in the admin
  catalogue at `/metric-types`. A metric **linked** to a type at creation takes
  its unit, decimals, direction and thresholds; **detaching** copies the
  type's thresholds onto it, for good.
- **Value domain** — what a metric's values are, `number` or `rag`, fixed when
  its type or it is added.
- **RAG status** (*Status RAG*) — a value that is red, amber or green itself
  (code `rag`), with no unit, direction or threshold; red and amber need a
  comment. A RAG metric always follows a RAG metric type and is never detached
  or derived. The type may say what its colours mean (`red_meaning` and so on).
- **Threshold** (*próg*) — one append-only, possibly back-dated version of what
  green and amber mean for a metric, with a reason. A value is judged against the
  version in force on its meeting's date. A version carries a **target value**
  (code `target_value`) and green/amber **tolerances** in per cent of it (only
  the worse side counts); a target value of 0, or a version older than target
  values, takes absolute boundaries. `bounds_of` resolves a version into
  boundaries; `status_of` judges against them.
- **Derived metric** (*wskaźnik wyliczany*) — a metric whose number "Derive"
  works out from source metrics in the same ISO week: `mean`, `sum`,
  `weighted_mean` or `delta`. Saved as an ordinary value (a snapshot), never
  computed when read.
- **Aggregate** (*wskaźnik zbiorczy*) — a derived metric over **all active
  projects or products** of the team instead of named sources: every metric of
  one metric type, found by `aggregate_sources()` when read or derived. `sum` or
  `mean` of numbers; `colour_count` or `colour_percentage` of one colour of RAG
  statuses, where every metric counts, so it is a share of statuses, not of
  projects. A closed meeting leaves out metrics added after it.
- **Project** / **Product** — work a team follows, with a **project manager** /
  **product owner** named by email (naming gives no permission). Their metrics
  are the board's own, labelled "PRJ-042 · Budget consumed" by `metricLabel()`,
  added hidden, never derived, and **retired while the project or product is
  inactive**.
- **Inherited metric** (*wskaźnik dziedziczony*) — another team's metric placed
  on a board, read-only there; the **owning team** is `metrics.team_id`. It
  shows the value of the owning team's meeting in the same ISO week, is never
  owed, and may name a receiving-board member as a contact owner. An aggregate
  counts it, falling back to the week before with a saved warning.
- **Metric value** — one number for one metric at one meeting, with an optional
  comment and a **colour set by hand** (which needs the comment); for a RAG
  metric its RAG status, which is never "set by hand".
- **Status** — green, amber, red, no data or no threshold. Computed when read by
  `status_of`, never stored; a boundary counts as the better zone. A RAG metric's
  is its value.
- **Target** — a declaration in prose, *not* a number. A colour never comes from
  a target, only from a threshold, whose number is a **target value**.
- **Problem** — an obstacle with a root cause ("reason") and a proposed
  solution. **Task** — an action item, possibly raised from a problem.
- **PDCA stage** — not started, plan, do, check, act. Reaching *act* closes and
  **archives** the item: read-only, never reopened, never deleted. An item
  records the meeting it was raised and closed at. Overdue is decided on the
  server (Europe/Warsaw).
- **Pulse check** — each member's weekly answer for a meeting: a rating 1–5 and
  three optional texts. Coloured by fixed bands (4–5 green, 3 amber, 1–2 red),
  not a threshold: it is not a metric. Kept as "Pulse check" in Polish.

Retired terms; keep them out of code and UI: **indicator** (teams track metrics
directly), **hub** (now the dashboard), **global metric** and copying a metric
between boards (replaced by metric types).

## Tech stack

| Layer    | Choice |
|----------|--------|
| Database | PostgreSQL 18, migrations via Alembic |
| Backend  | Python 3.14, FastAPI, SQLAlchemy 2.x, Pydantic v2, PyJWT |
| Frontend | React 19 + TypeScript 6, Vite 8, react-router, TanStack Query, Recharts (pinned), i18next, oidc-client-ts |
| Tests    | pytest (+ pytest-bdd, httpx), Vitest + Testing Library, Playwright |
| Tooling  | uv, Ruff, mypy, ESLint + Prettier |
| Runtime  | Docker Compose, on-premise; OpenShift images (`*/Dockerfile.openshift`); Railway for a dev-mode demo only |

Conventions the code alone won't tell you:

- **TypeScript stays on 6**: `typescript-eslint` does not load against TS 7, so
  `npm run lint` would fail. Revisit when it supports TS 7.
- **Managed Edge and Chrome only.** Use current Chromium web platform features
  (popover, `<dialog closedby>`, anchor positioning) with no fallback or
  polyfill. Playwright runs Chromium only.
- **Every user-facing string goes through i18n**, including `aria-*` text:
  `frontend/src/i18n/en.ts` and `pl.ts` (typed as `Translations`, so a missing
  key is a `tsc` error). Pluralised keys carry `_one`, `_few`, `_many`, `_other`
  in both languages.
- **API errors are `{field, code, message}`.** The frontend translates `code`
  (`team_name.duplicate`); `message` is for developers and never displayed. A
  released code is never renamed. Services set it on their `DomainError`;
  Pydantic validators raise `PydanticCustomError` with the code as its type.
- **Styling:** theme tokens in `frontend/src/styles/theme.css` (dark default,
  light alternative), CSS Modules in components, `--line-control` on anything
  operable. Buttons come only from `src/styles/controls.module.css` (`.button`,
  `.default`, `.segmented`, `.link`); solid accent fill marks an on state, never
  an action. `contrast.test.ts` and `controls.test.ts` enforce this.
- **Overlays use the platform:** native `popover` and `<dialog>`, never
  hand-rolled outside-click or z-index code. Dialogs reuse
  `components/Modal.tsx`; unit tests use `src/test/popoverStub.ts`.
- **The OpenShift Dockerfiles name no organization's infrastructure:** base
  images and package indexes are build arguments with public defaults, private
  credentials optional BuildKit secrets.
- **Fonts are self-hosted** (`@fontsource`), never from a CDN: the deployment is
  on-premise.
- **After changing a frontend dependency** run
  `docker compose up -d --build --renew-anon-volumes frontend`; the anonymous
  `node_modules` volume otherwise keeps the old tree.

## Rules the code depends on

Single sources of truth; reuse them rather than re-deriving:

- Whether a metric placement is active: `active_placement()` (SQL) and
  `BoardMetric.retired` (Python) in `app/services/metrics.py`. Both count an
  inactive project or product, and an inherited placement takes its
  retirement from the owning team's.
- Whether a placement is inherited (its team is not the metric's):
  `own_placement()` (SQL) and `BoardMetric.inherited` (Python). Every write to
  a metric or its values goes through `get_own_metric`, which requires the
  owning team's board.
- Whether a metric has a value at a meeting: `has_value()` (SQL) and
  `MetricValue.recorded` (Python). A comment or a colour set by hand is none.
- Who still owes data for a meeting: `owing_by_meeting`, used by both the board
  and the dashboard.
- Time: wall-clock dates and times are Europe/Warsaw via `app/core/time.py`;
  instants are stored in UTC.
- Numbers are exact decimals (`NUMERIC(21, 6)`) and travel as strings. Charts
  plot floats but never decide a status.
- People are named by **display name** (stored name and surname, else derived by
  `app/services/names.py`); every response that names a person carries
  `display_name` beside the email. Show the email only where the address is the
  point (members page, account menu, add-by-email fields via
  `components/EmailInput.tsx`).
- A team's pages lead back to where they were opened from: the origin travels in
  react-router location state, with a fixed fallback.
- There is no `/me/*` API: personal pages read `GET /dashboard` and the per-team
  endpoints.

## How work is done here: OpenSpec

Behaviour is agreed in `openspec/` **before** it is implemented; the specs are
the record of what the system must do. The `openspec-*` skills in
`.claude/skills/` drive the lifecycle: explore, propose, update, apply, sync,
archive.

- **Planning never edits project code.** Proposing or updating a change
  produces artifacts and stops, even when the request asked for the feature.
  Implementation starts on a fresh request, through `openspec-apply-change`.
- **Change specs are deltas** (ADDED/MODIFIED/REMOVED); the merged result lands
  in `openspec/specs/` at sync or archive.
- **Every requirement carries scenarios, and every scenario maps one-to-one onto
  a named automated test.**
- Decisions are recorded in the `design.md` of the change that settles them.
  Open product decisions are listed in `README.md`.

## Code layout and standards

- `backend/app/`: `api/` routers validate input and call `services/`, which hold
  business logic with no HTTP and no session handling; `models/` are plain
  persistence. Raise domain exceptions in services; one exception handler maps
  them to HTTP.
- `frontend/src/features/<feature>/` holds its own page components; routing is
  one file, `routes.tsx`. Server state via TanStack Query, local UI state via
  React state, no global state library.
- Every schema change is an Alembic migration; never edit a merged one.
- REST with plural nouns, JSON, ISO 8601 dates.
- Add a dependency only if it removes meaningful code, and name it in the PR.
- Comments explain *why*. No commented-out code, no abstractions or
  configuration "for the future".

## Testing

- Backend line coverage stays ≥ 85% (`uv run pytest --cov=app`); coverage must
  not drop.
- Integration tests in `backend/tests/integration/` hit the real Postgres from
  Compose (`docker compose up -d db` first).
- BDD (pytest-bdd, `backend/tests/features/`) only for business rules worth
  stating in plain language: `metric_status.feature`, `item_lifecycle.feature`.
  No BDD for CRUD plumbing.
- Playwright (`frontend/e2e/`) covers the main user flows; add a spec when a
  change adds one.
- Fix failing tests; never skip or weaken one to get to green.

Before finishing, run the narrowest relevant tests, then the full gates:

```bash
cd backend  && uv run pytest && uv run ruff check . && uv run ruff format --check . && uv run mypy app
cd frontend && npm run test && npm run lint && npm run typecheck
```

`README.md` has every other command (running the stack, migrations, e2e).

## Git workflow

- Branch from `main`: `feature/<short-name>`, `fix/<short-name>`,
  `docs/<short-name>`.
- Conventional Commits (`feat:`, `fix:`, `test:`, `refactor:`, `docs:`,
  `chore:`), imperative, ≤ 72 characters in the subject.
- Every change goes through a PR stating what and why, listing new
  dependencies, and linking the change's `design.md`. CI must be green.
- Never push to `main` or force-push a shared branch.

## Security

`SECURITY.md` is the security concept in full; read it before touching
authentication or authorization.

- Production signs in through the corporate OIDC identity broker (public
  client, PKCE, no secret); the backend validates the JWT and keeps no session.
  The employee's lower-cased email is the identity.
- Tokens live in the page's memory only. The one thing in `sessionStorage` is
  the sign-in in progress (`state`, PKCE verifier), which must survive the
  redirect to the broker. The broker settings are read at page load from
  `/config.js` (`src/config/runtime.ts`); `VITE_AUTH_MODE` stays build-time.
- Dev mode (`BMAPP_MODE=dev`, `VITE_AUTH_MODE=dev`) replaces the broker with a
  login window issuing a token of the same shape. It must never coexist with
  `BMAPP_OIDC_ISSUER`. The only deployment in dev mode is the Railway demo:
  invented data only.
- Authorization has **no roles**: an admin flag from `BMAPP_ADMIN_EMAILS` plus
  `team_members` rows. Ask "may this user do X to *this team*?".
- All configuration comes from environment variables (`.env.example`); never
  commit `.env` or a secret. Validate input with Pydantic; never build SQL
  strings. Log no personal data beyond the email where auditing needs it.
