# Spec Delta

## MODIFIED Requirements

### Requirement: Retire or delete a metric type

The system SHALL allow a metric type to be retired and brought back. A retired type SHALL NOT be chosen for a new metric, refused with `metric_type.retired` and HTTP 409, and SHALL leave the metrics already linked to it unchanged. A type SHALL be deletable, with its threshold versions, only while no metric is linked to it and no aggregate names it; otherwise deletion SHALL be refused with `metric_type.in_use` and HTTP 409.

#### Scenario: Retiring a type leaves linked metrics alone

- **WHEN** a metric type linked to a board's metric is retired
- **THEN** the type is marked retired, and the board's metric is still shown, linked, judged by the type's thresholds and accepts values

#### Scenario: A retired type cannot be chosen

- **WHEN** a board's metric is created linked to a retired metric type
- **THEN** it is rejected against `metric_type_id` with `metric_type.retired` and HTTP 409, and no metric is added

#### Scenario: An unlinked type is deleted

- **WHEN** a metric type to which no metric is linked is deleted
- **THEN** it is no longer in the catalogue

#### Scenario: Deleting a linked type is refused

- **WHEN** a metric type linked to a metric is deleted, even when that metric is retired on its board
- **THEN** it is rejected with `metric_type.in_use` and HTTP 409, and the type is unchanged

#### Scenario: Deleting a type an aggregate names is refused

- **WHEN** a metric type to which no metric is linked, but over which a board's metric is an aggregate, is deleted
- **THEN** it is rejected with `metric_type.in_use` and HTTP 409, and the type is unchanged

### Requirement: The settings page shows and detaches a linked metric

The metric settings page SHALL show a linked metric's type by name, and its unit, decimals, direction and thresholds without controls to change them. Except for a RAG metric, it SHALL offer whoever configures the board "Detach from type", which asks for confirmation, saying the metric will stop following the type and will no longer be counted by metrics worked out over all projects or products, before detaching.

#### Scenario: A linked metric is read-only where it inherits

- **WHEN** a leader opens the metric settings of a board with a metric linked to "Availability"
- **THEN** the metric names the type "Availability", its name, group, owner and hiding can be changed, and its unit, decimals, direction and thresholds are shown without controls to change them

#### Scenario: Detaching asks first

- **WHEN** the leader chooses "Detach from type" and confirms
- **THEN** the metric no longer names a type, and its unit, decimals and thresholds can be changed

#### Scenario: Detaching can be cancelled

- **WHEN** the leader chooses "Detach from type" and cancels
- **THEN** the metric stays linked

#### Scenario: A RAG metric offers no detaching

- **WHEN** a leader opens the metric settings of a board with a metric linked to "RAG Status"
- **THEN** the metric names its type, and "Detach from type" is not offered for it

#### Scenario: The confirmation mentions aggregates

- **WHEN** a leader chooses "Detach from type" on a linked metric
- **THEN** the confirmation says that metrics worked out over all projects or products will no longer count it
