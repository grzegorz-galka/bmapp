# Proposal

## Why

`replace-global-metrics-with-metric-types` lets a board create a metric from a
metric type, but only from the board's settings page. A project's or product's
page adds metrics through a form of its own that offers no type. So a project
can't follow the organization's standard for "Budget consumed" or a product for
"NPS", even though the API already accepts `metric_type_id` together with
`project_id` or `product_id`. The page also offers "Change threshold" on every
metric. On a linked metric the server would refuse it with `metric.type_linked`.

**Depends on** `replace-global-metrics-with-metric-types`, and is archived
after it. `guided-metric-creation` later replaces this form with its stepped
dialog. That dialog opens at the type step on these pages, and it keeps the
behaviour this change adds.

## What Changes

- The add-metric form on a project's or product's page offers an optional
  choice of an active metric type, as "Create new metric" on the settings page
  does. A chosen type fills the name with the type's name, which can be edited.
  It also shows the type's unit, decimals, direction and threshold in force
  today in place of their fields. The metric still belongs to the project or
  product, is still added hidden on the board by default, and is never derived.
- On that page, a metric linked to a type names its type. It shows the type's
  threshold, offers threshold history, and offers no "Change threshold".
  Detaching stays on the board's settings page.
- The backend is unchanged. Integration tests cover creating a project's or
  product's metric from a type, and the name rule within the project or
  product, which so far has gone untested.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `projects-and-products`: a project's or product's metric may be created
  from a metric type on its page, and the page shows a linked metric's type
  without offering to change its threshold.

## Impact

- **Frontend:** `features/projectsAndProducts/DetailMetrics.tsx` passes the
  active types to `MetricForm` through its existing `typeChoice` prop, and
  hides "Change threshold" for a linked metric. The catalogues already hold
  every text the type picker and the linked-metric note use.
- **Tests:** `ProjectPage.test.tsx`, `ProductPage.test.tsx`, a new backend
  integration test file, and one Playwright step in
  `e2e/projects-and-products.spec.ts`.
- **Assumption:** "Detach from type" is not offered on the project's or
  product's page. It is a board-configuration action, and it is reachable on
  the settings page, where the same metric is listed. Say so if it should be
  offered on this page too.
- **No API change and no new dependency.**
