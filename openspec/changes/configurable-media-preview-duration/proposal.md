# Proposal

## Why

Gated audio-style tracks currently stop after a shared hard-coded 10-second preview, so a site author cannot choose a longer sample for a particular track. Playlist running times also require hand-authored values, which cannot be refreshed by a rebuild in cloud-only mode. Make previews configurable and resolve supported provider runtimes at request time.

## What Changes

- Add an optional per-track `previewSeconds` value for gated audio-style media. Omitted values continue to use 10 seconds; access rules and full playback for authorized readers do not change.
- Set the requested playlist's gated track to a 30-second preview in its owning site's Markdown.
- Fix the shared article hero metadata pill so it wraps between complete items rather than inside the badge, date, or reading-time phrase; on mobile, shorten the date, center the pill, and use the same right inset on desktop.
- Prevent provider-backed audio card shadows from being clipped in article media layouts.
- Tighten the article's footer call-to-action spacing, keep landing-close decoration from creating a hard overlap, remove CTA underlining, and add playlist transport, repeat, and shuffle controls.
- Resolve YouTube and Vimeo playlist runtimes through an Edge Function and persist provider results in a cache that works without rebuilding site content. An authored per-track `length` remains authoritative; provider lookup supplies a runtime only when it is absent.
- Let a site's recommendation module curate the Content Hub's default book shelf while keeping the full shelf available; show no more than four books in Recommended For You.
- Document the runtime lookup, fallback, and required YouTube API secret; verify cache hits/misses and failure behavior.

**Non-goals:** changing the 10-second default, changing which tracks are gated, changing standard video playback, changing paywall behavior or copy, or automatically parsing self-hosted media files.

**Review focus:** the duration applies to each track, not the whole playlist; an unauthorized reader cannot bypass the limit by seeking; authorized readers still receive full playback.

## Capabilities

### New Capabilities

- `media-playback`: Configure the preview length of a gated audio-style track in its Markdown.

### Modified Capabilities

- `edge-functions`: Add a rate-limited runtime metadata resolver for supported providers in published content.
- `theme-contract`: Keep article hero metadata items readable at narrow widths.

## Impact

The shared theme's media block, article hero, Content Hub and site recommendation contract, a runtime metadata Edge Function, a private `media-duration-cache` Storage bucket, the frontmatter reference, and the requested playlist Markdown. YouTube lookup requires the `YOUTUBE_DATA_API_KEY` Edge Function secret; Vimeo uses its public oEmbed metadata. No database table or npm dependency is required.
