# Spec Delta

## ADDED Requirements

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

Whenever an aggregate is read or derived, except as set below for a closed meeting, its sources SHALL be every metric linked to its type that belongs to an active project, or product, of the team and is not retired, a metric hidden on the board included. They SHALL be ordered by the project's code or the product's name, then by the metric's name. The active projects or products without such a metric SHALL be returned beside them.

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

- **WHEN** an aggregate covers all active projects, and metrics of its type also belong to a product of the team, to the board itself and to another team's project
- **THEN** none of those three is a source

#### Scenario: A project without a metric of the type

- **WHEN** the active project "PRJ-050" has no metric of the type
- **THEN** it is returned as a project without one, and is not counted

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

The system SHALL refuse to derive an aggregate while any source has no value at the meeting, with `derivation.source_missing` and one entry per missing source, naming its metric's identifier. With no sources at all it SHALL refuse with `derivation.no_sources` and HTTP 409. A refusal SHALL return no number.

#### Scenario: Two projects without a value

- **WHEN** an aggregate is derived where two of its four sources have no value at the meeting
- **THEN** it is refused with one `derivation.source_missing` for each of the two, and no number is returned

#### Scenario: A comment is not a value

- **WHEN** a RAG source has only a comment at the meeting
- **THEN** deriving is refused, naming it as missing

#### Scenario: Nothing to derive from

- **WHEN** an aggregate is derived on a team none of whose active projects has a metric of the type
- **THEN** it is refused with `derivation.no_sources` and HTTP 409, and not answered with 0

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

## MODIFIED Requirements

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
