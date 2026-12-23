# Proposal

> Second of three changes: `add-rag-metrics` is built and archived, and
> `add-inherited-metrics` follows this one.

## Why

A derivation lists its sources one by one, so a team that sums or averages its
projects has to edit the metric every time a project starts or ends. It also cannot
say how many of its projects are Red, which is the question a RAG status exists to
answer.

## What Changes

- **New: a derivation over all projects or all products.** Instead of naming
  sources, whoever configures the board chooses "all active projects" or "all active
  products" and one metric type. An aggregate covers projects or products, never
  both.
- **The sources are found when deriving:** every metric of that type belonging to an
  active project (or product) on the board and not retired. Metrics are of the same
  type when they are linked to the same metric type. A numeric metric detached from its type
  drops out; a RAG metric is never detached.
- **Kinds for a numeric type:** `sum` and `mean`. No weights and no delta.
- **New kinds for a RAG type:** the count, and the percentage, of statuses with one
  chosen colour. The result is an ordinary number with its own unit and thresholds.
- **Every metric counts.** A project with two metrics of the type gives two values,
  so the percentage is a share of the statuses found, not of the projects.
- **Strict about missing values:** deriving is refused, naming each source without a
  value that week. A member can still type a number by hand.
- **No sources is a refusal, not 0.**
- **Projects or products without a metric of the type** are left out of the result
  and named beside the sources, so the gap is visible.
- **An aggregate holds nothing in place:** a metric or project it finds may still be
  deleted under the usual rules. The metric type it names may be retired, not deleted.
- **The result is saved as a snapshot**, as every derived value is. A project that
  closes later changes no recorded value.
- Derivations with named sources stay as they are.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `derived-metrics`: a derivation may cover all active projects or products with a
  metric of one type; count and percentage of a RAG colour; which sources are
  found; what is refused; how the sources are listed and edited.
- `metric-types`: a type that an aggregate names cannot be deleted; detaching warns that
  aggregates stop counting the metric.

## Impact

- **Database:** columns on `metrics` for the aggregate's scope, type and colour, and
  two more derivation kinds. No change to recorded values.
- **Backend:** `services/derivations.py`, `derive_value` in
  `services/metric_values.py`, `services/metric_types.py`, and the schemas.
- **Frontend:** the derivation editor, the create dialog's defaults, the recording
  view's notes, the metric detail's sources, and the detach confirmation.
- **Depends on** `add-rag-metrics` for the RAG value and the "RAG Status" type.
- **Closed meetings:** at a meeting that can no longer be edited, a metric with no value
  there is left out. Otherwise every new project, and every project inactive at the
  time and active again since, would leave earlier meetings with a missing value that
  no member may record.
- **A project closed since** still drops out of a past meeting worked out again. The
  metric detail says so when the result differs from what was recorded.
- **A stale number is pointed out:** in the recording view of a meeting that can be
  edited, an aggregate's row says what its sources give now when that differs from the
  number recorded. It changes nothing by itself.
- **No exclusions, and one colour each:** an aggregate covers every active project or
  product with a metric of the type, and a colour kind covers one colour.
- **No new dependencies.**
