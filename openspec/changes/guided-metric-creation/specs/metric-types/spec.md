# Spec Delta

## REMOVED Requirements

### Requirement: The create dialog offers a type

**Reason**: The interim type picker in the single-step create dialog is replaced by the guided dialog's type step.
**Migration**: "The create dialog asks for a type second" in `metrics`. The API is unchanged: `metric_type_id` on `POST /teams/:id/metrics`.

## ADDED Requirements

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
