# Proposal

## Why

The articles index offered two filters, **All** and **Audio and video**. A reader looking for something to read, something to listen to or a playlist to work through had no way to ask for it, and could not combine kinds ("video and playlists").

## What Changes

- The index offers a filter for each kind of piece: **Text**, **Audio**, **Video** and **Playlists**, beside **All**.
- Any number of kinds can be on at once; with none on, **All** is on and every piece is listed.
- A piece's kinds: no media is Text; one track is Audio or Video; two or more tracks are a Playlist, and also Audio when every track is audio, or Video when every track is video. A YouTube or Vimeo video set to play as audio (`audioOnly: true`) counts as audio, here and on the card's tag.
- Only the kinds a site has are offered, and the bar is hidden when there is only one.
- The selection lives in the address (`/content/articles?kind=video,playlist`), so it can be shared; the older `?media` link keeps working and turns on every kind with media.
- The index's words (heading, subtitle, filter labels) move into the library strings, so a site can change them.

**Non-goals:** counting pieces per kind on the filters; filtering the library hub's article lane.

## Capabilities

### New Capabilities

- `article-index`: the articles index and its filters.

## Trace

| Promise | Where it is required |
| --- | --- |
| A filter for each kind, any number on at once, All when none | article-index — The index filters by kind |
| A playlist of one kind also counts as that kind; audio-only YouTube and Vimeo count as audio | article-index — The index filters by kind |
| Only the kinds a site has are offered | article-index — The index filters by kind |
| The selection is in the address; `?media` keeps working | article-index — The filter is in the address |
| The words are the site's to change | article-index — The index filters by kind |
