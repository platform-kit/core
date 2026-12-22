# Tasks

## 1. One path

- [x] 1.1 Move the reading rules out of `ArticleTTS.vue` into one shared piece of `modules/tts`: who reads, the voice lists, asking and finding provider parts; the article player uses it and plays as before (read-aloud tests pass; an article checked in a browser). Done: `theme/src/lib/read-aloud.ts` (`useReadAloud`); `ArticleTTS.vue` uses it; read-aloud tests pass; the article checked on the dev site (13 provider voices then the engine's, Coral made by the provider).
- [x] 1.2 Write books into the speech function's allow-list (`build/tts-allowed.mts`), each chapter's parts under `books/<slug>`; a test shows a book's words allowed and other words refused. Done: `build/tts-allowed.mts`; test "a book's allow-list holds every page…" in `build/tts-provider.test.mts` passes (10/10).
- [x] 1.3 The book reader uses the shared piece: a chapter is read by the provider where it serves the reader, the engine otherwise; the provider's voices are offered in the reader's settings beside the engine's. Done: `BookReader.vue` uses `useReadAloud`; its settings list the provider's voices then the engine's.

## 2. Verification

- [x] 2.1 In a browser, signed in: a book chapter plays in a provider voice, switching to an engine voice keeps the place; signed out: the engine reads it. An article still does both. Done on the dev site, 2026-12-22: signed in, a book chapter played in Alloy (tts-speak 200s, clock 0:12); choosing Male 1 kept playing with no provider calls (0:15); signed out, only the engine's voices and no provider call; the article still does both.
- [x] 2.2 Update the spoken-books docs page and the `article-tts` spec; `docs-check` and `openspec validate --strict` pass. Done: spoken-books page and the delta; docs-check and validate pass.
