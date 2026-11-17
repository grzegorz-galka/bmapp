# Spec Delta

## REMOVED Requirements

### Requirement: A linked metric is on the team's board

**Reason**: Restated without included global metrics.
**Migration**: Replaced by "An item's metric is on the team's board" in this delta.

## ADDED Requirements

### Requirement: An item's metric is on the team's board

The system SHALL accept as an item's metric only a metric of the item's team's board when it is linked. A link SHALL remain when the metric is later retired, linked to a type or detached from one, and SHALL be cleared when the metric is deleted.

#### Scenario: A metric of another board

- **WHEN** a problem is raised linked to a metric that is not on its team's board
- **THEN** it is rejected with `item_metric.not_on_board` against `metric_id`, and nothing is recorded

#### Scenario: A metric linked to a metric type

- **WHEN** a task is linked to a board's metric that is linked to a metric type
- **THEN** the task is recorded carrying that metric's identifier and name

#### Scenario: The metric is deleted

- **WHEN** a metric without values that a problem is linked to is deleted from the board
- **THEN** the deletion succeeds and the problem carries no metric
