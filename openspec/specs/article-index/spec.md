# article-index Specification

## Purpose
Where a site's articles live, and how a reader narrows the list of them.

## Requirements

### Requirement: The articles' address segment is the site's

The articles SHALL be addressed at `/content/<segment>` and `/content/<segment>/<slug>`, where the segment is the site's `articles.path` and `articles` when the site names none. Every address the kit writes for an article SHALL use the segment, and a segment that is not one lowercase word, or that names another library kind, SHALL be refused at build.

#### Scenario: A site renames the segment

- **WHEN** a site sets `articles: { path: 'media' }`
- **THEN** the index answers at `/content/media`, a piece at `/content/media/<slug>`, and the index's cards, the hub's lane, search results and the sitemap link there

Verified by: `packages/kit/build/articles-path.test.mts`

#### Scenario: A site names no segment

- **WHEN** a site sets no `articles.path`
- **THEN** the articles are at `/content/articles` as before

Verified by: `packages/kit/build/articles-path.test.mts`

#### Scenario: A segment that cannot be used

- **WHEN** a site sets `articles: { path: 'wiki' }` or `articles: { path: 'Media Library' }`
- **THEN** the build stops and says the segment is one lowercase word that no other library kind uses

Verified by: `packages/kit/build/articles-path.test.mts`

### Requirement: The index filters by kind

The articles index SHALL offer a filter for each kind of piece the site has, in the order Text, Audio, Video, Playlists, after an **All** filter. A track SHALL count as audio when it is an audio track, or a YouTube or Vimeo video set to play as audio (`audioOnly: true`), by the same test the player uses, and as video otherwise. A piece SHALL count as: Text when it has no media; Audio or Video when it has one track, by that track; a Playlist when it has two or more tracks, and also Audio when every track counts as audio, or Video when every track counts as video (`components/content/meta.ts`). A piece's card SHALL show Audio or Video for one track by the same rule, and Playlist for two or more. Any number of kinds SHALL be selectable at once, each filter a toggle that says whether it is on; the index SHALL list every piece that counts as any kind that is on, newest first, and with no kind on **All** SHALL be on and every piece listed. A kind the site has no piece of SHALL NOT be offered, and the bar SHALL be hidden when the site has only one kind. The heading, the subtitle, the filters' labels and the bar's accessible name SHALL be library strings a site may override.

#### Scenario: Two kinds at once
- **WHEN** a reader on a site with videos and playlists turns on Video, then Playlists
- **THEN** both filters show as on, All shows as off, and the index lists every video and every playlist
- **Verified by:** browser inspection of a managed site's index at 1440px light and 390px dark

#### Scenario: Back to everything
- **WHEN** the reader turns on All
- **THEN** every kind turns off and every piece is listed
- **Verified by:** browser inspection of a managed site's index at 1440px light and 390px dark

#### Scenario: A playlist of videos played as audio
- **WHEN** a playlist's tracks are an audio file and YouTube videos set to `audioOnly: true`, and a reader turns on Audio
- **THEN** the playlist is listed under Audio as well as under Playlists, and not under Video
- **Verified by:** `build/article-meta.test.mts` and browser inspection of a managed site's index

#### Scenario: A kind the site lacks
- **WHEN** a site has no text pieces
- **THEN** the bar offers no Text filter
- **Verified by:** browser inspection of a managed site's index

### Requirement: The filter is in the address

The index SHALL keep the kinds that are on in its address as `?kind=` and a comma-separated list in the filters' order, with no query when none is on, so the view can be shared and reloaded. The older `?media` address SHALL turn on every kind with media the site has.

#### Scenario: A shared view
- **WHEN** a reader opens `/content/articles?kind=video`
- **THEN** Video is on and only videos are listed
- **Verified by:** browser inspection of a managed site's index

#### Scenario: The older media link
- **WHEN** a reader follows a landing page's link to `/content/articles?media`
- **THEN** every kind with media is on and every piece with audio or video is listed
- **Verified by:** browser inspection of a managed site's index
