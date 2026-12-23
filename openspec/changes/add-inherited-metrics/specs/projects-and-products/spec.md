# Spec Delta

## MODIFIED Requirements

### Requirement: Delete a project or a product

The system SHALL allow a project or a product to be deleted, with its metrics and their threshold versions, only while no value is recorded for any of its metrics. Otherwise it SHALL be rejected with `project.has_values` or `product.has_values` and HTTP 409. While one of its metrics is the source of a derivation, deleting SHALL be rejected with `metric.derivation_source` and HTTP 409. While another board inherits one of its metrics, deleting SHALL be rejected with `metric.inherited_elsewhere` and HTTP 409.

#### Scenario: A project without values is deleted

- **WHEN** a project whose two metrics have no recorded values is deleted
- **THEN** neither it nor its metrics are returned any more, and its code is free for another project

#### Scenario: Deleting a project with values is refused

- **WHEN** a project one of whose metrics has a recorded value is deleted
- **THEN** it is rejected with `project.has_values` and HTTP 409, and the project and its metrics are unchanged

#### Scenario: Deleting a product with values is refused

- **WHEN** a product one of whose metrics has a recorded value is deleted
- **THEN** it is rejected with `product.has_values` and HTTP 409

#### Scenario: Deleting a project whose metric is a source is refused

- **WHEN** a project with no values is deleted while one of its metrics is a source of another team's derived metric
- **THEN** it is rejected with `metric.derivation_source` and HTTP 409

#### Scenario: Deleting a project whose metric is inherited is refused

- **WHEN** CKI-P's project "PRJ-042", with no values, is deleted while Zarząd inherits its metric "Budget consumed"
- **THEN** it is rejected with `metric.inherited_elsewhere` and HTTP 409, and the project and its metrics are unchanged

### Requirement: List and read a team's projects and products

The system SHALL return a team's projects, ordered by code, and its products, ordered by name, each with its properties, the manager's or owner's email and display name, its status and, for a project, whether it is past its end date. Inactive ones SHALL be included and marked. One project or product SHALL be readable by its identifier with the same content.

#### Scenario: Projects are listed by code

- **WHEN** a team has the projects "PRJ-050" (inactive) and "PRJ-042", and its projects are requested
- **THEN** "PRJ-042" then "PRJ-050" are returned, the second marked inactive

#### Scenario: A project of another team

- **WHEN** a project is requested under a team that does not own it
- **THEN** it is rejected with `project.not_found` and HTTP 404

#### Scenario: An inherited project is not the team's own

- **WHEN** Zarząd inherits the metric "Budget consumed" of CKI-P's project "PRJ-042", and Zarząd's projects are requested
- **THEN** "PRJ-042" is not among them, and requesting it under Zarząd is rejected with `project.not_found`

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

#### Scenario: A refused deletion of an inherited project's is explained

- **WHEN** CKI-P's leader deletes a project one of whose metrics another board inherits
- **THEN** the page says another board inherits one of its metrics and the project can be made inactive instead, and the project is still listed

## ADDED Requirements

### Requirement: Inherited projects and products are listed apart

With a team's projects and products, the system SHALL return the projects and products whose metrics the team's board inherits, each once, with its owning team and its status, apart from the team's own. The projects and products page SHALL list them in a section of their own, each naming its owning team, with no control to change, deactivate or delete it.

#### Scenario: An inherited project is returned apart

- **WHEN** Zarząd inherits two metrics of CKI-P's project "PRJ-042", and its projects are requested
- **THEN** "PRJ-042" is returned once among the inherited ones, with CKI-P as its owning team, and not among Zarząd's own

#### Scenario: The page lists inherited projects apart

- **WHEN** the leader of Zarząd opens its projects and products page
- **THEN** "PRJ-042" is listed under "Inherited", reading "CKI-P", with no control to change or delete it

#### Scenario: A project no longer inherited

- **WHEN** Zarząd stops inheriting the last metric of "PRJ-042"
- **THEN** "PRJ-042" is no longer returned among Zarząd's inherited projects
