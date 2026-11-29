# Spec Delta

## ADDED Requirements

### Requirement: The page behind an open dialog stays still

The system SHALL keep the page behind an open modal dialog from scrolling, whether the visitor scrolls with the pointer over the backdrop or inside the dialog, including once the dialog's own content has scrolled to its end. The page SHALL keep its scroll position and its scrollbar while the dialog is open.

#### Scenario: Scrolling over the backdrop does not move the page

- **WHEN** a dialog is open over a page taller than the window and the visitor scrolls with the pointer over the backdrop
- **THEN** the page behind the dialog does not move

#### Scenario: Scrolling past the end of a dialog does not move the page

- **WHEN** a dialog's content is scrolled to its end and the visitor keeps scrolling inside it
- **THEN** the page behind the dialog does not move

#### Scenario: The page is where it was when the dialog closes

- **WHEN** a dialog opened from a page scrolled halfway down is closed
- **THEN** the page is still scrolled halfway down and its scrollbar was shown throughout
