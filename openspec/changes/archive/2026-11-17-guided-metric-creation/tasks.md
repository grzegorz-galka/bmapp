# Tasks

Starts only after `replace-global-metrics-with-metric-types` is implemented
and archived. Every scenario in the delta specs maps to one named Vitest test,
in the file the task names, or to the Playwright flow in 5.1.

## 1. Confirm the API carries the dialog

- [x] 1.1 Confirm that `POST /teams/:id/metrics` accepts each combination the
  dialog sends, with no backend change:
  - `project_id` with `metric_type_id` and `hidden: false`;
  - `product_id` with no type;
  - `derivation` with `metric_type_id`.
  - Verify with
    `tests/integration/test_create_a_project_or_products_metric_from_the_board.py`:
    `test_a_projects_metric_is_created_shown` and
    `test_a_products_metric_with_a_type` (which creates a product's metric
    both with a type and without one). Stop and raise it if either needs a
    backend change. None did.
  - `derivation` with `metric_type_id` is already covered by
    `test_a_derived_metric_linked_to_a_type` in
    `test_a_linked_metric_may_be_derived_and_may_be_a_source.py`.
  - Verify with
    `tests/integration/test_a_projects_or_products_metric_is_listed_on_both_pages.py`:
    `test_created_on_the_project_page_seen_on_the_settings_page`,
    `test_hidden_on_the_settings_page_seen_on_the_project_page`.

## 2. Source and pre-fill

- [x] 2.1 Add `metricSource()` beside `metricLabel()` (decision 1).
  - Verify with `api/metricLabel.test.ts`: one case per source.
- [x] 2.2 Add `prefillFromSources()` in `features/metrics/prefill.ts`
  (decision 3).
  - Verify with `features/metrics/prefill.test.ts`:
    `a mean of three availability metrics`, `sources that agree`,
    `sources that disagree`, `a sum of one type takes no type`,
    `a delta of a band metric`.

## 3. The create dialog

- [x] 3.1 Build `features/metrics/CreateMetricDialog.tsx` (decision 2). It
  reuses `DerivationEditor` in the source step, the type summary from the
  interim picker in the type step, and `MetricForm`'s fields in the details
  step. Add `fixedSource`, and the "create one" link carrying `useHere()`
  (decision 4). Replace `MetricForm` on the settings page and in
  `DetailMetrics.tsx`, and delete what is left of the single-step form. Add the
  catalogue keys to `en.ts` and `pl.ts`.
  - Verify with `CreateMetricDialog.test.tsx`:
    `the four sources are offered`, `a project is chosen`,
    `derivation asks for its sources`, `a project's source needs a project`,
    `a type is chosen`, `the type step is skipped`,
    `going back keeps what was chosen`, `a custom metric is created`,
    `a rejected name keeps the dialog on its step`, `cancelling adds nothing`,
    `retired types are not offered`, `no type to offer`,
    `a metric is created from a type in the dialog`,
    `the pre-selected type is cleared`, `a team with no product`.
  - Verify with `MetricSettingsPage.test.tsx`: the existing dialog scenarios
    (`a metric is created from the dialog`, `cancelling leaves the board
    unchanged`, `a rejection keeps the dialog open`) pass through the new
    dialog.
  - Verify with `ProjectPage.test.tsx`: `a metric is added from the project
    page`, `the project page's dialog skips the source`.
  - Verify with `ProjectsAndProductsPage.test.tsx`: `creating a project leads
    back`.

## 4. Source icons

- [x] 4.1 Add `components/SourceIcon.tsx` (decision 5) and place it on the
  tile in `BoardPage.tsx` and on the frame in `MetricRow.tsx`.
  - Verify with `BoardPage.test.tsx`: `a project's metric on the board`,
    `a custom metric`.
  - Verify with `MetricSettingsPage.test.tsx`: `a derived metric on the
    settings page`, `the icon follows a derivation set later`.
  - Verify with `src/styles/contrast.test.ts` and `controls.test.ts`, and by
    looking at a tile with a comment in both themes.

## 5. End to end and documentation

- [x] 5.1 Add to `e2e/configure-metrics.spec.ts`:
  - a leader creates "Budget consumed" for a project from the settings page,
    sees its tile with the project icon, and finds it on the project's page
    (`a project's metric is created from the settings page`);
  - a leader creates a mean of two metrics linked to one type, and it is
    created linked to that type.
  - Verify with `npm run test:e2e`.
- [x] 5.2 Update CLAUDE.md: Current state (the guided create dialog, source
  icons, creating a project's or product's metric from the board), and the GUI
  tests list.
  - Verify by reading it against the specs.
- [x] 5.3 Run the gates.
  - Verify `npm run lint && npm run typecheck && npm run test`, the backend
    suite unchanged, and `openspec validate guided-metric-creation`.
