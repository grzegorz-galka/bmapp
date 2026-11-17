# Tasks

Starts after `replace-global-metrics-with-metric-types` is implemented (it is,
uncommitted in this worktree). Every scenario in the delta spec maps to one
named test. Backend integration tests follow the convention of one file per
requirement and one function per scenario.

No design.md: the change is one form and one row on the frontend, with no
data-model, API or cross-cutting decision to record.

## 1. Backend: confirm and cover

- [x] 1.1 Confirm that `POST /teams/:id/metrics` accepts `metric_type_id`
  with `project_id` or `product_id`, defaulting `hidden` to true and keeping
  the name rule within the project or product, with no code change. Stop and
  raise it if a change is needed.
  - Verify with
    `tests/integration/test_a_projects_or_products_metric_may_follow_a_metric_type.py`:
    `test_a_projects_metric_is_created_from_a_type`,
    `test_two_projects_follow_one_type`,
    `test_the_types_name_is_taken_in_the_product`.

## 2. Frontend

- [x] 2.1 In `features/projectsAndProducts/DetailMetrics.tsx`, give the
  add-metric dialog's `MetricForm` a `typeChoice` from the active metric types,
  as `MetricSettingsPage.tsx` does. Load them with `useMetricTypes` only while
  the dialog is open.
  - Verify with `ProjectPage.test.tsx`:
    `a metric is added from a type on the project page`,
    `without a type the form asks for the definition`.
  - Verify with `ProductPage.test.tsx`:
    `retired types are not offered on the product page`.
- [x] 2.2 In `DetailMetricRow`, name a linked metric's type (`metrics.linkedTo`)
  and offer no Change threshold for it. Threshold history stays.
  - Verify with `ProductPage.test.tsx`: `a linked metric on the product page`.
  - Verify with `ProjectPage.test.tsx`:
    `an unlinked metric still takes thresholds`.
- [x] 2.3 Run the frontend gate.
  - Verify `npm run lint && npm run typecheck && npm run test`.

## 3. End to end and documentation

- [x] 3.1 Extend `e2e/projects-and-products.spec.ts`. An administrator adds a
  type through the API, and the leader adds a metric from it on the project's
  page, then finds it labelled on the board's settings page.
  - Verify with `npm run test:e2e` against this worktree's stack.
- [x] 3.2 Add to the `projects-and-products` paragraph of CLAUDE.md's Current
  state that a project's or product's metric may be created from a metric
  type on its page.
  - Verify `openspec validate add-metric-type-to-project-metrics`.
