# Spec Delta

## REMOVED Requirements

### Requirement: A global metric's values belong to each team

**Reason**: No metric is shared between boards any more. Every metric belongs to one team, so its values do too, and a metric type has no values of its own.
**Migration**: None needed by clients. The data migration moves each team's values of a global metric onto that team's own metric linked to the new type.

### Requirement: Record a metric value at a meeting

**Reason**: Restated without the global metric cases, since every metric now belongs to one team.
**Migration**: Replaced by "Record a value at a meeting" in this delta.

## ADDED Requirements

### Requirement: Record a value at a meeting

The system SHALL allow a value to be recorded for an active metric at a meeting of the same team. A value is an optional number, an optional comment, and an optional colour set by hand (green, amber or red). Recording again SHALL replace the value. The value SHALL carry who last recorded it and when, and SHALL be returned with its status.

#### Scenario: A value is recorded

- **WHEN** the number 96.2 and the comment "Ahead of plan" are recorded for a metric at a meeting
- **THEN** the value is returned with that number, that comment, its computed status, and who recorded it and when

#### Scenario: A value is replaced

- **WHEN** a value is recorded again for the same metric and meeting with a different number
- **THEN** the metric has one value at that meeting, carrying the new number

#### Scenario: A colour set by hand without a comment

- **WHEN** a colour is set by hand on a value without a non-blank comment
- **THEN** it is rejected with `metric_value.comment_required` against `comment`, and the value is unchanged

#### Scenario: A colour set by hand without a number

- **WHEN** a colour is set by hand with a comment and no number
- **THEN** the value is recorded, and its status is that colour

#### Scenario: A retired metric

- **WHEN** a value is recorded for a retired metric
- **THEN** it is rejected with `metric.retired` and HTTP 409

#### Scenario: A metric linked to a retired type

- **WHEN** a value is recorded for a metric linked to a metric type that an administrator has retired
- **THEN** the value is recorded, and its status is judged by the type's thresholds

#### Scenario: Metric and meeting of different teams

- **WHEN** a value is recorded for a metric of one team at a meeting of another
- **THEN** it is rejected with `meeting.not_found` and HTTP 404

#### Scenario: A number out of range

- **WHEN** a number with an absolute value of 10^15 or more, or with more than 6 decimal places, is recorded
- **THEN** it is rejected with `metric_value.out_of_range` against `value`
