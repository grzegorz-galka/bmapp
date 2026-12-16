# Spec Delta

## ADDED Requirements

### Requirement: A project's or product's page shows a RAG status

A project's or product's page SHALL show a RAG metric's latest recorded status in words, in its status colour, where it shows another metric's latest number, and SHALL offer adding a RAG metric.

#### Scenario: The latest status is shown

- **WHEN** the page of "PRJ-042" is opened and its RAG metric "Health" was last recorded amber
- **THEN** "Health" reads "Amber" in the amber status colour

#### Scenario: A RAG metric is added on the project's page

- **WHEN** a leader adds a metric on the page of "PRJ-042" and chooses the type "RAG Status"
- **THEN** it is listed on that page with no value and not shown on the board, and no unit, direction or threshold was asked for
