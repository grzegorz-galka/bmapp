# Spec Delta

## MODIFIED Requirements

### Requirement: A project's or product's page

The interface SHALL show, for one project or product, its details, a link to the product's Jira board opening in a new tab, and its metrics, each with its latest recorded value and that value's status, a trend over the team's meetings, and whether it is shown on the board. Whoever may configure the board SHALL be offered to add a metric, record its threshold versions, show it on the board or hide it, retire it and delete it there. Adding a metric SHALL open the board's create dialog with the source fixed to that project or product, hidden on the board unless the user chooses to show it.

#### Scenario: The page shows a metric's latest value and trend

- **WHEN** "Budget consumed" of "PRJ-042" has the values 40, 55 and 71 at the team's last three meetings and the page of "PRJ-042" is opened
- **THEN** the metric shows 71 with its status and a trend through 40, 55 and 71

#### Scenario: A metric is added from the project page

- **WHEN** a leader adds the metric "Scope change" on the page of "PRJ-042"
- **THEN** it is listed there not shown on the board, and appears on the board's settings page as "PRJ-042 · Scope change", marked hidden

#### Scenario: The Jira link opens the board

- **WHEN** a product has a Jira link and its page is opened
- **THEN** the link is shown and opens in a new tab

#### Scenario: An inactive project's page

- **WHEN** the page of an inactive project is opened
- **THEN** it is marked inactive, and its metrics show their history with no control to record a value

#### Scenario: The project page's dialog skips the source

- **WHEN** a leader chooses to add a metric on the page of "PRJ-042"
- **THEN** the create dialog opens at the type step, its source given as the project "PRJ-042" and not changeable

## ADDED Requirements

### Requirement: Create a project's or product's metric from the board

The board's create dialog SHALL let whoever configures the board create a metric of one of the team's active projects or products, shown on the board unless the user chooses to hide it. When the team has none, or not the one wanted, the dialog SHALL offer a link to the team's projects-and-products page, whose back link SHALL lead back to the metric settings page.

#### Scenario: A project's metric is created from the settings page

- **WHEN** a leader creates the metric "Budget consumed" with the source Project "PRJ-042" from the board's settings page, leaving it shown
- **THEN** the board shows a tile "PRJ-042 · Budget consumed", and the page of "PRJ-042" lists "Budget consumed" shown on the board

#### Scenario: A team with no product

- **WHEN** a leader chooses the source Product on a team with no active product
- **THEN** the dialog says the team has no product and offers a link to create one

#### Scenario: Creating a project leads back

- **WHEN** the leader follows the dialog's link to create a project, adds "PRJ-060" and follows the back link
- **THEN** the metric settings page is shown, and "PRJ-060" is offered when the source Project is chosen again

### Requirement: A project's or product's metric is listed on both pages

The system SHALL list a project's or product's metric on the board's settings page, labelled with its project or product, and on that project's or product's page, whichever page created it. A change made on one SHALL show on the other.

#### Scenario: Created on the project page, seen on the settings page

- **WHEN** a leader adds "Scope change" on the page of "PRJ-042"
- **THEN** the board's settings page lists "PRJ-042 · Scope change" with the project icon

#### Scenario: Hidden on the settings page, seen on the project page

- **WHEN** a leader hides "PRJ-042 · Budget consumed" on the board's settings page
- **THEN** the page of "PRJ-042" lists "Budget consumed" as not shown on the board
