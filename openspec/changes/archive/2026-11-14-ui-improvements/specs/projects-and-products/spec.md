## MODIFIED Requirements

### Requirement: The team's projects and products page

The interface SHALL offer, from the team list, a page listing the team's projects and products with their status, manager or owner by display name and, for a project, its dates and whether it is past its end date. Each team on the team list SHALL link to it beside its board, meetings and members; the board SHALL NOT link to it. It SHALL offer whoever may manage them to add, change, deactivate, reactivate and delete one, in a dialog, and offer nobody else those controls. All text SHALL be in the active language.

#### Scenario: A leader adds a project

- **WHEN** a leader opens the team's projects and products page, chooses "Add project", fills in the form and saves
- **THEN** the project is listed with its code, name, manager, dates and the status active

#### Scenario: A member sees no controls

- **WHEN** a member who neither leads the team nor is its deputy opens the page
- **THEN** the projects and products are listed, with no control to add, change or delete one

#### Scenario: A refused deletion is explained

- **WHEN** a leader deletes a project with recorded values
- **THEN** the page says the project has values and can be made inactive instead, and the project is still listed

#### Scenario: The team list links to a team's projects and products

- **WHEN** the team list shows the team "Platform"
- **THEN** "Platform" offers a link "Projects and products" after Board, Meetings and Members, named "Projects and products of Platform" to assistive technology, which opens that team's projects and products page

#### Scenario: The board does not link to projects and products

- **WHEN** a team's board is displayed
- **THEN** its header links to the team's meetings and metric settings and offers no link to its projects and products
