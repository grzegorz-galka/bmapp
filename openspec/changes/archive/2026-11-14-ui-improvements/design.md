# Design

## Context

See proposal.md for why. Everything here is frontend. These facts about the current code shape the approach:

- `TeamsPage.tsx` renders Board, Meetings and Members as plain links with an `aria-label` naming the team. `BoardPage.tsx` puts the projects and products link in its header nav. `ProjectsAndProductsPage.tsx` already has a `BackLink`, but with no recorded origin it falls back to the board.
- On the settings page, the whole `<li>` of a metric is `draggable`, with `cursor: grab` from `.draggable` (`ArrangedMetrics.tsx` passes `rowProps` to `MetricRow`). Group headers are draggable the same way.
- `MetricRow.tsx` splits its controls into `.actionsStart` (Threshold history, Edit, Change threshold) and `.actionsEnd` (move controls, Retire, Delete).
- The badge in `board.module.css` is filled with `--status-*` and lettered in `--on-status`. `contrast.test.ts` already holds every `--status-*` to 4.5:1 as text on `--panel` and `--panel-2`, because the recording view writes the status names in those colours.
- The derivation `<fieldset>` is `flex-direction: column`, and its "Derived as" wrapper reuses `teams.module.css`'s `.field`, which is `flex: 1 1 16rem`. In a column, that basis becomes a minimum **height** of 16rem. That causes the gap in the screenshot.

## Goals / Non-Goals

**Goals:**
- Meet the delta specs with no API change and no new dependency.
- Keep the keyboard move controls and their announcements exactly as they are.

**Non-Goals:**
- Group headers keep being dragged by the header itself. Only a metric's box gets a handle; groups can follow later if wanted.
- No change to the tile's status stripe, the readiness panel, or any other use of the status colours.
- Email autocomplete (`add-email-autocomplete`).

## Decisions

### Projects and products: a fourth link on the team list, none on the board
Add the link after Members in `TeamsPage.tsx`, captioned "Projects and products" / "Projekty i produkty", with an `aria-label` "Projects and products of {{name}}" / "Projekty i produkty zespołu {{name}}". This follows the existing `*Link`/`*LinkLabel` key pair pattern under `teams`. Remove the board's link and its now-unused `FolderIcon` import. The page's `BackLink` fallback becomes `{ to: '/teams', label: back.teams }`, like the members and meetings pages.

*Alternative:* keep the board link as well. Rejected: the point of the request is that these belong to the team, not the board, and two entry points would leave the question open.

### Button order: reorder, keep the two-sided layout
`.actionsStart` holds Edit, Change threshold and Threshold history. `.actionsEnd` holds Retire/Bring back, Delete/Remove, then `arrange` (the move controls). The fixed widths (`steadyWidth`, `moveSlot`) stay, so the controls still don't shift when a label changes between Retire and Bring back. The comments in `MetricRow.tsx` that state the order are updated to match.

### Drag handle: the handle is the drag source, the row stays the drop target
- A new `GripIcon` in `components/icons.tsx` draws two rows of three dots, horizontal and decorative like the other glyphs.
- `MetricRow` renders it in a `.dragHandle` span, centred at the top of the box (absolutely positioned in the padding, so the row's content does not move). The span has `draggable`, `cursor: grab` (`grabbing` while active) and `onDragStart`/`onDragEnd`. It also carries a `title` and is `aria-hidden`.
- The `<li>` loses `draggable` and the `.draggable` cursor. It keeps `onDragOver`/`onDrop` and the `.dragging`/`.dropBefore` classes, so dropping works exactly as before.
- In `onDragStart` the handle calls `event.dataTransfer.setDragImage(li, …)`, so the whole box still follows the pointer, not just the dots.
- `rowProps` splits into `dropProps` for the `<li>` and `handleProps` for the handle, both supplied by `ArrangedMetrics`. Without permission to configure, neither is passed and no handle renders.

*Why not a `<button>`:* a focusable handle would be a second, worse keyboard route; the move controls already are the accessible route (spec: "arranged without dragging"). A `<span>` also stays clear of `controls.test.ts`, which forbids a page's own button rules.

*Alternative:* leave the row draggable and only add the icon. Rejected: the user asked for the handle to be the drag affordance, and dragging from anywhere is what made selecting text and clicking inside the box fiddly.

### Badge: tint, border and text from the status colour
- Add `--status-green-tint`, `--status-amber-tint`, `--status-red-tint` and `--status-none-tint` to both palettes in `theme.css`. Each is the status colour at low alpha, written as `oklch(L C H / a)` (`rgba()` for the grey). Start with about 0.14 in the dark theme and 0.10 in the light theme, and tune them under the test.
- `.badge` becomes `background: var(--status-*-tint); border: 1px solid var(--status-*); color: var(--status-*)`, per `data-status`. `--on-status` is no longer used by the badge. Keep the token if anything else uses it; otherwise remove it together with its test.
- `contrast.test.ts`: its `parse()` learns `oklch(... / a)`. A new case composites each tint onto `--panel` and requires the status colour to reach 4.5:1 against the result (text) and 3:1 against `--panel` (the border, as a control boundary). This replaces the "text on the status fill" case.

*Why tokens and not `color-mix()` in the module:* the contrast test reads `theme.css`, not the CSS modules. A tint mixed inside `board.module.css` could not be checked, and the project rule is that every ink/surface pairing is checked.

### Derivation gap: stop the field growing in the column
In `metrics.module.css`, add `.derivation > *` (or a dedicated class on the wrapper) with `flex: none`, so `.field`'s 16rem basis no longer applies vertically inside the fieldset. In `SourceRow`, render the up/down move controls and their placeholder slots only when there is more than one source. A single source then has no empty slots, so its controls fit on fewer lines.

*Alternative:* stop reusing `.field` in the fieldset. Rejected: the label/gap styling of `.field` is wanted, only its flex basis is wrong here.

## Risks / Trade-offs

- [The amber tint in the light theme may push amber text below 4.5:1] → The test fails first. Lower the tint's alpha, or darken `--status-amber` in the light palette (it is already held to 4.5:1 on `--panel`, so the margin is small but measurable).
- [`setDragImage` with an element differs slightly across browsers] → Without it, a browser falls back to dragging the handle's image, so the drag still works. The Playwright drag test covers Chromium.
- [People used to reaching projects and products from the board will look for the link there] → Accepted; that is the purpose of the change. The project and product pages still link back to the list.
- [Grabbing the box anywhere stops working] → Intended. The handle is the only drag source, and the keyboard move controls are untouched.
