# Spec Delta

## MODIFIED Requirements

### Requirement: Who still owes data for a meeting

The system SHALL count as owing data for a meeting every owner of an active metric that has no value recorded there, a number or for a RAG metric its RAG value, and every current member of the team who has not answered its pulse check. Each person SHALL count once, however many gaps they leave. A metric without an owner SHALL leave a gap but add no one.

#### Scenario: A person with two gaps counts once

- **WHEN** a meeting has no number for two metrics owned by anna@example.com, and anna@example.com and jan@example.com have not answered its pulse check
- **THEN** two people owe data for it: anna@example.com and jan@example.com

#### Scenario: A metric without an owner adds no one

- **WHEN** the only gap at a meeting is a metric with no owner
- **THEN** nobody owes data for it, and the metric is still reported as missing

#### Scenario: Everything is in

- **WHEN** every active metric has a number at a meeting and every current member has answered its pulse check
- **THEN** nobody owes data for it

#### Scenario: A former member is not chased for the pulse check

- **WHEN** a member who never answered a meeting's pulse check is removed from the team
- **THEN** they no longer owe data for that meeting unless they own a metric still missing there

#### Scenario: A RAG metric is owed until it has a status

- **WHEN** the only gap at a meeting is a RAG metric owned by anna@example.com, who has answered its pulse check
- **THEN** one person owes data for it, and nobody does once a RAG value is recorded

### Requirement: The readiness panel

The system SHALL show, on a team's board, a readiness panel for the meeting shown when that meeting still takes values and is dated today or later. It SHALL be shown collapsed, its heading alone, unless the board was opened from the panel's own address; the viewer SHALL be able to expand and collapse it. Expanded, it SHALL list the metrics still without a recorded value, each with its owner's display name or "no owner", and the members who have not answered the pulse check by display name, and state how many people owe data. Its text SHALL be in the active language.

#### Scenario: The panel is collapsed by default

- **WHEN** a member opens the board of the coming meeting from an address that does not name the readiness panel
- **THEN** the readiness panel shows only its heading, and expanding it shows what is missing

#### Scenario: The panel lists what is missing

- **WHEN** a member expands the panel on the board of the coming meeting, at which 3 of 5 metrics have a number, one missing metric owned by anna.nowak@example.com and one with no owner, and 4 of 6 members have answered
- **THEN** the panel lists both missing metrics, one with "Anna Nowak" and one with "no owner", the two members who have not answered by display name, and the number of people who owe data

#### Scenario: A complete meeting says so

- **WHEN** the panel is expanded on the board of a coming meeting at which nothing is missing
- **THEN** the panel says that every metric is recorded and everyone has answered, and offers no addresses to copy

#### Scenario: A past meeting has no panel

- **WHEN** the board is shown on a meeting dated before today, or on one that no longer takes values
- **THEN** no readiness panel is shown

#### Scenario: The panel stays current

- **WHEN** a member records the number of a missing metric while the panel is expanded
- **THEN** the panel no longer lists that metric, without reloading the page
