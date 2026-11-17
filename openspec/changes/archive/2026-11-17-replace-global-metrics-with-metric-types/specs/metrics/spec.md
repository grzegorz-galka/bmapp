# Spec Delta

## MODIFIED Requirements

### Requirement: Change a metric

The system SHALL allow a board's metric's name, unit, decimals, group and owner to be changed, subject to the rules for defining one. Moving a metric to another group, or out of every group, SHALL place it last there; its order otherwise changes only through the board's layout. For a metric linked to a type, only what the `metric-types` capability allows SHALL change. A metric's direction SHALL NOT change after the metric is added: a request to change it SHALL be rejected with `metric_direction.immutable`, and the metric SHALL be unchanged.

#### Scenario: A metric is renamed and regrouped

- **WHEN** a metric's name is changed and it is moved to another group of the board
- **THEN** it is returned with the new name, last in the new group, its recorded values and threshold history unchanged

#### Scenario: Changing the direction is refused

- **WHEN** a request changes a `higher_is_better` metric to `lower_is_better`
- **THEN** it is rejected with `metric_direction.immutable` against `direction`, and the metric is unchanged

### Requirement: Retire or delete a metric

The system SHALL allow a metric to be retired and brought back. A retired metric SHALL keep its values and threshold history, SHALL NOT be shown on the board, and SHALL accept no new values. A metric SHALL be deletable only while no value is recorded for it. Otherwise deletion SHALL be rejected with `metric.has_values`. Retiring or deleting a metric linked to a type SHALL leave the type and its other linked metrics unchanged.

#### Scenario: A metric is retired

- **WHEN** a metric with recorded values is retired
- **THEN** it is marked retired, and its values and threshold history are still returned

#### Scenario: A retired metric is brought back

- **WHEN** a retired metric is made active again
- **THEN** it is no longer marked retired and accepts values again

#### Scenario: A metric without values is deleted

- **WHEN** a metric for which no value was ever recorded is deleted
- **THEN** it is no longer returned, and its name is free for another metric of the board

#### Scenario: Deleting a metric with values is refused

- **WHEN** a metric with at least one recorded value is deleted
- **THEN** the request is rejected with `metric.has_values` and HTTP 409, and the metric is unchanged

#### Scenario: Deleting a linked metric leaves its type

- **WHEN** a metric linked to a type, with no values, is deleted while another board has a metric linked to the same type
- **THEN** the metric is no longer returned, and the type, its thresholds and the other board's metric are unchanged

### Requirement: Record a threshold version

The system SHALL allow a threshold version to be added to a board's metric with the date it takes effect from, a target value, its tolerances or boundaries as the requirement "A threshold version's target value" sets, and a reason. Effective dates MAY be in the past. Versions SHALL be kept, never edited or deleted, each with who recorded it and when. A metric linked to a type takes its versions from the type, as the `metric-types` capability requires, and SHALL take none through the board.

#### Scenario: A threshold version is recorded

- **WHEN** a version is added to a `higher_is_better` metric, effective from 2026-10-01, with the target value 100, tolerances 5 and 10, and the reason "Plan for Q4"
- **THEN** it is returned with those values, green from 95, amber from 90, the reason, the email of whoever added it and the time it was added

#### Scenario: Boundaries in the wrong order

- **WHEN** a version with the target value 0 is added whose amber boundary is better than its green one (higher for `higher_is_better`, lower for `lower_is_better`), or for a band whose amber range does not contain its green range
- **THEN** it is rejected with `threshold.order_invalid`, and no version is added

#### Scenario: A plain red-and-green metric

- **WHEN** a version with the target value 0 is added whose amber boundary equals its green boundary
- **THEN** it is accepted, and values under it are only ever green or red

#### Scenario: Missing reason

- **WHEN** a version is added with a blank reason
- **THEN** it is rejected with `threshold_reason.blank` against `reason`

#### Scenario: Boundaries that do not fit the direction

- **WHEN** a version with the target value 0 for a `within_band` metric is submitted without upper boundaries, or one for a `higher_is_better` metric with them
- **THEN** it is rejected with `request.invalid_field` against the offending field

#### Scenario: A back-dated version

- **WHEN** a version is added effective from a date before meetings that already have values
- **THEN** it is accepted, and those meetings' values are judged against it from then on

## REMOVED Requirements

### Requirement: Copy a metric from another board

**Reason**: Metric types replace copying as the way to measure the same thing on several boards. A copy left two unrelated definitions that drifted apart.
**Migration**: Create the metric linked to a metric type, or create it by hand. `POST /teams/:id/metrics/copies` and the `metric_copy.*` codes are removed. Copies made earlier stay as ordinary metrics of their boards.

### Requirement: Define a metric on a board

**Reason**: Restated without included global metrics, whose name clash no longer exists, and with a metric type in place of the definition.
**Migration**: Replaced by "Define a board's metric" in this delta.

### Requirement: List a board's metrics

**Reason**: Restated without global metrics: a metric carries its linked type instead of whether it is global.
**Migration**: Replaced by "List the metrics of a board" in this delta.

### Requirement: The metric settings page

**Reason**: Copying and including are removed, leaving one way to add a metric.
**Migration**: Replaced by "The metric settings page offers creating a metric" in this delta.

### Requirement: Hide a metric on the board

**Reason**: Restated without copying and including, which are removed.
**Migration**: Replaced by "Hide a board's metric" in this delta.

### Requirement: A metric's controls on the settings page are in a fixed order

**Reason**: Restated without a global metric's Edit placement and Remove, and with a linked metric's Detach from type.
**Migration**: Replaced by "A metric's controls on the settings page come in a fixed order" in this delta.

## ADDED Requirements

### Requirement: Define a board's metric

The system SHALL allow a metric to be added to a board with a name, a unit, 0–6 decimals to show, a direction (`higher_is_better`, `lower_is_better` or `within_band`), an optional group of that board and an optional owner, or with a metric type in place of the unit, decimals and direction as the `metric-types` capability sets. The metric SHALL be placed last in its group, or last among the ungrouped metrics when no group is named. The name SHALL be trimmed, at most 200 characters and unique on the board regardless of case, among the board's metrics that belong to no project or product. A project's or product's metric is named under the `projects-and-products` capability instead. The unit SHALL be at most 20 characters and MAY be empty. An owner SHALL be a team member when named.

#### Scenario: A metric is added

- **WHEN** a metric is added with the name "Revenue", the unit "mln zł", 1 decimal, the direction `higher_is_better` and the board's group "Finance"
- **THEN** it is returned with a unique identifier and those properties, in the group "Finance", with no threshold, not retired and linked to no metric type

#### Scenario: A new metric is placed last in its group

- **WHEN** a metric is added to a group that already holds two metrics, and another is added with no group to a board with one ungrouped metric
- **THEN** the first is third in its group, and the second is second among the ungrouped metrics

#### Scenario: The group is not the board's

- **WHEN** a metric is added naming a group that does not exist or belongs to another board
- **THEN** it is rejected against `group_id` with `metric_group.not_found` and HTTP 404, and no metric is added

#### Scenario: Name is blank, too long or taken

- **WHEN** a metric is added with a blank name, a name over 200 characters, or a name another metric of the same board uses in different letter case
- **THEN** it is rejected against the field `name` with `metric_name.blank`, `metric_name.too_long` or `metric_name.duplicate` respectively, and no metric is added

#### Scenario: A project's metric does not take the board's name

- **WHEN** a board has a metric "Budget consumed" of one of its projects, and a metric named "Budget consumed" is added to the board belonging to no project
- **THEN** it is added

#### Scenario: Two boards use the same metric name

- **WHEN** two different teams each add a metric named "Revenue"
- **THEN** both are added

#### Scenario: Unit or decimals out of bounds

- **WHEN** a metric is added with a unit over 20 characters, or with 7 decimals
- **THEN** it is rejected with `metric_unit.too_long` against `unit` or `metric_decimals.out_of_range` against `decimals`

#### Scenario: Owner outside the team

- **WHEN** a metric is added with an owner who is not a member of the team
- **THEN** it is rejected with `metric_owner.not_member` against `owner_employee_id`

#### Scenario: Unknown direction

- **WHEN** a metric is added with a direction that is not one of the three
- **THEN** it is rejected with `request.invalid_field` against `direction`

#### Scenario: Neither a direction nor a type

- **WHEN** a metric is added with neither a direction nor a metric type
- **THEN** it is rejected with `request.invalid_field` against `direction`, and no metric is added

### Requirement: List the metrics of a board

The system SHALL return a board's metrics in the board's order: the metrics of each group in the groups' order, each group's in their order within it, then the ungrouped metrics in their order. Each metric SHALL carry its properties, its group (identifier, name and position) or none, its position within its group or among the ungrouped, the metric type it is linked to (identifier and name) or none, whether it is retired, whether it is hidden on the board, and its threshold in force today, or none. A linked metric's threshold in force SHALL be its type's. Retired and hidden metrics SHALL be included and marked as such.

#### Scenario: Metrics are returned in display order

- **WHEN** a board has the groups "Quality" then "Finance", with "Bugs" and "Defects" in "Quality" in that order, "Revenue" in "Finance", and "Morale" in no group, and its metrics are requested
- **THEN** they are returned as "Bugs", "Defects", "Revenue", "Morale", each with its group or none and its threshold in force today or none

#### Scenario: A retired metric is listed as retired

- **WHEN** a board has an active and a retired metric and its metrics are requested
- **THEN** both are returned, and only the retired one is marked retired

#### Scenario: A hidden metric is listed as hidden

- **WHEN** a board has a shown and a hidden metric and its metrics are requested
- **THEN** both are returned in the board's order, and only the hidden one is marked hidden

#### Scenario: Linked and unlinked metrics are listed together

- **WHEN** a board's group holds a metric linked to the type "Availability" first and an unlinked metric second, and the board is requested
- **THEN** the linked metric is returned first naming its type, with the type's threshold in force today, and the unlinked metric second, naming no type

### Requirement: The metric settings page offers creating a metric

The system SHALL present a board's metrics on its metric settings page with "Create new metric" at the top, opening its form in a dialog over the page. No form for a new metric SHALL be shown on the page itself. The page SHALL carry no links to the board or the meetings beyond its back link, which returns to the screen the page was opened from, or to the board when that is not known.

#### Scenario: The way to add a metric is offered at the top

- **WHEN** a leader opens their team's metric settings
- **THEN** "Create new metric" is offered above the metrics, neither "Copy from another board" nor "Include global metric" is offered, no field for a new metric is shown, and no Board or Meetings button is shown

#### Scenario: A metric is created from the dialog

- **WHEN** the leader chooses "Create new metric", fills in the name, unit, decimals and direction and saves
- **THEN** the dialog closes and the new metric is listed on the page

#### Scenario: Cancelling leaves the board unchanged

- **WHEN** the leader opens "Create new metric", types a name and cancels
- **THEN** the dialog closes and no metric is added

#### Scenario: A rejection keeps the dialog open

- **WHEN** creating a metric is rejected because its name is already on the board
- **THEN** the dialog stays open showing the reason next to the name, with what was typed kept

#### Scenario: Opened from Team metrics, the page leads back there

- **WHEN** a leader opens their team's metric settings from Team metrics and follows the back link
- **THEN** the link reads "Back to Team metrics" and returns them to Team metrics

### Requirement: Hide a board's metric

The system SHALL allow whoever configures a board to mark any of its metrics hidden on the board, and to show it again. A metric MAY be hidden as it is created, and SHALL otherwise be added shown unless another capability says so. A hidden metric SHALL stay active: it SHALL take values, count in the meeting's completeness and readiness, and keep its trend. Hiding SHALL apply to that board only.

#### Scenario: A metric is hidden

- **WHEN** a leader marks the metric "Zatrudnienie" hidden on their board
- **THEN** it is returned marked hidden, not retired, and a value can still be recorded for it at an editable meeting

#### Scenario: A hidden metric is shown again

- **WHEN** a leader marks a hidden metric shown
- **THEN** it is returned not marked hidden

#### Scenario: A new metric is shown by default

- **WHEN** a metric is added to a board without asking to hide it
- **THEN** it is returned not marked hidden

#### Scenario: A metric is created hidden

- **WHEN** a leader creates the metric "Zatrudnienie" asking to hide it on the board
- **THEN** it is returned marked hidden, and the board shows no tile for it

#### Scenario: Hiding a linked metric is the board's alone

- **WHEN** a leader hides a metric linked to a type, and another board has a metric linked to the same type
- **THEN** it is returned hidden on that board, and the other board's metric is shown

#### Scenario: Only whoever configures the board hides a metric

- **WHEN** a member who may not configure the board marks one of its metrics hidden
- **THEN** it is refused as any other change to the board's metrics is, and the metric is unchanged

### Requirement: A metric's controls on the settings page come in a fixed order

The metric settings page SHALL offer a metric's controls, to a viewer permitted to configure the board, in this order: Edit, Change threshold (not for a metric linked to a type), Threshold history, Detach from type (only for a metric linked to a type), Retire or Bring back, Delete, then the move controls. A viewer who may not configure the board SHALL be offered Threshold history only.

#### Scenario: A board's own metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board with its own active metric "Open bugs"
- **THEN** the controls of "Open bugs" are, in order, Edit, Change threshold, Threshold history, Retire, Delete, and its move controls

#### Scenario: A linked metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board with an active metric "Availability" linked to a metric type
- **THEN** the controls of "Availability" are, in order, Edit, Threshold history, Detach from type, Retire, Delete, and its move controls

#### Scenario: A viewer who may not configure sees the history only

- **WHEN** a member who may not configure the board opens the metric settings page
- **THEN** each metric offers Threshold history and no other control
