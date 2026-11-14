# Tasks

## 1. Projects and products are reached from the team list

- [x] 1.1 Add the "Projects and products" link after Members on each team in `TeamsPage.tsx`, with `teams.projectsLink` / `teams.projectsLinkLabel` in `en.ts` and `pl.ts`. Verify with a `TeamsPage.test.tsx` test for "The team list links to a team's projects and products" and with `npm run typecheck` (the Polish catalogue has both keys).
- [x] 1.2 Remove the projects and products link and the unused `FolderIcon` import from `BoardPage.tsx`. Verify with a `BoardPage.test.tsx` test for "The board does not link to projects and products".
- [x] 1.3 Change the `BackLink` fallback in `ProjectsAndProductsPage.tsx` to the team list (`back.teams`). Verify with `ProjectsAndProductsPage.test.tsx` tests for "A page with no recorded origin falls back to its default" (the projects and products page reads "Back to the teams") and "The projects and products page leads back to the team list".
- [x] 1.4 Update `e2e/projects-and-products.spec.ts` to reach the page from `/teams` through the team's "Projects and products of …" link. Verify that the spec passes under `npm run test:e2e`.

## 2. A metric's controls in a fixed order

- [x] 2.1 Reorder `MetricRow.tsx`: `.actionsStart` holds Edit, Change threshold and Threshold history; `.actionsEnd` holds Retire/Bring back, Delete/Remove, then the move controls. Update the order comments. Verify with `MetricSettingsPage.test.tsx` tests for the three scenarios of "A metric's controls on the settings page are in a fixed order", each asserting the order of the row's buttons.

## 3. A metric is dragged by its handle

- [x] 3.1 Add `GripIcon` (two rows of three dots) to `components/icons.tsx`. Verify that it renders `aria-hidden` and that `npm run lint` passes.
- [x] 3.2 Split `ArrangedMetrics`' `rowProps` into drop props for the `<li>` (dragover, drop, the dragging and drop-before classes) and handle props (draggable, dragstart with `setDragImage` on the row, dragend). Render the handle centred at the top of `MetricRow`'s box only when handle props are given, with `cursor: grab` / `grabbing` in `metrics.module.css`. Remove `draggable` and the grab cursor from the `<li>`. Verify with `MetricSettingsPage.test.tsx`: the existing drag test now drags the handle and still passes ("A metric is dragged into a group"), and new tests for "A metric is dragged by its handle only" and for "A viewer who may not configure the board cannot arrange it" (no handle shown).
- [x] 3.3 Update `e2e/configure-metrics.spec.ts` so its metric drag starts on the handle. Verify that the spec passes under `npm run test:e2e`.

## 4. Outlined status badge

- [x] 4.1 Add `--status-green-tint`, `--status-amber-tint`, `--status-red-tint` and `--status-none-tint` to both palettes in `theme.css`. Teach `contrast.test.ts`'s `parse()` to read `oklch(L C H / a)`. Replace the "text on the status fill" case with "The badge is legible in both themes": text at 4.5:1 or better against the tint composited on `--panel`, border at 3:1 or better against `--panel`. Verify with `npm run test -- contrast`, tuning the alphas until it passes.
- [x] 4.2 Restyle `.badge` in `board.module.css` with the tint background, a 1px solid border and text in the status colour per `data-status`, grey by default. Remove `--on-status` if nothing else uses it. Verify with the `TileMarks.test.tsx` / `BoardPage.test.tsx` badge scenarios (each status sets `data-status`; the accessible name is unchanged) and by checking both themes in the running app.

## 5. Derivation section without the gap

- [x] 5.1 Stop the "Derived as" field growing inside the derivation fieldset (`flex: none` on the fieldset's children in `metrics.module.css`). Render a source's move controls and their slots only when there is more than one source. Verify with a `MetricSettingsPage.test.tsx` test that a single source offers no move controls, and by opening "Create new metric" with "Weighted mean" in the running app: the sources follow the select directly.

## 6. Integration

- [x] 6.1 Run `npm run lint && npm run typecheck && npm run test` and the Playwright suite. Verify that all pass, with `controls.test.ts` and `contrast.test.ts` green.
- [x] 6.2 Update CLAUDE.md's description of the projects and products entry point (from "linked from the board's team navigation" to the team list). Verify that the text matches the behaviour.

## Workflow follow-up

- Sync the delta specs and archive the change once merged.
