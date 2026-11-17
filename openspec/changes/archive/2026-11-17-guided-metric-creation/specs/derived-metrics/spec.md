# Spec Delta

## ADDED Requirements

### Requirement: A mean of one type takes that type

When a derived metric being created is a `mean` or a `weighted_mean` and every source is linked to the same metric type, the create dialog SHALL pre-select that type at its type step. The user SHALL be able to choose another type or none.

#### Scenario: A mean of three availability metrics

- **WHEN** a leader creates a `mean` of three teams' metrics, each linked to the type "Availability"
- **THEN** the type step has "Availability" chosen, and saving creates a metric linked to it

#### Scenario: The pre-selected type is cleared

- **WHEN** the leader clears the pre-selected type and continues
- **THEN** the details step asks for the unit, decimals and direction, pre-filled as when no type is shared

### Requirement: A derived metric's definition is pre-filled from its sources

When no type is chosen, the create dialog SHALL pre-fill the unit, decimals and direction of a derived metric where every source agrees on them. A `delta` SHALL take its source's direction only when it is `higher_is_better` or `lower_is_better`. A `sum` or a `delta` SHALL NOT take a type from its sources. Every pre-filled field SHALL stay editable.

#### Scenario: Sources that agree

- **WHEN** a leader creates a `sum` of two metrics both in "pcs" with 0 decimals and `lower_is_better`
- **THEN** the details step holds "pcs", 0 and `lower_is_better`, and no type is chosen

#### Scenario: Sources that disagree

- **WHEN** a leader creates a `mean` of a metric in "%" and one in "pct"
- **THEN** the unit field is empty, and the fields the sources agree on are filled

#### Scenario: A sum of one type takes no type

- **WHEN** a leader creates a `sum` of two metrics both linked to the type "Open bugs"
- **THEN** no type is pre-selected at the type step

#### Scenario: A delta of a band metric

- **WHEN** a leader creates a `delta` of a `within_band` metric
- **THEN** the unit and decimals are filled and no direction is chosen
