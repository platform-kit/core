# Spec Delta

## ADDED Requirements

### Requirement: A piece with media states its running time

An article whose media is audio or video SHALL show, on its page and its index card, the running time of all its tracks added together in place of a reading time. A track's length SHALL be its authored `length` where given, else the provider's runtime for YouTube and Vimeo, else the hosted file's own duration. No total SHALL be shown while any track's length is unknown.

#### Scenario: A playlist with authored lengths
- **WHEN** a reader opens an article whose four tracks are 5:50, 5:31, 4:09 and 37:18 long
- **THEN** the article and its card show "53 min" and no reading time
- **Verified by:** `build/media-playback.test.mts` and browser inspection at 390px and 1440px in light and dark

#### Scenario: A track whose length cannot be found
- **WHEN** one track has no `length` and its lookup fails
- **THEN** no total is shown
- **Verified by:** `build/media-playback.test.mts`
