# Design

## Context

See [proposal.md](./proposal.md) and [specs/media-playback/spec.md](./specs/media-playback/spec.md). `MediaBlock.vue` already computes an access-aware preview and passes it to `MediaPlayer.vue`, but the standard video-player branch ignores it. Native audio and audio-style provider media have their own preview handling.

## Goals / Non-Goals

**Goals:** Apply the existing per-track preview policy to visible native and provider video players; cover the player with the existing access message when locked; preserve normal video controls and presentation otherwise.

**Non-Goals:** Changing provider URLs, extracting provider streams, changing audio-only presentation, or changing the access copy and tier rules.

## Decisions

1. **Enforce preview in the standard video branch.** Attach time, seek, play, pause, and volume handling to the active native, YouTube, or Vimeo media element. Reuse `previewVolumeAt` for the final 2.5-second fade. At the boundary, pause and display a video gate overlay. With no preview, the standard player remains unchanged.
2. **Gate before correcting a provider seek.** When the media reports a seek at or beyond the preview, pause and cover the video immediately instead of issuing another seek back to the boundary. Provider seeks are asynchronous; an additional corrective seek can race the provider. Keep the sought position behind the opaque gate while access is denied; after access is granted, remove the gate and allow normal playback.
3. **Reuse existing gate data.** Use the `lock` text and `unlock` event already passed through `MediaBlock.vue`. Add a video-sized overlay using the site's existing surface and accent tokens; do not add new reader-facing strings.
4. **Apply the same policy to native and provider video.** Native `<video>`, YouTube, and Vimeo standard video use the same preview controller so a later source-type change does not silently remove the gate.
5. **Mark the limit inside Video.js's timeline.** Show the packaged skin's controls before playback when a gated preview is active, then add a boundary veil and dashed edge to its time slider through the existing shadow-root stylesheet, positioning it from the preview and media duration. The gate card enters with the same short fade-and-lift motion as the audio gate; reduced-motion preferences remove that transition.
6. **Keep user volume separate from preview gain.** The shared audio card owns the selected volume; native and provider playback apply the preview fade as a multiplier and restore the selected volume when the gate opens.

## Risks / Trade-offs

- **Provider seek events can arrive asynchronously** → lock on `seeking` and keep the overlay and pause in place through `seeked`; test a seek beyond the boundary for both native and provider media.
- **Video skin controls live inside a custom element** → keep the gate outside the skin and make the player inert while locked; verify keyboard and pointer controls cannot continue playback.

## Migration Plan

No migration is required. Existing gated video entries use the existing 10-second default. Add `previewSeconds: 30` and an access rule to one standard video in the locally managed site to exercise the behavior; remove those two fields to restore its prior public behavior.
