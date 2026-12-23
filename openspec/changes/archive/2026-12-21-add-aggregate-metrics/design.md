# Design

## Context

See `proposal.md` for the motivation. What shapes the approach:

- A derivation is `metrics.derivation_kind` plus ordered rows in
  `metric_derivation_sources`. `services/derivations.py` checks, stores and bulk-loads
  it; `derive_value` in `services/metric_values.py` reads the numbers and computes.
- Deriving records nothing. The member saves the number as a typed one, so a snapshot
  needs no new storage.
- `active_placement()` is the one rule for "active on the board", inactive projects
  and products included.
- A RAG metric always has a type and can never be detached, so finding metrics by
  `metric_type_id` finds every one (design of `add-rag-metrics`).
- The board and the settings list read every metric's derivation in a fixed number of
  statements. That has to hold with aggregates.
- The frontend names a missing source by its index in `metric.derivation.sources`.

## Goals / Non-Goals

**Goals:**

- One rule, in one function, for which metrics an aggregate finds. The settings page,
  the recording view and deriving all use it.
- `add-inherited-metrics` can widen that function without changing its callers.

**Non-Goals:**

- Aggregates over other teams' or inherited projects, and any fallback to an earlier
  week: `add-inherited-metrics`.
- Weights, a delta, or a worst-colour rule for a project with several statuses.
- Storing which sources a recorded value was worked out from.

## Decisions

### 1. An aggregate is three columns on `metrics`

`aggregate_scope` (`projects` | `products`), `aggregate_metric_type_id` (foreign key to
`metric_types`, `ON DELETE RESTRICT`) and `aggregate_colour`. All null for any other
metric. Checks behind the service:

- `ck_metrics_aggregate_whole`: scope and type are both set or both null.
- `ck_metrics_aggregate_kind`: with a scope, the kind is `sum`, `mean`, `colour_count`
  or `colour_percentage`; without one, it is none of the two colour kinds.
- `ck_metrics_aggregate_colour`: a colour is set exactly for the colour kinds.

The existing `ck_metrics_derivation_own` already keeps aggregates off a project's or
product's metric, so an aggregate can never find itself or another derived metric.

*Alternative:* a `metric_aggregates` table. It would hold exactly one row per metric
and cost a join on every read. *Alternative:* writing the found metrics into
`metric_derivation_sources`. They would be stale the day a project starts or ends,
which is the problem being solved.

### 2. Two kinds added to `DerivationKind`

`colour_count` and `colour_percentage`. `sum` and `mean` keep their meaning and
`derive()` is reused for them. The colour kinds get a pure function beside it,
`derive_colour(kind, statuses, colour)`, because they read statuses and not numbers.
The percentage uses `MEAN_QUANTUM` and half-even rounding, as a mean does.

Every metric counts as one, so a project with two metrics of the type weighs twice.
This was decided with the user over counting each project once by its worst status:
the texts therefore speak of statuses, never of "% of projects".

### 3. The API

`DerivationWrite` gains `aggregate: {scope, metric_type_id, colour?} | null`, and
`sources` defaults to an empty list. Neither given is still `derivation.source_count`.

`DerivationRead` gains `aggregate`, null for named sources:

```text
derivation
  kind       colour_percentage
  sources    the metrics found now, in order (weight null)
  aggregate
    scope           projects
    metric_type     {id, name, value_domain}
    colour          red
    without_metric  [{project: {...}, product: null}]
```

Putting the metrics found into `sources` lets the row, the labels and the refusal
messages keep one shape. `DerivedValue` gains `aggregate` in the same form, and each
of its sources gains `rag`, with `value` null for a RAG source.

| Code | Status | Field |
|---|---|---|
| `derivation_aggregate.with_sources` | 422 | `derivation.aggregate` |
| `derivation_aggregate.kind` | 422 | `derivation.kind` |
| `derivation_aggregate.colour_required` | 422 | `derivation.aggregate.colour` |
| `derivation_aggregate.colour_not_allowed` | 422 | `derivation.aggregate.colour` |
| `derivation.no_sources` | 409 | none |

`metric_type.not_found`, `metric_type.retired`, `metric_type.in_use` and
`derivation.source_missing` are reused. `MetricTypeRetiredError` takes the field as a
parameter, as `MetricTypeNotFoundError` already does.

### 4. One function finds the sources

`aggregate_sources(session, metrics)` in `services/derivations.py` takes the aggregate
metrics of one board and returns, for each, its sources and the projects or products
without one. Two statements however many aggregates there are: the active placements
of the named types that have a parent, filtered by `active_placement()`, and the
team's active projects and products. It returns nothing at no cost when the board has
no aggregate.

What it returns is the metrics found today. What a closed meeting leaves out is decided
in `derive_value` (decision 11), because it depends on the values recorded there.

`load_derivations` calls it and attaches the result to the metric, so the board,
the settings list and the single reads need no change of their own. `derive_value`
calls it too. `Metric.derivation` returns the attached result and fails loudly if it
was never loaded, rather than reading as an aggregate with no sources.

### 5. `derive_value` keeps one path for reading

The sources are either named or found; from there the steps are shared: plan where each
is read, read the values, collect what is missing, compute. Found sources are always on
the same team, so `meeting_read_at` gives the meeting being recorded. `_numbers` is
joined by a reader of RAG statuses for the colour kinds.

### 6. A missing source of an aggregate is named by its identifier

Named sources keep `sources[i]`. An aggregate's use `sources[<metric id>]`: its list is
found anew on each read, so an index from the server may point at another project in a
page loaded earlier, and the member would chase the wrong person. The frontend looks the
identifier up in the derivation it holds, and falls back to the code's own text when it is
not there.

### 7. A type is locked while an aggregate is set

The type is read `FOR SHARE`, as when a metric is linked, so it cannot be retired or
deleted in between. A retired type is refused unless the metric already names it.
`delete_metric_type` also looks for aggregates; the foreign key backs it up. The text of
`metric_type.in_use` changes to say that metrics are linked to the type or worked out
over it.

### 8. The editor

`DerivationDraft` gains `aggregate: {scope, metric_type_id, colour} | null`. Choosing a
kind goes through `withKind`, which keeps what the new kind can use:

| Change | Kept | Cleared |
|---|---|---|
| `sum` to `mean`, either source | everything | nothing |
| chosen metrics to all projects or products, same kind | the kind | the sources |
| one colour kind to the other | everything | nothing |
| named sources to a colour kind | nothing | the sources; the scope starts at projects |
| a number aggregate to a colour kind, or back | the scope | the type and the colour |
| an aggregate to `weighted_mean` or `delta` | nothing | the aggregate |

The editor does not preview what an unsaved aggregate would find; the row lists it once
saved. A preview would repeat decision 4's rule in the browser.

### 9. Texts

| Key | English | Polish |
|---|---|---|
| kind | Count of a colour | Liczba statusów w kolorze |
| kind | Percentage of a colour | Odsetek statusów w kolorze |
| source | Chosen metrics | Wybrane wskaźniki |
| source | All active projects | Wszystkie aktywne projekty |
| source | All active products | Wszystkie aktywne produkty |
| gap | No metric of this type: PRJ-050 | Brak wskaźnika tego typu: PRJ-050 |
| note | Red: 2 of 5 | Czerwony: 2 z 5 |
| stale | The statuses now give 2. | Statusy dają teraz 2. |
| stale | The numbers now give 35.5. | Wartości dają teraz 35,5. |
| detach | Metrics worked out over all projects or products will no longer count it. | Wskaźniki wyliczane ze wszystkich projektów lub produktów przestaną go uwzględniać. |

"Red: 2 of 5" avoids inflecting the colour in Polish. A missing RAG source reads "has no
status for that week", not "no number".

### 10. A project closed since drops out of a past meeting

The detail derives again, so a project closed since changes the result. Nothing records
which projects were active then, and storing the sources of every derived value is a
larger change for an explanation few open. For an aggregate the section therefore says
what it uses ("the projects active today") and, when the numbers differ, gives both
possible reasons.

### 11. A closed meeting leaves out what it did not record

Being strict at a closed meeting would make every one of them underivable the day a
project is added, and no member may record the missing value there. `derive_value`
takes `today`, asks `editable_meetings` whether the meeting can be edited, and if not
drops each source with no value there, whenever its metric was added.

Dropping only metrics added after the meeting, the first version of this decision, left
a metric added earlier but inactive at the meeting refused for good: its project
deactivated and reactivated since, or its placement retired and brought back. A
project's `active` and a placement's `retired` keep no history, so "inactive at the
time" cannot be asked; storing that history would be a change of its own. The price is
that a value simply forgotten at a closed meeting is left out without a word, where
before it was refused and still could not be recorded by a member.

Later projects and products are dropped from `without_metric` by a date test: their
`created_at`, as a date in Europe/Warsaw, after the meeting's date.

A project older than the meeting whose only metric of the type was added later is in
neither list: it has a metric of the type today, so calling it a gap would be wrong.
When nothing is left, the answer is `derivation.no_sources`.

`created_at` exists on `metrics`, `projects` and `products`. A project's `start_date` is
not used: it is typed by hand and products have none.

At a meeting that can be edited nothing is dropped. The board counts a metric added on
Tuesday as missing on Monday's meeting, and the aggregate has to agree with it.

### 12. Staleness is found by deriving again in the browser

The recording view, in its recording mode only (`edit` in the code), calls the existing derivation endpoint for
each aggregate with a number recorded. Its query key sits under `metricsQueryKey`, so
recording any value already refreshes it. A refusal, such as a missing source, is
silent here; the member learns of it from "Derive".

The two numbers are compared after rounding to the metric's decimals, on decimal strings
and never through a float, with the rounding `useFormat` applies on the board. Whether a
number was typed or derived is not recorded, so the text states a fact ("The statuses now
give 2", "The numbers now give 35.5") and does not claim that something changed.

*Alternative:* the board's response carrying the number derived now. Every reader of every
board would pay for a hint only someone recording needs.

## Risks / Trade-offs

- **One more request per recorded aggregate** when the recording view opens and after
  each save → a board has few aggregates, and each is a fixed number of statements.
- **A percentage read as "of projects"** when a project has two statuses → the kind,
  the row and the recording note all speak of statuses, and the note gives both counts.
- **Strictness blocks a team with many projects**: one missing status stops the number →
  the refusal names each, and a number can still be typed.
- **An aggregate changes silently when a project is added** → intended; the recorded
  values do not change, and the row lists what is found.
- **An older page receives a kind it does not know** after the release → it shows no text
  for that kind until reloaded. Accepted, as for every kind added before.

## Migration Plan

- `0017_add_aggregate_derivations.py` adds the three columns and the checks, rewrites
  `metric_derivation_kind` as `0013` did, and indexes `aggregate_metric_type_id`. No
  existing row changes.
- The downgrade refuses while an aggregate exists, as `0013` does for weighted means:
  the older schema cannot hold it.
- Rollback: change or remove the aggregates, downgrade, deploy the previous version.
  Recorded values stay.
