# Proposal

> Records the decisions made while exploring the feature. The design, specs and
> tasks are written after `add-rag-metrics` is archived, because that change
> modifies the same requirements. Implement this change second of three.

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
- **New kinds for a RAG type:** the count, and the percentage, of sources with one
  chosen colour. The result is an ordinary number with its own unit and thresholds.
  The percentage is of the active projects or products that have a metric of that
  type.
- **Strict about missing values:** deriving is refused, naming each source without a
  value that week. A member can still type a number by hand.
- **No sources is a refusal, not 0.**
- **Projects or products without a metric of the type** are left out of the result
  and named in the list of sources, so the gap is visible.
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
- `metric-types`: whether a type that an aggregate uses may be deleted.

## Impact

- **Database:** columns on `metrics` for the aggregate's scope, type and colour, and
  two more derivation kinds. No change to recorded values.
- **Backend:** `services/derivations.py`, `derive_value` in
  `services/metric_values.py`, `services/metric_types.py`, and the schemas.
- **Frontend:** the derivation editor, the create dialog's defaults, the recording
  view's notes, and the metric detail's sources.
- **Depends on** `add-rag-metrics` for the RAG value and the "RAG Status" type.
- **For the design to settle:** the detail of a past meeting derives again with
  today's active projects, so it may report that the sources have changed only
  because a project has since closed.
- **No new dependencies.**
