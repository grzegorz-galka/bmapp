# Proposal

## Why

Using the configuration pages turned up a few rough edges. The projects and products link sits on the board, although they belong to the team. The metric settings row puts its buttons in an order that does not follow the work. A drag can start anywhere on a metric's box, so the box has no visible place to grab. The filled status badge on a tile is heavy next to the number it labels. And the "Create new metric" dialog leaves a large empty gap under "Derived as". None of these needs a new concept; together they make the configuration pages read better.

## What Changes

- The team list at `/teams` gains a "Projects and products" link on every team, beside Board, Meetings and Members, leading to `/teams/:teamId/projects-and-products`.
- The board's header no longer links to projects and products. **BREAKING** for anyone used to reaching them from the board: they are reached from the team list (and, unchanged, from a project's or product's own page back to the list).
- The projects and products page's back link, with no recorded origin, falls back to the team list instead of the board, and the page joins the team pages the back-link requirement names.
- On the metric settings page a metric's row offers its controls in this order: Edit, Change threshold, Threshold history, Retire (or Bring back), Delete (or Remove), then the move arrows.
- A metric's box on the settings page carries a horizontal drag handle (two rows of dots) centred at its top. The pointer becomes a grab hand over it, and a metric is dragged by the handle only, not by the rest of the box. The keyboard move controls are unchanged.
- A tile's status badge is drawn outlined: a faint tint of the status colour as background, a solid border and text in that colour (green, amber, red or grey), in both themes, instead of a solid fill.
- The derivation section of the metric form no longer leaves a tall empty gap between "Derived as" and its sources, and a source's controls take fewer lines.

Not in this change: autocomplete on email fields, which is `add-email-autocomplete`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `projects-and-products`: the projects and products page is offered from the team list, not from the board.
- `dashboard`: the back-link requirement covers the projects and products page, whose default destination is the team list.
- `metrics`: a metric is dragged by its handle; a metric's row on the settings page offers its controls in a fixed order.
- `metric-values`: the tile's status badge is outlined with a tint rather than filled.

## Impact

- Frontend only; no API, schema or migration change.
- `features/teams/TeamsPage.tsx`, `features/board/BoardPage.tsx`, `features/projectsAndProducts/ProjectsAndProductsPage.tsx`, `features/metrics/MetricRow.tsx`, `features/metrics/ArrangedMetrics.tsx`, `features/metrics/DerivationEditor.tsx`, `features/metrics/metrics.module.css`, `features/board/board.module.css`, `components/icons.tsx` (a grip glyph), `styles/theme.css` (badge tokens), `i18n/en.ts` and `i18n/pl.ts`.
- Tests: the Vitest suites of those pages, `styles/contrast.test.ts` (new badge pairings), and the Playwright specs that reach projects and products from the board or drag a metric.
- No new dependency.
