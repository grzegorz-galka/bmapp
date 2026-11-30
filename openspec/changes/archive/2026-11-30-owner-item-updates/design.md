# Design

## Context

See `proposal.md` for why. What already exists and shapes the approach:

- **Stepping.** `ItemLists.moveOn` calls `changeProblem`/`changeTask`
  (`useItems.ts`) with `{stage: next}`. The step to `act` goes through
  `ConfirmCloseDialog` instead. The mutation's `onSuccess` awaits the
  invalidation of both item lists and the dashboard, so a callback passed
  to `mutate` runs after the lists have refetched.
- **The backend.** It accepts any stage change on an active item, forwards
  or back (`app/services/item_lifecycle.py`, spec "Progress is a PDCA
  stage"). Setting a stage is idempotent, so an undo is a plain `PATCH`
  with `{stage: previous}`. Nothing in the backend or the API changes.
- **The order of entries.** Active items are ordered by due date and then by
  when they were raised, never by stage. A step therefore leaves the entry
  where it is, and the ball keeps its DOM node and focus.
- **Focus.** `Modal` returns focus to the element focused before it opened.
  After a close, that element is the ball or summary of an entry that has
  just unmounted, so focus lands on `<body>`.
- **Addresses.** `ItemLists` already reads the hash. For `#problems` or
  `#tasks` it scrolls the named section into view once, after both lists
  have loaded. The dashboard's assigned items link to those fragments.
  `BoardPage` drops `mode=record` from the address when the hash is
  exactly `#problems` or `#tasks`, because the recording view hides the
  lists; no other fragment does that today.
- **Identity.** `BoardPage` has the signed-in email from `useAuth()`. An
  item carries `responsible.email`, lower-cased like every employee email.
- **Raising a task from a problem.** `onRaiseTask` replaces the dialog's
  target and remounts `ItemDialog`, so the problem's form state is dropped.

## Goals / Non-Goals

**Goals:**

- Every behaviour in the delta specs is built in the frontend, against the
  existing API.
- One owner of the item lists' transient state, `ItemLists`, for undo, the
  announcement, focus after a close and the filter.

**Non-Goals:**

- A general toast or notification system. Coordinate with
  `a11y-and-feedback` (decision 8).
- A generic "discard unsaved changes?" prompt for every dialog. It belongs
  to `confirm-destructive-actions`, if anywhere.
- Undo for anything other than a step taken from the ball.

## Decisions

### 1. Undo: one at a time, 10 seconds, paused while hovered or focused

`ItemLists` holds `undo: {kind, id, previous, summary} | null`. It is set in
the step's `onSuccess` and rendered by the matching `ItemEntry` as a
`controls.button` "Undo" right after the ball. Its accessible name is
"Undo: move {summary} back to {stage}".

- **Duration.** 10 seconds. The timer pauses while the pointer is over the
  control or it has focus, and restarts with the full 10 seconds when both
  leave. WCAG 2.2.1 (Timing Adjustable) asks that a time limit can be
  extended. Holding the limit while the user is engaged with the control
  meets the spirit of that without a separate "extend" control. The undo
  is also never the only way back: the dialog's stage select remains.
- **What ends it.**
  - It was undone.
  - Another step from any ball.
  - Opening any item dialog, the add dialogs included.
  - The confirm-close dialog.
  - Leaving the board.
  - A refetch that no longer lists the item, for example because another
    member closed it.

  Only one undo exists at a time. Two pending undo buttons on a long list
  would leave the reader unsure which one "Undo" means.
- **No undo of a close.** Archiving is final, and an archived item is
  read-only and cannot be reopened (CLAUDE.md, spec "A closed item is
  archived"). The confirmation before the close is the guard.
- **No undo after a dialog save.** The dialog is a deliberate edit with a
  Save button. Mis-clicks are a hazard only of the one-activation ball.
- **Focus.** Choosing Undo unmounts it, so focus is moved explicitly to the
  same entry's ball.

Alternatives considered:

- **A permanent "step back" control on every row.** It doubles the row's
  controls and makes a wrong-direction click just as easy. Rejected by the
  user's decision.
- **5 seconds.** It is common for snackbars, but short for someone who
  reads the announcement first. 10 seconds plus the pause costs nothing.
- **No time limit, until the next action.** A stale "Undo" would sit on a
  board that is screen-shared at the meeting. Rejected. The pause on
  hover and focus gives the same safety to anyone actually reaching for it.

### 2. Undo is a stage change, not a revert

Undo sends `{stage: previous}` through the same mutation. If another member
moved the item meanwhile, the undo still sets `previous`. The backend has
no version check on items, and adding one is out of scope. Within a
10-second window that is acceptable, and it matches what the dialog's stage
select would do. Undo is also not offered once a refetch shows that the
item's stage is no longer the one the step set. That case covers another
member's change landing first.

### 3. Pending state keeps focus: `aria-disabled`, not `disabled`

`PdcaBall` gains `busy?: boolean`. While it is busy:

- The button gets `aria-disabled="true"` and `aria-busy="true"`.
- The click handler returns early.
- A visual dimming comes from `items.module.css`.

A `disabled` button drops focus in Chromium and Firefox, which would cause
exactly the focus loss this change removes elsewhere. Busy is per entry:
`ItemLists` keeps the id being stepped, because the shared per-kind mutation
cannot tell which row is saving once a second row is stepped.

### 4. One polite live region in the lists

`ItemLists` renders one visually hidden `<p aria-live="polite">`. After a
step, an undo or a close succeeds, it sets the message:

- `items.announceStep`: "“{summary}” moved to {stage}".
- `items.announceUndo`: "“{summary}” moved back to {stage}".
- `items.announceClosed`: "“{summary}” closed and archived".

The live region is rendered empty from mount, so the first message is read.
Messages are cleared before being set, so the same text twice is read
twice. The summary is quoted as typed, like the dashboard shows it. The
region is not `role="alert"`, because a step is not urgent.

### 5. Focus after a close is computed before the list changes

When a close is confirmed, `ItemLists` records the closing entry's index in
its list. That covers `ConfirmCloseDialog` and an `ItemDialog` save whose
stage is `act`. The `onSuccess` callback runs after the refetch (see
Context) and focuses one of these:

- the ball at the same index;
- else the ball at index − 1;
- else the list heading, which gets `tabIndex={-1}`.

`Modal`'s cleanup then restores focus to an element that is gone. To stop
that cleanup from winning, the focus is set in a `requestAnimationFrame`
after the modal unmounts. A Vitest test asserts the final
`document.activeElement`. The entries' balls are found by
`data-item-id`, not by refs held across a refetch.

A viewer who may not change items has no balls and cannot close anything,
so this never applies to them.

Alternatives considered:

- **Focus the list heading always.** It is predictable, but on a long list
  the owner, who is working down their items, would have to tab back in
  every time.
- **Leave it to `Modal`.** That is what fails today.

### 6. "Assigned to me": a toggle in `ItemLists`, in React state only

- **The control.** A `controls.button` with `aria-pressed`, placed once at
  the top of the aside, above both lists. The solid accent of the on state
  comes from the controls stylesheet, which already reserves it for
  `aria-pressed`. One toggle for both lists, because the owner's question
  is "what is mine", not "which of my problems".
- **The comparison.** `item.responsible?.email === signedInEmail`, both
  lower-cased. `BoardPage` passes `signedInEmail` down.
- **Who sees it.** Every signed-in viewer is offered it. A viewer from
  outside the team simply gets "none assigned to you", which is true.
  Hiding the control would need a rule ("is a member") that adds nothing.
- **Counts.** Each list's count still states all its active items. An
  extra line, "{{count}} assigned to you", appears while the toggle is on,
  with Polish `_one/_few/_many/_other`. Filtering must not make a team's
  workload look smaller.
- **Empty filtered list.** `items.noProblemsMine` / `items.noTasksMine`
  say it in words.
- **Not in the address, not remembered.** The board is mostly read by the
  whole team at the meeting, often on a shared screen. A remembered or
  linked filter would silently hide other people's items there. A query
  parameter would also travel in copied links and in back links' recorded
  origin, the reason hide-names stayed out of the address. Turning it on
  again is one click.
- **Hide names.** With names hidden the filter still works and names no
  one. It reveals only which items are the viewer's, on the viewer's own
  choice.

Alternatives considered:

- **`?mine=1`.** The dashboard could then link straight into a filtered
  board. But the address would carry a view of the lists a recipient did
  not choose. Rejected for the reason above.
- **`localStorage` per viewer.** It is permitted as a convenience, but it
  would be the wrong default at the meeting, which is the board's main
  use. Rejected.
- **Per-list toggles.** Twice the controls for the same question.

### 7. An item's address is `#problem-<id>` / `#task-<id>`

This extends the existing fragment handling instead of adding a query
parameter. The fragment already means "bring this into view", the
dashboard's tile already builds fragments, and react-router keeps the hash
out of the board's own `?meeting`/`?view` handling. A query parameter
would be kept by `setSearch` across view switches and so mark an item
long after it was asked for.

- The rule stays one requirement, "The board's lists can be reached from an
  address", extended from a list to a list or an item, rather than a second
  requirement beside it.
- Each `ItemEntry` gets `id="{kind}-{item.id}"`.
- **The recording view.** `BoardPage`'s check widens from the two list
  fragments to one pattern, `^#(problems|tasks|problem-.+|task-.+)$`. An
  item fragment then drops `mode=record` as a list fragment does, and the
  tiles are shown with the entry in view. Without it, the address would open
  the recording view, which has no lists, and the named entry would not be
  on the page.
- When the hash matches `^(problem|task)-(.+)$` and both lists have
  loaded, `ItemLists` scrolls that entry into view (`block: 'center'`)
  and focuses it, once per fragment, as the list scroll is done today.
- **Focus target.** The entry's summary button when the viewer may change
  items, else the `<li>` with `tabIndex={-1}`.
- **The mark.** The entry gets `aria-current="true"`, a visible outline
  token, and a visually hidden prefix, "Asked for:" /
  "Wskazany element:", so the mark is not colour alone.
- **How long the mark lasts.** While the hash names the item. It has no
  timer, so it is not a timed change.
- **An item that is not active.** It has been closed, or the id is
  unknown. The list of that kind is scrolled into view, and a status line
  in that list reads `items.notActive`: "This problem is no longer among
  the active ones" / task, with a link to the Archived view.
- **The filter.** The filter starts off, so a named item is always
  visible on arrival. If the viewer turns the filter on and the marked item
  is not theirs, the item is simply hidden. The mark is not forced.

The dashboard's `AssignedItems` builds
`/teams/:id#${item.kind}-${item.id}`. The team links (`#problems`,
`#tasks`, Archived) are unchanged.

### 8. Raise a task: held back while the problem is dirty

`ItemDialog` already has `changedFields(bodyOf(kind, formFor(target)),
bodyOf(kind, form))`. When that is non-empty, "Raise a task from this
problem" behaves like this:

- It gets `aria-disabled="true"` and is not `disabled`, so it stays
  focusable and discoverable.
- It ignores activation.
- `aria-describedby` points at a visible hint, `items.raiseTaskUnsaved`:
  "Save or cancel your changes to raise a task from this problem."

Alternatives considered:

- **"Save and raise a task".** One control with two outcomes. A failed
  save, or a stage of `act` that needs confirmation first, makes its
  result hard to predict. Rejected.
- **Ask in a second dialog.** It nests a question in a modal over a modal
  for a rare case. It also overlaps `confirm-destructive-actions`, which
  owns the "discard changes?" pattern. Rejected.

### 9. The dashboard's ball stays read-only

The tile keeps the non-interactive `PdcaBall`. Reasons:

- The dashboard is a read-only summary. Its only write is opening a
  proposed meeting, and that is navigation in disguise.
- Stepping needs everything this change builds on the board: the busy
  state, undo, the confirmation before a close, failure messages and focus
  after a close. Duplicating all of it in a tile is costly.
- A stepped item's row on the dashboard can reorder or vanish, the worst
  case for focus.
- The owner often needs the item's context (reason, linked problem, other
  open items) before stepping. One click on the summary now lands on the
  marked, focused row.

### 10. Coordination with the parallel changes

These changes touch overlapping files:

- `ItemLists.tsx`, `ItemDialog.tsx` and `PdcaBall.tsx` with
  `a11y-and-feedback`, which may add a shared live region or toast, and
  `confirm-destructive-actions`, which may change `ConfirmCloseDialog` or
  add a dirty-dialog prompt.
- The `items.*` keys in `en.ts` and `pl.ts`, shared by all of them.

If `a11y-and-feedback` lands a shared announcer first, decision 4 uses it
instead of its own region. The spec's behaviour, a polite announcement,
does not change.

## Risks / Trade-offs

- **[Risk] Focus is restored by `Modal`'s cleanup after it is set.** →
  Mitigation: focus is set in a frame after unmount (decision 5), and a
  Vitest test checks `document.activeElement`.
- **[Risk] Undo overwrites a concurrent change.** → Mitigation: the short
  window, and dropping the undo when a refetch shows another stage
  (decision 2).
- **[Trade-off] The filter is forgotten on every visit.** An owner who
  always wants it presses it each time. This is accepted to keep the
  meeting's shared view whole.
- **[Risk] Fake timers and TanStack Query in tests.** → Mitigation: the
  undo timer is a plain `setTimeout` in `ItemLists`. Tests drive it with
  Vitest's fake timers, as `MeetingsTile.test.tsx` already does
  (`shouldAdvanceTime: true`) alongside queries.

## Migration Plan

Nothing to migrate. The change is frontend only. Old `#problems` and
`#tasks` links keep working. Rollback is reverting the pull request.

## Open Questions

- The exact Polish wording of "Undo" ("Cofnij") and of the "asked for"
  prefix is checked against the `add-i18n-en-pl` glossary at
  implementation time.
