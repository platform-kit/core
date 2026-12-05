# Design

## Context

`MediaBlock.vue` selects the active playlist track and knows whether the reader meets that track's `canAccess` rule. The player receives a preview duration only for native audio and audio-style provider tracks; standard video is unaffected. In cloud-only mode, Edge Functions read current published content from Supabase rows through `contentIndexes()`, so runtime metadata can be resolved without a site rebuild. The admin's media-track draft and serializer keep a fixed set of fields, so authored fallback values must survive a save.

The article hero renders its badge, date, and reading time in `.art-meta`, currently an inline-block pill whose contents can wrap at spaces. The relevant reader-facing layout lives in `ArticleView.vue`.

## Goals / Non-Goals

**Goals:** Keep preview length with its gated track in Markdown, retain 10 seconds when absent, validate authored values before build, preserve metadata when the admin saves a media entry, resolve YouTube/Vimeo runtimes at request time with a persistent cache, and keep hero metadata readable at narrow widths.

**Non-Goals:** Add a global/article-level preview duration, a new editor control, preview locking for standard video, or automatic duration parsing for self-hosted media. Self-hosted tracks continue to use an authored `length` fallback.

## Decisions

1. **Use a per-track `previewSeconds` field.** The access rule is per track and playlists can contain tracks with different access. An article-level field would couple unrelated tracks. Accept only finite positive numbers; reject invalid declarations in the content build because zero or `NaN` would disable the player's current truthy preview guard.
2. **Keep the current default and access calculation.** `MediaBlock` uses the track value when a reader lacks access, otherwise it passes no preview. An absent value remains 10 seconds; existing fade, stop, seek limit, and lock UI remain unchanged. The value controls only audio-style playback already using this preview mechanism.
3. **Preserve it through content editing without adding a control.** Markdown owns the value as requested. Add it to the media-track draft/serialized shape so editing another track field does not drop it; do not add a separate CMS input in this change.
4. **Validate and document the content field.** Add a content coherence check for media entries and tests for omitted, valid, and invalid values. Update the generic frontmatter reference with the per-track field and 10-second fallback. Set the requested gated playlist track to `previewSeconds: 30` in its owning site's Markdown.
5. **Group hero metadata as flex items.** Keep the media badge, date, and reading time as indivisible items; use a wrapping flex row so only item boundaries wrap. At mobile widths show a compact date format and center the pill and its rows. Keep the 16px right inset at desktop and mobile while preserving the existing desktop alignment; add no motion.
6. **Let the provider audio card shadow escape its wrapper.** Remove clipping from the visible provider-audio wrapper; the hidden provider source keeps its own clipping, opacity, and pointer-event isolation.
7. **Match the article's opening and closing rhythm.** Keep `SiteClose` compact for articles, and for articles with media set the body-bottom and close-top spacing so the playlist-to-first-text gap matches the final-text-to-CTA-heading gap within 2 CSS pixels. Non-media articles retain the 180px maximum. Leave store spacing unchanged. Keep CTA links undecorated with visible focus, and contain decorative close glows so they do not form a hard band over adjacent content.
8. **Add playlist transport and modes.** Keep repeat mode (off/all/one) separate from the existing autoplay-next switch, default repeat and shuffle off, and preserve the current sequential auto-advance. Shuffle creates an order beginning with the active track and visits each other track once per cycle; repeat all wraps that order, while repeat one replays the active track on end. Previous/next buttons follow that order; use accessible labels, pressed state, and disabled boundaries. Put the controls in a responsive toolbar that keeps the track count and autoplay switch readable.
9. **Treat `length` as authoritative.** Preserve optional per-track `length` text through media-track serialization. Show a non-empty authored value as the runtime and skip provider lookup for that track. For YouTube and Vimeo without an authored value, use the resolved provider duration; if neither exists, retain the audio/video label. Self-hosted sources remain authored because safely deriving their duration from every supported format would require downloading and parsing media files.
10. **Resolve remote runtimes through an Edge Function.** The theme sends provider source URLs for the playlist; the function accepts only YouTube/Vimeo identifiers present in published content, batches lookup work, and never returns credentials. YouTube uses the documented `videos.list` `contentDetails.duration` field and the `YOUTUBE_DATA_API_KEY` function secret; Vimeo uses its public oEmbed `duration` field. The browser never loads an inactive player or embed for metadata.
11. **Persist metadata in a private Storage bucket.** Store successful results by provider and source ID as small JSON objects in a dedicated, non-public `media-duration-cache` bucket, using the service-role client. Declare the bucket idempotently in `data.sql`; unlike the public `content-assets` bucket, cache objects cannot be read directly by browsers. Fresh objects are reused; after 30 days the next lookup refreshes them. The function rate-limits requests and returns explicit per-source failures, which the theme logs before using the authored fallback.
12. **Use the live content store in cloud-only mode.** Validate requested sources against the published content index; in cloud mode that index is built from current Supabase rows, so the lookup works without rebuilding the site. In git mode it uses the deployed content index, consistent with that mode's existing rebuild behavior.
13. **Keep the Content Hub shelf site-owned.** The optional `hubBooks()` export from a site's recommendation module supplies the ordered slugs for the Hub's Everything view. Without it, all published books remain the default shelf. Recommended For You shows at most four books, and the full-library link stays independent of the Hub's curated subset.
## Risks / Trade-offs

- [A malformed or zero value could disable the existing lock] → Reject non-finite and non-positive values during the content build and test the refusal.
- [Admin serialization could erase a Markdown-only field] → Round-trip `previewSeconds` in the existing media-track serializer and test it.
- [A preview value on a track without an access restriction has no effect] → Document that the setting applies to gated tracks; do not change public-track behavior.
- [The metadata pill may still be too wide on small screens] → Constrain it to the hero content width and verify at 390px and 760px.
- [The YouTube API secret may be absent or its quota exhausted] → Return a per-source error, log it, and use authored `length` or the media-kind label; never expose the secret to the browser.
- [A caller may submit arbitrary provider IDs to spend API quota] → Accept only YouTube/Vimeo sources present in published content, cap each batch, and rate-limit the edge endpoint.
- [The private cache bucket may be unavailable or contain invalid metadata] → Provision it through the idempotent data plan, report read/write errors, and never expose cache objects to browser clients.
- [Provider durations may change after they are cached] → Refresh successful entries after 30 days; retain authored `length` as a fallback.

## Migration Plan

No data migration is needed. Existing entries omit `previewSeconds` and retain 10 seconds. Set 30 seconds on the requested gated playlist track. Existing `length` values remain usable as fallbacks. Apply the idempotent data plan to provision the private cache bucket, then configure `YOUTUBE_DATA_API_KEY` for local and deployed Edge Functions. Runtime lookup requires no site rebuild in cloud-only mode. To roll back, disable the runtime lookup and keep the authored `length` values; removing `previewSeconds` restores the 10-second fallback.

## Open Questions

None.
