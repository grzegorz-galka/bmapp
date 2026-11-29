# Spec Delta

## MODIFIED Requirements

### Requirement: The threshold definition over the badge

The system SHALL show, over a tile's badge, a tooltip with the tile's status and the full definition of the threshold in force, as the metric detail words it. The tooltip SHALL open when the badge is hovered, when it receives keyboard focus, and when it is pressed or tapped. It SHALL stay open while the pointer moves from the badge onto it, and close when the pointer and the focus have left both, on Escape, or on a click or tap elsewhere. It SHALL be drawn next to the badge and above every other part of the page, and at most one tile's tooltip SHALL be open at a time. The badge SHALL be a button named by its status and target that tells assistive technology whether its tooltip is shown.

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
