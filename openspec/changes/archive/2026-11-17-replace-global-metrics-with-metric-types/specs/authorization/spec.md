# Spec Delta

## REMOVED Requirements

### Requirement: Only an administrator defines global metrics

**Reason**: Global metrics are replaced by metric types.
**Migration**: "Only an administrator defines metric types" below sets the same rule for types.

### Requirement: The interface offers only what its viewer may do

**Reason**: Restated for the metric types page and detaching, without copying and including.
**Migration**: Replaced by "The interface offers each viewer only what they may do" in this delta.

### Requirement: A team's leader configures its metrics and thresholds

**Reason**: Restated without copying and including, which are removed, and with linking to and detaching from a metric type.
**Migration**: Replaced by "A team's leader configures its board's metrics" in this delta.

## ADDED Requirements

### Requirement: Only an administrator defines metric types

The system SHALL permit only an administrator to add, change, retire, bring back and delete a metric type, and to record its threshold versions. It SHALL refuse those writes to anyone else, a team's leader included, with `auth.forbidden`. Anyone signed in SHALL read the metric types and their threshold history.

#### Scenario: An administrator defines a metric type and its threshold

- **WHEN** an administrator adds a metric type and records a threshold version for it
- **THEN** both are recorded as the `metric-types` capability requires

#### Scenario: A leader cannot define a metric type

- **WHEN** the leader of a team, who is not an administrator, adds a metric type, changes, retires or deletes one, or records a threshold version for one
- **THEN** each request is refused with `auth.forbidden`, and nothing is changed

#### Scenario: Anyone signed in reads the metric types

- **WHEN** an authenticated person who belongs to no team requests the metric types and one type's threshold history
- **THEN** both are returned

### Requirement: The interface offers each viewer only what they may do

The system SHALL offer a control for an action only to a viewer permitted to
perform it. The members page SHALL offer adding a member, removing a member,
handing over the leadership, and appointing and revoking a deputy only to a viewer
permitted each, and SHALL offer removing a deputy only to a viewer permitted to
choose deputies; the team page SHALL offer registering a team only to an administrator. The meetings page SHALL
offer setting the schedule only to a viewer permitted to set it, and opening,
moving, re-hosting and deleting meetings only to a viewer permitted to manage
that team's meetings. The board SHALL offer recording values only to a viewer
permitted to record them at the meeting shown, and the metric settings SHALL offer
changing metrics and thresholds and detaching a metric from its type
only to a viewer permitted to configure the board. The metric types page SHALL
offer adding and changing metric types and their thresholds only to an
administrator.

A viewer who may perform nothing on a page SHALL still see the page and everything
it reads, since reading is open to everyone signed in.

#### Scenario: A leader sees the controls they may use

- **WHEN** the leader of a team, who is not an administrator, opens that team's members
  page
- **THEN** adding and removing members and appointing and revoking deputies are
  offered, and handing over the leadership is not

#### Scenario: A deputy sees the controls they may use

- **WHEN** a deputy of a team, who is not an administrator, opens that team's members
  page, its meetings page and its metric settings
- **THEN** adding a member and removing an ordinary member are offered; removing a
  deputy, appointing or revoking a deputy and handing over the leadership are not; and
  setting the schedule and changing metrics and thresholds are offered

#### Scenario: An ordinary member sees no membership controls

- **WHEN** a member of a team who neither leads it nor is its deputy opens that team's
  members page
- **THEN** the team and its members are shown, and no add, remove, hand-over, appoint
  or revoke control is offered

#### Scenario: An administrator sees every control

- **WHEN** an administrator opens a team's members page
- **THEN** adding, removing, handing over the leadership and appointing and revoking
  deputies are all offered

#### Scenario: Registering a team is offered only to an administrator

- **WHEN** an authenticated person who is not an administrator opens the team page
- **THEN** the registered teams are shown and no control for registering a team is
  offered

#### Scenario: An ordinary member manages meetings but not the schedule

- **WHEN** a member of a team who neither leads it nor is its deputy opens that team's
  meetings page
- **THEN** opening, moving, re-hosting and deleting meetings are offered, and setting
  the schedule is not

#### Scenario: A stranger sees the meetings and no controls

- **WHEN** an authenticated person who is not a member of a team opens that team's
  meetings page
- **THEN** the schedule and the meetings are shown, and no control for the schedule or
  the meetings is offered

#### Scenario: A member records values but does not configure metrics

- **WHEN** a member of a team who neither leads it nor is its deputy opens the board at
  a meeting that can be edited, and then the metric settings
- **THEN** recording values is offered on the board, and the settings show the metrics
  and thresholds without controls to change them, to create a metric or to detach
  one from its type

#### Scenario: A frozen meeting offers recording only to an administrator

- **WHEN** a leader and then an administrator open the board at a frozen meeting
- **THEN** recording is offered to the administrator only, as a correction asking for a
  reason

#### Scenario: A leader sees the metric types without controls

- **WHEN** the leader of a team, who is not an administrator, opens the metric types
  page, and then an administrator opens it
- **THEN** the leader sees the catalogue with no control to add or change a metric type
  or its thresholds, and the administrator is offered all of them

### Requirement: A team's leader configures its board's metrics

The system SHALL permit the leader of a team, its leader deputies, as well as an administrator, to add, change, retire, bring back and delete the metrics of that team's board, to record threshold versions for them, to create them linked to a metric type and to detach them from it. It SHALL refuse those writes to anyone else, including a member who neither leads the team nor is its deputy.

What the team measures, and what counts as green, is part of configuring its board. Choosing a metric type needs no permission on the type, since anyone signed in may read the catalogue.

#### Scenario: A leader adds a metric and its threshold

- **WHEN** the leader of a team adds a metric to its board and records a threshold version for it
- **THEN** both are recorded as the `metrics` capability requires

#### Scenario: An ordinary member cannot configure metrics

- **WHEN** a member of a team who neither leads it nor is its deputy adds a metric, changes one, records a threshold version or detaches a metric from its type
- **THEN** each request is refused with `auth.forbidden`, and nothing is changed

#### Scenario: An administrator configures any team's metrics

- **WHEN** an administrator who does not belong to a team records a threshold version for one of its metrics
- **THEN** the version is recorded

#### Scenario: A leader creates and detaches a linked metric

- **WHEN** the leader of a team, who is not an administrator, creates a metric linked to a metric type and later detaches it
- **THEN** both are done as the `metric-types` capability requires
