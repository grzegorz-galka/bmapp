# Proposal

## Why

Once `replace-global-metrics-with-metric-types` lands, a board's metric can
follow a metric type, belong to a project or a product, or be derived. The
create dialog still asks for these things in no particular order, and in
different places: a project's metric can only be added from the project's own
page, and a type is an optional field in the middle of the form. A leader
creating a metric should first say where its number comes from, then which
standard it follows, and only then fill in what is left. The board should also
show at a glance where each metric's number comes from.

**Depends on** `replace-global-metrics-with-metric-types`. This change is
implemented and archived after it.

## What Changes

- **"Create new metric" becomes a guided dialog in three steps:**
  1. **Source**: Custom, Project, Product or Derivation.
     - Project and Product ask for one of the team's active projects or
       products. A link to the team's projects-and-products page creates one
       and leads back.
     - Derivation asks for the kind and the sources, as the derivation editor
       does today.
  2. **Type**: choose an active metric type, or skip.
  3. **Details**: the name (pre-filled from the type), the group, the owner and
     hiding. When no type is chosen, also the unit, decimals and direction.
- **A derived metric's details are pre-filled from its sources.**
  - A mean or weighted mean whose sources all follow one type has that type
    pre-selected.
  - Otherwise the unit, decimals and direction are filled in where every source
    agrees, and the user can change them.
  - A sum or a delta never gets a threshold or a type from its sources. A delta
    of a band metric gets no direction.
- **A project's or product's metric can be created from the board's settings
  page**, and is then shown on the board by default. One created from the
  project's or product's own page is still hidden by default. Both pages list
  the same metric, whichever page created it.
- **The project's and product's page uses the same dialog**, with the source
  fixed to that project or product.
- **Source icons.** Every tile on the board and every metric on the settings
  page shows an icon in its bottom-right corner for its source: project,
  product, derivation (Σ) or custom. The icon is also named in words for
  assistive technology.

No API change is needed. The dialog sends what `POST /teams/:id/metrics`
already accepts (`project_id`, `product_id`, `derivation`, `metric_type_id`,
`hidden`), and the source is read from fields every metric read already
carries.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `metrics`: the create dialog becomes guided (source, type, details). A metric
  shows its source as an icon on its tile and on the settings page.
- `metric-types`: the create dialog's type choice becomes the dialog's second
  step, replacing the interim picker.
- `projects-and-products`: a project's or product's metric is created from the
  board's settings page, shown by default. The project's or product's page
  creates through the same dialog. Both pages list the metric whichever
  created it.
- `derived-metrics`: a derived metric's type, unit, decimals and direction are
  pre-filled from its sources.

## Impact

- **Frontend only.** `features/metrics/MetricForm.tsx` becomes a stepped
  `CreateMetricDialog`, reusing `DerivationEditor.tsx`.
  `features/projectsAndProducts/DetailMetrics.tsx` opens that dialog. A new
  `SourceIcon` component is used by `BoardPage.tsx`'s tile and by
  `MetricRow.tsx`. Pre-filling a derived metric's details is a pure function
  with unit tests. Catalogue keys go into `en.ts` and `pl.ts`.
- **Backend:** none expected. Section 1 of tasks.md confirms that the existing
  create endpoint accepts every combination the dialog sends.
- **Tests:** Vitest for the dialog, the pre-fill and the icons. Playwright adds
  creating a project's metric from the board and checking it on the project
  page, and creating a derived metric that takes its sources' type.
- **No new dependencies.** The icons are inline SVG, as the language flags are.
