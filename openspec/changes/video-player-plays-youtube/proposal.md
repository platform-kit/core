# Proposal

## Why

The kit plays hosted media through vidstack, but its vidstack (0.6) has no YouTube or Vimeo provider. So a YouTube or Vimeo address falls back to the provider's own iframe: on an article, in the Video section and in the hero, the reader gets YouTube's player with its branding and suggestions, not the site's. A site that hosts its videos on YouTube can't show them in its own player, and a hero has no way to carry a video the reader plays with sound at all: its only video is a muted loop.

## What Changes

- vidstack is replaced by Video.js 10 (`@videojs/html`, with `@videojs/youtube-video` and `@videojs/vimeo-video`). vidstack's makers retired it (security fixes only until January 2028) and name Video.js 10 as its successor; it plays YouTube and Vimeo inside its own skin and controls.
- One shared player component plays a file, a YouTube address or a Vimeo address in the site's player; a Loom address keeps Loom's embed, since vidstack has no Loom provider.
- An article's, a wiki entry's or a doc's featured media, an ad's media, and the Video section all play through it.
- The Hero gains a visual kind `player`: a video beside the words that the reader plays, with sound and the player's controls. `video` stays the muted loop.

## Capabilities

### Modified Capabilities

- `page-sections`: the hero's `player` visual; the Video section plays through the site's player.

## Impact

`packages/kit/package.json` (vidstack out, Video.js 10 in), `vite/index.mts` (the player's elements in `isCustomElement`), `theme/src/lib/embed.ts` (`playerOf`), a new `theme/src/components/media/MediaPlayer.vue`, `MediaBlock.vue`, `LandingVideo.vue`, `LandingHero.vue` and the hero's schema, the docs pages for landing sections and pages, and a site's `package.json` (an unused vidstack pin removed).
