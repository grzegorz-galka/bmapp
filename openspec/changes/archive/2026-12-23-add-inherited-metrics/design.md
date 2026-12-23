# Design

## Context

See `proposal.md` for the motivation. What shapes the approach:

- A metric belongs to one team (`metrics.team_id`) and is shown through a placement,
  `board_metrics`, keyed by team and metric. The placement holds the group, position,
  owner, hiding and retirement. Today each metric has exactly one, on its own team's
  board.
- Every write to a metric or its values looks the metric up with `get_board_metric(team,
  metric)`: having a placement on the board in the path is what permits the write. A
  second placement would pass that check on another team's board.
- A value belongs to a meeting of the metric's own team: `metric_values` is keyed by
  metric and meeting.
- `meeting_read_at` already reads a source on another team at that team's latest meeting
  in the same ISO week (`derived-metrics`).
- `active_placement()` and `BoardMetric.retired` are the one rule for "active on the
  board"; completeness, who owes data and the dashboard all filter by it.
- `aggregate_sources` is the one place that knows what an aggregate covers. The
  `add-aggregate-metrics` design kept it so that this change could widen it.
- The board, the settings list and the trend read in a fixed number of statements,
  however many metrics a board has. That has to hold with inherited metrics.

## Goals / Non-Goals

**Goals:**

- One test, in one place, for "this placement is inherited", and one function that
  every write uses to require the owning team's board.
- An inherited metric reads through the code paths an own metric does, with values
  read from another team's meetings where it differs.

**Non-Goals:**

- Inheriting a whole board, a group, or a project with all its metrics in one step.
- Telling the owning team which boards inherit its metrics, beyond refusing a delete.
- Notifications when an owning team changes or retires an inherited metric.
- Storing which sources a recorded value was worked out from, beyond the fallbacks.

## Decisions

### 1. An inherited metric is a second placement, and inherited means `placement.team_id != metric.team_id`

Inheriting inserts a `board_metrics` row for the receiving team. Whether a placement is
inherited is read from the two team identifiers, never stored: a flag could disagree
with them.

The placement's group, position, hiding and owner are the receiving board's. The owner
is optional and a member of the receiving team, as for an own metric. It is a contact
only: the receiving board never owes the value (decision 6). Its own `retired` column
stays false; retirement comes from the owning placement (decision 4).

SQL gets two predicates beside `active_placement()` in `services/metrics.py`:
`own_placement()` (`BoardMetric.team_id == Metric.team_id`) and its negation.
`BoardMetric.inherited` is the Python twin.

*Alternative:* an `inherited_metrics` table referencing the owning placement. Every
reader of a board would then union two tables, and the layout code, which already
orders placements, would need a second kind of row.

### 2. Every write requires the owning team's board

`get_board_metric` is split:

- `get_own_metric(session, team_id, metric_id)` returns the placement when it is the
  team's own, raises `MetricInheritedError` (`metric.inherited`, 409) when the board
  only inherits it, and `MetricNotFoundError` when the board has neither.
- `get_board_metric` stays for what the receiving board may do: change group and
  hiding, arrange the layout, stop inheriting, and read.

`change_metric`, `record_threshold`, `detach_metric`, `delete_metric` (for an own
metric), `record_value`, `derive_value` and `set_derivation` switch to `get_own_metric`.
`change_metric` on an inherited placement accepts only `group_id`, `hidden` and
`owner_employee_id`, the owner checked by `_require_member_owner` against the receiving
team as for an own metric; any other key is refused with `metric.inherited`, so a payload that repeats the name
unchanged is refused too. That is stricter than the definition keys of a linked metric,
which accept a repeated value, because the settings page never sends them for an
inherited metric.

Each of those paths gets an integration test through the receiving board, by its leader
and by an administrator (`authorization` spec). The refusal is 409, not 403: the person
may configure this board; the metric is just not this board's to change.

### 3. Inheriting and stopping

`POST /teams/{team_id}/inherited-metrics` with `{metric_id, group_id?, hidden?,
owner_employee_id?}` returns
the `MetricRead` with status 201. It locks the board as an addition does, requires the
group on the board, and refuses, in this order: unknown metric (`metric.not_found`,
404), own team (`metric_inherit.own_team`, 422), already placed
(`metric_inherit.duplicate`, 409; the primary key backs it), not active on its owning
board (`metric_inherit.retired`, 409).

The metric is always placed from its owning team, `metrics.team_id`, so a chain cannot
be expressed: the request names a metric, never a board to inherit it from.

`DELETE /teams/{team_id}/metrics/{metric_id}` on an inherited placement removes that
placement only, with no check on values. On an own metric it deletes as before, and
also refuses while another placement exists (`metric.inherited_elsewhere`, 409).
Deleting a project or product refuses likewise when any of its metrics has a placement
on another team's board. The foreign key from `board_metrics` to `metrics` stays
`CASCADE`, so the service refusal is the only guard. A `RESTRICT` would need a
different key on the owning placement, and the check is one `exists`.

*Alternative:* `POST /teams/{team_id}/metrics` with an `inherit` field. The create
schema's validation (name, unit, direction, type) would need to know when none of it
applies; a separate path keeps both simple.

### 4. Retirement comes from the owning team's placement

`active_placement()` gains a third condition: no placement of the metric on its owning
team's board is retired. For an own placement that is the placement itself and changes
nothing. `BoardMetric.retired` mirrors it through `Metric.placements`, read only for an
inherited placement. That collection loads lazily, so `build_board` preloads it for
the inherited placements to keep a fixed number of statements. An inactive project or product retires every placement already,
since that condition reads the metric.

The receiving board cannot retire or bring back an inherited metric. When the owning
team brings it back, it is active on every board again, which is what "retired on every
board" means for a placement with no retirement of its own.

### 5. Reading an inherited value

`build_board` loads, beside the board's own meetings, the meetings of the owning teams
of its inherited placements, in the ISO weeks the sparkline window spans. That is one
statement for all owning teams. Each of the board's meetings in the window is mapped to
the owning team's meeting with `meeting_read_at`. The values are then read in the
existing `_values` statement, over the union of both sets of meeting identifiers. So an
inherited tile costs no extra statement per metric, and the board takes one statement
more in all.

"Previous", "four back" and the sparkline keep their positions along the receiving
board's meetings. Each position reads the owning team's meeting in that meeting's week.
This settles the proposal's open question: a tile compares the board's own meetings,
so two boards side by side never disagree on what "previous" means for the reader. A
week the owning team skipped shows no number at that point rather than shifting.

The status is judged against the threshold in force on the date of the owning team's
meeting, since the value belongs to that meeting. The tile carries `read_at: {meeting_id,
date} | null`; null with no value means "No data yet". The trend uses the same mapping
along every meeting of the receiving team.

*Alternative:* mapping along the owning team's meetings (its previous meeting). Two
boards that meet weekly would then show different "previous" for the same week when one
team skips, and the sparkline's points would not line up with the board's own meetings.

### 6. Completeness, who owes data and the dashboard read own placements

`build_board`'s completeness, `owing_by_meeting`, and the dashboard's `_active_metrics`
and `_recorded` add `own_placement()` to their filters. In `owing_by_meeting` that
filter is what keeps the owner of an inherited placement from being chased: the owner
is a contact on the receiving board, never someone who owes the value, since they
cannot record it.

### 7. Aggregates find inherited metrics

`aggregate_sources` reads every active placement on the board with a parent, own or
inherited, as it already reads the board's placements. The source's team becomes the
metric's owning team (joined on `Metric.team_id`, not `BoardMetric.team_id`), so
`derive_value` reads it at that team's meetings through `meeting_read_at` without
another code path.

The parents beside them are the team's active projects and products, plus the active
ones of other teams that the board inherits a metric of. A `union_all` branch keeps
that within the same statement. A gap from another team carries its owning team, so
the row names it ("PRJ-042 (CKI-P)").

### 8. The fallback is decided in `derive_value`

For a source on another team that an aggregate found, and only then, a missing value
in the week is looked for at the owning team's latest meeting of the ISO week before
(`meeting_read_at` with the recorded date minus seven days). Both meetings' values are
read in the one `_numbers` / `_rag_statuses` statement. The source in the answer gains
`fallback: true`, with the meeting it was read at.

Named sources keep `meeting_read_at` unchanged, as the proposal decided, and so do the
board's own projects. At a closed meeting, an inherited source with no value in either
week is dropped, by the same filter decision 11 of `add-aggregate-metrics` applies.

### 9. The fallback is stored beside the value

A new table `metric_value_fallbacks(metric_id, meeting_id, source_metric_id,
source_meeting_id)`, primary key `(metric_id, meeting_id, source_metric_id)`, foreign key
`(metric_id, meeting_id)` to `metric_values` `ON DELETE CASCADE`, and `CASCADE` to
`metrics` and `meetings` for the source too. The owning team may clear the value a
fallback read and then delete the empty meeting, or stop being inherited and delete
the metric; a fallback naming what no longer exists means nothing, and refusing the
owning team because of another board's saved number would tie it to what it cannot
see. The number stays; only the warning goes.

`MetricValueWrite` gains `fallback: [{metric_id, meeting_id}]`, default empty.
`record_value` replaces the stored rows in the same transaction as the value, so a
write without them clears them, as the spec requires. It refuses with
`metric_value.fallback_invalid` (422, field `fallback[i]`) when the metric is not an
aggregate, when the source is not among the inherited sources `aggregate_sources` finds
for it now, when the meeting is not the source's owning team's in the ISO week before,
when the source has no value there, or when it has one at its team's meeting of the
recorded week, as deriving would then not have fallen back. The number itself is not
checked, as no typed number is.

A write that sends exactly the stored fallbacks with the same number or status keeps
them unchecked. The page re-sends them when only the comment or colour changes, and
the checks above may no longer hold: the board may have stopped inheriting the source,
or its value may have arrived since. Re-checking would make such a value uneditable
without retyping the number.

The board, `MetricValueRead` and the trend's points return `fallback: [{team, metric,
meeting_id, date}]`, read in one statement for the board.

*Alternative:* a JSON column on `metric_values`. Names and dates would be copied and go
stale on a rename; the table resolves them when read and keeps them valid by key.

### 10. The API carries the owning team

`MetricDefinitionRead` and `MetricRead` gain `team: {id, name}` (the owning team, also
for an own metric) and `inherited: bool`. The frontend needs nothing else to choose the
icon, the controls and the texts. `GET /teams/{team_id}/inherited-parents` returns
`{projects, products}` that the board inherits a metric of, each with its team; the
projects and products page reads it beside its two lists.

### 11. The frontend

- `metricSource()` gains `'inherited'`, checked first; `SourceIcon` names the team, and
  the project or product when there is one.
- The create dialog's source step gains Inherited: a team select (every team but the
  board's own, from `GET /teams`), then that team's metrics from `GET
  /teams/{id}/metrics`, keeping those not inherited, not retired and not already on the
  board. The server refuses the rest anyway. The type step is skipped; the details
  step shows `GroupSelect`, `OwnerSelect` and `HiddenSwitch` only. Saving posts to the new endpoint.
- `MetricRow` for an inherited metric renders the name, "Inherited from CKI-P", group,
  owner, hiding and "Stop inheriting" through `Modal`. It renders no `MetricForm`.
- The tile shows `read_at`'s date or "No data yet"; the recording view's row is
  read-only, and the view switch counts own metrics only. `MetricDetail` names the team.
- A saved fallback is a `TileMarks` warning with the sources listed in its popover; the
  recording view shows the fallbacks of a derived answer before saving and sends them
  with the value.

### 12. One meaning for "inherited"

Today "inherited" also names what a linked metric takes from its type: `_INHERITED_KEYS`,
`_refuse_an_inherited_change`, `MetricTypeLinkedError`'s docstring, and `Inherited` and
`InheritedDefinition` in `MetricForm.tsx`. They become `_TYPE_KEYS`,
`_refuse_a_change_of_the_type`, `FromType` and `TypeDefinition`. The class docstring in
`core/db.py` and the CSS comment in `icons.tsx` use the word in its programming sense
and stay.

### 13. Texts

| Key | English | Polish |
|---|---|---|
| source | Inherited | Dziedziczony |
| icon | Inherited from CKI-P | Dziedziczony z CKI-P |
| icon | Inherited from CKI-P, project PRJ-042 | Dziedziczony z CKI-P, projekt PRJ-042 |
| tile | No data yet | Brak danych |
| recording | Recorded by CKI-P | Wprowadza CKI-P |
| settings | Stop inheriting | Przestań dziedziczyć |
| fallback | Uses a value from the week before | Używa wartości z poprzedniego tygodnia |
| projects | Inherited | Dziedziczone |

## Risks / Trade-offs

- **A missed write path lets a receiving board change another team's metric** →
  `get_board_metric` is no longer used by any write; a test per path through the
  receiving board, and the review lists every caller of it.
- **An inherited metric shares a name with the board's own** → allowed, as names are
  unique per owning team; the icon and the settings frame name the team.
- **The owning team cannot see who depends on its metric** → only the refused delete
  tells it. Accepted for now: the owning team keeps every right, and retiring is the
  intended way out.
- **A fallback hides a value that arrives later** → the warning stays visible until
  the number is derived and saved again, and the stale-aggregate note of
  `add-aggregate-metrics` points out that the sources now give another number.
- **One more statement for the board, and one for the fallbacks** → fixed, whatever
  the number of inherited metrics.

## Migration Plan

- `0018_add_inherited_metrics.py` creates `metric_value_fallbacks`. No column changes:
  a second placement fits `board_metrics` as it is.
- The downgrade refuses while any placement is inherited, since the older code would
  treat it as the board's own and let it be changed and recorded. It then drops the
  fallbacks table.
- Rollback: stop inheriting everywhere, downgrade, deploy the previous version.
