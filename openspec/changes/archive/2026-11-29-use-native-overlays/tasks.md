# Tasks

## 1. Popover test support

- [x] 1.1 Add a jsdom popover stub beside `features/auth/dialogStub.ts` (D5): `showPopover`/`hidePopover`/`togglePopover`, a `[popovertarget]` click handler honouring `popovertargetaction`, and a `toggle` event carrying `newState`; install it from `vitest.setup.ts`. Verify with a small unit test of the stub and `npm run test` still green.

## 2. Header menus as popovers

- [x] 2.1 Make the Configuration group a `popover="auto"` panel opened by `popoverTarget` (D1): `open` from `onToggle`, children rendered only while open, `hidePopover()` on a destination's click and on a `pathname` change; delete the `mousedown` listener, the Escape handler, `openedAt` and the panel's `z-index`. Verify the existing `AppHeader` unit tests pass, plus new ones named after the scenarios "A change of page closes the Configuration group" and the destination click.
- [x] 2.2 Do the same for the account menu in `AccountControl.tsx`. Verify `AccountControl.test.tsx` passes, including `aria-expanded` following the menu.
- [x] 2.3 Place both panels by implicit anchor positioning (D2) in `AppHeader.module.css` and `AccountControl.module.css`. Verify by eye in `docker compose up`, in both themes and at 620px wide: the panels sit where they did.
- [x] 2.4 Add Playwright scenarios to `e2e/navigation.spec.ts` for "A click outside closes the Configuration group", "Escape closes the Configuration group", "A change of page closes the Configuration group" and "Opening one menu closes the other", and to `e2e/sign-in-and-out.spec.ts` for "A click outside closes the account menu", "Escape closes the account menu" and "An open menu is not covered". Verify `npm run test:e2e` passes them.

## 3. Page stays still behind dialogs

- [x] 3.1 Add the `dialog:modal` and `dialog::backdrop` overscroll rules to `styles/theme.css` (D4). Verify `contrast.test.ts` and `controls.test.ts` still pass.
- [x] 3.2 Add Playwright scenarios "Scrolling over the backdrop does not move the page", "Scrolling past the end of a dialog does not move the page" and "The page is where it was when the dialog closes", opening the problem dialog on a long board. Verify `npm run test:e2e` passes them.

## 4. Badge toggletip

- [x] 4.1 Rewrite `TileBadge` as the button and `popover="hint"` tooltip of D3: `interestfor` and `popoverTarget` with action `show`, `aria-expanded` from `onToggle`, `role="tooltip"`, the accessible name unchanged, no `aria-describedby`; delete the hover/focus/dismissed state and its handlers. Verify `TileMarks.test.tsx`, updated for the button role and `aria-expanded`, passes, and `npm run typecheck && npm run lint` are clean.
- [x] 4.2 Restyle `.badge` for a `<button>` and position `.tooltip` by implicit anchor in `board.module.css`; remove `.tooltip[hidden]`. Verify by eye that the badge looks as before in both themes, and `controls.test.ts` and `contrast.test.ts` pass.
- [x] 4.3 Update `e2e/record-meeting-metrics.spec.ts` to find the badge by role `button`, and add the scenarios "Keyboard focus shows the threshold", "Tapping the badge shows the threshold", "The tooltip can be hovered", "Escape closes the tooltip", "The tooltip is not clipped" and "One tooltip at a time", keeping "Hovering the badge shows the threshold". Verify `npm run test:e2e` passes them.

## 5. Integration

- [x] 5.1 Run the full gates: `npm run lint && npm run typecheck && npm run test && npm run test:e2e` in `frontend`. Verify all are green and no test was skipped or weakened.
- [x] 5.2 Update CLAUDE.md where it describes the header, the badge's tooltip and `Modal.tsx`, to say the menus are native popovers, the badge is a toggletip and modal dialogs stop the page scrolling. Verify the text matches the code.

## Workflow follow-up

- Check the managed Edge and Chrome version in use is at least 157 before release (design, Risks).
- Sync and archive the change once the PR is merged.
