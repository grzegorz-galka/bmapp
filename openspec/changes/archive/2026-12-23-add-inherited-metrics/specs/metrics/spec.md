# Spec Delta

## MODIFIED Requirements

### Requirement: The create dialog asks for the source first

"Create new metric" SHALL first ask for the metric's source: Custom, Project, Product, Derivation or Inherited. Project and Product SHALL ask for one of the team's active projects or products. Derivation SHALL ask for the kind and the sources as the derivation editor does. Inherited SHALL ask for another team and one of that team's own active metrics not yet on the board. The dialog SHALL NOT move on until the source is complete. All text SHALL be in the active language.

#### Scenario: The four sources are offered

- **WHEN** a leader chooses "Create new metric"
- **THEN** the dialog asks for the source, offering Custom, Project, Product and Derivation, and shows no name or unit field yet

#### Scenario: Inherited is offered last

- **WHEN** a leader chooses "Create new metric"
- **THEN** Inherited is offered after Derivation, as a fifth source

#### Scenario: A project is chosen

- **WHEN** the leader chooses Project on a team with the active projects "PRJ-042" and "PRJ-050" and the inactive "PRJ-007"
- **THEN** "PRJ-042" and "PRJ-050" are offered and "PRJ-007" is not

#### Scenario: Derivation asks for its sources

- **WHEN** the leader chooses Derivation
- **THEN** the dialog asks for the kind and at least one source before it moves on

#### Scenario: A project's source needs a project

- **WHEN** the leader chooses Project and moves on without choosing one
- **THEN** the dialog stays on the source step and says a project must be chosen

#### Scenario: Inherited offers another team's own metrics

- **WHEN** the leader of Zarząd chooses Inherited and the team CKI-P, whose board has the active metric "OTIF-Etap", the retired metric "Lead time", the metric "Budget consumed" of the active project "PRJ-042", and the metric "NPS" that CKI-P itself inherits from BPW
- **THEN** "OTIF-Etap" and "PRJ-042 · Budget consumed" are offered, and "Lead time" and "NPS" are not

#### Scenario: Inherited does not offer the board's own team

- **WHEN** the leader of Zarząd chooses Inherited
- **THEN** every team but Zarząd is offered

#### Scenario: A metric already inherited is not offered

- **WHEN** Zarząd already inherits "OTIF-Etap" and the leader chooses Inherited and CKI-P
- **THEN** "OTIF-Etap" is not offered

### Requirement: A metric shows its source

The board SHALL show, in the bottom-right corner of each metric's tile, and the settings page in the bottom-right corner of each metric's frame, an icon for the metric's source: an inherited metric, a project, a product, a derivation (Σ) or a custom metric. An inherited metric SHALL carry the inherited icon whatever its own source. The icon SHALL name the source in words to assistive technology and in a tooltip, with the project's code or the product's name when it has one, and for an inherited metric its owning team.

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

#### Scenario: An inherited metric

- **WHEN** Zarząd's board shows "OTIF-Etap" inherited from CKI-P
- **THEN** its tile carries the inherited icon, named "Inherited from CKI-P"

#### Scenario: An inherited project's metric

- **WHEN** Zarząd's board shows "Budget consumed" of CKI-P's project "PRJ-042", inherited
- **THEN** its tile is labelled "PRJ-042 · Budget consumed" and carries the inherited icon, named "Inherited from CKI-P, project PRJ-042"

## ADDED Requirements

### Requirement: The create dialog inherits in two steps

After an inherited metric is chosen, the dialog SHALL skip the type step and ask only for the group, the owner, who is optional and one of the board's team's members, and hiding, showing the metric's name, unit and owning team without fields for them. Saving SHALL inherit the metric in one request. A rejection SHALL keep the dialog open on the step holding the field it names, with what was chosen kept.

#### Scenario: A metric is inherited from the dialog

- **WHEN** the leader of Zarząd chooses Inherited, CKI-P and "OTIF-Etap", then the group "Delivery", and saves
- **THEN** the dialog closes, and the settings page lists "OTIF-Etap" in "Delivery", marked inherited from CKI-P

#### Scenario: No type step

- **WHEN** the leader moves on from an inherited metric chosen on the source step
- **THEN** the dialog shows the details step, with fields for the group, the owner and hiding only, and none for the name, unit, decimals or direction

#### Scenario: A refused inheriting keeps the dialog

- **WHEN** saving is refused with `metric_inherit.retired`, as CKI-P retired the metric meanwhile
- **THEN** the dialog stays on the source step, saying the metric is retired on its team's board, with the team kept
