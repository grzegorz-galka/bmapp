# Spec Delta

## ADDED Requirements

### Requirement: A meeting's figures leave inherited metrics out

Wherever the dashboard reports how many active metrics have a value at a meeting, of how many, it SHALL count the board's own metrics only, as the board's completeness does.

#### Scenario: An inherited metric on a dashboard row

- **WHEN** Zarząd's board has 14 metrics of its own, 12 with a value at a meeting, and 3 inherited metrics
- **THEN** that meeting's row on the dashboard reads that 12 of 14 are recorded
