# Design

1. **One library** (`theme/src/lib/media-runtime.ts`): `lengthSeconds` parses `h:mm:ss`, `m:ss` or plain minutes; `totalSeconds` sums and returns null while any track is unknown; `runtimeText` rounds to minutes (`1 hr 4 min`, never under `1 min`), its units from the `media.runtime` strings.
2. **Lookups batch and cache.** Provider sources asked for in one tick go in a single `media-durations` call; a hosted file is read with `preload="metadata"`, which fetches only its header. The Supabase client loads at the moment of a lookup so the pure helpers run in Node tests.
3. **Silence over a wrong number.** A partial sum would understate a playlist, so the line stays empty until the total is known. In production the provider lookup reports `provider_not_configured` without a YouTube key; an authored `length` covers it.
