## Purpose

Lets a board's metric be worked out from other metrics recorded in the same week, on the same team or on others, as a mean, a sum or a change since the previous meeting, and fills that number into the recording view on request.

## Requirements

### Requirement: Define a metric's derivation

The system SHALL allow whoever configures a board to give one of its own metrics a derivation, when it is added or later, and to change or remove it. A derivation is a kind, `mean`, `sum`, `weighted_mean` or `delta`, and an ordered list of sources, each a metric on a named team's board, or an aggregate in their place. `mean`, `sum` and `weighted_mean` take one or more sources and `delta` exactly one, unless an aggregate takes their place. A metric SHALL be returned with its derivation, each source carrying its team's and metric's identifiers and names, and for a `weighted_mean` its weight.

#### Scenario: A mean of six metrics

- **WHEN** a leader gives the board's metric "OTIF E" the kind `mean` with the six sources "OTIF E: BPW" … "OTIF E: CKI-S" on the same board
- **THEN** "OTIF E" is returned with that kind and those six sources in that order, each with its team and metric names

#### Scenario: A value taken from another team

- **WHEN** a leader gives the metric "OTIF E: CKI-P" the kind `mean` with the single source "OTIF-Etap" on the board of the team "CKI-P"
- **THEN** it is returned with that derivation

#### Scenario: A metric added with a derivation

- **WHEN** a leader creates the metric "Zatrudnienie delta" with the kind `delta` and the source "Zatrudnienie" on the same board
- **THEN** it is returned with that derivation

#### Scenario: A weighted mean of three metrics

- **WHEN** a leader gives the board's metric "OTIF E" the kind `weighted_mean` with the sources "OTIF E: BPW" weighted 3, "OTIF E: CKBiR" weighted 1 and "OTIF E: CKI-S" weighted 1
- **THEN** "OTIF E" is returned with that kind and those three sources in that order, each with its weight

#### Scenario: A derivation is removed

- **WHEN** a leader removes a metric's derivation
- **THEN** the metric is returned with none, and its recorded values are unchanged

#### Scenario: A derivation is changed

- **WHEN** a leader changes a metric's derivation from `sum` to `mean`
- **THEN** it is returned with `mean`, and its recorded values are unchanged

#### Scenario: Wrong number of sources

- **WHEN** a derivation of the kind `delta` is given two sources, or one of the kind `mean`, `sum` or `weighted_mean` is given none
- **THEN** it is rejected with `derivation.source_count` against `derivation.sources`, and the metric is unchanged

#### Scenario: A source that is not on the named board

- **WHEN** a source names a metric that is not on the named team's board, or a team that does not exist
- **THEN** it is rejected with `derivation_source.not_found` against that source, and the metric is unchanged

#### Scenario: A metric as its own source

- **WHEN** a metric's derivation names the metric itself on its own board as a source
- **THEN** it is rejected with `derivation_source.self` against that source

#### Scenario: The same source twice

- **WHEN** a derivation names the same metric on the same team twice
- **THEN** it is rejected with `derivation_source.duplicate` against the second

#### Scenario: Only whoever configures the board sets a derivation

- **WHEN** a member who may not configure the board sets a derivation on one of its metrics
- **THEN** it is refused as any other change to the board's metrics is, and the metric is unchanged

### Requirement: The meeting a source is read at

The system SHALL read a source at its team's meeting in the same ISO week, in Europe/Warsaw, as the meeting being recorded. For a source on the same team, that is the meeting being recorded. For another team with several meetings that week, it is the latest. For a `delta`, the earlier number is from the source team's meeting immediately before that one.

#### Scenario: Another team met earlier in the week

- **WHEN** a value is derived for Zarząd's meeting on Wednesday 2026-10-14 from a source on CKI-P, which met on Tuesday 2026-10-13
- **THEN** the source is read at CKI-P's meeting of 2026-10-13

#### Scenario: Another team met later in the week

- **WHEN** a value is derived for a meeting on Monday from a source on a team that meets on Thursday of the same week
- **THEN** the source is read at that Thursday meeting, if it has a number

#### Scenario: Another team met twice that week

- **WHEN** a source's team has meetings on Monday and Thursday of the week
- **THEN** the source is read at the Thursday meeting

#### Scenario: A source on the same team

- **WHEN** a value is derived for a meeting from a source on the same board
- **THEN** the source is read at that same meeting

#### Scenario: The previous meeting for a delta

- **WHEN** a `delta` is derived from a source whose team met on 2026-10-13 that week, and before that on 2026-09-29, skipping a week
- **THEN** the earlier number is the one recorded at the meeting of 2026-09-29

### Requirement: Derive a value

The system SHALL return, for a derived metric at a meeting, the number its derivation gives from the numbers recorded, together with each source's team, metric, meeting date and number, for a `weighted_mean` its weight, and for a `delta` the previous meeting's date and number. A `weighted_mean` SHALL be the sum of each weight times its source's number divided by the sum of the weights. A mean and a weighted mean SHALL be kept to 6 decimal places, rounding half to even. Deriving SHALL record nothing.

#### Scenario: The mean of six units

- **WHEN** "OTIF E" is derived at a meeting where its six sources have the numbers 90, 97, 87, 83, 105 and 101
- **THEN** the number returned is 93.833333, with each source's number and meeting date, and no value is recorded

#### Scenario: A sum

- **WHEN** a `sum` of two sources is derived where they have the numbers 12.5 and 7
- **THEN** the number returned is 19.5

#### Scenario: A weighted mean

- **WHEN** a `weighted_mean` is derived from sources weighted 3, 1 and 1 that have the numbers 90, 97 and 87
- **THEN** the number returned is 90.8, with each source's number, meeting date and weight

#### Scenario: A weighted mean is rounded half to even

- **WHEN** a `weighted_mean` is derived from sources weighted 1 and 2 that have the numbers 10 and 20
- **THEN** the number returned is 16.666667

#### Scenario: Weights need not add up to one

- **WHEN** one `weighted_mean` has the weights 0.6, 0.2 and 0.2 and another has the weights 3, 1 and 1, over the same sources with the same numbers
- **THEN** both return the same number

#### Scenario: A delta

- **WHEN** a `delta` is derived where its source has 391 at the meeting and 395 at the team's previous meeting
- **THEN** the number returned is −4, with both numbers and both meeting dates

#### Scenario: A source has no number

- **WHEN** one source's team has a meeting that week with no number for it, or no meeting that week at all
- **THEN** deriving is refused with `derivation.source_missing` against that source, one entry per missing source, and nothing is returned or recorded

#### Scenario: A weighted mean with a source missing is refused

- **WHEN** a `weighted_mean` is derived where one of its sources has no number that week
- **THEN** deriving is refused with `derivation.source_missing` against that source, and no number is worked out from the other sources

#### Scenario: The previous number is missing

- **WHEN** a `delta`'s source has a number at the meeting, but its team's previous meeting has none, or there is no previous meeting
- **THEN** deriving is refused with `derivation.previous_missing`, even if an earlier meeting has a number

#### Scenario: A metric with no derivation

- **WHEN** a value is derived for a metric with no derivation
- **THEN** it is rejected with `derivation.none` and HTTP 404

#### Scenario: Anyone signed in may derive

- **WHEN** a signed-in employee who is not a member of the team derives a value
- **THEN** the number is returned, as any reading of the board's data is

### Requirement: A derived value is an ordinary value

The system SHALL treat a value recorded for a derived metric as any other value of its meeting. Changing a source's number, or the derivation, later SHALL NOT change it. It SHALL be recorded, frozen, corrected, judged and counted in completeness exactly as a typed number is.

#### Scenario: A source is corrected after the value was recorded

- **WHEN** "OTIF E" was recorded as 93.833333, and one of its sources is then corrected
- **THEN** "OTIF E" is still 93.833333 at that meeting until someone records it again

#### Scenario: A derived metric still counts as missing

- **WHEN** a derived metric has no number at a meeting
- **THEN** the meeting's completeness lists it as missing, as any metric without a number

### Requirement: The settings page edits a derivation

The metric settings page SHALL show a derived metric's kind and sources, and SHALL let whoever configures the board set, change and remove a derivation, when creating a metric and on an existing one. A source SHALL be chosen as a team and then a metric of that team's board. For a weighted mean, each source SHALL have a weight field, and the sources SHALL be listed with their weights. All text SHALL be in the active language.

#### Scenario: A derivation is set on the settings page

- **WHEN** a leader opens a metric's derivation, chooses "Mean", adds the sources "OTIF E: BPW" and "OTIF E: CKBiR" from their own team, and saves
- **THEN** the metric's row reads as the mean of those two metrics

#### Scenario: A source from another team

- **WHEN** a leader adds a source, chooses the team "CKI-P" and then its metric "OTIF-Etap"
- **THEN** the source reads as "OTIF-Etap (CKI-P)"

#### Scenario: A weighted mean is set on the settings page

- **WHEN** a leader chooses "Weighted mean", adds the sources "OTIF E: BPW" and "OTIF E: CKBiR", sets the first one's weight to 3, and saves
- **THEN** the metric's row reads as the weighted mean of two metrics, and expanding it lists "OTIF E: BPW" with the weight 3 and "OTIF E: CKBiR" with the weight 1

#### Scenario: A weight starts at one

- **WHEN** a leader changes a mean of two sources to "Weighted mean", or adds a source to a weighted mean
- **THEN** each source that had no weight has a weight field holding 1

#### Scenario: Weights are dropped with the kind

- **WHEN** a leader changes a weighted mean to "Mean" and saves
- **THEN** the sources are kept in their order, no weight fields are shown, and the metric is returned with no weights

#### Scenario: A weight that is not a number greater than zero

- **WHEN** a leader enters 0 as a source's weight and saves
- **THEN** the weight field is marked invalid with the reason in the active language, and the metric is unchanged

#### Scenario: A viewer who may not configure the board

- **WHEN** a member who may not configure the board opens the settings page
- **THEN** each derivation is shown, with no control to change it

### Requirement: Derive in the recording view

The recording view SHALL offer "Derive" on the row of each derived metric whose number can be edited, on the same line as the number field. Choosing it SHALL put the derived number in the number field, name the numbers it used and for a weighted mean their weights, and save the row as a typed number would be saved. When deriving is refused, the field SHALL be left as it was and the view SHALL name each missing source or previous meeting. The numbers used, and a refusal, SHALL be shown on the row's message line.

#### Scenario: Deriving fills and saves the number

- **WHEN** a member chooses "Derive" on the row of "OTIF E" at an editable meeting where its six sources have numbers
- **THEN** the number field holds 93.833333 formatted for the active language, the six numbers used are named, and the row is saved

#### Scenario: Deriving a weighted mean names the weights

- **WHEN** a member chooses "Derive" on the row of a weighted mean whose sources weighted 3, 1 and 1 have the numbers 90, 97 and 87
- **THEN** the number field holds 90.8 formatted for the active language, and each of the three numbers is named with its weight

#### Scenario: A derived number can be changed

- **WHEN** a member derives a number, then types another over it and leaves the field
- **THEN** the typed number is recorded

#### Scenario: A missing source is named

- **WHEN** a member chooses "Derive" where the source "OTIF E: CKI-S" has no number that week
- **THEN** the number field is unchanged and the view says that "OTIF E: CKI-S" has no number for that week

#### Scenario: Derive sits beside the number field

- **WHEN** the recording view is displayed wider than 40rem with a derived metric's row
- **THEN** "Derive" is on the same line as that row's number field

#### Scenario: Several missing sources fit the row's width

- **WHEN** deriving is refused because three sources have no number that week
- **THEN** the three are named on the row's message line, under the row and as wide as the table, not in the state column

#### Scenario: No Derive on a metric without a derivation

- **WHEN** the recording view is opened
- **THEN** only the rows of derived metrics offer "Derive"

#### Scenario: No Derive on a frozen meeting

- **WHEN** the recording view is opened read-only for a meeting that cannot be edited
- **THEN** no row offers "Derive"

### Requirement: A weighted mean's weights

The system SHALL require every source of a `weighted_mean` to carry a weight, a number greater than 0 kept to at most 6 decimal places. The weights SHALL NOT need to add up to any total. A source of any other kind SHALL carry no weight. A rejected weight SHALL leave the metric unchanged.

#### Scenario: A source without a weight

- **WHEN** a `weighted_mean` is given a source with no weight
- **THEN** it is rejected with `derivation_source.weight_required` against that source

#### Scenario: A weight of zero or less

- **WHEN** a `weighted_mean` is given a source weighted 0, or one weighted −1
- **THEN** it is rejected with `derivation_source.weight_invalid` against that source

#### Scenario: A weight on another kind

- **WHEN** a derivation of the kind `mean`, `sum` or `delta` is given a source with a weight
- **THEN** it is rejected with `derivation_source.weight_invalid` against that source

#### Scenario: Fractional weights

- **WHEN** a `weighted_mean` is given the weights 0.6, 0.25 and 0.15
- **THEN** it is accepted and returned with those weights

### Requirement: The metric detail lists a derived value's sources

The metric detail of a derived metric SHALL have a section, collapsed when the detail opens, for the meeting the board shows. Opening it SHALL derive the value again and list each source's team, metric, meeting date and number, with its weight for a weighted mean and the previous number for a delta. It SHALL say when the result differs from the number recorded at that meeting. It SHALL record nothing.

#### Scenario: The sources are listed

- **WHEN** a viewer opens the detail of "OTIF E" from the board showing the meeting of 2026-11-04 and opens its sources section
- **THEN** the six sources are listed with their teams, meeting dates and numbers, followed by the derived number

#### Scenario: Nothing is derived until the section is opened

- **WHEN** a viewer opens the detail of a derived metric and leaves its sources section collapsed
- **THEN** no value is derived

#### Scenario: The sources have changed since the value was recorded

- **WHEN** "OTIF E" was recorded as 93.833333 at the meeting shown, a source was corrected afterwards, and the sources section is opened
- **THEN** the section lists the sources' current numbers and the new result, says that the sources have changed since the value was recorded, and the recorded value stays 93.833333

#### Scenario: The value matches its sources

- **WHEN** the sources section is opened for a meeting whose recorded value equals the derived number
- **THEN** no change is reported

#### Scenario: No value recorded yet

- **WHEN** the sources section is opened for a meeting with no number for the metric
- **THEN** the sources and the derived number are listed, with no comparison

#### Scenario: A source is missing now

- **WHEN** the sources section is opened where the source "OTIF E: CKI-S" has no number that week
- **THEN** the section says that "OTIF E: CKI-S" has no number for that week, as the recording view does

#### Scenario: A metric that is not derived

- **WHEN** the detail of a metric without a derivation is opened
- **THEN** it has no sources section

### Requirement: A project's or product's metric is never derived

The system SHALL NOT give a project's or a product's metric a derivation, when it is added or later. Such a request SHALL be rejected against `derivation` with `derivation.project_metric` or `derivation.product_metric` and HTTP 409. The settings page and the project's or product's page SHALL offer no derivation for it.

#### Scenario: A derivation on a project's metric is refused

- **WHEN** a leader adds a metric to the project "PRJ-042" with a `sum` derivation, or gives an existing metric of it one
- **THEN** it is rejected with `derivation.project_metric` and HTTP 409, and nothing changes

#### Scenario: A derivation on a product's metric is refused

- **WHEN** a leader gives a metric of the product "Customer portal" a `mean` derivation
- **THEN** it is rejected with `derivation.product_metric` and HTTP 409

#### Scenario: No derivation is offered for a project's metric

- **WHEN** a leader edits a project's metric on the settings page or on the project's page
- **THEN** no derivation editor is offered

### Requirement: A project's or product's metric may be a source

The system SHALL accept a project's or a product's metric as a source of any team's derived metric, named by the team that owns the project or product and read at that team's meetings as any other source is. A metric of an inactive project or product SHALL stay a valid source, and SHALL leave the derivation missing a number for any week in which it has none.

#### Scenario: Another team sums two projects

- **WHEN** the leader of the team "Zarząd" defines a `sum` of "PRJ-042 · Budget consumed" and "PRJ-050 · Budget consumed", both on the board of the team "CKI-P"
- **THEN** the derivation is accepted, and deriving it at a Zarząd meeting reads both numbers recorded at CKI-P's meeting that week

#### Scenario: A source from an inactive project

- **WHEN** a derived metric's source belongs to a project made inactive before anything was recorded for it that week
- **THEN** deriving it names that source as missing, and the derivation itself is unchanged

### Requirement: A linked metric may be derived and may be a source

The system SHALL allow a metric linked to a metric type to be given a derivation and to be the source of another metric's derivation, as any board's metric is. A derived linked metric SHALL be judged by its type's thresholds.

#### Scenario: A derived metric linked to a type

- **WHEN** a leader creates a metric linked to the type "Availability" with a `mean` of two teams' availability metrics
- **THEN** it is added with that derivation and linked to the type, and a derived value is judged by the type's threshold

#### Scenario: A linked metric as a source

- **WHEN** a leader names the team "CKI-P"'s metric linked to "Availability" as the source of their own metric
- **THEN** the derivation is accepted, and the source reads that metric's values recorded at CKI-P's meetings

### Requirement: A source cannot be deleted

The system SHALL refuse to delete a metric while it is a source of a derivation on any board, with `metric.derivation_source` and HTTP 409. Retiring a source SHALL be allowed, and so SHALL detaching a source from its metric type.

#### Scenario: Deleting a source is refused

- **WHEN** a leader deletes a metric without values that is the source of another metric's derivation
- **THEN** it is rejected with `metric.derivation_source` and HTTP 409, and both metrics are unchanged

#### Scenario: A retired source leaves the derivation missing a number

- **WHEN** a source metric is retired and a value is then derived at a later meeting
- **THEN** deriving is refused with `derivation.source_missing` against that source

#### Scenario: Detaching a source keeps the derivation

- **WHEN** a source metric linked to a type is detached from it
- **THEN** the derivation still reads that metric's numbers

### Requirement: A mean of one type takes that type

When a derived metric being created is a `mean` or a `weighted_mean` and every source is linked to the same metric type, the create dialog SHALL pre-select that type at its type step. The user SHALL be able to choose another type or none.

#### Scenario: A mean of three availability metrics

- **WHEN** a leader creates a `mean` of three teams' metrics, each linked to the type "Availability"
- **THEN** the type step has "Availability" chosen, and saving creates a metric linked to it

#### Scenario: The pre-selected type is cleared

- **WHEN** the leader clears the pre-selected type and continues
- **THEN** the details step asks for the unit, decimals and direction, pre-filled as when no type is shared

### Requirement: A derived metric's definition is pre-filled from its sources

When no type is chosen, the create dialog SHALL pre-fill the unit, decimals and direction of a derived metric where every source agrees on them. A `delta` SHALL take its source's direction only when it is `higher_is_better` or `lower_is_better`. A `sum` or a `delta` SHALL NOT take a type from its sources. Every pre-filled field SHALL stay editable.

#### Scenario: Sources that agree

- **WHEN** a leader creates a `sum` of two metrics both in "pcs" with 0 decimals and `lower_is_better`
- **THEN** the details step holds "pcs", 0 and `lower_is_better`, and no type is chosen

#### Scenario: Sources that disagree

- **WHEN** a leader creates a `mean` of a metric in "%" and one in "pct"
- **THEN** the unit field is empty, and the fields the sources agree on are filled

#### Scenario: A sum of one type takes no type

- **WHEN** a leader creates a `sum` of two metrics both linked to the type "Open bugs"
- **THEN** no type is pre-selected at the type step

#### Scenario: A delta of a band metric

- **WHEN** a leader creates a `delta` of a `within_band` metric
- **THEN** the unit and decimals are filled and no direction is chosen

### Requirement: A RAG metric is neither derived nor a source

The system SHALL refuse a derivation on a RAG metric, when it is added or later, against `derivation` with `derivation.rag_metric` and HTTP 409. It SHALL refuse a RAG metric named as a source of a `mean`, `sum`, `weighted_mean` or `delta` with `derivation_source.rag_metric` against that source. The source picker SHALL NOT offer a RAG metric. Only an aggregate of a colour kind reads RAG metrics, found by their type.

#### Scenario: A derivation on a RAG metric is refused

- **WHEN** a leader gives a RAG metric a `mean` derivation
- **THEN** it is rejected with `derivation.rag_metric` and HTTP 409, and the metric is unchanged

#### Scenario: A derived metric linked to a RAG type is refused

- **WHEN** a leader creates a metric linked to the type "RAG Status" with a `sum` derivation
- **THEN** it is rejected with `derivation.rag_metric`, and no metric is added

#### Scenario: A RAG source is refused

- **WHEN** a `mean` names a number metric and then a RAG metric as its sources
- **THEN** it is rejected with `derivation_source.rag_metric` against the second source

#### Scenario: The picker leaves RAG metrics out

- **WHEN** a leader adds a source and chooses a team whose board has a number metric and a RAG metric
- **THEN** only the number metric is offered

### Requirement: A derivation over all projects or products

The system SHALL accept, in place of named sources, an aggregate: all active projects or all active products of the board's team, and one metric type. A `number` type takes the kind `sum` or `mean`. A RAG type takes `colour_count` or `colour_percentage` and one colour. Setting one SHALL NOT need any metric of the type to exist. The metric SHALL be returned with its scope, type and colour.

#### Scenario: A sum over all projects

- **WHEN** a leader gives the board's metric "Total budget" the kind `sum` over all active projects and the type "Budget consumed"
- **THEN** it is returned with that kind, scope and type

#### Scenario: A percentage of red projects' statuses

- **WHEN** a leader gives a metric the kind `colour_percentage` over all active projects, the type "RAG Status" and the colour `red`
- **THEN** it is returned with that kind, scope, type and colour

#### Scenario: An aggregate with nothing to cover yet

- **WHEN** a leader sets an aggregate on a team with no project
- **THEN** it is accepted, and returned with no sources

#### Scenario: Named sources become an aggregate

- **WHEN** a leader changes a `sum` of two named metrics into a `sum` over all active projects
- **THEN** it is returned as the aggregate, and its recorded values are unchanged

### Requirement: An aggregate fits its kind and its type

The system SHALL refuse, with HTTP 422, an aggregate given beside named sources (`derivation_aggregate.with_sources`), a kind that does not fit the aggregate or its type's value domain (`derivation_aggregate.kind`), a colour kind without a colour (`derivation_aggregate.colour_required`), and a colour with any other kind (`derivation_aggregate.colour_not_allowed`). The metric SHALL be unchanged.

#### Scenario: An aggregate beside named sources

- **WHEN** a derivation carries both an aggregate and a source
- **THEN** it is rejected with `derivation_aggregate.with_sources` against `derivation.aggregate`

#### Scenario: No weights and no delta

- **WHEN** an aggregate is given the kind `weighted_mean` or `delta`
- **THEN** it is rejected with `derivation_aggregate.kind` against `derivation.kind`

#### Scenario: The kind does not fit the type

- **WHEN** an aggregate over a RAG type is given the kind `mean`, or one over a `number` type the kind `colour_count`
- **THEN** it is rejected with `derivation_aggregate.kind` against `derivation.kind`

#### Scenario: A colour kind with named sources

- **WHEN** a derivation of the kind `colour_count` names its sources
- **THEN** it is rejected with `derivation_aggregate.kind` against `derivation.kind`

#### Scenario: A colour is missing

- **WHEN** an aggregate of the kind `colour_percentage` has no colour
- **THEN** it is rejected with `derivation_aggregate.colour_required` against `derivation.aggregate.colour`

#### Scenario: A colour that has no meaning

- **WHEN** an aggregate of the kind `sum` is given a colour
- **THEN** it is rejected with `derivation_aggregate.colour_not_allowed` against `derivation.aggregate.colour`

### Requirement: The type an aggregate names

The system SHALL refuse an aggregate that names an unknown metric type with `metric_type.not_found` and HTTP 404, or a retired one with `metric_type.retired` and HTTP 409, against `derivation.aggregate.metric_type_id`. An aggregate whose type is retired later SHALL keep working, and SHALL accept other changes that keep the type.

#### Scenario: An unknown type

- **WHEN** an aggregate names a metric type that does not exist
- **THEN** it is rejected with `metric_type.not_found` against `derivation.aggregate.metric_type_id`

#### Scenario: A retired type is refused

- **WHEN** an aggregate is set over a retired metric type
- **THEN** it is rejected with `metric_type.retired` against `derivation.aggregate.metric_type_id`

#### Scenario: A type retired afterwards

- **WHEN** the type of a `sum` over all active projects is retired, and a leader then changes the kind to `mean`
- **THEN** the change is accepted, and the aggregate still derives a number

### Requirement: The sources an aggregate finds

Whenever an aggregate is read or derived, except as set below for a closed meeting, its sources SHALL be every metric linked to its type that is active on the board, hidden or not, and belongs to an active project, or product, of the team or is inherited with one. They SHALL be ordered by the project's code or the product's name, then by the metric's name. The active projects or products without such a metric, the team's own and those it inherits a metric of, SHALL be returned beside them.

#### Scenario: A new project is counted

- **WHEN** a project with a metric linked to "Budget consumed" is added after the aggregate was set
- **THEN** its metric is among the aggregate's sources without the aggregate being changed

#### Scenario: A closed project drops out

- **WHEN** one of three projects is made inactive
- **THEN** the aggregate's sources are the other two projects' metrics

#### Scenario: A retired metric drops out

- **WHEN** a project's metric of the type is retired on the board
- **THEN** it is not a source, and its project is returned as one without a metric of the type

#### Scenario: A detached metric drops out

- **WHEN** a project's metric is detached from the aggregate's type
- **THEN** it is no longer a source

#### Scenario: A hidden metric counts

- **WHEN** a project's metric of the type is hidden on the board
- **THEN** it is a source

#### Scenario: Only the scope and the team

- **WHEN** an aggregate covers all active projects, and metrics of its type also belong to a product of the team, to the board itself and to another team's project the board does not inherit
- **THEN** none of those three is a source

#### Scenario: A project without a metric of the type

- **WHEN** the active project "PRJ-050" has no metric of the type
- **THEN** it is returned as a project without one, and is not counted

#### Scenario: An inherited project's metric counts

- **WHEN** Zarząd's aggregate is the percentage of Red over all active projects of the type "RAG Status", and Zarząd inherits the "RAG Status" metric of CKI-P's project "PRJ-042"
- **THEN** that metric is among the sources, ordered by "PRJ-042" with Zarząd's own projects

#### Scenario: An inherited project without a metric of the type

- **WHEN** Zarząd inherits only the "Budget consumed" metric of CKI-P's project "PRJ-042", and its aggregate is over the type "RAG Status"
- **THEN** "PRJ-042" is returned as a project without a metric of the type, with its owning team

#### Scenario: An inherited metric retired by its owning team drops out

- **WHEN** CKI-P retires the "RAG Status" metric of "PRJ-042" that Zarząd inherits
- **THEN** it is not a source of Zarząd's aggregate

### Requirement: An aggregate at a closed meeting

When an aggregate is derived at a meeting that can no longer be edited, a metric with no value there SHALL be left out, neither a source nor missing, whenever it was added. A project or product added after the meeting's date SHALL NOT be returned as one without a metric of the type. At a meeting that can be edited, every metric found SHALL be a source, whenever it was added. Dates are on the organization's clock.

#### Scenario: A project added after a closed meeting

- **WHEN** an aggregate is derived at a closed meeting of 2026-10-07 where two projects' metrics have values, and a third project's metric was added on 2026-10-20
- **THEN** the number is derived from the two, and the third is neither a source nor missing

#### Scenario: A metric added later that has a value there

- **WHEN** a metric added on 2026-10-20 was given a value at the closed meeting of 2026-10-07 by an administrator's correction
- **THEN** it is a source at that meeting

#### Scenario: An older metric with no value at a closed meeting

- **WHEN** a project's metric added before the closed meeting of 2026-10-07 has no value there, its project having been inactive at the time and active again since
- **THEN** the number is derived from the metrics with values, and that one is neither a source nor missing

#### Scenario: A project added while the meeting can be edited

- **WHEN** a project's metric is added on Tuesday and has no value at Monday's meeting, which can still be edited
- **THEN** deriving at that meeting is refused, naming it as missing, as the board lists it

#### Scenario: A later project is not a gap

- **WHEN** a project without a metric of the type was added after the closed meeting an aggregate is derived at
- **THEN** it is not returned as a project without one

### Requirement: Derive an aggregate

The system SHALL derive an aggregate from its sources' values at the meeting being recorded. `sum` and `mean` SHALL follow the rules for named sources. `colour_count` SHALL be how many sources have the colour, and `colour_percentage` 100 times that divided by the number of sources, kept to 6 decimal places, rounding half to even. Every metric SHALL count as one, also when a project has several. The sources SHALL be returned with their number or RAG status.

#### Scenario: The sum over three projects

- **WHEN** a `sum` over all active projects is derived where three projects' metrics have 10, 20.5 and 5
- **THEN** the number returned is 35.5, with each of the three sources

#### Scenario: The mean over all products

- **WHEN** a `mean` over all active products is derived where two products' metrics have 90 and 95
- **THEN** the number returned is 92.5

#### Scenario: The count of one colour

- **WHEN** `colour_count` of `red` is derived where three projects are red, green and red
- **THEN** the number returned is 2, with each source's RAG status

#### Scenario: The percentage of one colour

- **WHEN** `colour_percentage` of `red` is derived where three projects are red, green and amber
- **THEN** the number returned is 33.333333

#### Scenario: None has the colour

- **WHEN** `colour_count` or `colour_percentage` of `red` is derived where every source is green
- **THEN** the number returned is 0

#### Scenario: A project with two metrics of the type

- **WHEN** `colour_percentage` of `red` is derived over four projects, three with one green metric and one with a green and a red one
- **THEN** the number returned is 20

### Requirement: An aggregate is strict about its sources

The system SHALL refuse to derive an aggregate while any source has no value at the meeting, with `derivation.source_missing` and one entry per missing source, naming its metric's identifier. An inherited source SHALL first fall back as the requirement on inherited sources sets. With no sources at all it SHALL refuse with `derivation.no_sources` and HTTP 409. A refusal SHALL return no number.

#### Scenario: Two projects without a value

- **WHEN** an aggregate is derived where two of its four sources have no value at the meeting
- **THEN** it is refused with one `derivation.source_missing` for each of the two, and no number is returned

#### Scenario: A comment is not a value

- **WHEN** a RAG source has only a comment at the meeting
- **THEN** deriving is refused, naming it as missing

#### Scenario: Nothing to derive from

- **WHEN** an aggregate is derived on a team none of whose active projects has a metric of the type
- **THEN** it is refused with `derivation.no_sources` and HTTP 409, and not answered with 0

#### Scenario: An inherited source with no value in either week

- **WHEN** an inherited source has no value in the week of the meeting nor in the week before
- **THEN** deriving is refused with `derivation.source_missing`, naming it

### Requirement: An aggregate holds nothing in place

A metric, project or product that an aggregate finds SHALL be deletable under the same rules as if no aggregate found it. Values recorded from an aggregate SHALL NOT change when its sources do.

#### Scenario: A source an aggregate found is deleted

- **WHEN** a project's metric without values, found by an aggregate and named by no derivation, is deleted
- **THEN** it is deleted, and the aggregate is returned without it

#### Scenario: A project closes after the value was recorded

- **WHEN** a `colour_count` was recorded as 2 at a meeting and one of those projects is then made inactive
- **THEN** the value at that meeting is still 2

### Requirement: The derivation editor sets an aggregate

The derivation editor SHALL offer, for "Sum" and "Mean", a choice between chosen metrics, all active projects and all active products, and, for the two colour kinds, the latter two only. An aggregate SHALL then ask for a metric type, offering the active types the kind can use and the one already set, and a colour kind for a colour. It SHALL NOT be saved while one is missing. All text SHALL be in the active language.

#### Scenario: A sum over all projects is set

- **WHEN** a leader chooses "Sum", "All active projects" and the type "Budget consumed", and saves
- **THEN** the aggregate is sent with no sources, and the metric's row reads as a sum over the active projects' "Budget consumed"

#### Scenario: A colour kind asks for a RAG type and a colour

- **WHEN** a leader chooses the percentage of a colour
- **THEN** no chosen metrics are offered, only RAG types are offered, and a colour is asked for

#### Scenario: A type is missing

- **WHEN** a leader chooses "Sum" and "All active projects" and moves on without choosing a type
- **THEN** the editor stays open and says a metric type must be chosen

#### Scenario: Changing the kind keeps what still fits

- **WHEN** a leader changes a `sum` over all active projects to the count of a colour
- **THEN** all active projects stays chosen, and the type, which the new kind cannot use, is cleared

### Requirement: An aggregate reads with its sources and its gaps

The metric settings page SHALL show an aggregate's kind, scope, type and, for a colour kind, its colour. On request it SHALL list the metrics found now, labelled with their project or product, and the active projects or products without a metric of the type.

#### Scenario: The sources and the gap are listed

- **WHEN** a viewer expands a `sum` over all active projects that finds metrics in "PRJ-042" and "PRJ-051" but none in "PRJ-050"
- **THEN** the first two metrics are listed, and "PRJ-050" is named as having no metric of the type

#### Scenario: Nothing is found

- **WHEN** the row of an aggregate with no sources is shown
- **THEN** it says that no metric of the type is found yet

### Requirement: An aggregate's definition is pre-filled

When an aggregate is being created, the create dialog SHALL pre-select its type for a `mean`. A `sum` SHALL take the type's unit, decimals and direction, and no type. A `colour_count` SHALL start with no unit and 0 decimals, and a `colour_percentage` with "%" and 0 decimals; both with `lower_is_better` for red, `higher_is_better` for green and no direction chosen for amber. Every pre-filled field SHALL stay editable.

#### Scenario: A mean over all projects takes the type

- **WHEN** a leader creates a `mean` over all active projects and the type "Availability"
- **THEN** the type step has "Availability" chosen

#### Scenario: A sum over all projects takes the definition

- **WHEN** a leader creates a `sum` over all active projects and a type in "pcs" with 0 decimals and `lower_is_better`
- **THEN** no type is pre-selected, and the details step holds "pcs", 0 and `lower_is_better`

#### Scenario: A percentage of red

- **WHEN** a leader creates a `colour_percentage` of red
- **THEN** the details step holds "%", 0 and `lower_is_better`

#### Scenario: A count of amber asks for a direction

- **WHEN** a leader creates a `colour_count` of amber
- **THEN** the details step has no direction chosen, and saving without one is held back

### Requirement: Derive an aggregate in the recording view

"Derive" SHALL work on an aggregate's row as on any derived metric's. The numbers used SHALL be named for a `sum` and a `mean`; for a colour kind, how many of the statuses found have the colour. The note SHALL also name the active projects or products without a metric of the type. A refusal SHALL name each metric without a value, labelled with its project or product, or say that no metric of the type is found.

#### Scenario: A count names what it counted

- **WHEN** a member derives a `colour_count` of red where 2 of 5 statuses are red
- **THEN** the number field holds 2, the message line says that 2 of 5 are red, and the row is saved

#### Scenario: A percentage names what it counted

- **WHEN** a member derives a `colour_percentage` of red where 1 of 4 statuses is red
- **THEN** the number field holds 25, and the message line says that 1 of 4 is red

#### Scenario: The note names the gap

- **WHEN** a member derives a `colour_count` of red where 2 of 5 statuses are red and the active project "PRJ-050" has no metric of the type
- **THEN** the message line says that 2 of 5 are red, and names "PRJ-050" as having no metric of the type

#### Scenario: A project without a status is named

- **WHEN** a member derives an aggregate while "PRJ-050 · Health" has no RAG status at the meeting
- **THEN** the number field is unchanged, and the message line says that "PRJ-050 · Health" has no status for that week

#### Scenario: No metric is found

- **WHEN** a member derives an aggregate that finds no metric
- **THEN** the number field is unchanged, and the message line says that no active project has a metric of the type

### Requirement: The recording view points out a stale aggregate

In the recording view of a meeting that can be edited, an aggregate's row SHALL say what its sources give now when that differs from the number recorded. The two SHALL be compared as the metric's decimals show them. Nothing SHALL be said while no number is recorded or a source has no value. The recorded number SHALL change only when someone records it.

#### Scenario: A status changes after deriving

- **WHEN** a `colour_count` of red is recorded as 1 and a member then records another project as red
- **THEN** the aggregate's row says that the statuses now give 2, with "Derive" on the row, and 1 stays recorded

#### Scenario: Deriving again clears it

- **WHEN** the member then chooses "Derive" on that row
- **THEN** 2 is recorded, and the row no longer says what the statuses give

#### Scenario: A difference too small to show

- **WHEN** 33 is recorded for a percentage shown with 0 decimals whose sources give 33.333333
- **THEN** nothing is said

#### Scenario: Nothing to compare

- **WHEN** an aggregate has no number recorded, or one of its sources has no value
- **THEN** nothing is said until "Derive" is chosen

#### Scenario: Only while the meeting can be edited

- **WHEN** the recording view shows a closed meeting whose aggregate no longer matches its sources
- **THEN** the row says nothing, and the metric detail explains the difference

### Requirement: The metric detail lists an aggregate's sources

The sources section of an aggregate's detail SHALL list each source, labelled with its project or product, with its number or its RAG status in words, and name the active projects or products without a metric of the type. It SHALL say that it works with what is active today. When the result differs from the number recorded, it SHALL say that the values or the active projects or products have changed since.

#### Scenario: RAG statuses are listed in words

- **WHEN** a viewer opens the sources section of a `colour_count` in Polish
- **THEN** each source is listed with its status in words, in Polish, followed by the derived number

#### Scenario: A project added since

- **WHEN** a project with a metric of the type is added, and the sources section is opened for an earlier closed meeting
- **THEN** the sources of that meeting are listed without it, with their result, and nothing is reported missing

#### Scenario: A project closed since

- **WHEN** a `colour_count` was recorded as 2 at a past meeting, one of those projects was made inactive, and the sources section is opened
- **THEN** it shows 1 as the result now, says that the values or the active projects have changed since 2 was recorded, and 2 stays recorded

### Requirement: An inherited source falls back to the week before

An aggregate SHALL read an inherited source at its owning team's latest meeting in the same ISO week as the meeting being recorded. Without a value there, it SHALL read it at the owning team's latest meeting in the ISO week before, and return that source marked as a fallback with the date it comes from. The board's own sources and every named source SHALL NOT fall back.

#### Scenario: A value of the same week

- **WHEN** Zarząd's aggregate is derived at its meeting of 2026-10-14, and CKI-P recorded Red for an inherited source at its meeting of 2026-10-13
- **THEN** that source counts as Red, from 2026-10-13, not marked as a fallback

#### Scenario: The week before

- **WHEN** CKI-P recorded nothing for an inherited source in the week of 2026-10-14, and Green at its meeting of 2026-10-06
- **THEN** that source counts as Green, marked as a fallback from 2026-10-06

#### Scenario: The board's own source does not fall back

- **WHEN** one of Zarząd's own projects has no status at the meeting of 2026-10-14, and had Green the week before
- **THEN** deriving is refused, naming it as missing

#### Scenario: A named source of another team does not fall back

- **WHEN** a `mean` names CKI-P's metric "OTIF-Etap" directly, and CKI-P recorded it only the week before
- **THEN** deriving is refused with `derivation.source_missing`

#### Scenario: A closed meeting with nothing in either week

- **WHEN** an aggregate is derived at a closed meeting, and an inherited source has no value in that week nor in the week before
- **THEN** it is left out, as a source with no value at a closed meeting is

### Requirement: A fallback is saved with the derived number

A value recorded for an aggregate MAY carry the fallbacks it was derived with, and SHALL be stored with them. Each SHALL name an inherited source the aggregate finds, with a value at its owning team's meeting in the ISO week before and none in the meeting's week, else the write SHALL be refused with `metric_value.fallback_invalid` and HTTP 422. A write repeating the stored fallbacks with the same number SHALL keep them; one without fallbacks SHALL clear them.

#### Scenario: A fallback is saved

- **WHEN** a member saves the number derived with one fallback, from CKI-P's meeting of 2026-10-06
- **THEN** the recorded value is returned with that fallback, naming the metric, its team and 2026-10-06

#### Scenario: The number does not change by itself

- **WHEN** CKI-P records the missing status of 2026-10-13 after Zarząd saved the number
- **THEN** Zarząd's recorded number and its fallback are unchanged until it is derived and saved again

#### Scenario: A typed number clears the fallback

- **WHEN** a member types a number over a value saved with a fallback
- **THEN** the value has no fallback any more

#### Scenario: A fallback that is not one

- **WHEN** a write names as a fallback a metric of Zarząd's own, or a meeting of CKI-P in the same week
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422, and nothing is recorded

#### Scenario: A fallback on a metric that is not an aggregate

- **WHEN** a write for a metric with named sources carries a fallback
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422

#### Scenario: A fallback that was not read

- **WHEN** a write names as a fallback CKI-P's meeting of 2026-10-06 where the source has no value, or a source that has a value at CKI-P's meeting of 2026-10-13
- **THEN** it is refused with `metric_value.fallback_invalid` and HTTP 422

#### Scenario: A stored fallback is kept with its number

- **WHEN** Zarząd stops inheriting the source of a saved fallback, and a member then changes only the comment, sending the stored fallback with the same number
- **THEN** the comment is saved and the fallback is kept

### Requirement: A fallback's source can still be deleted

Deleting the meeting or the metric a saved fallback names SHALL delete that fallback with it, and leave the number it was saved with unchanged. The owning team SHALL NOT be refused a deletion because of another board's saved fallback.

#### Scenario: The source meeting is deleted

- **WHEN** CKI-P clears its value of 2026-10-06, which Zarząd's number was saved with as a fallback, and deletes that meeting
- **THEN** the meeting is deleted, and Zarząd's number is unchanged and has no fallback

### Requirement: A saved fallback is shown with the value

Wherever a value saved with fallbacks is shown, on the board's tile, in the recording view and in the metric detail, a warning SHALL say that it uses values from the week before and name each metric with its team and the date its value comes from, in words and not by colour alone. All text SHALL be in the active language.

#### Scenario: The tile warns

- **WHEN** Zarząd's percentage of Red was saved with a fallback for "PRJ-042 · RAG Status" from CKI-P's meeting of 2026-10-06
- **THEN** its tile carries a warning reading that it uses a value from the week before: "PRJ-042 · RAG Status" of CKI-P, from 06.10.2026

#### Scenario: Deriving shows the fallback before saving

- **WHEN** a member derives an aggregate in the recording view and one inherited source falls back
- **THEN** the row names that source and the date its value comes from before the number is saved

#### Scenario: The detail names the fallback

- **WHEN** the metric detail of a value saved with a fallback is opened
- **THEN** its values grid marks that meeting's value with the same warning

### Requirement: A named source is on its owning team's board

A derivation's named source SHALL be a metric placed on its owning team's board, named with that team. Naming as a source a board that only inherits the metric SHALL be refused with `derivation_source.not_found` and HTTP 422.

#### Scenario: An inherited placement is not a source

- **WHEN** a leader gives a metric the kind `mean` with the source "OTIF-Etap" on Zarząd's board, which inherits it from CKI-P
- **THEN** it is refused with `derivation_source.not_found` and HTTP 422

#### Scenario: The owning team's board is

- **WHEN** the leader names "OTIF-Etap" on CKI-P's board instead
- **THEN** the derivation is set
