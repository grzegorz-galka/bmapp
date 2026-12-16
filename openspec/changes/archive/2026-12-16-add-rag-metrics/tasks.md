# Tasks

Every scenario in the delta specs maps to one named test, given in the task that
implements it. Backend integration tests follow the existing convention: one file
per requirement (`test_<requirement>.py`), one function per scenario
(`test_<scenario>`). A scenario added to an existing requirement goes into that
requirement's existing file. Frontend tests carry the scenario's name.

Sections 1 to 3 are the backend and land in order. Section 4 can start once 2.1 and
3.1 have fixed the API types.

## 1. Domain, schema and migration

- [x] 1.1 Add `ValueDomain` to `core/metric_enums.py`; add `value_domain` to
  `Metric` and `MetricType` with `direction` nullable, the per-domain checks, the
  check that a RAG metric has a type, and `fk_metrics_type_domain` (decisions 1, 3 and
  10); add the three meanings to `MetricType` (decision 11); add `rag` to `MetricValue` with its
  three checks, `MetricValue.recorded`, and `old_rag` and `new_rag` to
  `MetricValueCorrection` (decision 2). Verify with `uv run mypy app`, handling RAG
  in every reader of `direction` it reports.
- [x] 1.2 Write migration `0016_add_rag_metrics.py` with the "RAG Status" type and a
  downgrade that refuses while a RAG metric exists (decision 9, Migration Plan).
  Verify upgrade, downgrade and upgrade on an empty database, and with
  `test_the_standard_rag_status_type.py` (2 scenarios) and
  `test_the_value_domain_is_fixed.py::test_existing_metrics_hold_numbers`.
- [x] 1.3 Give `status_of` the RAG value (decision 4). Verify with the scenario "A
  RAG value is its status" added to `tests/features/metric_status.feature`.

## 2. Defining RAG metrics and types (API)

- [x] 2.1 Add `value_domain` and the meanings to the metric and type schemas and reads, and the new
  `DomainError` subclasses with the statuses of decision 6. Verify with
  `tests/unit/test_domain_errors.py` and `tests/unit/test_metric_schemas.py`.
- [x] 2.2 Create RAG metrics from a RAG type in `services/metrics.py`, and refuse
  detaching them. Verify with `test_a_rag_metrics_definition.py` (3),
  `test_detach_a_metric_from_its_type.py::test_a_rag_metric_cannot_be_detached`,
  `test_the_value_domain_is_fixed.py::test_changing_the_domain_is_refused`,
  `test_a_linked_metric_takes_its_types_value_domain.py` (2) and
  `test_define_a_boards_metric.py` (default domain; no direction and no type).
- [x] 2.3 Create and change RAG types and their meanings in
  `services/metric_types.py`. Verify with the two RAG scenarios in
  `test_define_a_metric_type.py`, `test_a_rag_type_keeps_to_its_domain.py` (2) and
  `test_a_rag_type_says_what_its_colours_mean.py` (4).
- [x] 2.4 Refuse thresholds for RAG types. Verify with
  `test_rag_has_no_threshold.py` (2).
- [x] 2.5 Refuse RAG metrics in derivations, as the derived metric and as a source.
  Verify with `test_a_rag_metric_is_neither_derived_nor_a_source.py` (3).

## 3. Recording and reading RAG values (API)

- [x] 3.1 Accept, store, clear and correct `rag` in `record_value`, with the domain
  and comment rules. Verify with `test_record_a_rag_value.py` (4),
  `test_a_value_fits_its_metrics_domain.py` (4) and
  `test_a_rag_value_is_corrected_like_any_other.py` (1).
- [x] 3.2 Add `has_value()` and use it in completeness, `owing_by_meeting` and the
  dashboard's `_recorded` (decision 5). Verify with
  `test_a_rag_value_counts_as_recorded.py` (2) and the RAG scenarios in the existing
  completeness and `test_who_still_owes_data_for_a_meeting.py` files, and that
  `grep -rn "value.is_not(None)" app` finds it only in `has_value` and `_numbers`.
- [x] 3.3 Return `rag`, `previous_rag`, `previous_4_rag` and the improvements on the
  board, and `rag` in the trend, sparkline and corrections. Verify with
  `test_the_board_compares_rag_values.py` (3).
- [x] 3.4 Run the backend gates: `uv run pytest --cov=app` (at least 85%, no drop),
  `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`.

## 4. Frontend

- [x] 4.1 Extend `api/metrics.ts` and `api/metricTypes.ts` (`value_domain`, nullable
  `direction`, `rag` fields) and add the new texts and error codes to `en.ts` and
  `pl.ts`. Verify with `npm run typecheck`.
- [x] 4.2 Creating: RAG types at the type step of `CreateMetricDialog`, with their
  meanings at the details step, none with Derivation as the source, and no RAG metric
  in the source picker. Verify in `CreateMetricDialog.test.tsx` ("A RAG metric is
  created in the dialog", "A derived metric holds a number", "The picker leaves RAG metrics
  out").
- [x] 4.3 The settings page's RAG row and its controls. Verify in
  `MetricSettingsPage.test.tsx` ("The settings page names a RAG metric", "A RAG
  metric offers neither threshold controls nor detaching", "A RAG metric offers no
  detaching").
- [x] 4.4 The metric types page: RAG types listed, added and their meanings changed.
  Verify the three scenarios in its test file.
- [x] 4.5 The recording view's RAG row, waiting for the comment (decision 7) and
  showing the chosen colour's meaning. Verify in `RecordingView.test.tsx` the scenarios
  of "Recording a RAG value in the recording view" (3), "Red and Amber wait for their
  comment" (2) and "The meaning of the chosen colour is shown" (2).
- [x] 4.6 The tile's status, badge and change indicators (decision 8), and the view
  switch's count. Verify in `TileMarks.test.tsx` and `BoardPage.test.tsx`: the two
  scenarios of "A RAG metric's tile", "A RAG metric's badge", "A RAG metric's badge
  shows what the colour means", "A RAG metric's badge without a meaning has no
  tooltip", "A RAG metric's indicators", "A RAG status that did not change"
  and "The count follows a RAG value". Keep `contrast.test.ts` green.
- [x] 4.7 The sparkline, trend chart and values grid. Verify the two scenarios of "A
  RAG metric's charts" in `MetricDetail.test.tsx`.
- [x] 4.8 The project's and product's pages, with `latestPoint` counting a RAG value.
  Verify the two scenarios in `ProjectPage.test.tsx`.
- [x] 4.9 Run the frontend gates: `npm run test`, `npm run lint`,
  `npm run typecheck`.

## 5. The whole flow and the glossary

- [x] 5.1 Add *Value domain*, *RAG status* and a RAG type's *colour meanings* to the CLAUDE.md glossary, and amend
  *Metric*, *Metric value* and *Status* to match. Verify the terms are the ones used
  in the code and in `en.ts`.
- [x] 5.2 Add `e2e/rag-metrics.spec.ts`: a leader adds a project metric of the type
  "RAG Status", a member records Red with a comment, and the board shows it. Verify
  it passes against the Compose stack.
