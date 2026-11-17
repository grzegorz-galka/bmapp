# Spec Delta

## MODIFIED Requirements

### Requirement: The default action of a group is marked lightly

The system SHALL mark the default action of a group of related actions, such as the submit of a form or the first way to add something, by outlining it in the accent colour with accent text and a heavier caption. It SHALL NOT fill it. A group SHALL have at most one default action.

#### Scenario: A form's submit is the default

- **WHEN** a dialog with a submit and a Cancel button is displayed, such as creating a metric
- **THEN** the submit is outlined in the accent colour with accent text and is not filled, and Cancel is an ordinary outlined button

#### Scenario: Creating a metric is the default way to add one

- **WHEN** a leader opens a team's metric settings page
- **THEN** "Create new metric" is marked as the default

#### Scenario: The default action is legible in both themes

- **WHEN** a default action is displayed in either theme
- **THEN** its caption meets 4.5:1 and its accent border meets 3:1 against the panel
