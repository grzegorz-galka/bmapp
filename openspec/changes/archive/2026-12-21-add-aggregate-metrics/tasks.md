# Tasks

Every scenario in the delta specs maps to one named test, given in the task that
implements it. Backend integration tests: one file per requirement
(`test_<requirement>.py`), one function per scenario (`test_<scenario>`); a scenario
added to an existing requirement goes into that requirement's file. Frontend tests carry
the scenario's name.

Sections 1 to 3 land in order. Section 4 can start once 1.2 and 3.1 have fixed the API
types; within it, 4.2, 4.3 and 4.7 share no file with 4.4 to 4.6.

## 1. Schema and the API's shape

- [x] 1.1 Add `AggregateScope` and the two kinds to `core/metric_enums.py`, the three
  columns and checks to `Metric` (decision 1), and migration
  `0017_add_aggregate_derivations.py`. Verify in `test_migration_0017.py`, on a database
  of its own through `migration_db.py`: upgrade, downgrade and upgrade; the downgrade
  refused while an aggregate exists; models and schema agree.
- [x] 1.2 Extend the write and read schemas and add the new `DomainError` subclasses
  (decision 3). Verify with `tests/unit/test_metric_schemas.py` and
  `tests/unit/test_domain_errors.py`.

## 2. Setting and reading an aggregate (API)

- [x] 2.1 Check and store an aggregate in `services/derivations.py`, for a new and an
  existing metric. Verify with `test_an_aggregate_fits_its_kind_and_its_type.py` (6) and
  that `test_define_a_metrics_derivation.py` still passes unchanged.
- [x] 2.2 Find the sources and the gaps with `aggregate_sources`, called by
  `load_derivations` (decision 4). Verify with
  `test_the_sources_an_aggregate_finds.py` (7),
  `test_a_derivation_over_all_projects_or_products.py` (4), and a test that a board with
  three aggregates takes as many statements as a board with one.
- [x] 2.3 Lock and check the type, and refuse deleting one an aggregate names
  (decision 7). Verify with `test_the_type_an_aggregate_names.py` (3) and
  `test_retire_or_delete_a_metric_type.py::test_deleting_a_type_an_aggregate_names_is_refused`.

## 3. Deriving an aggregate (API)

- [x] 3.1 Add `derive_colour` and derive aggregates in `derive_value` (decisions 2 and
  5). Verify with unit tests of `derive_colour`, including the rounding, and
  `test_derive_an_aggregate.py` (6).
- [x] 3.2 Refuse missing sources by identifier, and an aggregate with none (decision 6).
  Verify with `test_an_aggregate_is_strict_about_its_sources.py` (3) and
  `test_an_aggregate_holds_nothing_in_place.py` (2).
- [x] 3.3 Leave out of a closed meeting every metric with no value there (decision 11), passing
  `today` from the router. Verify with `test_an_aggregate_at_a_closed_meeting.py` (5).
- [x] 3.4 Run the backend gates: `uv run pytest --cov=app` (at least 85%, no drop),
  `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`.

## 4. Frontend

- [x] 4.1 Extend `api/metrics.ts`, and add the texts and error codes to `en.ts` and
  `pl.ts`, with the reworded `metric_type.in_use` (decisions 3, 7 and 9). Verify with
  `npm run typecheck`.
- [x] 4.2 The derivation editor and the row's reading (decision 8). Verify in
  `MetricSettingsPage.test.tsx` the scenarios of "The derivation editor sets an
  aggregate" (4) and "An aggregate reads with its sources and its gaps" (2).
- [x] 4.3 The create dialog's defaults, in `prefill.ts`. Verify in
  `CreateMetricDialog.test.tsx` the scenarios of "An aggregate's definition is
  pre-filled" (4).
- [x] 4.4 The recording view's note and refusals. Verify in `RecordingView.test.tsx` the
  scenarios of "Derive an aggregate in the recording view" (5), and that a missing
  identifier the page does not know falls back to the code's text.
- [x] 4.5 The recording view's stale note (decision 12). Verify in
  `RecordingView.test.tsx` the scenarios of "The recording view points out a stale
  aggregate" (5), and that a board without aggregates sends no further request.
- [x] 4.6 The metric detail's sources section (decision 10). Verify in
  `MetricDetail.test.tsx` the scenarios of "The metric detail lists an aggregate's
  sources" (3).
- [x] 4.7 The sentence in the detach confirmation. Verify "The confirmation mentions
  aggregates" in `MetricSettingsPage.test.tsx`.
- [x] 4.8 Run the frontend gates: `npm run test`, `npm run lint`, `npm run typecheck`.

## 5. The whole flow and the glossary

- [x] 5.1 Add **Aggregate** (*wskaźnik zbiorczy*) to the CLAUDE.md glossary and the two
  kinds to *Derived metric*. Verify the terms match the code and `en.ts`.
- [x] 5.2 Add `e2e/aggregate-metrics.spec.ts`: a leader creates the percentage of red
  over all active projects; a member records two projects' statuses, derives 50 % and
  sees it on the board, then changes one status and is told what the statuses now give. Verify it passes against a Compose stack.
