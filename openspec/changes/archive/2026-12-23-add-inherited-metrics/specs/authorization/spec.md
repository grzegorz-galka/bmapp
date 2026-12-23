# Spec Delta

## MODIFIED Requirements

### Requirement: A team's leader configures its board's metrics

The system SHALL permit the leader of a team, its leader deputies, as well as an administrator, to add, change, retire, bring back and delete the metrics of that team's board, to record threshold versions for them, to create them linked to a metric type and to detach them from it, and to inherit another team's metric onto the board and stop inheriting it. It SHALL refuse those writes to anyone else, including a member who neither leads the team nor is its deputy.

What the team measures, and what counts as green, is part of configuring its board. Choosing a metric type needs no permission on the type, since anyone signed in may read the catalogue. Inheriting needs no permission from the owning team, since anyone signed in may read every board.

#### Scenario: A leader adds a metric and its threshold

- **WHEN** the leader of a team adds a metric to its board and records a threshold version for it
- **THEN** both are recorded as the `metrics` capability requires

#### Scenario: An ordinary member cannot configure metrics

- **WHEN** a member of a team who neither leads it nor is its deputy adds a metric, changes one, records a threshold version or detaches a metric from its type
- **THEN** each request is refused with `auth.forbidden`, and nothing is changed

#### Scenario: An administrator configures any team's metrics

- **WHEN** an administrator who does not belong to a team records a threshold version for one of its metrics
- **THEN** the version is recorded

#### Scenario: A leader creates and detaches a linked metric

- **WHEN** the leader of a team, who is not an administrator, creates a metric linked to a metric type and later detaches it
- **THEN** both are done as the `metric-types` capability requires

#### Scenario: A deputy inherits a metric without the owning team

- **WHEN** a leader deputy of Zarząd, who belongs to no other team, inherits CKI-P's metric
- **THEN** it is inherited, and nobody on CKI-P is asked

#### Scenario: An ordinary member cannot inherit

- **WHEN** a member of Zarząd who neither leads it nor is its deputy inherits a metric or stops inheriting one
- **THEN** each request is refused with `auth.forbidden`, and nothing is changed

## ADDED Requirements

### Requirement: Configuring a board gives no right over an inherited metric

Every write that changes a metric or its values SHALL be decided on the metric's owning team's board, never on a board that inherits it. Through an inheriting board, changing the metric, recording a threshold version, setting a derivation, detaching it, deleting it, recording or correcting a value SHALL be refused, as the `inherited-metrics` capability sets, whoever asks.

#### Scenario: Zarząd's leader cannot change CKI-P's metric

- **WHEN** the leader of Zarząd, who is not a member of CKI-P, changes the unit, records a threshold version, sets a derivation or detaches the type of a metric Zarząd inherits from CKI-P
- **THEN** each request is refused with `metric.inherited` and HTTP 409, and the metric is unchanged

#### Scenario: Zarząd's member cannot record CKI-P's value

- **WHEN** a member of Zarząd, who is not a member of CKI-P, records a value of an inherited metric at a meeting of Zarząd
- **THEN** it is refused with `metric.inherited` and HTTP 409, and nothing is recorded

#### Scenario: Stopping inheriting deletes nothing

- **WHEN** the leader of Zarząd deletes an inherited metric through Zarząd's board
- **THEN** only Zarząd's placement is removed, and CKI-P's metric, its values and its thresholds are unchanged

#### Scenario: The owning team's leader keeps every right

- **WHEN** CKI-P's leader changes a metric that Zarząd inherits, through CKI-P's board
- **THEN** the change is made, and Zarząd's board shows it
