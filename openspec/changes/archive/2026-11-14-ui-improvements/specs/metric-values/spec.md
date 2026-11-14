## MODIFIED Requirements

### Requirement: A tile's status badge

The system SHALL show, in a tile's top-right corner, a badge outlined in the tile's status colour, or in grey with no number or no threshold: a solid border and text in that colour on a faint tint of it, in both themes. It SHALL name the threshold's target value, or its boundaries when it has none or it is 0, or read "No threshold". A colour set by hand SHALL be marked beside it. The tile SHALL NOT print the threshold definition elsewhere.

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
