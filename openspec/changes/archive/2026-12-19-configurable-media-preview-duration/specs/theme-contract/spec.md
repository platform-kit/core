# Spec Delta

## ADDED Requirements

### Requirement: Article hero metadata stays readable as a group

An article hero's media badge, date, and reading-time phrase SHALL each remain an intact item in the metadata pill. When all items fit, they SHALL stay on one row. When space is insufficient, wrapping SHALL occur between items, not within an item, and the pill SHALL remain within the hero content width. At mobile widths, the date SHALL use a shorter human-readable format, and the pill and each row of items SHALL be horizontally centered. The pill SHALL retain its mobile right-side inset on desktop as well.

#### Scenario: metadata fits on a wide hero

- **WHEN** an article with a media badge, date, and reading time is shown at a width where all items fit
- **THEN** the items remain on one row and the reading time is not split

Verified by: screenshots of the article hero at 760px and 1440px in light and dark themes

#### Scenario: metadata wraps on a narrow hero

- **WHEN** an article with a media badge, date, and reading time is shown at 390px
- **THEN** the date is abbreviated, the pill wraps only between complete items, keeps each item legible, is centered with balanced insets, and does not overflow the hero content width

Verified by: screenshots of the article hero at 390px in light and dark themes

### Requirement: Audio-style player card shadows are not clipped

An audio-style player card SHALL retain its outer shadow around its rounded edges when rendered in an article media layout. A wrapper used to hide an embedded provider source SHALL NOT clip the visible card's shadow.

#### Scenario: provider-backed audio card overlaps an article hero

- **WHEN** an audio-style provider track is shown in an article hero at desktop or mobile width
- **THEN** the card's shadow follows its rounded silhouette without a flat clipped edge and the hidden provider surface remains invisible

Verified by: rendered screenshots at 390px and 1440px in light and dark themes

### Requirement: Article footer calls to action stay connected to the reading

When an article has a playlist and no intervening comment content or inline advertisement, the vertical gap from the playlist's bottom edge to the first body-text pixel SHALL equal, within 2 CSS pixels, the gap from the last body-text pixel to the top of the footer CTA heading. Without a playlist, the CTA SHALL follow the body within 180 CSS pixels. CTA link text SHALL not be underlined in its resting or hover state, and keyboard focus SHALL remain visible.

#### Scenario: playlist and CTA have matching body spacing

- **WHEN** an article with a playlist and no intervening content is rendered
- **THEN** the playlist-to-body gap and body-to-CTA-heading gap are equal within 2 CSS pixels, and the CTA link label has no underline

Verified by: rendered article measurements and CTA styles at 390px and 1440px

#### Scenario: an article without a playlist retains a compact CTA

- **WHEN** an article without media and with no intervening content is rendered
- **THEN** the footer CTA follows within 180 CSS pixels of the final body text and its link label has no underline

Verified by: rendered article measurements and CTA styles at 390px and 1440px

### Requirement: Landing close decoration does not obscure its CTA or adjacent section

A landing close CTA SHALL not be underlined in its resting or hover state and SHALL retain a visible keyboard focus indicator. A decorative glow MAY form a partial radial shape behind the close, but SHALL NOT create a hard horizontal band over the following section.

#### Scenario: a close meets the following content

- **WHEN** a landing close is shown in light or dark mode beside adjacent page content
- **THEN** its CTA remains readable and undecorated, and the glow ends as a soft, intentional shape rather than a clipped band

Verified by: rendered landing screenshots at 390px and 1440px in light and dark themes, plus computed CTA styles

### Requirement: The Content Hub respects a site's curated book shelf

The Content Hub SHALL display at most four books in Recommended For You. A site's recommendation module MAY return an ordered list of book slugs for the Everything view; when present, that view SHALL show those published books in the configured order. When absent, Everything SHALL continue to use the published book shelf. The full library link SHALL remain available regardless of the curated list.

#### Scenario: a site curates its default shelf

- **WHEN** the site's recommendation module provides book slugs for the Everything view
- **THEN** the Content Hub shows only those published books in the configured order, while the full library remains reachable

Verified by: site recommendation contract tests and a rendered Content Hub

#### Scenario: Recommended For You is capped

- **WHEN** the reader has more than four unfinished book recommendations
- **THEN** the Content Hub displays no more than four books in Recommended For You

Verified by: Content Hub tests and a rendered recommendation view
