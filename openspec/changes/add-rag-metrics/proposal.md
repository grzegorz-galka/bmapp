# Proposal

## Why

Teams report the health of a project or product as Red, Amber or Green, but a
metric can only hold a number. Today's workaround, a colour set by hand with no
number, needs a comment even for Green, and the metric still counts as missing.
A RAG status has to be a value in its own right before a board can count its
red projects, which is the purpose of the follow-up change
`add-aggregate-metrics`.

## What Changes

- **New: a value domain on a metric and on a metric type**, `number` or `rag`,
  chosen when a type is added and never changed. A metric takes its type's.
  Everything that exists today is `number`, and no metric is converted.
- **New: a RAG metric**, always linked to a RAG metric type and never detached
  from it. Its value is Red, Amber or Green, and that value is its
  status. It has no unit, decimals, direction or threshold, and no colour is set
  by hand on it.
- **A comment is required for Red and Amber** and optional for Green.
- **A RAG value counts as recorded** in completeness, readiness, who owes data
  and the dashboard's counts.
- **New: the standard metric type "RAG Status"**, added to the catalogue by the
  migration. Any board's, project's or product's metric may be linked to it, and
  administrators may add more RAG types.
- **New: a RAG type says what its colours mean**, in three optional texts shown
  while recording and over a tile's badge. They start empty and keep no history.
- **RAG in the interface:** the recording view offers the three statuses in place
  of a number field; the tile shows the status in words and whether it got
  better or worse, with the earlier status as "was Red"; the sparkline and the trend chart plot three levels.
- **A RAG metric is not derived and is not a source** of a mean, sum, weighted
  mean or delta.

## Capabilities

### New Capabilities

- `rag-metrics`: metrics whose value is Red, Amber or Green: defining them,
  recording and correcting their values, how they count and how they are shown.

### Modified Capabilities

- `metrics`: a metric is defined with a value domain; a RAG value's status; the
  settings page's controls for a metric without thresholds.
- `metric-types`: a type has a value domain and, for RAG, the meanings of its
  colours; the standard "RAG Status" type; a RAG metric is not detached.
- `metric-values`: completeness counts values rather than numbers; recording, the
  recording view's fields, the tile's badge and its change indicators make room
  for RAG.
- `meeting-readiness`: a metric is owed while it has no value, not no number.
- `derived-metrics`: RAG metrics are neither derived nor sources of the existing
  kinds.
- `projects-and-products`: a project's or product's page shows a RAG status.

## Impact

- **Database:** migration `0016` adds `value_domain` to `metrics` and
  `metric_types`, makes `direction` nullable on both, adds the three meanings to
  `metric_types`, and adds `rag` to
  `metric_values` and old and new `rag` to `metric_value_corrections`. It inserts
  the "RAG Status" type. No existing value changes.
- **Backend:** `core/metric_enums.py`, `models/metric.py`, `schemas/metric.py`,
  and the services `metric_status`, `metrics`, `metric_types`, `metric_values`,
  `derivations` and `dashboard`.
- **API:** metric and type reads carry `value_domain`, and their `direction` may
  be null. Value reads and writes, board tiles and trend points carry `rag`. New
  error codes: `metric_domain.immutable`, `metric.rag_type_required`,
  `metric.rag_detach`, `metric_type.rag_definition`, `metric_type_meaning.too_long`,
  `metric_type_meaning.not_rag`, `threshold.rag_type`, `metric_value.wrong_domain`, `derivation.rag_metric`
  and `derivation_source.rag_metric`.
- **Frontend:** the create dialog, metric forms, metric types page, settings
  rows, recording view, tile, sparkline, metric detail, and the project's and
  product's pages; `en.ts` and `pl.ts`.
- **Docs:** the CLAUDE.md glossary gains *Value domain* and *RAG status*.
- **No new dependencies.**
