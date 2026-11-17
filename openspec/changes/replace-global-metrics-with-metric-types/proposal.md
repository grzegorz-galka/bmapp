# Proposal

## Why

A global metric is one shared metric that many boards place. Every team that
includes it gets the same definition and thresholds, but the team cannot adapt
it, and the metric can't belong to a project or product or be derived. Teams
want a standard to start from, not a metric they share. A **metric type**
gives them that: a template the organization keeps once, which a board's own
metric follows while it is linked to it. That leaves each team's metric free to
belong to a project or product, to be derived, or to break away from the
standard when the team needs to. This change replaces global metrics with metric
types. The guided way of creating metrics that relies on types comes in the
follow-up change `guided-metric-creation`.

## What Changes

- **New: metric types.** A company-wide catalogue of metric types, each with a
  name, unit, decimals, direction and a threshold history. A type has no owner,
  group, placement or derivation. Administrators add, change, retire, bring back
  and delete types. Anyone signed in reads them.
- **New: a board's metric may be linked to a type** when it is created. A linked
  metric takes its unit, decimals and direction from the type, and is judged by
  the type's threshold history. Its name starts as the type's name and stays the
  metric's own. A threshold version recorded for the type takes effect on every
  linked metric.
- **New: detaching from a type.** Whoever configures the board may detach a
  metric from its type. The type's threshold history is copied onto the metric,
  so past values keep their colour, and from then on the metric is an ordinary
  metric of the board. While a metric is linked, a change to its unit or
  decimals, or a threshold version recorded through the board, is refused. A
  metric is never linked again once detached.
- **A change to a type flows to linked metrics.** A change of unit or decimals
  shows on every linked metric. A rename of the type doesn't rename them. The
  direction can't change. A retired type can't be chosen for a new metric, and
  metrics already linked to it are unaffected. A type can be deleted only while
  no metric links to it.
- **New: the metric types page** at `/metric-types`, under Configuration. It
  replaces Global metrics in the menu.
- **"Create new metric" gets an optional type picker** until
  `guided-metric-creation` replaces that dialog.
- **BREAKING: global metrics are removed**, along with the `/global-metrics`
  API and page, "Include global metric", `scope` on a metric read, the global
  mark, and the codes `global_metric.read_only`,
  `global_metric.already_included` and `metric_copy.source_global`. A data
  migration turns each global metric into a type, and each board that includes
  it gets a metric of its own linked to that type. That board's values,
  corrections, derivation sources and problem and task links move onto the new
  metric.
- **BREAKING: "Copy from another board" is removed**, along with its endpoint,
  its dialog and the `metric_copy.*` codes.

## Capabilities

### New Capabilities

- `metric-types`: the company-wide catalogue of metric types and their
  thresholds, the metric types page, linking a board's metric to a type, what
  the metric inherits, and detaching it.

### Modified Capabilities

- `global-metrics`: every requirement removed. The capability is replaced by
  `metric-types`.
- `metrics`: defining a metric takes an optional type. Listing returns the
  linked type instead of `scope`. Changing a metric and recording its threshold
  version are refused while it is linked. Copying a metric is removed. The
  settings page offers creating a metric only.
- `metric-values`: recording a value no longer has a global case. The
  requirement on a global metric's values per team is removed, because every
  metric now belongs to one team.
- `derived-metrics`: the global-metric rules are replaced. A linked metric may
  be derived and may be a source. A copied metric no longer exists.
- `authorization`: an administrator defines metric types. A leader no longer
  includes global metrics or copies metrics. The interface rule refers to the
  metric types page.
- `dashboard`: Configuration reveals Metric types instead of Global metrics.
- `appearance`: the settings page's add buttons are reduced to one.
- `problems-and-tasks`: an item's linked metric has no global case.
- `projects-and-products`: the name rule no longer mentions included global
  metrics.

## Impact

- **Database:** new `metric_types` table. `metric_thresholds` belongs to a
  metric or to a type. New column `metrics.metric_type_id`. `metrics.team_id`
  becomes NOT NULL, and `metrics.retired` is dropped. Migration
  `0015_replace_global_metrics_with_metric_types.py` moves the data, and a
  verification script compares every recorded value's status before and after
  the migration.
- **Backend:** `app/services/global_metrics.py` and `app/api/global_metrics.py`
  are replaced by `metric_types.py` modules. In `app/services/metrics.py`,
  inclusion and copying are removed, and linking and detaching are added. The
  `Scope` enum goes. `versions_by_metric` resolves a linked metric to its type's
  versions. `may_define_global_metrics` becomes `may_define_metric_types`.
- **API:** `/global-metrics` becomes `/metric-types`.
  `POST /teams/:id/metrics/inclusions` and `/copies` are removed.
  `DELETE /teams/:id/metrics/:metricId/type` (detach) is added. Metric reads
  carry `metric_type` instead of `scope`. New error codes: `metric_type.*` and
  `metric.type_linked`.
- **Frontend:** `features/globalMetrics` becomes `features/metricTypes`, and
  `api/globalMetrics.ts` becomes `api/metricTypes.ts`. Changes to the menu and
  routes. `BringMetricDialogs.tsx` is removed. `MetricForm` gets a type picker.
  The settings row shows a linked metric's inherited fields read-only, with
  "Detach from type". Global marks are removed from the tile and the detail.
  Catalogue changes in `en.ts` and `pl.ts`.
- **Tests:** the global-metric and copy suites are removed or rewritten as
  metric-type suites. `e2e/global-metrics.spec.ts` becomes
  `e2e/metric-types.spec.ts`, and copy and include are removed from
  `e2e/configure-metrics.spec.ts`.
- **Docs:** CLAUDE.md glossary (Global metric → Metric type), domain model,
  Current state and GUI test list. README for the migration check.
- **No new dependencies.**
