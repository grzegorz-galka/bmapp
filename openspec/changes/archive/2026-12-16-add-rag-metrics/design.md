# Design

## Context

See `proposal.md` for why. What shapes the approach:

- **A status is computed by one function**, `status_of`, from a number, a colour
  set by hand and a threshold. A colour set by hand wins and must have a comment
  (`ck_metric_values_manual_status_has_comment`).
- **"Recorded" means `value IS NOT NULL`**, written separately in three places:
  the board's completeness (`build_board`), `owing_by_meeting`, and the
  dashboard's `_recorded`.
- **A linked metric copies its type's definition**, kept equal by the composite
  foreign key `fk_metrics_type_definition (metric_type_id, unit, decimals,
  direction)`, which is MATCH SIMPLE: it checks nothing when any of its columns
  is null.
- `direction` is NOT NULL on metrics and types, and fixed once added.

## Goals / Non-Goals

**Goals:**

- Adding RAG changes no existing value, status or API field's meaning.
- "Has a value" is defined once, so completeness, owing and the dashboard cannot
  disagree about RAG.
- The stored value can be counted by colour in SQL, which
  `add-aggregate-metrics` needs.

**Non-Goals:**

- Count and percentage derivations (`add-aggregate-metrics`) and inheriting
  metrics (`add-inherited-metrics`).
- Other value domains (yes/no, free lists). The column allows for a third value
  later; nothing else is built for one.
- Converting a number metric to RAG, or turning past hand-set colours into RAG
  values, which would rewrite meetings already discussed. A team adds a RAG metric
  and retires the old one.
- Carrying last week's status or comment into a new meeting. Each week starts
  empty, with the previous status shown.

## Decisions

### 1. An explicit value domain, not numbers 1 to 3 with a fixed threshold

`metrics.value_domain` and `metric_types.value_domain`: a `VARCHAR` with a check,
`number` or `rag`, NOT NULL, default `number`, as the repo's other enums are
stored. It is fixed once added (`metric_domain.immutable`), like the direction,
because every recorded value is read through it.

*Alternative:* store RAG as 1, 2 and 3 on an ordinary metric with a shared
threshold. No schema change, but a mean of 1.7 becomes possible, every number
format, chart and correction shows a meaningless number, and the threshold can be
edited until 2 is no longer amber.

### 2. A RAG value has its own column

`metric_values.rag` is a nullable colour, with checks:

- `num_nonnulls(value, rag) <= 1`
- `rag IS NULL OR manual_status IS NULL`
- `rag IS NULL OR rag = 'green' OR btrim(coalesce(comment, '')) <> ''`

`metric_value_corrections` gets `old_rag` and `new_rag`.

*Alternative:* reuse `manual_status`. It already gives the right status, but it
means "overrides the number": reads would mark every RAG value as set by hand, the
comment check would forbid a Green without a comment, and completeness would have
to ask the metric's domain to know whether a hand-set colour counts.

Whether a value fits its metric's domain is checked in the service
(`metric_value.wrong_domain`), since the domain is on another table.

### 3. A RAG metric has a null direction, and a second foreign key keeps the link

`direction` becomes nullable. A check on both tables says what each domain
requires:

```
(value_domain = 'number' AND direction IS NOT NULL)
OR (value_domain = 'rag' AND direction IS NULL AND unit = '' AND decimals = 0)
```

A further check on `metrics`, `value_domain = 'number' OR metric_type_id IS NOT
NULL`, keeps a RAG metric linked (decision 10).

With a null direction, `fk_metrics_type_definition` no longer checks a linked RAG
metric at all, so a type in use could be deleted. A second foreign key
`fk_metrics_type_domain (metric_type_id, value_domain) -> metric_types (id,
value_domain) ON DELETE RESTRICT` covers every linked metric, because neither
column is null when there is a link. It also keeps the two domains equal. For RAG
the check fixes the rest of the definition, so nothing can drift.

*Alternative:* keep `direction` NOT NULL and store `higher_is_better` for RAG.
That avoids the second key, but leaves a false fact in the database that every
reader has to know to ignore.

### 4. `status_of` takes the RAG value

`status_of(direction, value, manual_status, threshold, rag=None)` returns the RAG
value as the status when there is one, and `no_data` for a RAG metric without one.
`direction` may be null only when there is no number. All callers already pass
through `_status`, so the rule stays in one place and the BDD feature covers it.

### 5. One definition of "recorded"

`has_value()` in `services/metric_values.py` (SQL: `value IS NOT NULL OR rag IS
NOT NULL`) and `MetricValue.recorded` (Python) replace the three checks listed
under Context. This follows the pair `active_placement()` and
`BoardMetric.retired`. A colour set by hand on a number metric still does not
count, as today.

`_numbers` in deriving keeps reading `value` only: it needs numbers.

### 6. API shape

- Type create accepts `value_domain` (default `number`). With `rag`, a `unit`,
  `decimals` or `direction` in the request, then or later, is refused with
  `metric_type.rag_definition` against that field.
- Metric create takes the domain from its type. `value_domain` is accepted there
  only so that it can be refused by name: with `metric.type_linked` beside a type,
  and with `metric.rag_type_required` for `rag` without one.
- Types carry `green_meaning`, `amber_meaning` and `red_meaning`, null when there is
  none, and so does the `metric_type` in every metric read (decision 11).
- Detaching a RAG metric is refused with `metric.rag_detach` (409).
- Reads carry `value_domain`; `direction` is null for RAG.
- `PUT` of a value accepts `rag`. Reads, tiles, trend and sparkline points and
  corrections carry it.
- A tile carries `previous_rag` and `previous_4_rag`. `change` and `change_4` stay
  null for RAG, and `improvement` and `improvement_4` are worked out from the order
  green, amber, red, null when the status is the same.
- A threshold for a RAG type is refused with `threshold.rag_type` (409). One for a
  RAG metric already meets `metric.type_linked`. `metric_value.wrong_domain` and `derivation.rag_metric` are 409;
  `derivation_source.rag_metric` is 422, as the other source rejections are.
- The missing comment reuses `metric_value.comment_required`.

### 7. The recording view waits for the comment

A row saves when a field loses focus. Choosing Red and moving on to the comment
would otherwise send a request that is always refused. For a RAG row the view
holds the save while Red or Amber has no comment, and says on the row's message
line that a comment is needed. The server still enforces the rule.

A RAG row puts its status list in the Value column and leaves the Status column
showing the badge, so the table keeps its columns.

### 8. Showing a RAG status

- **Tile:** the status in words where the number is. The badge reads "RAG status"
  in the status colour. Where the type says what the colour means, it is the same
  button with a tooltip as any badge, holding that text. Without one there is
  nothing to explain, so it is plain text. In Polish a RAG status is "Status RAG".
- **Change indicators:** an arrow up for better and down for worse, with the
  earlier status as "was Red" ("było: Czerwony") in place of a signed difference. A
  bare "Red" beside an up arrow would read as the current status.
- **Charts:** the sparkline and trend plot three evenly spaced levels, Red at the
  bottom and Green at the top, joined by a stepped line because there is nothing
  between two statuses. Points use the status colours, and the trend's axis names
  the levels in words.

### 9. The standard "RAG Status" type is added by the migration

Migration `0016` inserts a type named "RAG Status" with the domain `rag`, unless a
type already has that name in any letter case; then it leaves the catalogue alone.
It is an ordinary type afterwards: administrators may rename or retire it, and more
RAG types may be added. Like every type's name it is data, so it is not translated.

### 10. A RAG metric always has a type

Whoever adds a RAG metric chooses a RAG type, and a RAG metric is not detached.
`add-aggregate-metrics` finds its sources by type, so an untyped RAG metric would be
left out of "% red projects" with nothing to say so. Detaching lets a board change a
unit and thresholds, and RAG has neither. The create dialog needs no question about
the kind of value either: the type answers it.

*Alternative:* allow RAG without a type, as numbers are. It saves asking an
administrator for a type, but the standard type is always there, and the metric has a
name of its own.

### 11. Colour meanings are three plain columns on the type

`green_meaning`, `amber_meaning` and `red_meaning`, `VARCHAR(200)` and nullable, with
a check that a `number` type has none. A blank text is stored as null. They are data,
shown as written in either interface language, and the standard type starts without
them: supplying wording would decide the organization's definition of Red for it.

*Alternatives:* one free text for the whole type, which cannot be shown for just the
colour chosen; or versions as thresholds have, which exist because thresholds decide
past colours, and these texts decide nothing.

## Risks / Trade-offs

- [A meaning is edited, and an old Red is then shown beside a definition it was not
  recorded under] → accepted: the text decides no status. When the meaning changes
  fundamentally, an administrator retires the type and adds another.
- [A RAG metric was linked to the wrong RAG type] → a type is set only at creation, so
  it is deleted, or retired once it has values, and created again.
- [`direction` becomes nullable in the API and in TypeScript] → the compiler and
  mypy list every reader; each handles RAG before it reads the direction.
- [A RAG-only assumption is missed in a reader, which then shows "no data"] → the
  tests in `rag-metrics` cover the board, recording, trend, dashboard, readiness,
  and project and product pages separately.
- [Teams keep using hand-set colours on number metrics] → accepted; both work, and
  only RAG metrics will be counted by `add-aggregate-metrics`.
- [The migration's type collides with an existing name] → it is skipped, and an
  administrator adds a RAG type under another name.

## Migration Plan

1. `0016` adds the columns with their defaults, drops NOT NULL on `direction`, adds
   the checks and the second foreign key, and inserts the type. All existing rows
   satisfy the new checks.
2. Deploy the backend and frontend together, as usual.
3. Downgrade refuses when a RAG metric exists, because its values have no place in
   the old schema. Otherwise it removes RAG types and the new columns.
