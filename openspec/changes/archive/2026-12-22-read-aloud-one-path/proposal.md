# Read-aloud: one path for articles and books

## Why

Articles and books share the audio player (`BookAudio.vue`) and the voice picker, but not the part that decides who reads. The article player (`ArticleTTS.vue`) asks the site's speech provider first and falls back to an in-browser engine. The book reader (`BookReader.vue`) has its own copy of the engine half and no provider half at all. A site that turns on a provider gets it on every article and on no book, though the read-aloud spec says a book may be read by the provider too. Two copies of the same rules also drift: a fix to one does not reach the other.

## What changes

- The rules for reading a text aloud move into one shared piece of the `tts` module, used by both the article player and the book reader:
  - who reads (the provider first for every reader it serves, the item's in-browser engine as the fallback);
  - which voices are offered (both lists in one picker);
  - how a part is asked of the provider and found again in the audio bucket.
- The book reader reads a chapter through the provider where the provider serves the reader, part by part as articles are, and offers the provider's voices in its settings beside the engine's.
- The speech function's allow-list covers books, so it will speak a book's words and only those.
- A book's ready-made recording, and the in-browser engine where the provider does not serve the reader, work as they do today.

## Impact

- `packages/kit/modules/tts` (the shared piece, the allow-list build), `ArticleTTS.vue` and `BookReader.vue` (both use it), the `tts-speak` function (no change expected beyond the allow-list), the spoken-books docs page and the `article-tts` spec.
- A site with a provider pays for book chapters as readers play them, as it does for articles. A site with no provider sees no change.
