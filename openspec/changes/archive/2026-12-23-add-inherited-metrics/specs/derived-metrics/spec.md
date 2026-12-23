# Spec Delta

## MODIFIED Requirements

### Requirement: The sources an aggregate finds

Whenever an aggregate is read or derived, except as set below for a closed meeting, its sources SHALL be every metric linked to its type that is active on the board, hidden or not, and belongs to an active project, or product, of the team or is inherited with one. They SHALL be ordered by the project's code or the product's name, then by the metric's name. The active projects or products without such a metric, the team's own and those it inherits a metric of, SHALL be returned beside them.

#### Scenario: A new project is counted

- **WHEN** a project with a metric linked to "Budget consumed" is added after the aggregate was set
- **THEN** its metric is among the aggregate's sources without the aggregate being changed

#### Scenario: A closed project drops out

- **WHEN** one of three projects is made inactive
- **THEN** the aggregate's sources are the other two projects' metrics

#### Scenario: A retired metric drops out

- **WHEN** a project's metric of the type is retired on the board
- **THEN** it is not a source, and its project is returned as one without a metric of the type

#### Scenario: A detached metric drops out

- **WHEN** a project's metric is detached from the aggregate's type
- **THEN** it is no longer a source

#### Scenario: A hidden metric counts

- **WHEN** a project's metric of the type is hidden on the board
- **THEN** it is a source

#### Scenario: Only the scope and the team

- **WHEN** an aggregate covers all active projects, and metrics of its type also belong to a product of the team, to the board itself and to another team's project the board does not inherit
- **THEN** none of those three is a source

#### Scenario: A project without a metric of the type

- **WHEN** the active project "PRJ-050" has no metric of the type
- **THEN** it is returned as a project without one, and is not counted

#### Scenario: An inherited project's metric counts

- **WHEN** Zarząd's aggregate is the percentage of Red over all active projects of the type "RAG Status", and Zarząd inherits the "RAG Status" metric of CKI-P's project "PRJ-042"
- **THEN** that metric is among the sources, ordered by "PRJ-042" with Zarząd's own projects

#### Scenario: An inherited project without a metric of the type

- **WHEN** Zarząd inherits only the "Budget consumed" metric of CKI-P's project "PRJ-042", and its aggregate is over the type "RAG Status"
- **THEN** "PRJ-042" is returned as a project without a metric of the type, with its owning team

#### Scenario: An inherited metric retired by its owning team drops out

- **WHEN** CKI-P retires the "RAG Status" metric of "PRJ-042" that Zarząd inherits
- **THEN** it is not a source of Zarząd's aggregate

### Requirement: An aggregate is strict about its sources

The system SHALL refuse to derive an aggregate while any source has no value at the meeting, with `derivation.source_missing` and one entry per missing source, naming its metric's identifier. An inherited source SHALL first fall back as the requirement on inherited sources sets. With no sources at all it SHALL refuse with `derivation.no_sources` and HTTP 409. A refusal SHALL return no number.

#### Scenario: Two projects without a value

- **WHEN** an aggregate is derived where two of its four sources have no value at the meeting
- **THEN** it is refused with one `derivation.source_missing` for each of the two, and no number is returned

#### Scenario: A comment is not a value

- **WHEN** a RAG source has only a comment at the meeting
- **THEN** deriving is refused, naming it as missing

#### Scenario: Nothing to derive from

- **WHEN** an aggregate is derived on a team none of whose active projects has a metric of the type
- **THEN** it is refused with `derivation.no_sources` and HTTP 409, and not answered with 0

#### Scenario: An inherited source with no value in either week

- **WHEN** an inherited source has no value in the week of the meeting nor in the week before
- **THEN** deriving is refused with `derivation.source_missing`, naming it

## ADDED Requirements

### Requirement: An inherited source falls back to the week before

An aggregate SHALL read an inherited source at its owning team's latest meeting in the same ISO week as the meeting being recorded. Without a value there, it SHALL read it at the owning team's latest meeting in the ISO week before, and return that source marked as a fallback with the date it comes from. The board's own sources and every named source SHALL NOT fall back.

#### Scenario: A value of the same week

- **WHEN** Zarząd's aggregate is derived at its meeting of 2026-10-14, and CKI-P recorded Red for an inherited source at its meeting of 2026-10-13
- **THEN** that source counts as Red, from 2026-10-13, not marked as a fallback

#### Scenario: The week before

- **WHEN** CKI-P recorded nothing for an inherited source in the week of 2026-10-14, and Green at its meeting of 2026-10-06
- **THEN** that source counts as Green, marked as a fallback from 2026-10-06

#### Scenario: The board's own source does not fall back

- **WHEN** one of Zarząd's own projects has no status at the meeting of 2026-10-14, and had Green the week before
- **THEN** deriving is refused, naming it as missing

#### Scenario: A named source of another team does not fall back

- **WHEN** a `mean` names CKI-P's metric "OTIF-Etap" directly, and CKI-P recorded it only the week before
- **THEN** deriving is refused with `derivation.source_missing`

#### Scenario: A closed meeting with nothing in either week

- **WHEN** an aggregate is derived at a closed meeting, and an inherited source has no value in that week nor in the week before
- **THEN** it is left out, as a source with no value at a closed meeting is

### Requirement: A fallback is saved with the derived number

A value recorded for an aggregate MAY carry the fallbacks it was derived with, and SHALL be stored with them. Each SHALL name an inherited source the aggregate finds, with a value at its owning team's meeting in the ISO week before and none in the meeting's week, else the write SHALL be refused with `metric_value.fallback_invalid` and HTTP 422. A write repeating the stored fallbacks with the same number SHALL keep them; one without fallbacks SHALL clear them.

#### Scenario: A fallback is saved

- **WHEN** a member saves the number derived with one fallback, from CKI-P's meeting of 2026-10-06
- **THEN** the recorded value is returned with that fallback, naming the metric, its team and 2026-10-06

#### Scenario: The number does not change by itself

- **WHEN** CKI-P records the missing status of 2026-10-13 after Zarząd saved the number
- **THEN** Zarząd's recorded number and its fallback are unchanged until it is derived and saved again

#### Scenario: A typed number clears the fallback

- **WHEN** a member types a number over a value saved with a fallback
- **THEN** the value has no fallback any more

#### Scenario: A fallback that is not one

- **WHEN** a write names as a fallback a metric of Zarząd's own, or a meeting of CKI-P in the same week
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422, and nothing is recorded

#### Scenario: A fallback on a metric that is not an aggregate

- **WHEN** a write for a metric with named sources carries a fallback
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422

#### Scenario: A fallback that was not read

- **WHEN** a write names as a fallback CKI-P's meeting of 2026-10-06 where the source has no value, or a source that has a value at CKI-P's meeting of 2026-10-13
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422

#### Scenario: A stored fallback is kept with its number

- **WHEN** Zarząd stops inheriting the source of a saved fallback, and a member then changes only the comment, sending the stored fallback with the same number
- **THEN** the comment is saved and the fallback is kept

### Requirement: A fallback's source can still be deleted

Deleting the meeting or the metric a saved fallback names SHALL delete that fallback with it, and leave the number it was saved with unchanged. The owning team SHALL NOT be refused a deletion because of another board's saved fallback.

#### Scenario: The source meeting is deleted

- **WHEN** CKI-P clears its value of 2026-10-06, which Zarząd's number was saved with as a fallback, and deletes that meeting
- **THEN** the meeting is deleted, and Zarząd's number is unchanged and has no fallback

### Requirement: A saved fallback is shown with the value

Wherever a value saved with fallbacks is shown, on the board's tile, in the recording view and in the metric detail, a warning SHALL say that it uses values from the week before and name each metric with its team and the date its value comes from, in words and not by colour alone. All text SHALL be in the active language.

#### Scenario: The tile warns

- **WHEN** Zarząd's percentage of Red was saved with a fallback for "PRJ-042 · RAG Status" from CKI-P's meeting of 2026-10-06
- **THEN** its tile carries a warning reading that it uses a value from the week before: "PRJ-042 · RAG Status" of CKI-P, from 06.10.2026

#### Scenario: Deriving shows the fallback before saving

- **WHEN** a member derives an aggregate in the recording view and one inherited source falls back
- **THEN** the row names that source and the date its value comes from before the number is saved

#### Scenario: The detail names the fallback

- **WHEN** the metric detail of a value saved with a fallback is opened
- **THEN** its values grid marks that meeting's value with the same warning

### Requirement: A named source is on its owning team's board

A derivation's named source SHALL be a metric placed on its owning team's board, named with that team. Naming as a source a board that only inherits the metric SHALL be refused with `derivation_source.not_found` and HTTP 422.

#### Scenario: An inherited placement is not a source

- **WHEN** a leader gives a metric the kind `mean` with the source "OTIF-Etap" on Zarząd's board, which inherits it from CKI-P
- **THEN** it is refused with `derivation_source.not_found` and HTTP 422

#### Scenario: The owning team's board is

- **WHEN** the leader names "OTIF-Etap" on CKI-P's board instead
- **THEN** the derivation is set
