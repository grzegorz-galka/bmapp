# Design

## Context

After `replace-global-metrics-with-metric-types`, `POST /teams/:id/metrics`
accepts a name, the definition or a `metric_type_id`, `project_id` or
`product_id`, a `derivation`, a group, an owner and `hidden`. When `hidden` is
not sent, a project's or product's metric defaults to hidden and any other
metric to shown. Every metric read carries `project`, `product`, `derivation`
and `metric_type`. On the frontend:

- `MetricForm.tsx` is the single-step create form, also used by the project's
  and product's page (`DetailMetrics.tsx`).
- `DerivationEditor.tsx` picks the kind and the sources, a team and then a
  metric of that team's board.
- `metricLabel()` prefixes the project's code or the product's name.
- `components/origin.ts` (`useHere`) records where a page was opened from,
  for its back link.
- Dialogs use `components/Modal.tsx`.

## Goals / Non-Goals

**Goals:**

- One create dialog for the settings page and the project's and product's
  pages, so the rules for a project's or product's metric are not stated twice.
- Pre-filling a derived metric's details (decision D) as a pure function,
  tested apart from the dialog.

**Non-Goals:**

- Any API change. If section 1 of tasks.md finds a gap, it is raised before
  building on it, not absorbed here.
- Changing the source of an existing metric. A project's or product's metric
  stays where it was created. A derivation is still set and removed on the
  settings row as today, and the icon follows it.
- Source icons outside the tile and the settings frame, such as the recording
  view, the metric detail or the readiness panel.

## Decisions

### 1. The source is read, never stored

`metricSource(metric)` in `api/metricLabel.ts`, beside `metricLabel()`,
returns `project`, `product`, `derivation` or `custom`. It looks at
`project`, then `product`, then `derivation`. The database already forbids a
derivation on a project's or product's metric, so the order only matters for
readability. The tile, the settings row and the dialog's summary all use it.

*Alternative:* a stored `source` column. That would be a second record of a
fact the existing columns already hold, and something that could disagree with
them.

### 2. One `CreateMetricDialog` with a step state, not a router or wizard library

The steps are `source`, `type` and `details`, held in one `useReducer` beside
the draft (source, project or product, derivation, type, name, unit, decimals,
direction, group, owner, hidden). Back and Next move between steps without
clearing the draft. Save sends one request. The step a rejection lands on comes
from the field it names:

- `project_id`, `product_id` and `derivation*` go to `source`;
- `metric_type_id` goes to `type`;
- everything else goes to `details`.

The dialog takes an optional `fixedSource` prop. The project's and product's
page passes it, and the dialog then opens at `type` with `hidden` initially
true. From the settings page, `hidden` is initially false.

*Alternative:* keep `MetricForm` and put a source picker on top of it. That
would leave the derivation editor and the type summary both on one long form,
which is what the user asked to move away from.

### 3. Pre-filling from the sources

`prefillFromSources(kind, sources)` in `features/metrics/prefill.ts` returns
`{ typeId?, unit?, decimals?, direction? }` from the source metrics as the
derivation editor already reads them:

- For `mean` or `weighted_mean`, when every source has the same `metric_type`,
  it returns that `typeId`.
- In every case, it returns each of unit, decimals and direction that every
  source shares.
- For `delta`, the direction is returned only when it is `higher_is_better` or
  `lower_is_better`.
- For `sum` and `delta`, no `typeId` is ever returned.

The dialog applies the result when it enters the type step and the details
step, but only to fields the user has not touched. If the user changes the
sources later, fields they edited stay as they are.

### 4. "Create one" leaves the dialog

The link to the projects-and-products page is an ordinary navigation carrying
`useHere()` state, so that page's back link reads "Back to metric settings".
The draft is not kept. Coming back reopens nothing. The project or product
appears the next time the source step is opened. Keeping a draft across pages
would need state outside React Query and the component, which the project
avoids, and the dialog is short.

### 5. `SourceIcon`

The component lives in `components/SourceIcon.tsx`. It draws inline SVG, one
glyph per source:

- a briefcase for a project;
- a box for a product;
- a Σ for a derivation;
- a slider for custom, chosen so it can't be confused with the ✎ that marks a
  colour set by hand.

The icon has `role="img"`, an `aria-label` from the catalogue ("Project
PRJ-042", "Product Customer portal", "Derived", "Custom"), and the same text in
a `title` for the tooltip. It is positioned absolutely in the bottom-right
corner of `.tile` and of the settings row's frame. Both get bottom padding the
size of the icon, so the tile's comment and the row's last line never run under
it. The colour is `--ink-muted`, which is already held to 4.5:1 against both
panels by `contrast.test.ts`.

## Risks / Trade-offs

- [A stepped dialog is slower for someone who knows what they want] → Custom
  and skipping the type are two choices away. The details step is the old form.
- [Pre-filled fields can be taken for inferred thresholds] → No threshold is
  ever pre-filled. The details step says which fields came from the sources.
- [This change modifies a requirement (`The create dialog offers a type`) that
  only exists once the first change is archived] → It is archived after
  `replace-global-metrics-with-metric-types`, as its proposal says.
