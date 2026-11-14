## MODIFIED Requirements

### Requirement: The metric settings page arranges groups and metrics by dragging

The metric settings page SHALL show the board's groups in order, each with its metrics, and the ungrouped metrics last under a heading of their own. To a viewer permitted to configure the board it SHALL offer adding, renaming and deleting a group, and SHALL let a metric be dragged within its group, into another group or among the ungrouped, and a group to a new place, saving the resulting layout. A metric SHALL be dragged by a handle centred at the top of its box, drawn as two rows of dots, over which the pointer becomes a grab hand; the rest of the box SHALL NOT start a drag.

#### Scenario: A metric is dragged into a group

- **WHEN** a leader drags the ungrouped metric "Morale" by its handle onto the group "Quality" on the metric settings page
- **THEN** "Morale" is shown in "Quality", and on reopening the page and on the board it is in "Quality"

#### Scenario: A metric is dragged by its handle only

- **WHEN** a leader opens the metric settings page
- **THEN** each metric's box shows a drag handle centred at its top, the handle is draggable and the box itself is not

#### Scenario: An empty group is shown

- **WHEN** a leader adds the group "Delivery" and adds no metric to it
- **THEN** the settings page shows "Delivery" with a note that it holds no metric, as a place a metric can be dragged to

#### Scenario: A viewer who may not configure the board cannot arrange it

- **WHEN** a member who may not configure the board opens the metric settings page
- **THEN** the groups and their metrics are shown in order, nothing can be dragged, no drag handle is shown, and no control to add, rename, delete or move a group or a metric is offered

#### Scenario: A refused layout is reported and the page reloads

- **WHEN** a leader's move is refused with `metric_layout.stale` because the board changed meanwhile
- **THEN** the page says, in the active language, that the board was changed elsewhere, and shows the board's current layout

## ADDED Requirements

### Requirement: A metric's controls on the settings page are in a fixed order

The metric settings page SHALL offer a metric's controls, to a viewer permitted to configure the board, in this order: Edit (Edit placement for a global metric), Change threshold (not for a global metric), Threshold history, Retire or Bring back, Delete or Remove, then the move controls. A viewer who may not configure the board SHALL be offered Threshold history only.

#### Scenario: A board's own metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board with its own active metric "Open bugs"
- **THEN** the controls of "Open bugs" are, in order, Edit, Change threshold, Threshold history, Retire, Delete, and its move controls

#### Scenario: An included global metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board that includes the global metric "Availability"
- **THEN** the controls of "Availability" are, in order, Edit placement, Threshold history, Retire, Remove, and its move controls

#### Scenario: A viewer who may not configure sees the history only

- **WHEN** a member who may not configure the board opens the metric settings page
- **THEN** each metric offers Threshold history and no other control
