# Design

## Context

A global metric today is a `metrics` row with `team_id IS NULL`. It has a
`board_metrics` placement on every board that includes it, its threshold
versions in `metric_thresholds` keyed by its id, and every team's values in
`metric_values` keyed by the same id. They are told apart only through the
meeting's team. Its retirement lives in `metrics.retired`, and only global
metrics use that column (`ck_metrics_global_only_retired`). The `Scope` enum
and the `scope` field on reads tell a global metric from a board's own one.
The board, the settings row, the tile and the detail use them to show the
definition read-only and to mark the metric global.

Every reader that judges a value gets its versions through two functions in
`app/services/metrics.py`: `versions_by_metric` (one statement, keyed by metric
id), used by the board read, the trend, recording, the settings list and the
catalogue, and `threshold_history`, used for the history list. Retirement is
decided in one SQL predicate, `active_placement()`, and its Python twin,
`BoardMetric.retired`.

`scripts/convert_thresholds.py` names a global metric's rows with the team
`global`, and `scripts/import_legacy_board.py` creates only a board's own
metrics.

See proposal.md for why.

## Goals / Non-Goals

**Goals:**

- Every metric belongs to exactly one team (`metrics.team_id NOT NULL`), so
  the per-team special cases in values, corrections, derivation sources and
  items go away.
- A linked metric is judged by its type's versions through the same two
  functions every reader already uses. No reader learns about types.
- The migration keeps every value's status, which is checked rather than
  assumed.

**Non-Goals:**

- The guided create dialog (source, then type, then details), source icons,
  creating a project's or product's metric from the board, and the defaults for
  a derived metric (decision D). These belong to `guided-metric-creation`. This
  change adds only an optional type picker to the existing dialog.
- Linking an existing metric to a type, which was decided against.
- Offering a type on a project's or product's page. The API accepts
  `metric_type_id` there as on any create, but that page's form is redone in
  `guided-metric-creation`.

## Decisions

### 1. A separate `metric_types` table, not `metrics` rows with no team

`metric_types(id, name, unit, decimals, direction, retired, created_at)`, with
a unique index on `lower(name)` and the same checks as `metrics` on name and
decimals.

*Alternative:* keep the global `metrics` rows as the types and point board
metrics at them. That means less schema change, but a type would then be a
metric with no team, no values and no placement, and every query over
`metrics` would still have to exclude it. That special case is exactly what
this change removes.

### 2. A threshold version belongs to a metric or to a type

`metric_thresholds` gets `metric_type_id` (FK `metric_types.id`, ON DELETE
CASCADE), `metric_id` becomes nullable, and
`ck_metric_thresholds_one_owner` requires `num_nonnulls(metric_id,
metric_type_id) = 1`. A new index on `(metric_type_id, effective_from)` sits
beside the existing one. All the version rules (target value, tolerances,
`bounds_of`, ordering) stay on one table and one validation path.

*Alternative:* a `metric_type_thresholds` table with the same columns. That
would duplicate eight check constraints and the read model, for no gain.

### 3. Whose versions apply is decided in `versions_by_metric` and `threshold_history`

`versions_by_metric(session, metric_ids)` reads `(id, metric_type_id)` for the
given metrics. It then selects versions `WHERE metric_id IN (unlinked ids) OR
metric_type_id IN (type ids)` in one statement, and returns them keyed by the
asking metric's id, so two metrics linked to one type each get the type's list.
`threshold_history(session, metric)` reads the type's versions when
`metric.metric_type_id` is set. Every caller is unchanged.

*Alternative:* resolve in each reader. That means five call sites, and missing
one leaves a linked metric showing "no threshold".

### 4. A linked metric copies its type's definition, enforced by a composite foreign key

`metrics` gets `metric_type_id`. A linked metric keeps its own `unit`,
`decimals` and `direction` columns. The composite foreign key
`fk_metrics_type_definition (metric_type_id, unit, decimals, direction) →
metric_types (id, unit, decimals, direction) ON UPDATE CASCADE ON DELETE
RESTRICT` makes the database keep them equal. It also carries a change of unit
or decimals on the type to every linked metric in the same statement. It needs
a unique constraint on `metric_types (id, unit, decimals, direction)`. Under
MATCH SIMPLE, an unlinked metric (`metric_type_id IS NULL`) is not checked.

This is the same pattern as `fk_metrics_project_team`. Readers keep reading
`metric.unit`, and detaching needs no copy of the definition. RESTRICT backs
the service's `metric_type.in_use`.

*Alternative:* read the definition through a join (`BoardMetric.unit` returns
the type's unit when linked). The values could never drift, but every
serializer and the derivation and trend reads would follow the join, and
detaching would have to copy the values in anyway.

### 5. Changing an inherited field while linked is refused, and detaching is its own request

`PATCH /teams/:id/metrics/:metricId` carrying `unit` or `decimals` for a linked
metric is refused with `metric.type_linked` (409) against that field.
`direction` is refused for every metric with `metric_direction.immutable`, as
today. `POST …/thresholds` for a linked metric is refused the same way.
`DELETE /teams/:id/metrics/:metricId/type` detaches the metric and returns the
metric read.

*Alternative:* break the link implicitly on the first inherited edit. That is
one request fewer, but an API client, or a stale form, could silently take a
metric off its standard. The confirmation the settings page asks for would
then be the only guard, and it would live in the client.

### 6. Detaching copies the type's versions with their history

Under a lock on the metric row, detaching inserts one `metric_thresholds` row
per type version with `metric_id` set. It keeps `effective_from`,
`target_value`, the tolerances, the boundaries, `reason`, `recorded_by_email`
and `recorded_at`. `recorded_at` is set explicitly so the ordering of versions
with the same effective date is preserved. Detaching then sets
`metric_type_id` to NULL and logs `metric.detached` at INFO. The copy and the
unlink commit together.

### 7. Creating a linked metric

`MetricCreate` gains `metric_type_id`. `direction` becomes optional, and when no
type is given its absence is refused with `request.invalid_field`. With a type,
the service:

1. Locks the type row (`FOR SHARE`) and refuses an unknown type
   (`metric_type.not_found`, 404) or a retired one (`metric_type.retired`, 409).
2. Refuses `unit`, `decimals` or `direction` in the request with
   `metric.type_linked`.
3. Takes the name from the type when none is given.
4. Copies the definition from the type.

The name rule is unchanged: the board's metrics outside projects and products,
or the project's or product's own metrics. A derivation, `project_id` and
`product_id` are accepted as without a type. A project's or product's metric is
still never derived.

### 8. Retirement belongs to the type, never to a metric's own row

`metrics.retired`, `ck_metrics_global_only_retired` and the catalogue clause in
`active_placement()` and `BoardMetric.retired` are dropped, along with
`BoardMetric.retired_in_catalogue`. A retired type does not retire anything:
linked metrics carry on, as the spec says. So no reader checks
`metric_types.retired`. Only create does.

### 9. API shape

- `GET/POST /metric-types`, `GET/PATCH/DELETE /metric-types/:id`, and
  `GET/POST /metric-types/:id/thresholds`. These mirror `/global-metrics`,
  with `retired` changed through PATCH as now. The read carries
  `linked_metrics` (a count) where the global read carried `boards`.
- `MetricRead` and the board's tile read drop `scope` and gain
  `metric_type: {id, name} | null`.
- `POST /teams/:id/metrics/inclusions` and `/copies` are removed.
- New codes: `metric_type_name.duplicate`, `metric_type.not_found`,
  `metric_type.retired`, `metric_type.in_use`, `metric.type_linked`,
  `metric.not_type_linked`. Removed codes: `global_metric.read_only`,
  `global_metric.already_included`, `metric_copy.source_global`,
  `metric_copy.source_project` and `metric_copy.source_product`. CLAUDE.md
  says a released code is never renamed. These are removed together with the
  behaviour that produced them, and the spec delta records the removal.
- Authorization: `may_define_global_metrics` becomes `may_define_metric_types`,
  still the admin flag alone.

### 10. The migration (`0015_replace_global_metrics_with_metric_types`)

The migration runs in one transaction and works in SQL only. It does not import
`app`, so it stays correct when the models change later.

1. Create `metric_types` with its unique constraints. Add the nullable
   `metric_thresholds.metric_type_id` and `metrics.metric_type_id`.
2. `INSERT INTO metric_types SELECT id, name, unit, decimals, direction,
   retired, created_at FROM metrics WHERE team_id IS NULL`. Each type keeps its
   global metric's id, so the ids in logs and in the conversion mapping still
   identify it.
3. `UPDATE metric_thresholds SET metric_type_id = metric_id, metric_id = NULL`
   for those ids.
4. Build `type_map(team_id, global_id, new_id = gen_random_uuid())` from the
   global metrics' placements.
5. `INSERT INTO metrics` one row per `type_map` entry. Each row takes `team_id`,
   the global metric's name, unit, decimals, direction and `created_at`, and
   `metric_type_id = global_id`.
6. Point the rows at the new metric through `type_map` joined on the team:
   - `board_metrics.metric_id`, setting `retired = retired OR` the global
     metric's `retired`;
   - `metric_values` and `metric_value_corrections`, through the meeting's team;
   - `metric_derivation_sources.source_metric_id`, through `source_team_id`;
   - `problems.metric_id` and `tasks.metric_id`, through the item's team.
7. Guards, each raising and so rolling everything back:
   - a value, correction, derivation source or item still pointing at a global
     metric;
   - a count of `metric_values` that differs before and after;
   - a new metric whose name clashes on its board.
8. Delete the global `metrics` rows. Drop `metrics.retired`,
   `ck_metrics_global_only_retired` and `uq_metrics_global_name_lower`. Set
   `metrics.team_id NOT NULL` and simplify `ck_metrics_derivation_own`. Add
   `ck_metric_thresholds_one_owner` and `fk_metrics_type_definition`.

**Downgrade** refuses while any `metric_types` row exists. A linked metric
created after the upgrade has no global metric to go back to, and inventing one
would merge teams' values. On an empty catalogue it reverses the schema. Before
the upgrade, a deployment backs up its database (Migration Plan).

**Status check.** Because thresholds and values move rather than being
recomputed, every status is kept by construction, provided decision 3 is
right. `tests/integration/test_global_metrics_become_metric_types.py` proves
it. It downgrades to `0014`, seeds two boards that include a global metric with
two versions, a value at each status, a correction, a cross-team derivation
source and a linked task, and reads each board's statuses, trend and derived
value. It then upgrades and reads them again.

### 11. Frontend

- `features/globalMetrics` becomes `features/metricTypes` (`MetricTypesPage`,
  `useMetricTypes`), and `api/globalMetrics.ts` becomes `api/metricTypes.ts`.
  The route is `/metric-types`, `/global-metrics` is a `<Navigate replace>` to
  it, and the header's Configuration entry becomes Metric types.
- `BringMetricDialogs.tsx` and the two buttons are removed.
- `MetricForm` gets an optional "Metric type" select listing the active types.
  Choosing one fills the name and replaces the unit, decimals and direction
  fields, and the first threshold, with a read-only summary.
- `MetricRow` shows a linked metric's type by name, with its definition and
  thresholds read-only, and offers "Detach from type" behind the page's
  existing confirmation pattern. Every `scope === 'global'` branch is replaced
  by `metric.metric_type !== null`, with the name now editable.
- The tile and the metric detail lose their global mark and show nothing for a
  link (by decision).
- Catalogues: the `globalMetrics.*`, `metrics.include*` and `metrics.copy*`
  keys go, and `metricTypes.*` and the new error codes come in. The Polish
  terms are "Typ wskaźnika" and "Typy wskaźników", and "Odłącz od typu" for
  detaching, in line with the fixed translation of *Wskaźnik*.

### 12. `convert_thresholds.py`

The `global` keyword in a mapping row now names a metric type, looked up by
name in `metric_types`, and its versions are written with `metric_type_id`.
The conversion has already run on the deployed data. This keeps the script and
its test working, rather than leaving it to write versions to a table shape
that no longer exists.

## Risks / Trade-offs

- [The migration can't be undone with data in it] → Back up before the upgrade.
  The guards in step 7 roll back on any mismatch. The status test runs the
  upgrade path in CI against the shapes the data actually has.
- [Codes are removed from a published API] → The only client is this frontend,
  which changes in the same PR. The removals are named in the spec delta and
  the PR description.
- [`ON UPDATE CASCADE` rewrites many `metrics` rows when a type's unit changes]
  → There are at most a few dozen boards. The change is one statement inside
  the type's transaction.
- [A back-dated type version recolours every linked metric's history] → This
  is intended (spec "A back-dated type version rejudges linked metrics"), as it
  was for global metrics. The page already asks for a reason for every version.
- [The `uq_metrics_team_name_lower` index lets two linked metrics of one board
  share a type but not a name] → Intended: the name is the metric's own, and
  the dialog lets it be changed before saving.

## Migration Plan

1. Back up the database (`pg_dump`) on the target.
2. Deploy. `alembic upgrade head` runs `0015`, and a guard failure aborts with
   the offending rows named and nothing changed.
3. Check: the metric types page lists every former global metric, and each
   board that included one shows the same tiles and colours.
4. Rollback: restore the backup and redeploy the previous image. A downgrade
   alone refuses once types exist.

The Railway demo holds invented data only. It is upgraded the same way, and
there it may simply be reset instead.

## Implementation notes

Recorded after implementation, where the code settled something the decisions
above left open or departed from them.

- **`versions_by_metric` is one statement, not two** (decision 3): a join
  from each metric to its own versions or to its type's. The board read stays
  at 7 statements with linked metrics on it, which
  `test_linked_metrics_add_no_statement_to_a_board` pins.
- **A threshold read's `metric_id` names the version's owner.** For a type's
  version, including one shown on a linked metric, that is the type's id. A
  detached copy carries the metric's id. The field keeps its shape, and the
  frontend never reads it.
- **An unchanged unit or decimals on a linked metric is accepted** (decision 5).
  A PATCH that repeats the type's value drops it, as an unchanged direction
  already is. Only a different value is refused with `metric.type_linked`, so
  a form that resends unchanged fields doesn't fail. On create, a definition
  field sent beside a type is refused even when it equals the type's value,
  because the create request has no "unchanged" to compare against.
- **`POST /teams/:id/metrics` returns the threshold in force today.** It was
  always null before. A linked metric arrives with its type's threshold.
- **The migration clears a problem's or task's link to a global metric its
  board no longer includes** (decision 10, step 6). A board could remove a
  global metric with no values while an item still pointed at it, and the
  guard in step 7 would then abort on real data. Clearing the link is what
  deleting a metric does (`ON DELETE SET NULL`).
- **The migration test runs on a database of its own**, created and dropped
  by the test, so the shared test database stays at head. "Before" statuses
  are worked out from the `0014` rows with the pure status functions, because
  the new API can't read the old schema. "After" is read through the API.
- `lock_boards_and_check_name` became `lock_board_and_check_name`, since
  every metric is now on exactly one board.
