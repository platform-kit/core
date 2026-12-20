# support Specification

## Purpose
The support desk a reader writes to: the card and the launcher on the page, and what they open.

## Requirements

### Requirement: On a phone the card never covers the page

On a screen 480px wide or less, the card above the launcher SHALL tuck away after a few seconds, or as soon as the reader scrolls, leaving a mark on the launcher, and the launcher SHALL then open the panel on what the card said. Tucking away SHALL dismiss nothing. A prompt's picture SHALL NOT be shown on a phone, on the card or in the panel. Wider screens SHALL be unchanged.

#### Scenario: a reader scrolls on a phone

- **WHEN** the card is showing on a phone and the reader scrolls
- **THEN** the card is gone, the launcher carries a mark, and tapping it opens the panel on the card's message with no picture

Verified by: a rendered check at 390px, light and dark, and at 1280px (2026-11-28)
