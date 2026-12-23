# Tasks

Every scenario in the delta specs maps to one named test, given in the task that
implements it. Backend integration tests: one file per requirement
(`test_<requirement>.py`), one function per scenario (`test_<scenario>`); a scenario
added to an existing requirement goes into that requirement's file. Frontend tests carry
the scenario's name. Numbers in brackets are how many scenarios a file gains.

Sections 1 to 4 land in order. Section 5 can start once 2.1 and 3.1 have fixed the API
types; within it, 5.3 and 5.4 share no file with 5.5 to 5.7.

## 1. Schema and the placement rule

- [x] 1.1 Add `MetricValueFallback` and migration `0018_add_inherited_metrics.py`
  (decision 9). Verify in `test_migration_0018.py`, on a database of its own through
  `migration_db.py`: upgrade, downgrade and upgrade; the downgrade refused while a
  placement is inherited; models and schema agree.
- [x] 1.2 Add `own_placement()`, `BoardMetric.inherited`, and the owning placement's
  retirement to `active_placement()` and `BoardMetric.retired` (decisions 1 and 4).
  Verify with a unit test that the twin and the SQL agree for an own placement, an
  inherited one, and one whose owning placement is retired, and that every existing
  test still passes unchanged.
- [x] 1.3 Reword "inherited" where it means what a linked metric takes from its type
  (decision 12). Verify that `grep -rni inherit backend/app frontend/src` lists only the
  new meaning, `core/db.py` and `icons.tsx`, and that `npm run typecheck` and `uv run
  mypy app` pass.

## 2. Inheriting and the guards (API)

- [x] 2.1 Add `team` and `inherited` to the metric reads, `POST
  /teams/{team_id}/inherited-metrics`, and the `metric_inherit.*` errors (decisions 3 and
  10). Verify with `test_inherit_another_teams_metric.py` (4),
  `test_what_can_be_inherited.py` (4), and unit tests of the new `DomainError`s in
  `tests/unit/test_domain_errors.py`.
- [x] 2.2 Add `get_own_metric` and move every write onto it; `change_metric` takes only
  the group, hiding and owner of an inherited placement, the owner a member of the
  receiving team (decision 2). Verify with `test_an_inherited_metric_is_read_only.py` (6),
  `test_an_inherited_metrics_values_are_not_recorded_from_the_board_that_inherits_it.py`
  (3), `test_configuring_a_board_gives_no_right_over_an_inherited_metric.py` (4), and
  `test_a_teams_leader_configures_its_boards_metrics.py` (+2). Then `grep -n
  get_board_metric backend/app` shows no write path.
- [x] 2.3 Stop inheriting through `DELETE`, and refuse deleting a metric, a project or a
  product another board inherits (decision 3). Verify with
  `test_stop_inheriting_a_metric.py` (1),
  `test_a_metric_another_board_inherits_cannot_be_deleted.py` (2), and
  `test_delete_a_project_or_a_product.py` (+1).
- [x] 2.4 Require a named source's own team in `check_derivation`. Verify with
  `test_a_named_source_is_on_its_owning_teams_board.py` (2), and that
  `test_define_a_metrics_derivation.py` still passes unchanged.

## 3. Reading inherited values (API)

- [x] 3.1 Map the board's meetings onto the owning teams' meetings in `build_board`, with
  `read_at` and the threshold of the owning meeting's date (decision 5). Verify with
  `test_the_value_an_inherited_metric_shows.py` (5),
  `test_an_inherited_metrics_earlier_values.py` (2),
  `test_the_owning_teams_changes_show_on_every_board.py` (3), and a test that a board
  with three inherited metrics of two teams takes as many statements as a board with
  one.
- [x] 3.2 The same mapping in `build_trend`. Verify with
  `test_an_inherited_metrics_trend.py` (1).
- [x] 3.3 Leave inherited placements out of completeness, `owing_by_meeting` and the
  dashboard's counts (decision 6). Verify with
  `test_how_complete_a_meetings_recording_is.py` (+1),
  `test_who_still_owes_data_for_a_meeting.py` (+1), and
  `test_a_meetings_figures_leave_inherited_metrics_out.py` (1).
- [x] 3.4 Add `GET /teams/{team_id}/inherited-parents` (decision 10). Verify with
  `test_list_and_read_a_teams_projects_and_products.py` (+1) and
  `test_inherited_projects_and_products_are_listed_apart.py` with its first and third
  scenarios (2).

## 4. Aggregates and the fallback (API)

- [x] 4.1 Widen `aggregate_sources` to inherited placements and their parents, naming
  the owning team (decision 7). Verify with `test_the_sources_an_aggregate_finds.py`
  (+3), and that a board with three aggregates still takes as many statements as a board
  with one.
- [x] 4.2 Fall back to the week before for an aggregate's inherited sources in
  `derive_value` (decision 8). Verify with
  `test_an_inherited_source_falls_back_to_the_week_before.py` (5) and
  `test_an_aggregate_is_strict_about_its_sources.py` (+1).
- [x] 4.3 Check, store, clear and return fallbacks in `record_value`, the board and the
  trend (decision 9). Verify with
  `test_a_fallback_is_saved_with_the_derived_number.py` (7),
  `test_a_fallbacks_source_can_still_be_deleted.py` (1), and unit tests of the
  write schema in `tests/unit/test_metric_schemas.py`.
- [x] 4.4 Run the backend gates: `uv run pytest --cov=app` (at least 85%, no drop),
  `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`.

## 5. Frontend

- [x] 5.1 Extend `api/metrics.ts`, `api/projects.ts` and the value types, and add the
  texts and error codes to `en.ts` and `pl.ts` (decisions 10 and 13). Verify with `npm
  run typecheck`.
- [x] 5.2 `metricSource()` and `SourceIcon` for an inherited metric (decision 11). Verify
  in `metricLabel.test.ts` and `BoardPage.test.tsx` the scenarios "An inherited metric"
  and "An inherited project's metric".
- [x] 5.3 The create dialog's Inherited source and its two steps. Verify in
  `CreateMetricDialog.test.tsx` the scenarios "Inherited is offered last", "Inherited
  offers another team's own metrics", "Inherited does not offer the board's own team" and
  "A metric already inherited is not offered", and those of "The create dialog inherits
  in two steps" (3).
- [x] 5.4 The settings row of an inherited metric. Verify in `MetricSettingsPage.test.tsx`
  the scenarios of "The settings page shows an inherited metric" (2).
- [x] 5.5 The tile, the recording view and the metric detail of an inherited metric.
  Verify in `BoardPage.test.tsx` the scenarios of "The board shows an inherited metric"
  (2), in `RecordingView.test.tsx` those of "The recording view shows an inherited metric
  read-only" (2), and in `MetricDetail.test.tsx` "The detail names the owning team".
- [x] 5.6 The fallback: shown after deriving, sent with the value, and warned of on the
  tile and in the detail. Verify in `TileMarks.test.tsx`, `RecordingView.test.tsx` and
  `MetricDetail.test.tsx` the scenarios of "A saved fallback is shown with the value"
  (3), and in `RecordingView.test.tsx` that saving sends the fallbacks of the answer.
- [x] 5.7 The projects and products page's inherited section and refusal. Verify in
  `ProjectsAndProductsPage.test.tsx` "The page lists inherited projects apart" and "A
  refused deletion of an inherited project's is explained".
- [x] 5.8 Run the frontend gates: `npm run test`, `npm run lint`, `npm run typecheck`.

## 6. The whole flow and the glossary

- [x] 6.1 Add **Inherited metric** (*wskaźnik dziedziczony*) and the owning team to the
  CLAUDE.md glossary; name `own_placement()` and `get_own_metric` under "Rules the code
  depends on"; correct the `Metric` docstring that says a metric has exactly one
  placement. Verify the terms match the code and `en.ts`.
- [x] 6.2 Add `e2e/inherited-metrics.spec.ts`: the leader of one team inherits another
  team's project RAG metric; a member of the owning team records Red; the first board
  shows it read-only with its date. The first team's percentage of Red then derives with
  a fallback warning while the owning team has not recorded that week. Verify it passes
  against a Compose stack, and that the whole Playwright suite still passes.
