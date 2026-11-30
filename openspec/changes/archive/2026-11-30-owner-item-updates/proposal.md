# Proposal

## Why

During the week, the owner of a problem or task moves its PDCA stage on.
A usability review of the frontend found that the application makes this
harder than it needs to be, from finding the item to confirming the step.

- **Finding one's own item.** The dashboard's "Assigned to me" list links
  only to the board's whole problems or tasks list (`#problems`, `#tasks`).
  The list scrolls into view, but the item is not marked, and the board has
  no way to show only the viewer's items. The owner has to find their row
  among everyone's.
- **Stepping.** The PDCA ball steps forward on one click.
  - Nothing shows that the step is saving, and the button stays operable
    while it saves.
  - Nothing is announced to a screen reader.
  - A mis-click cannot be taken back from the list. The only way back is the
    edit dialog's stage select.
- **Closing.** After the last step is confirmed, the item leaves the list
  and its ball unmounts. Focus falls to the page's `<body>`, so a keyboard
  user loses their place.
- **Raising a task from a problem.** "Raise a task from this problem" in the
  problem's dialog replaces the dialog. Any unsaved edits to the problem are
  dropped without a warning.

## What Changes

- **Undo after a step.** The ball keeps stepping forward on one activation.
  Right after a step taken from the ball, the row offers "Undo", which moves
  the item back to the stage it came from. "Undo" stays for 10 seconds, and
  longer while it is hovered or focused. It goes when the viewer steps,
  undoes or opens a dialog anywhere in the lists. Moving back further is
  still done in the edit dialog's stage select. Closing cannot be undone:
  archiving is final, and the confirmation before it remains the guard.
- **A step is visibly pending and announced.**
  - While a step saves, its ball does not accept another activation, keeps
    focus, and is marked busy.
  - When the step lands, a polite live region names the item and its new
    stage.
  - An undo and a close are announced the same way.
- **Focus after closing.** When an item is closed, from its ball or from its
  dialog, focus moves to the stage control of the entry that took its place
  in the list. If there is none, it moves to the entry before it. If the list
  is then empty, it moves to the list's heading.
- **"Assigned to me" on the board.** A toggle above the problems and tasks
  lists shows only the items the viewer is responsible for, in both lists at
  once.
  - When nothing is assigned to the viewer, each list says so in words.
  - The toggle is off whenever the board is opened. It is neither in the
    address nor remembered, because the board is mostly shown to the whole
    team at the meeting.
- **An address names one item.** `/teams/:id#problem-<id>` and
  `#task-<id>` open the board with that entry brought into view, marked as
  the one asked for, and focused.
  - The dashboard's assigned items link there instead of to the whole list.
  - An address naming an item that is no longer active brings its list into
    view and says the item is not among the active ones.
  - `#problems` and `#tasks` keep working as they do today.
- **Raising a task keeps the problem's edits safe.** While the problem's
  dialog holds unsaved changes, "Raise a task from this problem" is
  unavailable. A visible hint says to save or cancel the changes first.
- **The dashboard's ball stays read-only.** The assigned item links to its
  marked row on the board, where stepping, undo and confirmation already
  live.

### Out of scope

- Confirming other destructive actions, guided team set-up and general
  accessibility and feedback fixes. They are separate changes from the same
  review.
- Reopening an archived item, or undoing a close.
- Notifications to owners about their items.
- Any backend or API change. An undo is an ordinary stage change through the
  existing `PATCH`, and the spec already allows moving a stage back.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `problems-and-tasks`:
  - The list's stage control gains a pending state, an announcement and
    an undo.
  - Focus is placed after a close.
  - The board gains the "Assigned to me" filter.
  - A board address may name a single item. This extends the existing
    requirement "The board's lists can be reached from an address",
    including its recording-view case, rather than adding a second one.
  - Raising a task from a problem's dialog is held back while the problem
    has unsaved edits.
- `dashboard`: an assigned item leads to its own entry on the board, marked,
  instead of to the whole list. Its stage stays read-only there.

## Impact

- **Frontend:**
  - `features/board/items/PdcaBall.tsx`: the pending (busy) state.
  - `features/board/items/ItemEntry.tsx`:
    - the Undo control;
    - the entry's element id;
    - the marked state.
  - `features/board/items/ItemLists.tsx`:
    - undo state and its timer;
    - the live region;
    - focus after a close;
    - the filter toggle;
    - handling an item fragment.
  - `features/board/items/ItemDialog.tsx`: the dirty check on "Raise a task
    from this problem", and focus after closing from the dialog, through
    `ItemLists`.
  - `features/board/items/items.module.css`: the marked-row and undo styles.
    The buttons themselves come from `styles/controls.module.css`.
  - `features/board/BoardPage.tsx`: passes the signed-in email to the lists
    for the filter.
  - `features/dashboard/ItemsTile.tsx`: the assigned item's link target.
  - `i18n/en.ts`, `i18n/pl.ts`: the new strings.
- **Backend / API:** none. No new error codes.
- **Tests:**
  - Vitest in `ItemLists.test.tsx`, `ItemEntry.test.tsx`,
    `ItemDialog.test.tsx` and `ItemsTile.test.tsx`.
  - Playwright: `e2e/problems-and-tasks.spec.ts` gains step → undo.
    `e2e/dashboard.spec.ts`'s assigned-item flow lands on the marked row and
    uses the filter.
- **Dependencies:** none.
