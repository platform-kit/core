---
title: Articles, wiki and docs
description: The three prose collections — a magazine, a canon, and a manual — and how each is arranged.
order: 13
reviewed: 2026-12-14
sources:
  [
    packages/kit/theme/src/components/content/TreeSection.vue,
    packages/kit/src/lib/articles-path.ts,
    packages/kit/theme/src/components/content/ArticleView.vue,
    packages/kit/theme/src/components/content/ArticleIndex.vue,
    packages/kit/theme/src/components/content/MediaBlock.vue,
    packages/kit/theme/src/components/media/MediaPlayer.vue,
    packages/kit/theme/src/components/media/WaveAudio.vue,
    packages/kit/theme/src/components/media/ProviderAudio.vue,
    packages/kit/theme/src/components/media/AudioPlayerCard.vue,
    packages/kit/theme/src/components/media/AudioProgress.vue,
    packages/kit/theme/src/pages/ContentPage.vue,
  ]
---

Three collections hold prose, and they differ in how they are read.

## Articles

The magazine: dated pieces, newest first, at `/content/articles` — or under the segment the site names in `articles.path` (`media` puts them at `/content/media`). An article has a title, a description, a date, an author, tags, an optional **hero image** (a web address, an uploaded file or one chosen from the [library](/content/docs/running-a-site/content/media) — with one, the image runs to the top of the page and the header floats over it), an optional **share image**, an optional **media** track (a video or audio, one or a playlist, shown as a block), and an **access level**. An article may also be **read aloud**: `tts` in its frontmatter (see [spoken books](/content/docs/building-a-site/spoken-books#articles-read-aloud)).

The index leads with the newest piece and offers a filter for each kind of piece the site has: **Text**, **Audio**, **Video** and **Playlists**, after **All**. Any number can be on at once, and with none on every piece is listed. No media is Text; one track is Audio or Video; two or more tracks are a Playlist, and also Audio when every track is audio, or Video when every track is video. A YouTube or Vimeo track set to `audioOnly: true` counts as audio, here and on the card's tag. The selection is kept in the address (`/content/articles?kind=video,playlist`), and `/content/articles?media` turns on every kind with media. The heading, subtitle and filter labels are library strings (`article.index`) a site can override. Audio plays in the in-page player with a seek bar by default. A standalone native-audio track can opt into its real waveform; playlists always use seek bars for consistent controls across mixed media. A playlist remembers how far each track was played: the row shows its share beside the runtime and a thin bar under it, kept per browser. The audio-style player has a volume button above playback speed; hover, focus or click opens its vertical slider. YouTube and Vimeo tracks marked `audioOnly: true` use the audio-style player without showing the video frame.

Add `canAccess` to a media track to gate it. `previewSeconds` sets how long a reader without access can listen or watch; it must be a positive finite number and defaults to 10 seconds. During the last 2.5 seconds, audio fades relative to the selected volume. At the limit, playback stops and the access gate appears; a seek to or past the boundary also stops playback and shows the gate. Standard video keeps its frame visible during the preview and marks and shades the boundary on its seek timeline. Readers who have access receive full playback.

At the foot of every article is the site's **close** — a question and a button — worded by a footer ad when one is published, else by the site's own words. Ads may also appear inline in an article's body when their audience and topics match; see [Ads and experiments](/content/docs/running-a-site/marketing/ads-and-experiments).

## Wiki

The canon, page by page, at `/content/wiki`: pages arranged in **folders**, each folder a section, ordered by the `order` field. Readers can browse the navigation tree or jump to a heading in the page; a page may also have a cover.

Files live under `content/wiki/`, and a folder becomes a section whose title is the folder's name, prettified (`getting-oriented` → "Getting oriented"). A page's **related** field lists other pages by id to show at its foot.

## Docs

A manual, at `/content/docs` — the same shell as the wiki with denser content and a **search** that opens the site-wide palette narrowed to the docs. Pages under `content/docs/`, folders as sections, `order` within a folder, the landing page of the docs grouping its cards by section. (You are reading one.)

Every docs page carries: title, description, order, tags, an optional cover, author, date and updated dates, related pages, media, and an access level.

A page above a guest's access level is published with its title, description and excerpt only; a reader allowed to read it is sent the body when they open it.

## A docs-only site

A site configured down to the docs alone — the other kinds off, nothing on that needs an account — is a standalone documentation site: the docs at `/` and `/docs`, no hub, a plain shell with the tree down the side and no hero, a header with the site's links and no sign-in. This site is one. See [Modules](/content/docs/building-a-site/modules).

## Where they show up

All three are in the site-wide search (⌘K), in the sitemap, and on the content hub at `/content` alongside the books. Each records a _content view_ event when read, which is what the analytics count and what the funnels' _interest_ rule reads.

## Comments

Off unless the file says otherwise: `comments: members` (or `everyone`, `hosts`). Naming a space and a channel makes the conversation a post in the community as well — one thread, two ways in. See [Comments](/content/docs/building-a-site/comments).
