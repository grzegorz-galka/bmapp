# inherited-metrics Specification

## Purpose
Lets a board follow a metric another team measures, with that team's values shown live and read-only, instead of keeping a copy of its own that has to be retyped every week.

## Requirements

### Requirement: Inherit another team's metric

The system SHALL allow whoever configures a board to place on it a metric of another team: a regular metric, a derived one, or a project's or product's. The owning team's approval SHALL NOT be needed. The inherited metric SHALL be placed last in the group chosen, or among the ungrouped, shown or hidden as asked, and returned marked inherited with its owning team's identifier and name.

#### Scenario: A regular metric is inherited

- **WHEN** the leader of Zarząd inherits CKI-P's metric "OTIF-Etap" into the group "Delivery"
- **THEN** Zarząd's metrics include "OTIF-Etap" last in "Delivery", marked inherited from CKI-P

#### Scenario: A derived metric is inherited

- **WHEN** the leader of Zarząd inherits CKI-P's metric "OTIF E", a mean of three sources
- **THEN** it is returned marked inherited from CKI-P, with its derivation as CKI-P defined it

#### Scenario: A project's metric is inherited

- **WHEN** the leader of Zarząd inherits the metric "Budget consumed" of CKI-P's project "PRJ-042"
- **THEN** it is returned marked inherited from CKI-P, with the project "PRJ-042"

#### Scenario: A metric inherited hidden

- **WHEN** the leader of Zarząd inherits a metric and asks for it to be hidden on the board
- **THEN** it is returned hidden

### Requirement: What can be inherited

Inheriting SHALL be refused for a metric of the board's own team with `metric_inherit.own_team` and HTTP 422, for a metric already on the board with `metric_inherit.duplicate` and HTTP 409, for a metric retired on its owning team's board or of an inactive project or product with `metric_inherit.retired` and HTTP 409, and for an unknown metric with `metric.not_found` and HTTP 404. A metric SHALL always be inherited from the team that owns it.

#### Scenario: The board's own metric

- **WHEN** the leader of Zarząd asks to inherit a metric of Zarząd
- **THEN** it is refused with `metric_inherit.own_team` and HTTP 422

#### Scenario: Inherited twice

- **WHEN** the leader of Zarząd inherits a metric that Zarząd's board already inherits
- **THEN** it is refused with `metric_inherit.duplicate` and HTTP 409

#### Scenario: A retired metric

- **WHEN** the leader of Zarząd inherits a metric retired on CKI-P's board
- **THEN** it is refused with `metric_inherit.retired` and HTTP 409

#### Scenario: No chains

- **WHEN** Zarząd inherits CKI-P's metric "OTIF-Etap", and the leader of BPW then inherits the same metric
- **THEN** BPW's metric is marked inherited from CKI-P, not from Zarząd, and stays when Zarząd stops inheriting it

### Requirement: An inherited metric is read-only

On the board that inherits it, a metric's group, position, hiding and owner SHALL be changeable and nothing else. The owner SHALL be a member of the inheriting team, else refused with `metric_owner.not_member` and HTTP 409. Changing its name, unit, decimals or retirement, giving it a derivation, recording a threshold version for it or detaching it from its type SHALL be refused with `metric.inherited` and HTTP 409, whoever asks, and the metric SHALL be unchanged.

#### Scenario: Moved and hidden

- **WHEN** the leader of Zarząd moves an inherited metric to another group and hides it
- **THEN** it is returned in that group and hidden, and CKI-P's board is unchanged

#### Scenario: An owner on the inheriting board

- **WHEN** the leader of Zarząd makes jan@example.com, a member of Zarząd, the owner of an inherited metric
- **THEN** it is returned with that owner on Zarząd's board, and its owner on CKI-P's board is unchanged

#### Scenario: An owner from outside the inheriting team

- **WHEN** the leader of Zarząd makes the owner of an inherited metric anna@example.com, who belongs to CKI-P and not to Zarząd
- **THEN** it is refused with `metric_owner.not_member` and HTTP 409

#### Scenario: Renaming is refused

- **WHEN** the leader of Zarząd renames an inherited metric
- **THEN** it is refused with `metric.inherited` and HTTP 409

#### Scenario: A threshold version is refused

- **WHEN** an administrator records a threshold version for a metric through the board that inherits it
- **THEN** it is refused with `metric.inherited` and HTTP 409, and no version is recorded

#### Scenario: Retiring is refused

- **WHEN** the leader of Zarząd retires an inherited metric
- **THEN** it is refused with `metric.inherited` and HTTP 409

### Requirement: An inherited metric's values are not recorded from the board that inherits it

Recording, correcting or deriving a value of a metric through a board that inherits it SHALL be refused with `metric.inherited` and HTTP 409, for an administrator too. Its values SHALL be recorded only on its owning team's board.

#### Scenario: A member records an inherited metric

- **WHEN** a member of Zarząd records a number for an inherited metric at Zarząd's meeting
- **THEN** it is refused with `metric.inherited` and HTTP 409, and nothing is recorded

#### Scenario: An administrator corrects an inherited metric

- **WHEN** an administrator corrects an inherited metric at a frozen meeting of Zarząd, with a reason
- **THEN** it is refused with `metric.inherited` and HTTP 409

#### Scenario: Deriving an inherited derived metric

- **WHEN** an inherited derived metric is derived at Zarząd's meeting
- **THEN** it is refused with `metric.inherited` and HTTP 409

### Requirement: Stop inheriting a metric

Whoever configures a board SHALL be able to remove an inherited metric from it at any time, whatever values its owning team has recorded. The metric, its values and every other board's placement of it SHALL be unchanged.

#### Scenario: An inherited metric with values is removed

- **WHEN** the leader of Zarząd removes an inherited metric with values recorded on CKI-P's board
- **THEN** Zarząd's metrics no longer include it, and CKI-P's metric and its values are unchanged

### Requirement: The owning team's changes show on every board

What the owning team changes about a metric SHALL show on every board that inherits it: its name, unit, decimals, thresholds and derivation. A metric retired on its owning team's board, or whose project or product is made inactive, SHALL be retired on every board that inherits it, and active again on them when brought back.

#### Scenario: A rename shows

- **WHEN** CKI-P renames a metric Zarząd inherits
- **THEN** Zarząd's board shows the new name

#### Scenario: Retired by its owning team

- **WHEN** CKI-P retires a metric Zarząd inherits
- **THEN** Zarząd's metrics list it as retired and Zarząd's board no longer shows it

#### Scenario: An inactive project

- **WHEN** CKI-P makes the project "PRJ-042" inactive, and later active again
- **THEN** Zarząd's inherited "Budget consumed" of "PRJ-042" is retired while it is inactive and active again afterwards

### Requirement: A metric another board inherits cannot be deleted

Deleting a metric that another board inherits SHALL be refused with `metric.inherited_elsewhere` and HTTP 409, and the metric SHALL be unchanged. Retiring it SHALL stay possible.

#### Scenario: Deleting an inherited metric is refused

- **WHEN** CKI-P's leader deletes a metric without values that Zarząd inherits
- **THEN** it is refused with `metric.inherited_elsewhere` and HTTP 409

#### Scenario: Deleting once no longer inherited

- **WHEN** Zarząd stops inheriting the metric and CKI-P's leader deletes it again
- **THEN** it is deleted

### Requirement: The value an inherited metric shows

At a meeting, an inherited metric SHALL show what its owning team recorded at its latest meeting in the same ISO week, in Europe/Warsaw, with that meeting's date, judged against the threshold in force on that date. Without such a value it SHALL show no data, never an earlier week's value. Nothing SHALL be copied, so a later correction shows at every meeting it applies to.

#### Scenario: The owning team met earlier in the week

- **WHEN** Zarząd's board of Wednesday 2026-10-14 is read, and CKI-P recorded 92 for "OTIF-Etap" at its meeting of Tuesday 2026-10-13
- **THEN** "OTIF-Etap" shows 92, from 2026-10-13

#### Scenario: The owning team meets later in the week

- **WHEN** CKI-P meets on Thursday 2026-10-15 and has recorded nothing yet when Zarząd's board of 2026-10-14 is read, and records 90 the next day
- **THEN** "OTIF-Etap" shows no data at first, and 90 from 2026-10-15 once it is recorded

#### Scenario: The owning team did not meet that week

- **WHEN** CKI-P has no meeting in the week of Zarząd's meeting, and recorded 88 the week before
- **THEN** "OTIF-Etap" shows no data at Zarząd's meeting

#### Scenario: A correction shows on a past meeting

- **WHEN** an administrator corrects CKI-P's value of 2026-10-13 from 92 to 94
- **THEN** Zarząd's board of 2026-10-14 shows 94

#### Scenario: The threshold of its own meeting

- **WHEN** CKI-P recorded a new threshold version from 2026-10-13, and Zarząd's board of 2026-10-14 shows CKI-P's value of 2026-10-13
- **THEN** the value is judged against the version in force on 2026-10-13

### Requirement: An inherited metric's earlier values

An inherited metric's previous number, its number four meetings earlier and its sparkline SHALL be read along the inheriting team's meetings, each at the owning team's latest meeting in that meeting's ISO week. A meeting whose week has no such value SHALL have no number.

#### Scenario: The previous number

- **WHEN** Zarząd met on 2026-10-07 and 2026-10-14, and CKI-P recorded 89 on 2026-10-06 and 92 on 2026-10-13
- **THEN** Zarząd's board of 2026-10-14 shows "OTIF-Etap" at 92, previously 89

#### Scenario: A week the owning team skipped

- **WHEN** CKI-P did not meet in the week of Zarząd's meeting of 2026-10-07
- **THEN** that point of the sparkline on Zarząd's board has no number, and the previous number is none

### Requirement: An inherited metric's trend

An inherited metric's trend SHALL run along the inheriting team's meetings, each carrying the owning team's value of the same ISO week as the board shows it, the date of the meeting it comes from, its status and the threshold in force, together with the metric's correction log.

#### Scenario: The trend of an inherited metric

- **WHEN** the trend of "OTIF-Etap" is requested on Zarząd's board, where Zarząd met on 2026-10-07 and 2026-10-14 and CKI-P only on 2026-10-13
- **THEN** it has two meetings: 2026-10-07 with no number, and 2026-10-14 with 92 from 2026-10-13

### Requirement: The settings page shows an inherited metric

The metric settings page SHALL list an inherited metric in the board's order, marked "Inherited from" its owning team, with controls only for its group, position, hiding and owner, and a control to stop inheriting it, which asks for confirmation first. All text SHALL be in the active language.

#### Scenario: An inherited metric's controls

- **WHEN** the leader of Zarząd opens the metric settings page with "OTIF-Etap" inherited from CKI-P
- **THEN** its frame reads "Inherited from CKI-P" and offers moving it, hiding it, choosing its owner among Zarząd's members and stopping inheriting it, and no field for its name, unit, threshold or derivation

#### Scenario: Stopping inheriting asks first

- **WHEN** the leader chooses to stop inheriting "OTIF-Etap" and confirms
- **THEN** it is no longer listed, and cancelling instead leaves it listed
