# rag-metrics Specification

## Purpose

Lets a team record the health of something it follows, a project above all, as Red, Amber or Green, as a value of its own rather than a number or a colour set over one.

## Requirements

### Requirement: A RAG metric's definition

A RAG metric SHALL be a metric linked to a metric type whose value domain is `rag`, on a board or in a project or product. Its unit SHALL be empty, its decimals 0, and it SHALL have no direction. A metric given the domain `rag` without a type SHALL be refused against `metric_type_id` with `metric.rag_type_required` and HTTP 409. In everything else it SHALL follow the rules for any linked metric.

#### Scenario: A RAG metric is added to a project

- **WHEN** a leader adds the metric "Health" linked to the type "RAG Status" to the project "PRJ-042"
- **THEN** it is returned with the value domain `rag`, no unit, no direction and no threshold, belonging to "PRJ-042" and marked hidden on the board

#### Scenario: A RAG metric takes its type's name

- **WHEN** a leader creates a metric linked to the type "RAG Status" giving no name
- **THEN** it is returned named "RAG Status", linked to that type, with the value domain `rag`

#### Scenario: A RAG metric without a type is refused

- **WHEN** a metric is added with the value domain `rag` and no metric type
- **THEN** it is rejected with `metric.rag_type_required` against `metric_type_id`, and no metric is added

### Requirement: The value domain is fixed

The system SHALL refuse a change of a metric's or a metric type's value domain with `metric_domain.immutable` and HTTP 409. Every metric and metric type that existed before value domains SHALL have the domain `number`.

#### Scenario: Changing the domain is refused

- **WHEN** a request changes a `number` metric's value domain to `rag`
- **THEN** it is rejected with `metric_domain.immutable` against `value_domain`, and the metric is unchanged

#### Scenario: Existing metrics hold numbers

- **WHEN** a database with metrics, types and recorded values is upgraded
- **THEN** every metric and type has the value domain `number`, and every value and status is as before

### Requirement: RAG has no threshold

The system SHALL refuse a threshold version for a RAG metric type with `threshold.rag_type` and HTTP 409. One recorded for a RAG metric through its board SHALL be refused with `metric.type_linked`, as for any linked metric.

#### Scenario: A threshold on a RAG type

- **WHEN** an administrator records a threshold version for the type "RAG Status"
- **THEN** it is rejected with `threshold.rag_type`, and no version is added

#### Scenario: A threshold on a RAG metric

- **WHEN** a leader records a threshold version for a RAG metric
- **THEN** it is rejected with `metric.type_linked`, and no version is added

### Requirement: Record a RAG value

The system SHALL record for a RAG metric at a meeting one of `green`, `amber` and `red`, or none, with an optional comment, under the rules for recording any value. Red and Amber SHALL need a non-blank comment, refused otherwise with `metric_value.comment_required`.

#### Scenario: Green without a comment

- **WHEN** a member records `green` with no comment for a RAG metric
- **THEN** it is recorded, and its status is green, not marked as set by hand

#### Scenario: Red with a comment

- **WHEN** a member records `red` with the comment "Supplier is two weeks late"
- **THEN** it is recorded with that comment, and its status is red

#### Scenario: Red or Amber without a comment

- **WHEN** a member records `red`, or `amber`, with a blank comment
- **THEN** it is rejected with `metric_value.comment_required` against `comment`, and the value is unchanged

#### Scenario: A RAG value is cleared

- **WHEN** a member records no status and no comment where a RAG value was recorded
- **THEN** the metric has no value at that meeting, and its status is `no_data`

### Requirement: A value fits its metric's domain

The system SHALL refuse a number or a colour set by hand for a RAG metric, and a RAG value for a `number` metric, with `metric_value.wrong_domain` and HTTP 409 against the field given. A write for a RAG metric that leaves the RAG value out, rather than sending it as null, SHALL be refused the same way against `rag`.

#### Scenario: A number for a RAG metric

- **WHEN** the number 3 is recorded for a RAG metric
- **THEN** it is rejected with `metric_value.wrong_domain` against `value`, and nothing is recorded

#### Scenario: A colour set by hand for a RAG metric

- **WHEN** a colour set by hand is sent for a RAG metric
- **THEN** it is rejected with `metric_value.wrong_domain` against `manual_status`

#### Scenario: A RAG value for a number metric

- **WHEN** the RAG value `green` is recorded for a `number` metric
- **THEN** it is rejected with `metric_value.wrong_domain` against `rag`

#### Scenario: A write that leaves the RAG value out

- **WHEN** a RAG metric is `green` at a meeting and a write carries a comment but no RAG value field
- **THEN** it is rejected with `metric_value.wrong_domain` against `rag`, and the value stays `green`

### Requirement: A RAG value is corrected like any other

The system SHALL freeze and correct a RAG value as any value. The correction log SHALL hold the previous and the new RAG value.

#### Scenario: A frozen RAG value is corrected

- **WHEN** an administrator corrects a frozen `green` to `amber` with a comment and the reason "Reported too late"
- **THEN** the value is amber, and the log holds `green`, `amber`, the reason, the author and the time

### Requirement: A RAG value counts as recorded

The system SHALL count a RAG metric as recorded at a meeting once it has a RAG value there: in the board's completeness, in who owes data and in the dashboard's counts. A comment alone SHALL NOT count.

#### Scenario: A RAG value completes the recording

- **WHEN** the only missing metric of a meeting is a RAG metric owned by `anna@example.com`, who has answered the pulse check, and `green` is recorded for it
- **THEN** the board reports every metric recorded, nobody owes data, and the dashboard's row for that meeting counts the metric as recorded

#### Scenario: A comment alone leaves it missing

- **WHEN** a RAG metric has only a comment at a meeting
- **THEN** it is listed as missing

### Requirement: The board compares RAG values

The system SHALL return, for a RAG metric on a meeting's board, its RAG value, those at the team's previous meeting and four meetings earlier, and whether each change since is an improvement: green is better than amber, and amber than red. The same value SHALL be neither. No numeric change SHALL be returned.

#### Scenario: Better since the previous meeting

- **WHEN** a RAG metric is amber at a meeting and was red at the previous one
- **THEN** the board returns `red` as the previous value and marks the change as an improvement

#### Scenario: The same as before

- **WHEN** a RAG metric is green at a meeting and was green at the previous one
- **THEN** the board marks the change as neither an improvement nor a decline

#### Scenario: Nothing to compare

- **WHEN** the previous meeting has no RAG value for the metric
- **THEN** no previous value and no improvement are returned, even if an earlier meeting has one

### Requirement: A RAG metric's tile

The tile of a RAG metric SHALL show its status in words in place of a number, or a dash when there is none, in the active language.

#### Scenario: A red tile in Polish

- **WHEN** the board shows a RAG metric that is red, in Polish
- **THEN** its tile shows "Czerwony" in place of a number

#### Scenario: No status yet

- **WHEN** a RAG metric has no value at the meeting shown
- **THEN** its tile shows a dash

### Requirement: A RAG metric's charts

The sparkline and the trend chart of a RAG metric SHALL plot three levels, Red lowest and Green highest, each point in its status colour. A meeting without a value SHALL leave a gap. The trend chart SHALL name the levels in words and draw no threshold or target value. The values grid SHALL give the status in words as the value.

#### Scenario: The trend names its levels

- **WHEN** the detail of a RAG metric recorded green, red and amber at three meetings is opened
- **THEN** the chart shows three points at the levels named Green, Red and Amber, with no threshold line, and the grid lists those words as the values

#### Scenario: A meeting without a value

- **WHEN** the metric has no value at a meeting between two that have one
- **THEN** the chart has no point there

### Requirement: Recording a RAG value in the recording view

The recording view SHALL offer, for a RAG metric, a list of no status, Green, Amber and Red in place of the number field, and no list for a colour set by hand. It SHALL start at no status where nothing is recorded, with the previous meeting's status named as another metric's previous number is.

#### Scenario: Green is recorded at once

- **WHEN** a member chooses "Green" on a RAG metric's row and leaves the field
- **THEN** it is recorded, and the row says it was saved

#### Scenario: The week starts without a status

- **WHEN** the recording view is opened for a meeting with no value for a RAG metric that was red at the previous one
- **THEN** its list shows no status and its comment is empty, and the row names "Red" as the previous value

#### Scenario: No Status list

- **WHEN** the recording view is opened for a board with a RAG metric
- **THEN** its row has one list, named after the metric, and shows the status badge in the Status column

### Requirement: Red and Amber wait for their comment

While a RAG metric's row has Red or Amber chosen and no comment, the recording view SHALL record nothing and SHALL say on the row's message line that a comment is needed.

#### Scenario: Red waits for its comment

- **WHEN** a member chooses "Red" on a row with no comment and leaves the field
- **THEN** nothing is recorded, and the row says a comment is needed

#### Scenario: The comment completes it

- **WHEN** the member then types a comment and leaves the field
- **THEN** red is recorded with that comment, and the message is gone

### Requirement: The meaning of the chosen colour is shown

Where its type says what a colour means, the interface SHALL show that text, as written, for the colour chosen on a RAG metric's row in the recording view, and for the colour of its tile in the badge's tooltip. Without a text it SHALL show nothing in its place.

#### Scenario: The meaning is shown while recording

- **WHEN** a member chooses "Amber" for a metric whose type says of amber "At risk, the team can recover it"
- **THEN** that text is shown on the row's message line

#### Scenario: A colour without a meaning

- **WHEN** a member chooses "Green" for a metric whose type says nothing of green
- **THEN** no meaning is shown

### Requirement: Creating a RAG metric in the interface

The create dialog SHALL offer RAG types at its type step, named as a RAG status, except when the source is a derivation. With a RAG type chosen, the details step SHALL show the meanings of its colours, where it has any, and no unit, decimals, direction or threshold. The settings page SHALL name a RAG metric "RAG status" where it names another's unit and direction.

#### Scenario: A RAG metric is created in the dialog

- **WHEN** a leader chooses Custom, then the type "RAG Status", names the metric "Team health" and saves
- **THEN** no unit, decimals or direction was asked for or shown, and the board lists "Team health" linked to "RAG Status"

#### Scenario: A derived metric holds a number

- **WHEN** a leader chooses Derivation as the source and completes it
- **THEN** the type step offers no RAG type

#### Scenario: The settings page names a RAG metric

- **WHEN** the metric settings page lists a RAG metric
- **THEN** its row reads "RAG status" and names no unit, direction or threshold
