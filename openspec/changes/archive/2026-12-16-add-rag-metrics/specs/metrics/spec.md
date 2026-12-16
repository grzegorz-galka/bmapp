# Spec Delta

## MODIFIED Requirements

### Requirement: Define a board's metric

The system SHALL allow a metric to be added to a board with a name, a unit, 0–6 decimals to show, a direction (`higher_is_better`, `lower_is_better` or `within_band`), an optional group of that board and an optional owner, or with a metric type in place of the unit, decimals and direction as the `metric-types` capability sets. A metric SHALL have the value domain `number` unless its type's is `rag`, as the `rag-metrics` capability sets. The metric SHALL be placed last in its group, or last among the ungrouped metrics when no group is named. The name SHALL be trimmed, at most 200 characters and unique on the board regardless of case, among the board's metrics that belong to no project or product. A project's or product's metric is named under the `projects-and-products` capability instead. The unit SHALL be at most 20 characters and MAY be empty. An owner SHALL be a team member when named.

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

#### Scenario: A metric holds a number by default

- **WHEN** a metric is added with a unit and a direction and no metric type
- **THEN** it is returned with the value domain `number`

### Requirement: The status of a value

The system SHALL compute a value's status when it is read. For a RAG metric the status is its RAG value, or `no_data` without one. For any other metric, the status is `no_data` if no number is recorded and no colour is set by hand. Otherwise it is the colour set by hand, if any; `no_threshold` if none is in force; and otherwise the zone the number falls in, against the boundaries the version in force amounts to. Boundaries count as the better zone.

#### Scenario: Higher is better

- **WHEN** a `higher_is_better` metric has green from 95 and amber from 85, and the values 96, 95, 90, 85 and 84 are judged
- **THEN** they are green, green, amber, amber and red

#### Scenario: Lower is better

- **WHEN** a `lower_is_better` metric has green up to 5 and amber up to 10, and the values 0, 5, 7, 10 and 11 are judged
- **THEN** they are green, green, amber, amber and red

#### Scenario: Within a band

- **WHEN** a `within_band` metric has green from 71 to 72 and amber from 70.5 to 72.5, and the values 71.5, 71, 72, 70.8, 72.5, 70.4 and 72.6 are judged
- **THEN** they are green, green, green, amber, amber, red and red

#### Scenario: Higher is better against a target value

- **WHEN** a `higher_is_better` metric has the target value 100 and tolerances 5 and 10, and the values 101, 95, 92, 90 and 89.9 are judged
- **THEN** they are green, green, amber, amber and red

#### Scenario: Lower is better against a target value

- **WHEN** a `lower_is_better` metric has the target value 20 and tolerances 10 and 25, and the values 18, 22, 23, 25 and 25.1 are judged
- **THEN** they are green, green, amber, amber and red

#### Scenario: Within a band around a target value

- **WHEN** a `within_band` metric has the target value 72.3 and tolerances 5 and 10, and the values 72.3, 68.685, 75.915, 68, 65.07, 79.53, 65 and 80 are judged
- **THEN** they are green, green, green, amber, amber, amber, red and red

#### Scenario: A negative target value

- **WHEN** a `higher_is_better` metric has the target value −20 and tolerances 50 and 100, and the values −25, −30, −35 and −41 are judged
- **THEN** they are green, green, amber and red

#### Scenario: No number recorded

- **WHEN** a meeting has no number and no colour set by hand for a metric
- **THEN** its status is `no_data`

#### Scenario: No threshold in force

- **WHEN** a number is recorded at a meeting before the metric's earliest threshold
- **THEN** its status is `no_threshold`, not red

#### Scenario: A colour set by hand wins

- **WHEN** a value that the threshold would make green has the colour red set by hand
- **THEN** its status is red, and it is marked as set by hand

#### Scenario: A back-dated threshold changes a past status

- **WHEN** a value was amber, and a version is then added effective from before its meeting under which it is green
- **THEN** the value's status is green

#### Scenario: A RAG value is its status

- **WHEN** RAG metrics have the values `green`, `amber`, `red` and none at a meeting
- **THEN** their statuses are green, amber, red and `no_data`

### Requirement: A metric's controls on the settings page come in a fixed order

The metric settings page SHALL offer a metric's controls, to a viewer permitted to configure the board, in this order: Edit, Change threshold (not for a metric linked to a type or a RAG metric), Threshold history (not for a RAG metric), Detach from type (only for a metric linked to a type, and not for a RAG metric), Retire or Bring back, Delete, then the move controls. A viewer who may not configure the board SHALL be offered Threshold history only, and no control for a RAG metric.

#### Scenario: A board's own metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board with its own active metric "Open bugs"
- **THEN** the controls of "Open bugs" are, in order, Edit, Change threshold, Threshold history, Retire, Delete, and its move controls

#### Scenario: A linked metric offers its controls in order

- **WHEN** a leader opens the metric settings page of a board with an active metric "Availability" linked to a metric type
- **THEN** the controls of "Availability" are, in order, Edit, Threshold history, Detach from type, Retire, Delete, and its move controls

#### Scenario: A viewer who may not configure sees the history only

- **WHEN** a member who may not configure the board opens the metric settings page of a board without RAG metrics
- **THEN** each metric offers Threshold history and no other control

#### Scenario: A RAG metric offers neither threshold controls nor detaching

- **WHEN** a leader opens the metric settings page of a board with an active RAG metric
- **THEN** its controls are, in order, Edit, Retire, Delete, and its move controls
