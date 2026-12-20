## ADDED Requirements

### Requirement: Videos play in the site's player

Every video the theme shows the reader to watch — an article's, a wiki entry's or a doc's featured media, an ad's media, the Video section, and the hero's `player` visual — SHALL play through one shared player (Video.js), whether its address is a hosted file, a YouTube address or a Vimeo address, with the player's own controls and never the provider's iframe player. A Loom address SHALL keep Loom's embed. Any other address SHALL be refused, as before.

#### Scenario: a YouTube address in the Video section

- **WHEN** a page's Video section names a YouTube watch address
- **THEN** the video plays in the site's player with its controls; before the player is on screen nothing loads from YouTube but the poster (the page's, else YouTube's still), and once it is, the player is built ahead of the press so a press plays within about a second

#### Scenario: a paused YouTube video

- **WHEN** a YouTube video that has played is paused
- **THEN** the poster covers the frame and only the site player's controls show, never YouTube's title or play button

#### Scenario: a YouTube address as an article's media

- **WHEN** an article's `media` is a YouTube address
- **THEN** it plays in the same player as a hosted file

Verified by: screenshots before and after play, light and dark, at 1280 and 390; `build/sections.test.mts` (the player addresses)

### Requirement: The hero carries a video the reader plays

The Hero's `visual` SHALL offer a kind `player`: a video beside the words (a file, a YouTube or a Vimeo address, with an optional poster) that the reader plays with sound, in the shared player. The `video` kind SHALL stay a muted loop.

#### Scenario: a hero with a player

- **WHEN** a hero says `visual: { kind: player, video: <a YouTube address> }`
- **THEN** the video stands beside the words with a poster and a play control, and pressing play plays it with sound and controls

Verified by: screenshots of the hero before and after play, light and dark, at 1280 and 390
