# Tasks

Every scenario in the delta specs maps onto one named Vitest test, given in
the task that implements it, as `it('<scenario name>')`. The change is
frontend only, so there are no backend tests. Every new string goes into
both `en.ts` and `pl.ts` in the task that introduces it. Counted strings get
Polish `_one/_few/_many/_other` forms. Buttons come only from
`styles/controls.module.css`.

## 1. A step that shows it is saving (frontend)

- [x] 1.1 Give `PdcaBall` a `busy` prop (design decision 3).
  - While busy, the button has `aria-disabled="true"` and
    `aria-busy="true"`, ignores clicks and keeps focus. It is never
    `disabled`.
  - `ItemLists` keeps the id of the entry being stepped and passes `busy` to
    that entry only. It clears the id on success and on failure.
  - Add the dimmed busy style to `items.module.css`.
  - Verify in `ItemLists.test.tsx`:
    `it('A second activation while saving is ignored')`, which checks that
    one `PATCH` is sent and focus is still on the ball, and
    `it('A failed step releases the control')`.

## 2. Announcing stage changes (frontend)

- [x] 2.1 Add one visually hidden polite live region to `ItemLists`, empty
  from mount (design decision 4).
  - Set it after a successful step, undo or close.
  - Add `items.announceStep`, `items.announceUndo` and
    `items.announceClosed` to both catalogues.
  - Verify in `ItemLists.test.tsx`: `it('A step is announced')` and
    `it('A close is announced')`. Both check the text in English, and the
    step in Polish too.

## 3. Undo after a step (frontend)

- [x] 3.1 Hold the undo state `{kind, id, previous, summary}` in
  `ItemLists`, set in the step's `onSuccess` (design decisions 1 and 2).
  - `ItemEntry` renders "Undo" as a `controls.button` after the ball. Its
    accessible name is `items.undoLabel` ("Undo: move {summary} back to
    {stage}").
  - Choosing it sends `{stage: previous}` through the same mutation,
    announces the move, clears the undo and focuses that entry's ball.
  - Add `items.undo` and `items.undoLabel` to both catalogues.
  - Verify in `ItemLists.test.tsx`: `it('A mis-click is undone')`.
- [x] 3.2 Add the 10-second timer. It pauses while "Undo" is hovered or
  focused and restarts in full when both leave.
  - Clear the undo on another step, on opening any dialog, and on a refetch
    that no longer lists the item at the stage the step set.
  - Verify with fake timers in `ItemLists.test.tsx`:
    `it('Undo lapses after its time')`,
    `it('Undo waits while it is focused')` and
    `it('The next step replaces the undo')`.
- [x] 3.3 Offer no undo after a close or after a dialog save.
  - Verify in `ItemLists.test.tsx`: `it('A close cannot be undone')`.
  - Verify in `ItemDialog.test.tsx`:
    `it('A stage set in the dialog offers no undo')`.

## 4. Focus after a close (frontend)

- [x] 4.1 Before a close, record the closing entry's index in its list. A
  close comes from `ConfirmCloseDialog` or from an `ItemDialog` save at
  `act`. In the mutation's `onSuccess`, after the refetch, focus one of
  these in a frame after the modal unmounts (design decision 5):
  - the ball at the same index;
  - else the ball at index − 1;
  - else the list heading, given `tabIndex={-1}`.

  Find the balls by `data-item-id`.
  - Verify in `ItemLists.test.tsx`: `it('Focus moves to the next entry')`
    and `it('Focus moves to the heading of an emptied list')`.
  - Verify in `ItemDialog.test.tsx`: `it('Focus moves to the entry before')`.
  - Each test asserts `document.activeElement`.

## 5. "Assigned to me" (frontend)

- [x] 5.1 Pass `signedInEmail` from `BoardPage` to `ItemLists`. Add one
  "Assigned to me" toggle above both lists (design decision 6).
  - It is a `controls.button` with `aria-pressed`, in React state, off on
    mount, and in neither the address nor storage.
  - Filter both lists by `responsible.email`, compared lower-cased. Keep
    each list's count of all active items, and add a "{{count}} assigned to
    you" line while the toggle is on.
  - Add `items.mineToggle`, `items.mineCount_*`, `items.noProblemsMine` and
    `items.noTasksMine` to both catalogues.
  - Verify in `ItemLists.test.tsx`: `it('Only the viewer\'s items are shown')`
    and `it('The toggle states its state')`.
  - Verify in `BoardPage.test.tsx`: `it('The toggle starts off')`, which
    covers both a remount and the address carrying nothing.

## 6. An address that names one item (frontend)

- [x] 6.1 Give each `ItemEntry` the id `{kind}-{item.id}`. Extend the
  fragment handling in `ItemLists` to `^(problem|task)-(.+)$`, once per
  fragment and after both lists have loaded (design decision 7).
  - Scroll the entry into view and mark it with `aria-current="true"`, the
    outline style and the visually hidden `items.askedFor` prefix.
  - Focus its summary button, or the `<li>` with `tabIndex={-1}` for a
    viewer who may not change items.
  - Widen `BoardPage`'s fragment check (`namesList`) to item fragments, so
    an item named with `mode=record` drops the recording view as a list
    does (design decision 7).
  - Verify in `ItemLists.test.tsx`:
    `it('A task is brought into view and marked')`.
  - Verify in `ItemLists.test.tsx`, beside the list case:
    `it('An item named while the recording view is asked for')`, and that
    the existing `it('A list named while the recording view is asked for')`
    still passes.
- [x] 6.2 For a named item that is not active, scroll its kind's list into
  view and show `items.notActive_problem` / `items.notActive_task` with a
  link to the Archived view.
  - Verify in `ItemLists.test.tsx`: `it('A closed item is named')`.
  - These and the list scenarios all belong to the MODIFIED requirement
    "The board's lists can be reached from an address". Verify that the
    existing `it('The tasks list is brought into view')` and
    `it('The problems list is brought into view')` still pass, and add
    `it('The lists\' own addresses still work')`, which asserts that no
    entry is marked.

## 7. Raising a task keeps a problem's edits (frontend)

- [x] 7.1 In `ItemDialog`, while `changedFields(...)` for the open problem is
  non-empty, make "Raise a task from this problem" ignore activation (design
  decision 8).
  - Set `aria-disabled="true"`, never `disabled`.
  - Point `aria-describedby` at the visible `items.raiseTaskUnsaved` hint.
  - Verify in `ItemDialog.test.tsx`:
    `it('Unsaved edits hold the control back')` and
    `it('Without unsaved edits a task is raised')`.
  - Verify that the existing `it('A task is raised from a problem')` still
    passes.

## 8. The dashboard's assigned items (frontend)

- [x] 8.1 In `ItemsTile.tsx`, link each assigned item's summary to
  `/teams/:id#${item.kind}-${item.id}`, keeping the recorded origin. Leave
  the team links and the read-only `PdcaBall` unchanged (design
  decision 9).
  - Verify in `ItemsTile.test.tsx`: update
    `it('An assigned item leads to its list')` to expect the item's own
    fragment.
  - Rename `it('offers no control to move a stage from the dashboard')` to
    `it('An assigned item\'s stage is shown, not operated')` and add a
    check that the stage is named in words.
  - Verify that `it('Assigned items are shown in detail')`,
    `it('An overdue item is distinguished')`,
    `it('Only the viewer\'s active items are listed')` (add it if missing)
    and `it('The viewer has no assigned items')` pass.

## 9. End to end and gates

- [x] 9.1 Extend `e2e/problems-and-tasks.spec.ts` with a step taken from
  the ball, then "Undo".
  - Check that the stage is back, in Polish, and that focus is on the ball.
  - Then close the task and check that focus is on the next entry or the
    heading, not on `<body>`.
  - Verify that the flow passes against `docker compose up`.
- [x] 9.2 Extend `e2e/dashboard.spec.ts`'s assigned-task flow
  ("an assigned task leads to the board's tasks list"). Choosing the item
  should land on the marked and focused entry. Then turn on "Assigned to
  me" and check that only the viewer's items remain.
  - Verify that the flow passes against `docker compose up`.
- [x] 9.3 Update `CLAUDE.md` "Current state":
  - the item address (`#problem-<id>`, `#task-<id>`) beside `#problems` and
    `#tasks`;
  - "Assigned to me" on the board;
  - undo after a step.

  Verify that it matches the shipped behaviour.
- [x] 9.4 Run `npm run lint && npm run typecheck && npm run test`, and verify
  that all pass, including `controls.test.ts` (no page-local button rules)
  and the `Translations` type check of `pl.ts`.
- [x] 9.5 Run `openspec validate owner-item-updates --strict` and verify
  that it reports the change valid.

## Workflow follow-up

- Sync and archive the change after the pull request is merged.
