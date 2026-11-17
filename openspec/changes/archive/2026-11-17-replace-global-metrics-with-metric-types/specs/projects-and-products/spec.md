# Spec Delta

## MODIFIED Requirements

### Requirement: A project's or product's metric name is unique within it

The system SHALL keep a project's or product's metric name, trimmed and regardless of case, unique among the metrics of that project or product. It MAY repeat the name of the board's metrics that belong to no project or product, of a metric type, or of a metric of another project or product.

#### Scenario: Two projects measure the same thing

- **WHEN** a team adds "Budget consumed" to the projects "PRJ-042" and "PRJ-050", and has a board metric "Budget consumed" of its own
- **THEN** all three are added

#### Scenario: The name is taken in the project

- **WHEN** a metric named "budget consumed" is added to a project that has "Budget consumed"
- **THEN** it is rejected against `name` with `metric_name.duplicate`
