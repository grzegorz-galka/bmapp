# Spec Delta

## REMOVED Requirements

### Requirement: Only a board's own metric is derived

**Reason**: Every metric is now a board's own. A metric linked to a type may be derived, because the type carries no derivation, and it may be a source like any other metric.
**Migration**: `global_metric.read_only` is no longer returned for a derivation. A project's or product's metric is still never derived ("A project's or product's metric is never derived").

### Requirement: A source cannot be taken away

**Reason**: Restated without removing an included global metric and without copying, which are both gone.
**Migration**: Replaced by "A source cannot be deleted" in this delta.

## ADDED Requirements

### Requirement: A linked metric may be derived and may be a source

The system SHALL allow a metric linked to a metric type to be given a derivation and to be the source of another metric's derivation, as any board's metric is. A derived linked metric SHALL be judged by its type's thresholds.

#### Scenario: A derived metric linked to a type

- **WHEN** a leader creates a metric linked to the type "Availability" with a `mean` of two teams' availability metrics
- **THEN** it is added with that derivation and linked to the type, and a derived value is judged by the type's threshold

#### Scenario: A linked metric as a source

- **WHEN** a leader names the team "CKI-P"'s metric linked to "Availability" as the source of their own metric
- **THEN** the derivation is accepted, and the source reads that metric's values recorded at CKI-P's meetings

### Requirement: A source cannot be deleted

The system SHALL refuse to delete a metric while it is a source of a derivation on any board, with `metric.derivation_source` and HTTP 409. Retiring a source SHALL be allowed, and so SHALL detaching a source from its metric type.

#### Scenario: Deleting a source is refused

- **WHEN** a leader deletes a metric without values that is the source of another metric's derivation
- **THEN** it is rejected with `metric.derivation_source` and HTTP 409, and both metrics are unchanged

#### Scenario: A retired source leaves the derivation missing a number

- **WHEN** a source metric is retired and a value is then derived at a later meeting
- **THEN** deriving is refused with `derivation.source_missing` against that source

#### Scenario: Detaching a source keeps the derivation

- **WHEN** a source metric linked to a type is detached from it
- **THEN** the derivation still reads that metric's numbers
