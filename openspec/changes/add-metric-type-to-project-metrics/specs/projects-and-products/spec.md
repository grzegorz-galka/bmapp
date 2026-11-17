# Spec Delta

## ADDED Requirements

### Requirement: A project's or product's metric may follow a metric type

The system SHALL allow a project's or product's metric to be created linked to an active metric type, under the rules the `metric-types` capability sets, and still belonging to that project or product: hidden on the board unless the request asks to show it, never derived, and named uniquely within the project or product.

#### Scenario: A project's metric is created from a type

- **WHEN** a leader creates a metric of the project "PRJ-042" linked to the type "Budget consumed" (unit "%", `lower_is_better`), giving no name
- **THEN** it is returned named "Budget consumed", linked to the type, belonging to "PRJ-042", with the unit "%", `lower_is_better`, the type's threshold in force today, and marked hidden

#### Scenario: Two projects follow one type

- **WHEN** a team creates metrics linked to the type "Budget consumed" for the projects "PRJ-042" and "PRJ-050", giving no name
- **THEN** both are added, each named "Budget consumed" within its project

#### Scenario: The type's name is taken in the product

- **WHEN** a metric linked to the type "NPS" is created, giving no name, for a product that has a metric named "nps"
- **THEN** it is rejected against `name` with `metric_name.duplicate`, and no metric is added

### Requirement: The project's or product's page offers a metric type

The add-metric form on a project's or product's page SHALL offer an optional choice of an active metric type. A chosen type SHALL fill the name with its name, which can be edited, and SHALL show its unit, decimals, direction and threshold in force today in place of their fields. All text SHALL be in the active language.

#### Scenario: A metric is added from a type on the project page

- **WHEN** a leader opens "Add metric" on the page of "PRJ-042", chooses the type "Budget consumed" and saves
- **THEN** the page lists "Budget consumed" linked to that type and not shown on the board, and the board's settings page lists "PRJ-042 · Budget consumed"

#### Scenario: Retired types are not offered on the product page

- **WHEN** "Add metric" is opened on a product's page while the type "Legacy uptime" is retired
- **THEN** "Legacy uptime" is not offered

#### Scenario: Without a type the form asks for the definition

- **WHEN** a leader leaves the type unchosen on the page of "PRJ-042"
- **THEN** the form asks for the unit, decimals and direction as before

### Requirement: The project's or product's page shows a linked metric's type

A project's or product's page SHALL name the type of each metric linked to one, show the type's threshold in force today and its history, and SHALL NOT offer to change that metric's threshold.

#### Scenario: A linked metric on the product page

- **WHEN** the page of the product "Customer portal" lists its metric "NPS" linked to the type "NPS"
- **THEN** the metric names the type "NPS", shows its threshold and offers Threshold history, and offers no Change threshold

#### Scenario: An unlinked metric still takes thresholds

- **WHEN** the page of "PRJ-042" lists a metric linked to no type
- **THEN** Change threshold is offered for it to whoever may configure the board
