# Spec Delta

## MODIFIED Requirements

### Requirement: How complete a meeting's recording is

The system SHALL return, with a meeting's board, how many active metrics have a value recorded at that meeting, a number or for a RAG metric its RAG value, out of how many there are, and the metrics still without one, each with its owner if it has one. A metric hidden on the board is active and SHALL be counted. An inherited metric SHALL NOT be counted, nor listed as missing.

#### Scenario: Recording is partly done

- **WHEN** a board has 14 active metrics, 12 have a number at a meeting, and one of the 2 missing has an owner
- **THEN** the board reports 12 of 14, and lists the 2 missing metrics, one with its owner

#### Scenario: A hidden metric counts towards completeness

- **WHEN** a board has three shown metrics with a number at a meeting and one hidden metric without one
- **THEN** the board reports 3 of 4 recorded, with the hidden metric listed as missing

#### Scenario: A RAG metric without a value is missing

- **WHEN** a board has one metric with a number and one RAG metric without a RAG value at a meeting
- **THEN** the board reports 1 of 2 recorded, with the RAG metric listed as missing

#### Scenario: An inherited metric is not counted

- **WHEN** a board has two metrics of its own, both with a number at a meeting, and an inherited metric whose owning team recorded nothing that week
- **THEN** the board reports 2 of 2 recorded, and lists no missing metric

## ADDED Requirements

### Requirement: The board shows an inherited metric

The board SHALL show an inherited metric's tile like any other, with the date of the owning team's meeting its value comes from, and "No data yet" in place of a value when there is none. All text SHALL be in the active language.

#### Scenario: An inherited value on the board

- **WHEN** Zarząd's board of 2026-10-14 shows "OTIF-Etap" at 92 from CKI-P's meeting of 2026-10-13
- **THEN** its tile shows 92 and the date 13.10.2026

#### Scenario: No data yet

- **WHEN** CKI-P has recorded nothing for "OTIF-Etap" in the week of Zarząd's meeting
- **THEN** its tile on Zarząd's board shows "No data yet", with no status colour, and no value of an earlier week

### Requirement: The recording view shows an inherited metric read-only

The recording view SHALL list an inherited metric with its value and the date it comes from, or "No data yet", and the owning team's name, offering no field, no colour, no comment and no "Derive". It SHALL NOT count it among the metrics to record.

#### Scenario: An inherited metric while recording

- **WHEN** a member of Zarząd opens the recording view with "OTIF-Etap" inherited from CKI-P
- **THEN** its row shows CKI-P's value and its date, says it is recorded by CKI-P, and offers no field to change it

#### Scenario: The view switch leaves it out

- **WHEN** Zarząd's board has 4 metrics of its own, 3 recorded, and one inherited metric
- **THEN** the view switch reads 3 of 4

### Requirement: The metric detail of an inherited metric

The metric detail of an inherited metric SHALL name its owning team, and its values grid SHALL show each of the inheriting team's meetings with the owning team's value of that week and the date it comes from. It SHALL offer no control that changes the metric.

#### Scenario: The detail names the owning team

- **WHEN** a member of Zarząd opens the detail of "OTIF-Etap" inherited from CKI-P
- **THEN** it reads "Inherited from CKI-P" and lists Zarząd's meetings, each with CKI-P's value of that week and its date, or no number
