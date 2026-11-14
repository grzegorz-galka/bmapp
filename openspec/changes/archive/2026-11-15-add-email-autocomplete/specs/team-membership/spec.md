## ADDED Requirements

### Requirement: Search the recorded employees

The system SHALL return, to any signed-in person, at most 10 recorded employees whose email, name or surname contains the query, ignoring case, ordered by email, each with identifier, email and display name. The query SHALL be trimmed, at least 2 and at most 254 characters, and its characters SHALL match literally. A query too short SHALL be rejected with `employee_search.too_short`, one too long with `employee_search.too_long`, both against the field `q`.

#### Scenario: Employees are found by part of their email

- **WHEN** `jan.kowalski@example.com`, `janina.nowak@example.com` and `ewa@example.com` are recorded and the query `JAN` is searched
- **THEN** the first two are returned, ordered by email, each with its identifier, email and display name

#### Scenario: An employee is found by name

- **WHEN** an employee recorded as `jk@example.com` with the name "Jan" and the surname "Kowalski" is searched for with `kowal`
- **THEN** that employee is returned with the display name "Jan Kowalski"

#### Scenario: At most ten are returned

- **WHEN** twelve recorded employees match the query
- **THEN** the first ten by email are returned

#### Scenario: Nothing matches

- **WHEN** a query matches no recorded employee
- **THEN** an empty list is returned

#### Scenario: Wildcard characters match literally

- **WHEN** `a_b@example.com` and `axb@example.com` are recorded and the query `a_b` is searched
- **THEN** only `a_b@example.com` is returned

#### Scenario: A query too short

- **WHEN** the query ` j ` is searched
- **THEN** it is rejected with `employee_search.too_short` against the field `q`

#### Scenario: A query too long

- **WHEN** a query longer than 254 characters after trimming is searched
- **THEN** it is rejected with `employee_search.too_long` against the field `q`

#### Scenario: Any signed-in person may search

- **WHEN** a signed-in person who belongs to no team and is no administrator searches
- **THEN** the matching employees are returned

#### Scenario: Searching needs a session

- **WHEN** the search is requested without a valid token
- **THEN** it is refused as unauthenticated

### Requirement: Email fields suggest recorded employees

The fields for a new team's leader, a new member, a project's manager and a product's owner SHALL, from the second character typed, suggest recorded employees matching what was typed, each by display name and email, and fill the email when one is chosen. They SHALL still accept and submit any typed address. The new-member field SHALL NOT suggest the team's current members.

#### Scenario: A member is added by choosing a suggestion

- **WHEN** a leader types `kowal` into the new member field and chooses "Jan Kowalski" from the suggestions
- **THEN** the field holds `jan.kowalski@example.com`, and adding it makes Jan Kowalski a member

#### Scenario: An address with no suggestion is still accepted

- **WHEN** a leader types `new.person@example.com`, which no recorded employee has, into the new member field and adds it
- **THEN** no suggestion is offered, the address is submitted, and the new employee becomes a member

#### Scenario: Current members are not suggested

- **WHEN** a leader types part of the email of someone already in the team into the new member field
- **THEN** that person is not among the suggestions

#### Scenario: Nothing is suggested for one character

- **WHEN** a single character is typed into any of these fields
- **THEN** no search is made and nothing is suggested

#### Scenario: A project manager is chosen from the suggestions

- **WHEN** a leader adding a project types `ewa` into the manager field and chooses `ewa@example.com`
- **THEN** the project is saved with that employee as its manager
