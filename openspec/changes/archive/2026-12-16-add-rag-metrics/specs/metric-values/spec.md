# Spec Delta

## MODIFIED Requirements

### Requirement: How complete a meeting's recording is

The system SHALL return, with a meeting's board, how many active metrics have a value recorded at that meeting, a number or for a RAG metric its RAG value, out of how many there are, and the metrics still without one, each with its owner if it has one. A metric hidden on the board is active and SHALL be counted.

#### Scenario: Recording is partly done

- **WHEN** a board has 14 active metrics, 12 have a number at a meeting, and one of the 2 missing has an owner
- **THEN** the board reports 12 of 14, and lists the 2 missing metrics, one with its owner

#### Scenario: A hidden metric counts towards completeness

- **WHEN** a board has three shown metrics with a number at a meeting and one hidden metric without one
- **THEN** the board reports 3 of 4 recorded, with the hidden metric listed as missing

#### Scenario: A RAG metric without a value is missing

- **WHEN** a board has one metric with a number and one RAG metric without a RAG value at a meeting
- **THEN** the board reports 1 of 2 recorded, with the RAG metric listed as missing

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
