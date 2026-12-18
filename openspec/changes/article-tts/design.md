# Design

## Context

See [proposal.md](./proposal.md). `tts` currently has a browser engine and a public audio bucket. The Copilot module proves an OpenAI-compatible endpoint can only be called from an Edge Function, but its streaming PCM/grant model is not appropriate for a reusable content recording.

## Goals / Non-Goals

**Goals:**

- Let a site opt into a named OpenAI-compatible speech provider without putting its key in browser code.
- Let an article or book name the voices a reader may choose, with a site default when it names none.
- Cache one MP3 per content words, provider model, and voice; later readers receive the same shared recording and waveform.
- Keep the kit's in-browser voice engine (the books') as the fallback when the provider is unavailable, refuses, or is not configured; never the operating system's voice.

**Non-Goals:**

- Copying a provider credential into content, compiled page data, or client configuration.
- Using the Copilot speech endpoint or its usage ledger for editorial reading.
- Generating all recordings at build time through the provider.
- Creating a provider-specific voice catalogue; the site declares the voices it permits.

## Decisions

### One content-speech provider setting

`tts.provider` holds an optional OpenAI-compatible endpoint, secret environment-variable name, model, default voice, and allowed voice keys. A site enables it only by declaring the setting and providing the named secret. The browser receives only the provider's public availability and allowed/default voice metadata.

This avoids a provider lock-in while keeping a site’s secret in the Edge Function. Reusing `copilot-speak` was rejected because its caller/grant contract and PCM stream are designed for a conversation, not a content asset.

### Per-item voice settings

Article and book frontmatter use `tts: true` for default provider/browser behavior or `tts: { voices: [..], voice: .. }` to constrain the chooser and select an initial voice. The requested voice must be one of the site’s configured voices and, when present, the item’s subset. Omitted item values use the site default.

The site owns voice labels and availability; content can select from them but cannot introduce an arbitrary upstream voice name.

### Cache-and-share through `tts-speak`

`tts-speak` accepts a content kind, slug, content hash, text, and allowed voice. It first checks the public `audio` object at the deterministic content path. On a miss, it calls the configured endpoint requesting MP3, uploads with `upsert: false`, and returns the public URL. A race where another request wins the insert reloads that object rather than replacing it.

The hash input includes the provider identifier, model, voice, and speakable words. Browser-generated recordings retain their existing engine hash and paths; provider recordings use a separate deterministic namespace so neither overwrites the other.

### Shared player interface

`BookAudio` remains the sole playback component. It receives a source, speech fallback text, selected voice, and its visual variant. The article resolver and book reader choose a provider recording before mounting it; neither maintains playback mechanics.

### Controls and motion

The player shows a voice select only when its item allows more than one voice. Selecting another voice stops playback, resolves/generates that voice’s cached recording, and redraws the waveform once ready. The voice select lists provider voices only, and shows only for a reader the provider serves; the kit's engine speaks with its own default voice. No auto-play or new animation is introduced.

### Authenticated-provider gate

`tts.provider.authenticatedOnly` defaults to `false`. When enabled, the browser does not call `tts-speak` without a signed-in session and the Edge Function independently rejects anonymous requests. Guests, bots, and crawlers use the kit's in-browser engine; they may still play a pre-existing public cached MP3 without creating provider usage.

## Risks / Trade-offs

- [Provider synthesis can be slow or unavailable] → The client falls back to the kit's in-browser engine; the provider's reason goes to the function's log only, never to the reader.
- [Concurrent readers request the same hash] → Insert-only object upload makes the first writer authoritative; followers use the resulting object.
- [A provider changes voice output without a model name change] → The site must change its provider revision/model setting to invalidate its cache deliberately.
- [Anonymous traffic can create provider cost] → `authenticatedOnly` is enforced both before the browser requests speech and by the Edge Function.
- [Long article body exceeds an upstream request limit] → The function chunks by the existing TTS sentence boundary helper, encodes/joins an MP3, and preserves all text.

## Migration Plan

1. Deploy the function and its storage policy before enabling a provider in site configuration.
2. Add a site provider setting and its secret; existing `tts: true` content still works with browser fallback.
3. Add per-item voice lists only after the site has declared those voice keys.
4. Rollback removes the provider setting: the browser ignores provider recordings and speaks locally; already-cached MP3s remain harmless bucket objects.