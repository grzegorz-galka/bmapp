# Spec Delta

## MODIFIED Requirements

### Requirement: The items assigned to the viewer

The system SHALL list in that tile the active problems and tasks the viewer is responsible for, on any team, by due date with undated ones last. Each SHALL show its kind, its summary as typed, its team, its PDCA stage, its due date, the metric it concerns, and for a task the problem it came from, when it has them. An overdue item SHALL be marked by more than colour alone. The heading SHALL name the viewer. With no items, a message SHALL say so. An item's summary SHALL lead to that item's own entry on its team's board, and its stage SHALL be shown but SHALL NOT be changeable from the tile.

#### Scenario: Assigned items are shown in detail

- **WHEN** the viewer is responsible for a task linked to a metric and to a problem, and for a problem with no due date
- **THEN** the task is listed first with its kind, summary, team, stage, due date, metric name and problem summary, the problem after it with no due date, and the heading names the viewer

#### Scenario: An overdue item is distinguished

- **WHEN** an assigned item's due date has passed and another item's has not
- **THEN** the overdue item is marked as overdue in a way that does not depend on colour alone

#### Scenario: Only the viewer's active items are listed

- **WHEN** the viewer is responsible for an active task and a closed problem, and another member is responsible for an active problem of the same team
- **THEN** only the active task is listed

#### Scenario: An assigned item leads to its list

- **WHEN** the viewer chooses an assigned task
- **THEN** the board of that task's team is displayed with its tasks list and that task's entry in view, the entry marked as the item asked for and focused

#### Scenario: An assigned item's stage is shown, not operated

- **WHEN** the dashboard lists an item assigned to the viewer at the stage `do`
- **THEN** its stage is named in words beside its PDCA symbol, and the tile offers no control that changes it

#### Scenario: The viewer has no assigned items

- **WHEN** the dashboard is displayed and the viewer has no items assigned
- **THEN** a message in the active language says so, and no empty list is shown
