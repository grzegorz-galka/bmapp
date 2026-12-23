# Spec Delta

## MODIFIED Requirements

### Requirement: Who still owes data for a meeting

The system SHALL count as owing data for a meeting every owner of an active metric that has no value recorded there, a number or for a RAG metric its RAG value, and every current member of the team who has not answered its pulse check. Each person SHALL count once, however many gaps they leave. A metric without an owner SHALL leave a gap but add no one. An inherited metric SHALL leave no gap and add no one.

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

#### Scenario: An inherited metric is not owed

- **WHEN** every metric of Zarząd's own has a number at a meeting, every member has answered its pulse check, and an inherited metric owned on Zarząd's board by jan@example.com has no value that week
- **THEN** nobody owes data for Zarząd's meeting, jan@example.com included
