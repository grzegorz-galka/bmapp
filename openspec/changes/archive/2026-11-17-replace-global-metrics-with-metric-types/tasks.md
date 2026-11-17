# Tasks

Every scenario in the delta specs maps to one named test, given in the task
that implements it. Backend integration tests follow the existing convention:
one file per requirement (`test_<requirement>.py`) and one function per
scenario (`test_<scenario>`). A requirement renamed in this change gets its
file renamed with it (`git mv`), keeping the functions whose scenarios
survive. A removed requirement's file is deleted.

Sections 1–4 are the backend and must land in order. Section 5 (frontend) can
start once 3.1 has fixed the API types. Section 6 needs both.

## 1. Schema and migration

- [x] 1.1 Add the `MetricType` model (decision 1) in `app/models/metric.py`.
  Add `MetricThreshold.metric_type_id` with `metric_id` made nullable and
  `ck_metric_thresholds_one_owner` (decision 2). Add `Metric.metric_type_id`,
  `Metric.metric_type` (joined, view-only) and `fk_metrics_type_definition`
  (decision 4). Remove `Metric.retired`, `ck_metrics_global_only_retired` and
  `uq_metrics_global_name_lower`, make `team_id` non-nullable, and remove the
  `Scope` enum and `Metric.scope`.
  - Verify `uv run mypy app`.
- [x] 1.2 Write `alembic/versions/0015_replace_global_metrics_with_metric_types.py`
  per decision 10, with its guards and its refusing downgrade.
  - Verify `uv run alembic upgrade head` on an empty database, and downgrade
    then upgrade on an empty one.
  - Verify `uv run alembic upgrade head` on a copy of the dev database that
    holds global metrics, then check the metric types page and two boards by
    hand. Done on 2026-11-17 against a copy of the Railway demo database
    (revision 0013: 5 teams, 143 meetings, 1828 values, no global metric).
    It upgraded through 0014 and 0015 with every count and all 1828 statuses
    unchanged, and every board and trend read through the app's services.
    Because the copy held no global metric, a second copy had its busiest
    metric made global on two boards at 0014: it converted to one type with
    its version and two linked metrics, re-pointing its derivation use, with
    every status unchanged. The copy holds invented data only.
- [x] 1.3 Cover the migration end to end (decision 10, status check).
  - Verify with `tests/integration/test_global_metrics_become_metric_types.py`:
    `test_a_global_metric_on_two_boards`,
    `test_a_global_metric_retired_in_the_catalogue`,
    `test_a_derivation_reading_another_teams_global_metric`. The first one also
    checks a correction and a linked task.

## 2. Metric types (API)

- [x] 2.1 Add `MetricTypeCreate`, `MetricTypeChange` and `MetricTypeRead` in
  `app/schemas/metric.py`, replacing the `GlobalMetric*` schemas and
  `GlobalMetricInclusion`. Add the `DomainError` subclasses for
  `metric_type_name.duplicate`, `metric_type.not_found`,
  `metric_type.retired`, `metric_type.in_use`, `metric.type_linked` and
  `metric.not_type_linked`. Remove `GlobalMetricReadOnlyError`,
  `GlobalMetricAlreadyIncludedError` and the `MetricCopySource*Error`
  classes.
  - Verify with `tests/unit/test_domain_errors.py` and
    `tests/unit/test_metric_schemas.py`, updated for the new and removed
    codes.
- [x] 2.2 Replace `app/services/global_metrics.py` with
  `app/services/metric_types.py`: add, list and read with `linked_metrics`,
  change (direction refused, unit and decimals carried by the foreign key),
  retire and bring back, delete (refused with `metric_type.in_use`), and
  record and list thresholds through the existing `new_threshold_version` and
  `read_threshold`. Log each write at INFO. Replace `app/api/global_metrics.py`
  with `app/api/metric_types.py` at `/metric-types`, gated by
  `may_define_metric_types` (renamed in `app/services/authz.py`).
  - Verify with `tests/integration/test_define_a_metric_type.py` (renamed from
    `test_define_a_global_metric.py`): `test_a_metric_type_is_added`,
    `test_a_metric_type_name_is_taken`,
    `test_invalid_properties_are_refused_as_for_a_boards_metric`,
    `test_a_boards_metric_and_a_metric_type_share_a_name`.
  - Verify with `tests/integration/test_list_and_read_the_metric_types.py`
    (renamed from `test_list_the_global_metrics.py`):
    `test_the_catalogue_is_listed`, `test_an_unknown_type`.
  - Verify with `tests/integration/test_change_a_metric_type.py` (renamed from
    `test_change_a_global_metric.py`):
    `test_a_change_of_unit_shows_on_every_linked_metric`,
    `test_a_rename_leaves_linked_metrics_names_alone`,
    `test_changing_the_direction_of_a_metric_type_is_refused`.
  - Verify with `tests/integration/test_thresholds_of_a_metric_type.py`
    (renamed from `test_thresholds_of_a_global_metric.py`):
    `test_one_threshold_judges_every_linked_metric`,
    `test_a_back_dated_type_version_rejudges_linked_metrics`,
    `test_invalid_versions_are_refused_as_for_a_boards_metric`.
  - Verify with `tests/integration/test_retire_or_delete_a_metric_type.py`
    (renamed from `test_retire_or_delete_a_global_metric.py`):
    `test_retiring_a_type_leaves_linked_metrics_alone`,
    `test_a_retired_type_cannot_be_chosen`, `test_an_unlinked_type_is_deleted`,
    `test_deleting_a_linked_type_is_refused`.
  - Verify with
    `tests/integration/test_only_an_administrator_defines_metric_types.py`
    (renamed from `test_only_an_administrator_defines_global_metrics.py`):
    `test_an_administrator_defines_a_metric_type_and_its_threshold`,
    `test_a_leader_cannot_define_a_metric_type`,
    `test_anyone_signed_in_reads_the_metric_types`.
  - Verify with `tests/unit/test_permission_is_decided_per_team_not_per_role.py`
    after the rename.
- [x] 2.3 Replace the helpers `tests/integration/global_metrics_api.py` and
  `global_metrics_seed.py` with `metric_types_api.py` (add a type, record its
  version, create a linked metric). Move every remaining caller onto it,
  `test_convert_thresholds.py` included.
  - Verify that `uv run pytest tests/integration` collects with no import error.

## 3. A board's metrics and their type (API)

- [x] 3.1 In `MetricRead` and the board's tile read, replace `scope` with
  `metric_type: {id, name} | null` (decision 9). Have `versions_by_metric` and
  `threshold_history` resolve a linked metric to its type's versions
  (decision 3). Drop the catalogue clause from `active_placement()` and
  `BoardMetric.retired`, and remove `retired_in_catalogue` (decision 8).
  - Verify with `tests/integration/test_list_the_metrics_of_a_board.py`
    (renamed from `test_list_a_boards_metrics.py`):
    `test_metrics_are_returned_in_display_order`,
    `test_a_retired_metric_is_listed_as_retired`,
    `test_a_hidden_metric_is_listed_as_hidden`,
    `test_linked_and_unlinked_metrics_are_listed_together`.
- [x] 3.2 Accept `metric_type_id` on `POST /teams/:id/metrics` (decision 7),
  making `direction` optional only when a type is given.
  - Verify with `tests/integration/test_create_a_metric_linked_to_a_type.py`:
    `test_a_metric_is_created_from_a_type`, `test_a_linked_metric_under_its_own_name`,
    `test_two_metrics_of_one_board_follow_the_same_type`,
    `test_the_name_the_type_gives_is_taken_on_the_board`,
    `test_definition_given_beside_a_type`, `test_an_unknown_type`.
  - Verify with `tests/integration/test_define_a_boards_metric.py` (renamed from
    `test_define_a_metric_on_a_board.py`, dropping
    `test_name_of_an_included_global_metric`): the existing scenarios with
    `test_a_metric_is_added` asserting "linked to no metric type", plus
    `test_neither_a_direction_nor_a_type`.
- [x] 3.3 Refuse `unit`, `decimals` and threshold versions on a linked metric
  with `metric.type_linked` (decision 5).
  - Verify with `tests/integration/test_a_linked_metric_keeps_to_its_type.py`
    (replacing `test_a_board_cannot_change_a_global_metrics_definition.py`):
    `test_a_linked_metric_is_renamed_and_regrouped`,
    `test_changing_a_linked_metrics_unit_is_refused`,
    `test_a_threshold_through_the_board_is_refused_while_linked`.
  - Verify with `tests/integration/test_record_a_threshold_version.py`, which
    passes unchanged.
- [x] 3.4 Add `DELETE /teams/:id/metrics/:metricId/type` (decision 6), gated as
  any change to the board's metrics.
  - Verify with `tests/integration/test_detach_a_metric_from_its_type.py`:
    `test_detaching_keeps_every_colour`, `test_a_detached_metric_is_changed_freely`,
    `test_later_type_versions_no_longer_apply`, `test_a_metric_that_is_not_linked`.
- [x] 3.5 Remove `include_global_metric`, `copy_metric`, their routes and
  `_refuse_a_global_definition_change`. Remove the global branches in
  `metric_values.py` (the corrections comment and the per-team filters that
  only a shared metric needed), `problems.py` and `lock_boards_and_check_name`.
  - Delete `test_include_a_global_metric_in_a_board.py`,
    `test_remove_a_global_metric_from_a_board.py`,
    `test_a_global_metrics_values_belong_to_each_team.py`,
    `test_copy_a_metric_from_another_board.py` and
    `test_only_a_boards_own_metric_is_derived.py`.
  - Verify with `tests/integration/test_record_a_value_at_a_meeting.py`
    (renamed from `test_record_a_metric_value_at_a_meeting.py`, dropping the
    two global scenarios): the existing scenarios plus
    `test_a_metric_linked_to_a_retired_type`.
  - Verify with `tests/integration/test_retire_or_delete_a_metric.py`:
    `test_deleting_a_linked_metric_leaves_its_type`.
  - Verify with `tests/integration/test_hide_a_boards_metric.py` (renamed from
    `test_hide_a_metric_on_the_board.py`, dropping
    `test_a_metric_is_copied_or_included_hidden`):
    `test_hiding_a_linked_metric_is_the_boards_alone`.
  - Verify with `tests/integration/test_change_a_metric.py`, which passes
    unchanged.
- [x] 3.6 Cover derivation with linked metrics.
  - Verify with
    `tests/integration/test_a_linked_metric_may_be_derived_and_may_be_a_source.py`:
    `test_a_derived_metric_linked_to_a_type`, `test_a_linked_metric_as_a_source`.
  - Verify with `tests/integration/test_a_source_cannot_be_deleted.py` (renamed
    from `test_a_source_cannot_be_taken_away.py`, dropping the global and copy
    scenarios): `test_deleting_a_source_is_refused`,
    `test_a_retired_source_leaves_the_derivation_missing_a_number`,
    `test_detaching_a_source_keeps_the_derivation`.
- [x] 3.7 Cover the remaining renamed requirements.
  - Verify with `tests/integration/test_an_items_metric_is_on_the_teams_board.py`
    (renamed from `test_a_linked_metric_is_on_the_teams_board.py`):
    `test_a_metric_of_another_board`, `test_a_metric_linked_to_a_metric_type`,
    `test_the_metric_is_deleted`.
  - Verify with
    `tests/integration/test_a_teams_leader_configures_its_boards_metrics.py`
    (renamed from `test_a_teams_leader_configures_its_metrics_and_thresholds.py`):
    `test_a_leader_adds_a_metric_and_its_threshold`,
    `test_an_ordinary_member_cannot_configure_metrics` (now including
    detaching), `test_an_administrator_configures_any_teams_metrics`,
    `test_a_leader_creates_and_detaches_a_linked_metric`.
  - Verify with
    `tests/integration/test_a_projects_or_products_metric_name_is_unique_within_it.py`,
    passing with its global reference replaced by a type.

## 4. Scripts and the backend gate

- [x] 4.1 Point `scripts/convert_thresholds.py`'s `global` rows at metric types
  (decision 12).
  - Verify with `tests/integration/test_convert_thresholds.py` and
    `tests/unit/test_threshold_conversion.py`.
- [x] 4.2 Run the backend gate.
  - Verify `uv run ruff check . && uv run ruff format --check . && uv run mypy app`.
  - Verify `uv run pytest --cov=app --cov-report=term-missing`, with coverage
    at least as high as on `main`.

## 5. Frontend

- [x] 5.1 Replace `api/globalMetrics.ts` with `api/metricTypes.ts`. In
  `api/metrics.ts`, replace `scope` with `metric_type`, and remove the
  inclusion and copy calls and add `detachMetric`. Update the catalogues:
  remove the `globalMetrics.*`, `metrics.include*` and `metrics.copy*` keys
  and the removed codes, and add `metricTypes.*`, `nav.metricTypes`, the
  detach texts and the new codes in `en.ts` and `pl.ts` (decision 11).
  - Verify with `npm run typecheck` and `src/i18n/catalogues.test.ts`.
  - Verify with `api/metricTypes.test.ts`, renamed from
    `globalMetrics.test.ts`.
- [x] 5.2 Replace `features/globalMetrics` with `features/metricTypes`. Route
  `/metric-types`, redirect `/global-metrics`, and change the Configuration
  entry in `AppHeader.tsx`.
  - Verify with `MetricTypesPage.test.tsx`: `the catalogue is shown`,
    `a type's threshold reads as a target value`,
    `a type is added from the dialog`, `a rejection keeps the dialog open`,
    `a leader sees the metric types without controls`.
  - Verify with `routes.test.tsx`: `the old address leads to the new page`,
    `the metric types page is under Configuration`.
  - Verify with `routes.test.tsx`: `Configuration reveals its destinations`,
    naming Metric types and not Global metrics.
- [x] 5.3 On the settings page, remove `BringMetricDialogs.tsx` and its two
  buttons. Add the type picker to `MetricForm.tsx`. In `MetricRow.tsx`, show a
  linked metric's type with its definition and thresholds read-only, and add
  "Detach from type" with confirmation.
  - Verify with `MetricSettingsPage.test.tsx`:
    `the way to add a metric is offered at the top`,
    `a linked metric is read-only where it inherits`,
    `detaching asks first`, `detaching can be cancelled`,
    `a metric is created from a type in the dialog`,
    `retired types are not offered`, and the existing dialog scenarios, which
    pass.
  - Verify with `MetricSettingsPage.test.tsx`:
    `a member records values but does not configure metrics`, now with no
    create or detach control.
  - Verify with `src/styles/controls.test.ts`, and with the appearance test for
    `creating a metric is the default way to add one`.
- [x] 5.4 Remove the global mark from the tile (`BoardPage.tsx`) and from
  `MetricDetail.tsx`, and every `scope` reference across `src`.
  - Verify with `BoardPage.test.tsx` and `MetricDetail.test.tsx`, with the
    global-mark cases removed and fixtures (`boardFixture.ts` and others) using
    `metric_type: null`.
  - Verify with `npm run lint && npm run typecheck && npm run test`.

## 6. End to end and documentation

- [x] 6.1 Replace `e2e/global-metrics.spec.ts` with `e2e/metric-types.spec.ts`:
  an administrator adds a type with a threshold, a leader creates a metric
  linked to it on their board, records a value and sees its colour, then
  detaches it. Remove copy and include from `e2e/configure-metrics.spec.ts`.
  - Verify with `npm run test:e2e` against `docker compose up`.
- [x] 6.2 Update CLAUDE.md:
  - the glossary: *Global metric* becomes *Metric type* (*Typ wskaźnika*), with
    linking, detaching and the inherited fields, and copying is removed;
  - the domain model: a Metric row with "metric type (optional)", and a
    Metric type row;
  - the Current state paragraph on global metrics and copying;
  - the GUI tests list: "define metric types" in place of "define global
    metrics", without "copy one, include a global one".
  - Add the backup-then-upgrade note for `0015` to the README.
  - Verify by reading both against the specs.
- [x] 6.3 Validate the change.
  - Verify `openspec validate replace-global-metrics-with-metric-types`.
  - Verify that the full backend and frontend gates and `docker compose up`
    work end to end on a migrated copy of the dev data.
