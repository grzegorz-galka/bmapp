# Spec Delta

## ADDED Requirements

### Requirement: The create dialog asks for the source first

"Create new metric" SHALL first ask for the metric's source: Custom, Project, Product or Derivation. Project and Product SHALL ask for one of the team's active projects or products. Derivation SHALL ask for the kind and the sources as the derivation editor does. The dialog SHALL NOT move on until the source is complete. All text SHALL be in the active language.

#### Scenario: The four sources are offered

- **WHEN** a leader chooses "Create new metric"
- **THEN** the dialog asks for the source, offering Custom, Project, Product and Derivation, and shows no name or unit field yet

#### Scenario: A project is chosen

- **WHEN** the leader chooses Project on a team with the active projects "PRJ-042" and "PRJ-050" and the inactive "PRJ-007"
- **THEN** "PRJ-042" and "PRJ-050" are offered and "PRJ-007" is not

#### Scenario: Derivation asks for its sources

- **WHEN** the leader chooses Derivation
- **THEN** the dialog asks for the kind and at least one source before it moves on

#### Scenario: A project's source needs a project

- **WHEN** the leader chooses Project and moves on without choosing one
- **THEN** the dialog stays on the source step and says a project must be chosen

### Requirement: The create dialog asks for a type second

After the source, the dialog SHALL offer the active metric types and a way to skip choosing one. A chosen type SHALL fill the details as the `metric-types` capability sets. Going back to the source step SHALL keep the choices made after it.

#### Scenario: A type is chosen

- **WHEN** the leader, having chosen Custom, chooses the type "Availability"
- **THEN** the details step shows the name "Availability", which can be edited, and the type's unit, decimals, direction and threshold in force today, which cannot

#### Scenario: The type step is skipped

- **WHEN** the leader skips choosing a type
- **THEN** the details step asks for the name, unit, decimals and direction

#### Scenario: Going back keeps what was chosen

- **WHEN** the leader chooses a type, goes back to the source step and returns
- **THEN** the type is still chosen

### Requirement: The create dialog asks for details last

The last step SHALL ask for the name, the group, the owner and hiding, and, when no type is chosen, the unit, decimals and direction. Saving SHALL create the metric with its source and type in one request. A rejection SHALL keep the dialog open on the step holding the field it names, with what was entered kept.

#### Scenario: A custom metric is created

- **WHEN** the leader chooses Custom, skips the type, enters "Lead time" in days with 1 decimal, `lower_is_better`, and saves
- **THEN** the dialog closes, and the settings page lists "Lead time" with the custom source and no type

#### Scenario: A rejected name keeps the dialog on its step

- **WHEN** saving is rejected with `metric_name.duplicate`
- **THEN** the dialog stays on the details step, showing the reason next to the name, with every step's choices kept

#### Scenario: Cancelling adds nothing

- **WHEN** the leader cancels the dialog at any step
- **THEN** the dialog closes and no metric is added

### Requirement: A metric shows its source

The board SHALL show, in the bottom-right corner of each metric's tile, and the settings page in the bottom-right corner of each metric's frame, an icon for the metric's source: a project, a product, a derivation (Σ) or a custom metric. The icon SHALL name the source in words to assistive technology and in a tooltip, with the project's code or the product's name when it has one.

#### Scenario: A project's metric on the board

- **WHEN** the board shows the shown metric "Budget consumed" of the project "PRJ-042"
- **THEN** its tile carries the project icon in its bottom-right corner, named "Project PRJ-042"

#### Scenario: A derived metric on the settings page

- **WHEN** the settings page lists a metric that is a mean of two sources
- **THEN** its frame carries the Σ icon in its bottom-right corner, named "Derived"

#### Scenario: A custom metric

- **WHEN** a board's metric belongs to no project or product and has no derivation
- **THEN** its tile and its settings frame carry the custom icon, named "Custom"

#### Scenario: The icon follows a derivation set later

- **WHEN** a leader gives a custom metric a derivation on the settings page
- **THEN** its icon becomes the Σ icon
