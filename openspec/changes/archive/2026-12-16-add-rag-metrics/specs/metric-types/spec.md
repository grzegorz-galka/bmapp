# Spec Delta

## ADDED Requirements

### Requirement: A linked metric takes its type's value domain

The system SHALL give a metric linked to a type the type's value domain, and SHALL refuse a value domain given in the same request with `metric.type_linked`.

#### Scenario: A value domain given beside a type

- **WHEN** a metric is created linked to a type and the request also gives a value domain
- **THEN** it is rejected against `value_domain` with `metric.type_linked` and HTTP 409, and no metric is added

#### Scenario: Deleting a RAG type in use is refused

- **WHEN** a RAG type linked to a metric is deleted
- **THEN** it is rejected with `metric_type.in_use` and HTTP 409, and the type is unchanged

### Requirement: The standard RAG Status type

The catalogue SHALL hold, once the system is upgraded, a metric type "RAG Status" with the value domain `rag`, and no text for its colours, unless a type of that name in any letter case was already there. It SHALL be changed, retired and deleted as any type is.

#### Scenario: The type is there after the upgrade

- **WHEN** a catalogue without a type named "RAG Status" is upgraded
- **THEN** it lists "RAG Status" with the value domain `rag`, not retired and linked to no metric

#### Scenario: The name is already taken

- **WHEN** a catalogue with a numeric type named "rag status" is upgraded
- **THEN** that type is unchanged, and no type is added

### Requirement: A RAG type keeps to its domain

The system SHALL refuse a unit, decimals or direction for a RAG type, when it is added or later, against that field with `metric_type.rag_definition` and HTTP 409. Several RAG types MAY be in the catalogue.

#### Scenario: A unit is refused later

- **WHEN** an administrator changes the unit of the type "RAG Status" to "%"
- **THEN** it is rejected with `metric_type.rag_definition` against `unit`, and the type is unchanged

#### Scenario: A second RAG type

- **WHEN** the RAG type "Schedule status" is added beside "RAG Status"
- **THEN** both are listed, and a metric may be linked to either

### Requirement: A RAG type says what its colours mean

The system SHALL allow a RAG type to carry an optional text for each of green, amber and red, trimmed and at most 200 characters, refused when longer with `metric_type_meaning.too_long`, and for a type of the domain `number` with `metric_type_meaning.not_rag`. A change SHALL apply at once and keep no history. The texts SHALL be returned with the type and with every metric linked to it.

#### Scenario: The meanings are set

- **WHEN** an administrator gives "RAG Status" the text "The deadline or budget will be missed" for red and none for the others
- **THEN** the type and the metrics linked to it are returned with that text for red and none for green and amber

#### Scenario: A meaning is changed

- **WHEN** the text for red is changed after red was recorded for a linked metric
- **THEN** the metric is returned with the new text, and its recorded values and statuses are unchanged

#### Scenario: A meaning that is too long

- **WHEN** a text of 201 characters is given for amber
- **THEN** it is rejected with `metric_type_meaning.too_long` against `amber_meaning`, and the type is unchanged

#### Scenario: A number type has no meanings

- **WHEN** a text for red is given for the numeric type "Availability"
- **THEN** it is rejected with `metric_type_meaning.not_rag` against `red_meaning`

### Requirement: The metric types page shows and adds RAG types

The metric types page SHALL list a RAG type as "RAG status" in place of its unit and direction, with the meanings of its colours, no threshold and no control to record one. "Add metric type" SHALL ask whether the type holds a number or a RAG status, and for a RAG status SHALL ask for the name and the three optional meanings alone. An administrator SHALL be offered to change the meanings.

#### Scenario: A RAG type is listed

- **WHEN** the metric types page is opened with the type "RAG Status" in the catalogue
- **THEN** it is listed as a RAG status with its number of linked metrics, and no threshold control is offered for it

#### Scenario: A RAG type is added from the dialog

- **WHEN** an administrator chooses "Add metric type", enters a name, chooses RAG status and submits
- **THEN** no unit, decimals or direction is asked for, the dialog closes and the type is listed

#### Scenario: The meanings are changed on the page

- **WHEN** an administrator edits "RAG Status", enters a meaning for amber and saves
- **THEN** the type is listed with that meaning

## MODIFIED Requirements

### Requirement: Define a metric type

The system SHALL allow a metric type to be added to the company-wide catalogue with a name, a unit, 0–6 decimals and a direction, or with a name and the value domain `rag`, under the rules for defining a board's metric. Its name SHALL be unique among metric types regardless of case. A metric type SHALL have no owner, group, position, placement or derivation.

#### Scenario: A metric type is added

- **WHEN** a metric type is added with the name "Service availability", the unit "%", 2 decimals and the direction `higher_is_better`
- **THEN** it is returned with a unique identifier and those properties, with no threshold, not retired and linked to no metric

#### Scenario: A metric type name is taken

- **WHEN** a metric type is added with a name another metric type uses in different letter case
- **THEN** it is rejected against `name` with `metric_type_name.duplicate`, and no metric type is added

#### Scenario: Invalid properties are refused as for a board's metric

- **WHEN** a metric type is added with a blank name, a unit over 20 characters, 7 decimals or an unknown direction
- **THEN** it is rejected with `metric_name.blank`, `metric_unit.too_long`, `metric_decimals.out_of_range` or `request.invalid_field` respectively

#### Scenario: A board's metric and a metric type share a name

- **WHEN** a metric type is added with the name of a board's metric that is not linked to it
- **THEN** it is added

#### Scenario: A RAG type is added

- **WHEN** a metric type is added with the name "Delivery confidence" and the value domain `rag`
- **THEN** it is returned with that domain, no unit, no direction and no threshold

#### Scenario: A direction for a RAG type is refused

- **WHEN** a metric type is added with the value domain `rag` and a direction
- **THEN** it is rejected with `metric_type.rag_definition` against `direction`, and no metric type is added

### Requirement: Detach a metric from its type

The system SHALL allow whoever configures a board to detach a linked metric from its type. Detaching SHALL copy every threshold version of the type onto the metric, with its effective date, values, reason, who recorded it and when, so every value keeps its status. The metric SHALL keep its definition, be returned with no type, and SHALL NOT be linked to a type again. Detaching a RAG metric SHALL be refused with `metric.rag_detach` and HTTP 409.

#### Scenario: Detaching keeps every colour

- **WHEN** a leader detaches a metric whose values at three meetings are green, amber and red against its type's two versions
- **THEN** the metric is returned with no type, its threshold history lists the same two versions, and the three values are still green, amber and red

#### Scenario: A detached metric is changed freely

- **WHEN** a leader detaches a metric and then changes its unit and records a threshold version for it
- **THEN** both are accepted, and the type and its other linked metrics are unchanged

#### Scenario: Later type versions no longer apply

- **WHEN** a version is recorded for a type after one of its metrics was detached
- **THEN** the detached metric is not judged by it, and the metrics still linked are

#### Scenario: A metric that is not linked

- **WHEN** a leader detaches a metric that has no type
- **THEN** it is rejected with `metric.not_type_linked` and HTTP 409, and the metric is unchanged

#### Scenario: A RAG metric cannot be detached

- **WHEN** a leader detaches a RAG metric from its type
- **THEN** it is rejected with `metric.rag_detach` and HTTP 409, and the metric is still linked

### Requirement: The settings page shows and detaches a linked metric

The metric settings page SHALL show a linked metric's type by name, and its unit, decimals, direction and thresholds without controls to change them. Except for a RAG metric, it SHALL offer whoever configures the board "Detach from type", which asks for confirmation, saying the metric will stop following the type, before detaching.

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
