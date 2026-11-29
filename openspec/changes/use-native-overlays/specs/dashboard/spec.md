# Spec Delta

## ADDED Requirements

### Requirement: The header's menus close the way people expect

The system SHALL close the Configuration group and the account control's menu when the visitor clicks or taps anywhere outside the open menu, presses Escape, chooses a destination in it, or the page changes by any other means. An open menu SHALL be drawn above every other part of the page. At most one of the two SHALL be open at a time.

#### Scenario: A click outside closes the Configuration group

- **WHEN** the Configuration group is open and the visitor clicks a part of the page outside it
- **THEN** the group closes, and assistive technology is told it is collapsed

#### Scenario: Escape closes the Configuration group

- **WHEN** the Configuration group is open and the visitor presses Escape
- **THEN** the group closes and the keyboard focus is on the Configuration button

#### Scenario: A change of page closes the Configuration group

- **WHEN** the Configuration group is open and the visitor goes back to the previous page with the browser
- **THEN** the group is closed on the page shown

#### Scenario: A click outside closes the account menu

- **WHEN** the account control's menu is open and the visitor clicks a part of the page outside it
- **THEN** the menu closes, and assistive technology is told it is collapsed

#### Scenario: Escape closes the account menu

- **WHEN** the account control's menu is open and the visitor presses Escape
- **THEN** the menu closes and the keyboard focus is on the account control

#### Scenario: Opening one menu closes the other

- **WHEN** the Configuration group is open and the visitor opens the account control's menu
- **THEN** the account menu is open and the Configuration group is closed

#### Scenario: An open menu is not covered

- **WHEN** the account control's menu is opened on the board while the page is scrolled down
- **THEN** the email and the sign-out button are visible and not covered by any part of the page
