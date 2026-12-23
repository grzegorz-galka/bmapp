# Proposal

> Third of three changes: `add-rag-metrics` and `add-aggregate-metrics` are built and
> archived.

## Why

A team sometimes follows a number, a project or a product that another team
measures. Today it has to keep a metric of its own and copy the number every week,
so the two boards can disagree, and it cannot count another team's project among
its own.

## What Changes

- **New: a board may inherit a metric of another team**: a regular metric, a derived
  one, or a project's or product's. Whoever configures the receiving board adds it;
  the owning team's approval is not needed, because anyone signed in may already
  read every board.
- **An inherited metric is read-only.** Its value cannot be recorded, derived or
  corrected from the receiving board, whoever asks. Its name, unit, type, thresholds
  and derivation stay with the owning team. The receiving board sets only its group,
  position, hiding and owner.
- **An owner on the receiving board is a contact only:** optional, one of the receiving
  team's members, and never counted as owing data, since they cannot record it.
- **An inherited metric of a project or product brings that project or product with
  it**, shown as inherited and labelled with its team. It is not editable from the
  receiving board.
- **Values are live.** The board shows what the owning team recorded at its latest
  meeting in the same ISO week, the rule a derivation's sources already follow.
  Nothing is copied, so a later correction also shows on the receiving board's past
  meetings.
- **"No data yet"** is shown when the owning team has recorded nothing that week.
  The previous week's value is never shown on the tile.
- **An inherited metric is not owed** on the receiving board and does not count in
  its completeness or readiness.
- **Aggregates include inherited projects and products** beside the board's own,
  for example the percentage of Red projects.
- **A missing inherited value falls back in aggregates only:** the owning team's
  value from the ISO week before is used, with a warning. Without one there either,
  deriving is refused. The board's own metrics stay strict.
- **The warning is saved with the derived number** and names each metric and the date
  its value comes from, so everyone reading the board sees it. The number does not
  change when the missing value arrives; it has to be derived again.
- **No chains:** a metric is inherited from the team that owns it, never from a
  board that inherited it.
- **The receiving board can stop inheriting** a metric at any time; the metric and its
  values stay with the owning team.
- **A named derivation source is always on its owning team's board**, never on one
  that only inherits it.
- **The owning team cannot delete a metric another board inherits.** It may retire
  it, or make its project or product inactive, and the metric is then retired on
  every board.
- A derivation that names another team's metric directly keeps its strict rule.

## Capabilities

### New Capabilities

- `inherited-metrics`: placing another team's metric on a board, what the receiving
  board may and may not change, and which value it shows.

### Modified Capabilities

- `derived-metrics`: aggregates include inherited metrics, fall back to the previous
  week for them, and save a warning.
- `metrics`: the create dialog offers inheriting as a source; deleting an inherited
  metric is refused; the source icon names an inherited metric.
- `metric-values`: the board, trend and recording view show an inherited metric
  read-only with the owning team's values; completeness leaves it out.
- `meeting-readiness`: an inherited metric is not owed.
- `dashboard`: a meeting's figures count the board's own metrics only.
- `projects-and-products`: deleting a project or product with an inherited metric;
  inherited ones on the team's list.
- `authorization`: configuring a board includes inheriting, and gives no right over
  the inherited metric.

## Impact

- **Database:** `board_metrics` is already keyed by team and metric, so an inherited
  metric can be a second placement of it. The saved warning needs a place beside the
  metric value.
- **Security:** today a placement on a board is what permits changing the metric and
  recording its values. Every such path (change, detach, threshold, derivation,
  delete, record, correct) has to require the owning team's board, with a test for
  each.
- **API:** a new endpoint to inherit, the owning team on every metric read, and the
  fallbacks on value writes and reads. New codes `metric.inherited`,
  `metric.inherited_elsewhere`, `metric_inherit.*` and `metric_value.fallback_invalid`.
- **Backend:** `services/metrics.py`, `metric_values.py`, `derivations.py`,
  `projects.py`, `dashboard.py` and `authz.py`.
- **Frontend:** the create dialog, settings page, board, recording view, metric
  detail and the projects and products page.
- **Depends on** `add-rag-metrics` and `add-aggregate-metrics`.
- **Previous values and the sparkline** follow the receiving board's meetings, each
  read at the owning team's meeting of that week (design, decision 5).
- **Terms:** "inherited" also describes what a linked metric takes from its type in
  some code comments. Those are reworded, so the term has one meaning.
- **No new dependencies.**
