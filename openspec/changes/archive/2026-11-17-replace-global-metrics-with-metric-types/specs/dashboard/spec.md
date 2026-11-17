# Spec Delta

## MODIFIED Requirements

### Requirement: Configuration groups the configuration pages

The system SHALL make Configuration a group in the navigation control that, when chosen, reveals Teams, Team metrics and Metric types, tells assistive technology whether it is expanded, and is identified as current while any of its pages is shown.

#### Scenario: Configuration reveals its destinations

- **WHEN** a visitor chooses Configuration in the navigation control
- **THEN** Teams, Team metrics and Metric types are offered, Global metrics is not, assistive technology is told the group is expanded, and choosing it again hides them

#### Scenario: The teams page keeps its own address

- **WHEN** a visitor chooses Teams under Configuration
- **THEN** the team registration page is displayed, the address becomes the teams address, the application is not reloaded, and the navigation control identifies Configuration as the current destination

#### Scenario: The teams address can be opened directly

- **WHEN** a visitor opens the teams address directly
- **THEN** the team registration page is displayed

#### Scenario: The metric types page is under Configuration

- **WHEN** a visitor chooses Metric types under Configuration
- **THEN** the metric types page is displayed at `/metric-types`, and the navigation control identifies Configuration as the current destination
