## Purpose

Lets the organization keep a catalogue of metric types, standard definitions with their thresholds, that a board's own metric follows while it is linked to one, so teams measure the same thing the same way without sharing one metric.

## Requirements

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

### Requirement: List and read the metric types

The system SHALL return every metric type ordered by name, each with its properties, whether it is retired, its threshold in force today or none, and the number of metrics linked to it. Retired types SHALL be included and marked. One type SHALL be readable by its identifier with the same content.

#### Scenario: The catalogue is listed

- **WHEN** the metric types are requested after "Security findings" and "Availability" were added, and two boards created a metric linked to "Availability"
- **THEN** "Availability" is returned first with two linked metrics, then "Security findings" with none, each with its threshold in force today or none

#### Scenario: An unknown type

- **WHEN** a metric type identifier that is not in the catalogue is read
- **THEN** it is rejected with `metric_type.not_found` and HTTP 404

### Requirement: Change a metric type

The system SHALL allow a metric type's name, unit and decimals to be changed under the rules for defining one, and SHALL refuse a change of direction with `metric_direction.immutable`. A change of unit or decimals SHALL show on every metric linked to the type. A change of name SHALL NOT rename any linked metric.

#### Scenario: A change of unit shows on every linked metric

- **WHEN** the unit of a metric type linked to metrics on two boards is changed from "%" to "pct"
- **THEN** both boards list their linked metric with the unit "pct", with their values unchanged

#### Scenario: A rename leaves linked metrics' names alone

- **WHEN** a metric type named "Availability", linked to a board's metric named "Availability", is renamed "Service availability"
- **THEN** the type is listed as "Service availability", and the board's metric is still named "Availability" and still linked

#### Scenario: Changing the direction of a metric type is refused

- **WHEN** a request changes a metric type's direction
- **THEN** it is rejected with `metric_direction.immutable` against `direction`, and the type is unchanged

### Requirement: Thresholds of a metric type

The system SHALL allow threshold versions to be recorded for a metric type, and its threshold history to be listed, under the rules the `metrics` capability sets for a board's metric. Every metric linked to the type SHALL be judged against the type's version in force on its meeting's date, decided the same way as for a board's metric.

#### Scenario: One threshold judges every linked metric

- **WHEN** a version effective from 2026-10-01 with the target value 100 and tolerances 5 and 10 is recorded for a metric type, and two teams whose metrics are linked to it record 92 at meetings after that date
- **THEN** both values are amber

#### Scenario: A back-dated type version rejudges linked metrics

- **WHEN** a version is recorded for a metric type effective from a date before meetings at which a linked metric has values
- **THEN** those values are judged against it from then on

#### Scenario: Invalid versions are refused as for a board's metric

- **WHEN** a version is recorded for a metric type with an amber tolerance smaller than its green one, with no target value, or with a blank reason
- **THEN** it is rejected with `threshold.order_invalid`, `request.invalid_field` against `target_value` or `threshold_reason.blank` respectively, and no version is added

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

### Requirement: Create a metric linked to a type

The system SHALL allow a board's own metric to be created linked to an active metric type, taking the type's unit, decimals and direction, and the type's name unless a name is given. Unit, decimals or direction given in the same request SHALL be refused with `metric.type_linked`. The link SHALL be set only when the metric is created.

#### Scenario: A metric is created from a type

- **WHEN** a leader creates a metric linked to the type "Service availability" (unit "%", 2 decimals, `higher_is_better`) giving no name
- **THEN** it is returned named "Service availability" with the unit "%", 2 decimals, `higher_is_better`, linked to that type, and with the type's threshold in force today

#### Scenario: A linked metric under its own name

- **WHEN** a leader creates a metric linked to the type "Service availability" with the name "Availability (prod)"
- **THEN** it is returned named "Availability (prod)" and linked to the type

#### Scenario: Two metrics of one board follow the same type

- **WHEN** a board already has a metric linked to "Open bugs" and another metric linked to "Open bugs" is created under a different name
- **THEN** both are on the board, linked to the type

#### Scenario: The name the type gives is taken on the board

- **WHEN** a metric is created linked to the type "Availability" giving no name, on a board that has a metric named "availability"
- **THEN** it is rejected against `name` with `metric_name.duplicate`, and no metric is added

#### Scenario: Definition given beside a type

- **WHEN** a metric is created linked to a type and the request also gives a unit
- **THEN** it is rejected against `unit` with `metric.type_linked` and HTTP 409, and no metric is added

#### Scenario: An unknown type

- **WHEN** a metric is created naming a metric type that is not in the catalogue
- **THEN** it is rejected against `metric_type_id` with `metric_type.not_found` and HTTP 404

### Requirement: A linked metric keeps to its type

The system SHALL refuse, while a metric is linked, a change of its unit or decimals and a threshold version recorded through the board, with `metric.type_linked` and HTTP 409, changing nothing. Its name, group, position, owner, hiding, retirement and derivation SHALL change as for any board's metric. A metric SHALL be returned with its type's identifier and name, or none.

#### Scenario: A linked metric is renamed and regrouped

- **WHEN** a leader renames a linked metric and moves it to another group
- **THEN** it is returned with the new name and group, still linked

#### Scenario: Changing a linked metric's unit is refused

- **WHEN** a leader changes the unit or the decimals of a linked metric
- **THEN** it is rejected against that field with `metric.type_linked` and HTTP 409, and the metric is unchanged

#### Scenario: A threshold through the board is refused while linked

- **WHEN** a leader or an administrator records a threshold version for a linked metric through its board
- **THEN** it is rejected with `metric.type_linked` and HTTP 409, and no version is added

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

### Requirement: Global metrics become metric types

The system SHALL convert every global metric once into a metric type of the same name, unit, decimals, direction, retirement and threshold history. Each board that included it SHALL get a metric of its own linked to that type, keeping the placement and that team's values, corrections, derivation-source use and problem and task links. Every value SHALL keep its status.

#### Scenario: A global metric on two boards

- **WHEN** a global metric with two threshold versions, included in two boards each with values, is converted
- **THEN** the catalogue has a metric type with those two versions, each board has its own metric linked to it with the same group, position, owner and hiding, and each board's values, statuses and trend are as before

#### Scenario: A global metric retired in the catalogue

- **WHEN** a global metric retired in the catalogue and included in a board is converted
- **THEN** the type is retired, and the board's metric is retired on the board

#### Scenario: A derivation reading another team's global metric

- **WHEN** a board's derived metric has as its source a global metric on the team "CKI-P", and the global metric is converted
- **THEN** the source becomes CKI-P's own metric linked to the type, and deriving gives the same number as before

### Requirement: The metric types page

The system SHALL present the metric types on their own page, reachable under Configuration, listing each with its unit, direction, threshold in force today, retirement and the number of linked metrics, and its threshold history on request, read and recorded as on a board's settings page. "Add metric type" SHALL open its form in a dialog. All text SHALL be in the active language.

#### Scenario: The catalogue is shown

- **WHEN** the metric types page is opened
- **THEN** every metric type is listed with its unit, direction, threshold in force today, whether it is retired and how many metrics are linked to it

#### Scenario: A type's threshold reads as a target value

- **WHEN** the page lists a type whose version in force has the target value 100 and tolerances 5 and 10
- **THEN** its threshold reads as the target value 100 with tolerances 5% and 10%

#### Scenario: A type is added from the dialog

- **WHEN** an administrator chooses "Add metric type", fills in the definition in the dialog and submits it
- **THEN** the dialog closes and the new type is listed

#### Scenario: A rejection keeps the dialog open

- **WHEN** adding a metric type is rejected with `metric_type_name.duplicate`
- **THEN** the dialog stays open, showing the reason next to the name and keeping what was typed

#### Scenario: The old address leads to the new page

- **WHEN** a visitor opens `/global-metrics`
- **THEN** the metric types page is displayed at `/metric-types`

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

### Requirement: The type step offers only active types

The create dialog's type step SHALL offer every active metric type by name, with its unit and direction, and SHALL NOT offer a retired one. With no active type, it SHALL say so and let the user continue without one.

#### Scenario: Retired types are not offered

- **WHEN** the type step is shown while the type "Legacy uptime" is retired
- **THEN** "Legacy uptime" is not offered

#### Scenario: No type to offer

- **WHEN** the type step is shown and the catalogue has no active type
- **THEN** it says there is no metric type to choose and offers continuing without one

#### Scenario: A metric is created from a type in the dialog

- **WHEN** a leader chooses Custom, then the type "Availability", and saves the details
- **THEN** the dialog closes and the board lists the metric "Availability" linked to that type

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
