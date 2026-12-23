## Purpose

Records the value of each of a board's metrics at each meeting, decides which meetings can still be edited, and presents the values as the board, the recording view and each metric's trend.

## Requirements

### Requirement: Only the latest held and the next meeting can be edited

The system SHALL accept values only at a team's latest meeting dated today or earlier and at its first meeting dated after today, in Europe/Warsaw. A value at any other meeting is frozen. Recording one SHALL be rejected with `metric_value.meeting_frozen`, unless it is an administrator's correction.

#### Scenario: Values are typed in before the meeting

- **WHEN** today is Monday, the team's next meeting is on Wednesday and its last was the previous Wednesday
- **THEN** values can be recorded at both of those meetings

#### Scenario: A correction the day after

- **WHEN** today is Thursday, the team met yesterday, and next week's meeting is already opened
- **THEN** values can still be recorded at yesterday's meeting

#### Scenario: An older meeting is frozen

- **WHEN** a member records a value at a meeting earlier than the team's latest meeting dated today or earlier
- **THEN** it is rejected with `metric_value.meeting_frozen` and HTTP 409, and the value is unchanged

#### Scenario: Meetings prepared further ahead are frozen until their turn

- **WHEN** a member records a value at the team's second meeting after today
- **THEN** it is rejected with `metric_value.meeting_frozen`

### Requirement: An administrator corrects a frozen value

The system SHALL accept a value at a frozen meeting only as a correction carrying a non-blank reason. Without one, it SHALL be rejected with `metric_value_reason.blank`. Each correction SHALL be logged, never edited or deleted, with the previous and the new value, the reason, who made it and when.

#### Scenario: A frozen value is corrected

- **WHEN** a frozen value of 12 is corrected to 13 with the reason "Late invoice booked"
- **THEN** the value is 13, and the log for that metric holds the previous value 12, the new value 13, the reason, the author and the time

#### Scenario: A correction without a reason

- **WHEN** a frozen value is corrected with a blank reason
- **THEN** it is rejected with `metric_value_reason.blank` against `reason`, and the value is unchanged

#### Scenario: An edit inside the window is not logged as a correction

- **WHEN** a value is changed at a meeting that can still be edited
- **THEN** no correction is logged

### Requirement: The board of a meeting

The system SHALL return, for a meeting, each active metric with:

- its value and its status;
- whether the colour was set by hand;
- its comment;
- the threshold in force;
- the number recorded at the team's previous meeting, and the change since then;
- whether that change is an improvement;
- the number recorded at the team's meeting four meetings earlier, the change since then, and whether that change is an improvement;
- its values over the team's last 12 meetings.

It SHALL also return whether the meeting can be edited.

#### Scenario: The change since the previous meeting

- **WHEN** a `higher_is_better` metric is 90 at a meeting and was 85 at the team's previous meeting
- **THEN** the board shows a change of +5, marked as an improvement

#### Scenario: Lower is better reads the change the other way

- **WHEN** a `lower_is_better` metric is 3 at a meeting and was 4 at the previous one
- **THEN** the change is −1, marked as an improvement

#### Scenario: A band metric has no better direction

- **WHEN** a `within_band` metric changes between meetings
- **THEN** the change is shown, marked as neither an improvement nor a decline

#### Scenario: No number at the previous meeting

- **WHEN** the team's previous meeting has no number for a metric
- **THEN** no change is shown for it, even if an earlier meeting has one

#### Scenario: The change since four meetings earlier

- **WHEN** a `lower_is_better` metric is 6 at a meeting and was 9 at the team's meeting four meetings before it
- **THEN** the board returns 9 as the number four meetings earlier and a change of −3 since then, marked as an improvement

#### Scenario: Four meetings earlier counts meetings, not weeks

- **WHEN** a team skipped two weeks among its last five meetings
- **THEN** the number four meetings earlier is the one recorded at the fourth meeting before the one shown, not at the meeting four weeks before it

#### Scenario: Fewer than four earlier meetings

- **WHEN** a team has held only three meetings before the one shown, or its meeting four meetings earlier has no number for a metric
- **THEN** no change since four meetings earlier is returned for that metric

#### Scenario: Retired metrics are left off

- **WHEN** a board with a retired metric is requested for a meeting
- **THEN** the retired metric is not among the returned metrics

### Requirement: How complete a meeting's recording is

The system SHALL return, with a meeting's board, how many active metrics have a value recorded at that meeting, a number or for a RAG metric its RAG value, out of how many there are, and the metrics still without one, each with its owner if it has one. A metric hidden on the board is active and SHALL be counted. An inherited metric SHALL NOT be counted, nor listed as missing.

#### Scenario: Recording is partly done

- **WHEN** a board has 14 active metrics, 12 have a number at a meeting, and one of the 2 missing has an owner
- **THEN** the board reports 12 of 14, and lists the 2 missing metrics, one with its owner

#### Scenario: A hidden metric counts towards completeness

- **WHEN** a board has three shown metrics with a number at a meeting and one hidden metric without one
- **THEN** the board reports 3 of 4 recorded, with the hidden metric listed as missing

#### Scenario: A RAG metric without a value is missing

- **WHEN** a board has one metric with a number and one RAG metric without a RAG value at a meeting
- **THEN** the board reports 1 of 2 recorded, with the RAG metric listed as missing

#### Scenario: An inherited metric is not counted

- **WHEN** a board has two metrics of its own, both with a number at a meeting, and an inherited metric whose owning team recorded nothing that week
- **THEN** the board reports 2 of 2 recorded, and lists no missing metric

### Requirement: A metric's trend

The system SHALL return, for a metric, every meeting of its team in date order. Each SHALL carry the metric's number there, or none, its status and the threshold in force, together with the metric's correction log.

#### Scenario: A trend spans a threshold change

- **WHEN** a metric's trend is requested across meetings either side of a new threshold version
- **THEN** each meeting carries the threshold in force on its own date

#### Scenario: Skipped meetings leave no gap

- **WHEN** a team did not meet in one week
- **THEN** the trend has no entry for that week, since only meetings that exist are returned

### Requirement: The board page

The system SHALL present a team's board at the team's own address. It SHALL show one meeting's metrics as tiles under the board's groups, in the board's order, with the ungrouped metrics last under a heading of their own and a group that shows no metric left out, each tile with its value, its status badge, its two change indicators and sparkline. A metric hidden on the board SHALL have no tile, and a group whose metrics are all hidden SHALL be left out. It SHALL move between the team's meetings, opening at its first meeting dated today or later, or else its latest. All text SHALL be in the active language.

#### Scenario: The board opens on the coming meeting

- **WHEN** a team's board is opened on a Monday before that week's Wednesday meeting
- **THEN** the board shows the Wednesday meeting

#### Scenario: Colour is never the only signal

- **WHEN** a tile is red, amber or green, or its colour was set by hand
- **THEN** the status and the set-by-hand mark are also given in words

#### Scenario: A board without metrics

- **WHEN** the board of a team with no metrics is opened
- **THEN** the board says no metrics are defined yet and, to a viewer who may configure the board, links to the metric settings

#### Scenario: Tiles follow the board's layout

- **WHEN** a board with the groups "Finance" then "Quality", "Quality" holding "Defects" then "Bugs", one ungrouped metric "Morale" and an empty group "Delivery" is opened at a meeting
- **THEN** the tiles are shown under "Finance", then "Quality" with "Defects" before "Bugs", then "Morale" under the ungrouped heading, and no heading "Delivery" is shown

#### Scenario: A hidden metric has no tile

- **WHEN** a board whose group "Headcount" holds the hidden metric "Zatrudnienie" and the shown metric "Zatrudnienie delta" is opened at a meeting where both have a number
- **THEN** only the tile "Zatrudnienie delta" is shown under "Headcount"

#### Scenario: A group of hidden metrics is left out

- **WHEN** a board's group holds only hidden metrics
- **THEN** the board shows no heading for that group

### Requirement: The recording view

The system SHALL present, for a meeting that can be edited, a table listing every active metric with its threshold in force, one row per metric and one column each for the metric, its number, its status set by hand, its comment and whether it was saved. The metrics SHALL be listed under the board's groups, in the board's order, the ungrouped ones last under a heading of their own. A metric hidden on the board SHALL be listed like any other, under its group. For each it SHALL show the previous meeting's number and fields for the number, the comment and a colour set by hand, headed by how complete the recording is. A row's message SHALL be shown on a line of its own under the row, as wide as the table. Numbers SHALL be entered and shown in the active language's format.

#### Scenario: A number is typed in the Polish format

- **WHEN** a member types `95,3` into a metric's number while the interface is in Polish
- **THEN** 95.3 is recorded, and shown as `95,3`

#### Scenario: A hidden metric is recorded

- **WHEN** the recording view is opened for a meeting of a board with a hidden metric
- **THEN** the hidden metric has its row with fields for the number, the status and the comment, and a number typed there is recorded

#### Scenario: A frozen meeting is read-only

- **WHEN** the recording view is opened for a meeting that cannot be edited, by someone who is not an administrator
- **THEN** the values are shown without fields to change them

#### Scenario: The fields line up in columns

- **WHEN** the recording view is displayed for metrics whose names and units differ in length
- **THEN** it is a table with the column headers Metric, Value, Status, Comment and a column for the row's state, and every metric's number field, status list and comment field sit in the same column as the others'

#### Scenario: Each field is named after its metric

- **WHEN** the recording view is displayed
- **THEN** no field label is repeated on each row, and each metric's number field, status list and comment field has an accessible name that includes the metric's name

#### Scenario: A frozen meeting uses the same columns

- **WHEN** the recording view is opened read-only for a meeting that cannot be edited
- **THEN** its values are shown in the same table columns as when they can be edited

#### Scenario: A narrow screen stacks each metric

- **WHEN** the recording view is displayed narrower than 40rem
- **THEN** each metric is shown as a card with its fields stacked and labelled, and the page does not scroll sideways

#### Scenario: The metrics are listed under their groups

- **WHEN** the recording view is opened for a board with the groups "Delivery" and "Quality", in that order, and one ungrouped metric
- **THEN** the table lists the metrics of "Delivery" under its heading, then those of "Quality" under its heading, each in the board's order, then the ungrouped metric under the heading for metrics in no group

#### Scenario: A hidden metric is listed under its group

- **WHEN** the recording view is opened for a board whose group "Quality" holds a hidden metric and a shown one
- **THEN** both are listed under the heading "Quality", in the board's order

#### Scenario: A group with only hidden metrics

- **WHEN** a group's metrics are all hidden on the board
- **THEN** the board shows no section for the group, and the recording view lists the group with its metrics

#### Scenario: A metric's details stay on one line

- **WHEN** the recording view is displayed in a window 1280 pixels wide for a metric whose threshold and previous number together take 60 characters
- **THEN** the metric's threshold and previous number are shown on one line

#### Scenario: A row's message spans the table

- **WHEN** a number that is not a number is typed into a row and the field is left
- **THEN** the message is shown on a line under that row, as wide as the table, and the row's other cells keep their width

### Requirement: The metric detail

The system SHALL present, for a metric, a trend chart over the team's meetings. The chart SHALL show each number coloured by its status, the threshold in force as a stepped line or band, and the target value in force, where the version has one, as a stepped line of its own. The detail SHALL also list the recorded values with their comments, the threshold history and the correction log.

#### Scenario: The chart shows a threshold change as a step

- **WHEN** the detail of a metric whose threshold changed between two meetings is opened
- **THEN** the threshold line steps at the meeting from which the new version applies

#### Scenario: The chart shows the target value

- **WHEN** the detail of a metric is opened whose target value was 376 until a version with the target value 395 took effect
- **THEN** the chart draws the target value as a line at 376 that steps to 395 at the meeting from which the new version applies, and the threshold zones step with it

### Requirement: The recording view has its own address

The system SHALL keep in the board's address whether the recording view of the meeting shown is open, so that it can be opened directly and survives a reload. An address asking for the recording view of a meeting that cannot be edited SHALL open it read-only, as the recording view does for such a meeting.

#### Scenario: The recording view is opened from its address

- **WHEN** a member opens the address of a team's board naming next Wednesday's meeting and the recording view
- **THEN** the board is displayed on next Wednesday's meeting with the recording view open, ready for values

#### Scenario: The recording view survives a reload

- **WHEN** a member opens the recording view on the board and the address is reloaded
- **THEN** the board opens again on the same meeting with the recording view open

#### Scenario: Closing the recording view updates the address

- **WHEN** a member leaves the recording view for the tiles
- **THEN** the address no longer asks for the recording view

### Requirement: The board's meeting navigator

The system SHALL place the control for the previous meeting, the chooser of the meeting shown and the control for the next meeting on one line, the chooser no wider than its longest meeting label needs. They SHALL wrap onto separate lines only in a window too narrow to hold them side by side.

#### Scenario: The navigator stays on one line

- **WHEN** a team's board is opened in a window 1280 pixels wide
- **THEN** the previous control, the meeting chooser and the next control are on one line, and the chooser is narrower than the board's tile column

### Requirement: The problems and tasks column is wider

The system SHALL keep the board within the same maximum width as the other pages, so a wide window centres it rather than stretching the metrics and the problems and tasks apart, and SHALL give the problems and tasks beside the tiles a column 20% wider than the other pages' side columns, between 21.6rem and 31.2rem. While the values are listed, the listing SHALL take the board's full width.

#### Scenario: The problems and tasks column is wider

- **WHEN** a team's board is opened in a window 1920 pixels wide
- **THEN** the problems and tasks column is 31.2rem wide and the board is no wider than the dashboard

#### Scenario: The recording view takes the full width

- **WHEN** a member opens the recording view in a window 1920 pixels wide
- **THEN** no problems and tasks column is shown, and the recording table is as wide as the board

### Requirement: The view switch counts the recorded metrics

The system SHALL caption the board's switch to the metrics with how many active metrics have a value recorded at the meeting shown out of how many there are, as the switch to the pulse check is captioned with the answers received out of the members.

#### Scenario: The metrics switch shows the count

- **WHEN** the board of a meeting with 14 active metrics, 12 of them with a number, is displayed in English
- **THEN** the switch to the metrics reads "Metrics 12/14"

#### Scenario: The count follows a recorded value

- **WHEN** a member records a number for one of the two missing metrics at that meeting
- **THEN** the switch to the metrics reads "Metrics 13/14" without reloading the page

#### Scenario: The count follows a RAG value

- **WHEN** a member records `green` for a missing RAG metric at a meeting reading "Metrics 12/14"
- **THEN** the switch to the metrics reads "Metrics 13/14" without reloading the page

### Requirement: The recording view's fields

The system SHALL size a metric's number field for ten characters. On the row of a metric that holds a number, the colour set by hand SHALL be chosen from a list of four options, Automatic, Green, Amber and Red, in that order, captioned "Status". The list SHALL show Automatic unless a colour was set by hand; Automatic means no colour set by hand. Green, Amber and Red SHALL each be shown in their status colour in the list and once chosen, and named in words. Choosing green, amber or red SHALL still need the comment the value rule asks for.

#### Scenario: A status is set by hand with the toggle

- **WHEN** a member chooses "Red" from a metric's status list, types a comment and leaves the row
- **THEN** the value is recorded with red set by hand, and the list shows "Red" as chosen

#### Scenario: The list defaults to Automatic

- **WHEN** the recording view is displayed for a metric whose colour was not set by hand
- **THEN** its status list shows "Automatic", and offers Automatic, Green, Amber and Red in that order

#### Scenario: The colours are shown in colour

- **WHEN** a metric's status list is displayed and "Amber" is chosen
- **THEN** the Green, Amber and Red options are each drawn in their status colour, the list shows "Amber" in the amber status colour, Automatic is drawn in the ink colour, and each meets 4.5:1 against its background in both themes

#### Scenario: Automatic clears a status set by hand

- **WHEN** a member chooses "Automatic" on a metric whose colour was set by hand and leaves the row
- **THEN** the value is recorded with no colour set by hand, and its status is computed from its threshold

#### Scenario: The number field fits ten characters

- **WHEN** the recording view is displayed
- **THEN** each number field is wide enough for ten characters and no wider than twelve

### Requirement: The metric detail is not covered

The system SHALL show the metric detail above every other part of the page, including the application header, with its heading and its close control visible when it opens.

#### Scenario: The header does not cover the detail

- **WHEN** a metric's detail is opened from the board while the page is scrolled down
- **THEN** the detail's heading and close control are visible and not covered by the application header

### Requirement: The metric detail's values grid

The system SHALL list a metric's recorded values in the detail as a grid with one row per meeting, newest first, and the columns date, value, status and comment. The date SHALL be the meeting's ISO 8601 calendar date in both languages. The value SHALL be formatted for the active language with the metric's unit, and the status given in words.

#### Scenario: The values are shown as a grid

- **WHEN** the detail of a metric with values at three meetings is opened in Polish
- **THEN** a grid with the columns date, value, status and comment lists three rows, newest first, dated like `2026-10-13`, with each value in the Polish number format

#### Scenario: A metric without values

- **WHEN** the detail of a metric with no recorded value is opened
- **THEN** the detail says there are no values yet instead of an empty grid

### Requirement: A tile's status badge

The system SHALL show, in a tile's top-right corner, a badge outlined in the tile's status colour, or in grey with no number or no threshold: a solid border and text in that colour on a faint tint of it, in both themes. It SHALL name the threshold's target value, or its boundaries when it has none or it is 0, or read "No threshold", or for a RAG metric "RAG status". A colour set by hand SHALL be marked beside it. The tile SHALL NOT print the threshold definition elsewhere.

#### Scenario: The badge names the target value

- **WHEN** a tile is shown for a metric that is green against a threshold with the target value 72.3 and the unit "%"
- **THEN** its badge is outlined green, with green text on a faint green tint, and reads "Target: 72.3 %" in English and "Cel: 72,3 %" in Polish

#### Scenario: A version without a target value names its boundaries

- **WHEN** a tile is shown for a `lower_is_better` metric whose threshold in force has the green boundary 5 and no target value
- **THEN** its badge reads "Target: ≤ 5"

#### Scenario: A band without a target value names the band

- **WHEN** a tile is shown for a `within_band` metric whose threshold in force has the green band 90 to 110 and no target value
- **THEN** its badge reads "Target: 90–110"

#### Scenario: No number makes the badge grey

- **WHEN** a tile is shown for a metric with a threshold and no number at the meeting
- **THEN** its badge is outlined grey and still names the target

#### Scenario: A metric without a threshold

- **WHEN** a tile is shown for a metric with no threshold in force
- **THEN** its badge is outlined grey and reads "No threshold"

#### Scenario: The badge is legible in both themes

- **WHEN** the badge colours of every status are checked in the dark and the light theme
- **THEN** each badge's text reaches a contrast of 4.5:1 against its tint over the tile, and its border 3:1 against the tile

#### Scenario: The badge names the status in words

- **WHEN** assistive technology reads the badge of a red tile whose colour was set by hand
- **THEN** it announces the status "Red", that the colour was set by hand, and the target

#### Scenario: The threshold is no longer printed on the tile

- **WHEN** a tile is shown for a metric with a threshold
- **THEN** the threshold's tolerances or boundaries do not appear as text on the tile outside its tooltip

#### Scenario: A RAG metric's badge

- **WHEN** a tile is shown for a RAG metric that is amber, and another for one with no value
- **THEN** both badges read "RAG status", the first outlined amber and naming the status "Amber" to assistive technology, the second outlined grey

### Requirement: The threshold definition over the badge

For a RAG metric the tooltip SHALL hold the status and what its type says the colour means, and there SHALL be none without such a text, the badge then being plain text. Otherwise the system SHALL show, over a tile's badge, a tooltip with the tile's status and the full definition of the threshold in force, as the metric detail words it. The tooltip SHALL open when the badge is hovered, when it receives keyboard focus, and when it is pressed or tapped. It SHALL stay open while the pointer moves from the badge onto it, and close when the pointer and the focus have left both, on Escape, or on a click or tap elsewhere. It SHALL be drawn next to the badge and above every other part of the page, and at most one tile's tooltip SHALL be open at a time. The badge SHALL be a button named by its status and target that tells assistive technology whether its tooltip is shown.

#### Scenario: Hovering the badge shows the threshold

- **WHEN** a viewer hovers the badge of a tile whose threshold has the target value 10 with green and amber tolerances
- **THEN** a tooltip shows the status and the threshold definition with the target value and both tolerances

#### Scenario: Keyboard focus shows the threshold

- **WHEN** a viewer moves the keyboard focus onto a tile's badge
- **THEN** the same tooltip is shown, and assistive technology is told the badge, named by its status and target, is expanded

#### Scenario: Tapping the badge shows the threshold

- **WHEN** a viewer taps or presses a tile's badge
- **THEN** the same tooltip is shown and stays open when the badge is pressed again

#### Scenario: The tooltip can be hovered

- **WHEN** a tile's tooltip is open and the viewer moves the pointer from the badge onto the tooltip
- **THEN** the tooltip stays open

#### Scenario: Escape closes the tooltip

- **WHEN** a tile's tooltip is open and the viewer presses Escape
- **THEN** the tooltip closes and the focus stays on the badge

#### Scenario: The tooltip is not clipped

- **WHEN** the tooltip of a badge in the last tile of a row is shown
- **THEN** all its text is visible, not cut off by the tile, the board or the window

#### Scenario: One tooltip at a time

- **WHEN** a tile's tooltip is open and the viewer hovers another tile's badge
- **THEN** only the second tile's tooltip is shown

#### Scenario: A RAG metric's badge shows what the colour means

- **WHEN** a viewer hovers the badge of a red tile whose type says of red "The deadline or budget will be missed"
- **THEN** a tooltip shows the status "Red" and that text

#### Scenario: A RAG metric's badge without a meaning has no tooltip

- **WHEN** a viewer moves the keyboard focus through the tile of a RAG metric whose type says nothing of its colour
- **THEN** its badge takes no focus and opens no tooltip

### Requirement: A tile's two change indicators

The system SHALL show on a tile two indicators: the change since the team's previous meeting and the change since its meeting four meetings earlier. Each SHALL show an arrow pointing up for a rise and down for a fall, with the signed difference in the metric's unit and decimals. For a RAG metric the arrow SHALL point up for a better status and down for a worse one, with the earlier status in place of the difference, worded as what it was, "was Red". The arrow SHALL be green for an improvement, red for a decline, and neutral for a band metric. No change SHALL show a level arrow, and no number to compare SHALL show a dash.

#### Scenario: Both indicators for a one-sided metric

- **WHEN** a `higher_is_better` metric is 90 at a meeting, 85 at the previous one and 95 four meetings earlier
- **THEN** the tile shows a green up arrow with "+5" for the previous meeting and a red down arrow with "−5" for four meetings earlier

#### Scenario: A band metric's arrows are neutral

- **WHEN** a `within_band` metric rose by 4 since the previous meeting
- **THEN** the tile shows a neutral up arrow with "+4", neither green nor red

#### Scenario: No change shows a level arrow

- **WHEN** a metric has the same number at a meeting and at the previous one
- **THEN** the indicator for the previous meeting shows a neutral level arrow with "0"

#### Scenario: Nothing to compare shows a dash

- **WHEN** a metric has no number at the meeting four meetings earlier
- **THEN** the indicator for four meetings earlier shows a dash and no arrow

#### Scenario: The indicators are named in words

- **WHEN** assistive technology reads a tile's indicators
- **THEN** each is announced with what it compares to, the signed difference and whether it is better, worse or neither, in the active language

#### Scenario: A RAG metric's indicators

- **WHEN** a RAG metric is amber at a meeting, was red at the previous one and green four meetings earlier
- **THEN** the tile shows a green up arrow with "was Red" for the previous meeting and a red down arrow with "was Green" for four meetings earlier

#### Scenario: A RAG status that did not change

- **WHEN** a RAG metric is green at a meeting and at the previous one
- **THEN** the indicator for the previous meeting shows a neutral level arrow with "was Green"

### Requirement: Record a value at a meeting

The system SHALL allow a value to be recorded for an active metric at a meeting of the same team. A value is an optional number, an optional comment, and an optional colour set by hand (green, amber or red). A RAG metric takes a RAG value in place of the number and the colour, as the `rag-metrics` capability sets. Recording again SHALL replace the value. The value SHALL carry who last recorded it and when, and SHALL be returned with its status.

#### Scenario: A value is recorded

- **WHEN** the number 96.2 and the comment "Ahead of plan" are recorded for a metric at a meeting
- **THEN** the value is returned with that number, that comment, its computed status, and who recorded it and when

#### Scenario: A value is replaced

- **WHEN** a value is recorded again for the same metric and meeting with a different number
- **THEN** the metric has one value at that meeting, carrying the new number

#### Scenario: A colour set by hand without a comment

- **WHEN** a colour is set by hand on a value without a non-blank comment
- **THEN** it is rejected with `metric_value.comment_required` against `comment`, and the value is unchanged

#### Scenario: A colour set by hand without a number

- **WHEN** a colour is set by hand with a comment and no number
- **THEN** the value is recorded, and its status is that colour

#### Scenario: A retired metric

- **WHEN** a value is recorded for a retired metric
- **THEN** it is rejected with `metric.retired` and HTTP 409

#### Scenario: A metric linked to a retired type

- **WHEN** a value is recorded for a metric linked to a metric type that an administrator has retired
- **THEN** the value is recorded, and its status is judged by the type's thresholds

#### Scenario: Metric and meeting of different teams

- **WHEN** a value is recorded for a metric of one team at a meeting of another
- **THEN** it is rejected with `meeting.not_found` and HTTP 404

#### Scenario: A number out of range

- **WHEN** a number with an absolute value of 10^15 or more, or with more than 6 decimal places, is recorded
- **THEN** it is rejected with `metric_value.out_of_range` against `value`

### Requirement: The board shows an inherited metric

The board SHALL show an inherited metric's tile like any other, with the date of the owning team's meeting its value comes from, and "No data yet" in place of a value when there is none. All text SHALL be in the active language.

#### Scenario: An inherited value on the board

- **WHEN** Zarząd's board of 2026-10-14 shows "OTIF-Etap" at 92 from CKI-P's meeting of 2026-10-13
- **THEN** its tile shows 92 and the date 13.10.2026

#### Scenario: No data yet

- **WHEN** CKI-P has recorded nothing for "OTIF-Etap" in the week of Zarząd's meeting
- **THEN** its tile on Zarząd's board shows "No data yet", with no status colour, and no value of an earlier week

### Requirement: The recording view shows an inherited metric read-only

The recording view SHALL list an inherited metric with its value and the date it comes from, or "No data yet", and the owning team's name, offering no field, no colour, no comment and no "Derive". It SHALL NOT count it among the metrics to record.

#### Scenario: An inherited metric while recording

- **WHEN** a member of Zarząd opens the recording view with "OTIF-Etap" inherited from CKI-P
- **THEN** its row shows CKI-P's value and its date, says it is recorded by CKI-P, and offers no field to change it

#### Scenario: The view switch leaves it out

- **WHEN** Zarząd's board has 4 metrics of its own, 3 recorded, and one inherited metric
- **THEN** the view switch reads 3 of 4

### Requirement: The metric detail of an inherited metric

The metric detail of an inherited metric SHALL name its owning team, and its values grid SHALL show each of the inheriting team's meetings with the owning team's value of that week and the date it comes from. It SHALL offer no control that changes the metric.

#### Scenario: The detail names the owning team

- **WHEN** a member of Zarząd opens the detail of "OTIF-Etap" inherited from CKI-P
- **THEN** it reads "Inherited from CKI-P" and lists Zarząd's meetings, each with CKI-P's value of that week and its date, or no number
