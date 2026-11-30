# Spec Delta

## ADDED Requirements

### Requirement: A step from the list shows that it is saving

The board SHALL mark an entry's stage control as busy from the moment it is activated until the stage change succeeds or fails. While busy, the control SHALL keep focus and SHALL ignore further activations, so one activation moves the stage on by exactly one.

#### Scenario: A second activation while saving is ignored

- **WHEN** a member activates the stage control of a task at `plan` twice before the first change has been saved
- **THEN** the control is marked busy and keeps focus, one change to `do` is sent, and the task ends at `do`

#### Scenario: A failed step releases the control

- **WHEN** a member steps a task whose change is rejected
- **THEN** the control is no longer busy, the task shows its earlier stage, and the rejection is shown in the active language

### Requirement: A stage change on the list is announced

The board SHALL announce, through a polite live region and in the active language, each stage change made from its lists: a step names the item's summary and its new stage, an undo names the stage it went back to, and a close says that the item was closed and archived.

#### Scenario: A step is announced

- **WHEN** a member steps the task "Update the agenda" from `do` to `check` from the list
- **THEN** a polite live region reads that "Update the agenda" moved to Check, in the active language

#### Scenario: A close is announced

- **WHEN** a member confirms closing the problem "Builds are flaky" from the list
- **THEN** a polite live region reads that "Builds are flaky" was closed and archived

### Requirement: A step from the list can be undone

After a step from an entry's stage control succeeds, the entry SHALL offer "Undo", which moves the item back to the stage it came from. It SHALL stay for 10 seconds, and beyond them for as long as it is hovered or focused. It SHALL go when undone, or when the viewer steps an item or opens a dialog. A close, a stage set in the dialog and an undo SHALL NOT offer it.

#### Scenario: A mis-click is undone

- **WHEN** a member steps a task from `plan` to `do` from the list and chooses "Undo"
- **THEN** the task is at `plan` and still active, "Undo" is no longer offered, the move back is announced, and focus is on the task's stage control

#### Scenario: Undo lapses after its time

- **WHEN** a member steps a task from the list and neither hovers nor focuses "Undo" for 10 seconds
- **THEN** "Undo" is no longer offered and the task stays at its new stage

#### Scenario: Undo waits while it is focused

- **WHEN** a member steps a task from the list and moves focus to "Undo" before 10 seconds have passed
- **THEN** "Undo" is still offered after 10 seconds, for as long as it keeps focus

#### Scenario: The next step replaces the undo

- **WHEN** a member steps one task from the list and then steps another
- **THEN** only the second task offers "Undo"

#### Scenario: A close cannot be undone

- **WHEN** a member confirms closing a task from the list
- **THEN** no "Undo" is offered, and the task is archived

#### Scenario: A stage set in the dialog offers no undo

- **WHEN** a member changes a problem's stage from `check` to `plan` in its dialog and saves
- **THEN** the problem's entry offers no "Undo"

### Requirement: Focus has a place after an item closes

When an item is closed from the board, from its stage control or its dialog, and leaves its list, the board SHALL move focus to the stage control of the entry now in its place. If there is none, focus SHALL move to the entry before it. If the list is now empty, focus SHALL move to the list's heading. Focus SHALL never fall back to the page as a whole.

#### Scenario: Focus moves to the next entry

- **WHEN** a member closes the first of three active tasks from its stage control
- **THEN** focus is on the stage control of the task that is now first

#### Scenario: Focus moves to the entry before

- **WHEN** a member closes the last of three active tasks from its dialog
- **THEN** focus is on the stage control of the task that is now last

#### Scenario: Focus moves to the heading of an emptied list

- **WHEN** a member closes the only active problem
- **THEN** focus is on the problems list's heading, and the list says there are no problems

### Requirement: The board shows only the viewer's items on request

The board SHALL offer an "Assigned to me" toggle over its problems and tasks lists, off whenever the board is opened. On, both lists SHALL show only the active items the viewer is responsible for, in the same order, and a list with none SHALL say so. The toggle SHALL be in neither the address nor remembered storage, and SHALL leave the counts, the new marks and the closed count unchanged.

#### Scenario: Only the viewer's items are shown

- **WHEN** a member responsible for one of three active tasks and none of two active problems turns "Assigned to me" on
- **THEN** the tasks list shows only that task, the problems list says no problems are assigned to the viewer, and each list still counts all its active items

#### Scenario: The toggle starts off

- **WHEN** a member turns "Assigned to me" on, leaves the board and opens it again, or reloads it
- **THEN** the toggle is off and every active item is listed

#### Scenario: The toggle states its state

- **WHEN** "Assigned to me" is on
- **THEN** the toggle is announced as pressed, and the lists are not told apart by colour alone

### Requirement: Raising a task does not discard a problem's edits

While a problem's dialog holds changes that are not saved, "Raise a task from this problem" SHALL NOT replace the dialog. A visible hint, tied to the control, SHALL say in the active language to save or cancel the changes first. With no unsaved changes, the control SHALL raise a task linked to the problem as before.

#### Scenario: Unsaved edits hold the control back

- **WHEN** a member changes a problem's reason in its dialog and then activates "Raise a task from this problem"
- **THEN** the problem's dialog stays open with the changed reason, and the hint says to save or cancel the changes first

#### Scenario: Without unsaved edits a task is raised

- **WHEN** a member opens a problem's dialog and changes nothing
- **THEN** "Raise a task from this problem" opens a new task linked to that problem, and no hint is shown

## MODIFIED Requirements

### Requirement: The board's lists can be reached from an address

The system SHALL let an address of a team's board name its problems list, its tasks list, or one of its problems or tasks, and SHALL bring what it names into view when the board is displayed. A named item's entry SHALL also be marked in words as the item asked for and focused. An address naming an item that is not among the team's active items SHALL bring that kind's list into view and say, in the active language, that the item is not among the active ones. An address that names a list or an item and also asks for the recording view SHALL display the tiles with what it names in view.

#### Scenario: The tasks list is brought into view

- **WHEN** a visitor opens the address of a team's board naming its tasks list
- **THEN** the board is displayed with its tasks list in view

#### Scenario: The problems list is brought into view

- **WHEN** a visitor opens the address of a team's board naming its problems list
- **THEN** the board is displayed with its problems list in view

#### Scenario: A list named while the recording view is asked for

- **WHEN** a visitor opens the address of a team's board asking for the recording view and naming its tasks list
- **THEN** the board is displayed with the tiles and its tasks list in view, and the address no longer asks for the recording view

#### Scenario: The lists' own addresses still work

- **WHEN** a visitor opens the address of a team's board naming its tasks list
- **THEN** the board is displayed with its tasks list in view, and no entry is marked

#### Scenario: A task is brought into view and marked

- **WHEN** a visitor opens the address of a team's board naming one of its active tasks
- **THEN** the board is displayed with that task's entry in view, marked as the item asked for, and focused

#### Scenario: A closed item is named

- **WHEN** a visitor opens the address of a team's board naming a problem that has since been closed
- **THEN** the board is displayed with its problems list in view and a note that the problem is not among the active ones

#### Scenario: An item named while the recording view is asked for

- **WHEN** a visitor opens the address of a team's board asking for the recording view and naming one of its active tasks
- **THEN** the board is displayed with the tiles and that task's entry in view, marked and focused, and the address no longer asks for the recording view
