## MODIFIED Requirements

### Requirement: The browser speaks what is missing, and shares it

A desktop browser (fine pointer, wide window, enough memory, no data saver, never the prerender) SHALL be offered Generate audiobook for a chapter with no recording: the weights (~400 MB, pinned revision) fetched once into the Cache API, Hugging Face first then the `models` bucket, prefetched quietly on the first non-landing page where the site's content is read by the kit's engine or the copilot or bots module is on; the chapter spoken in a worker, cached at `/__audio/<hash>.mp3`; before generating, the bucket is asked for the name; a signed-in reader's finished chapter is uploaded under the same name (insert only, never replace); the script adopts bucket-made chapters into the store on its next run.

#### Scenario: a chapter another reader made

- **WHEN** a reader opens a chapter whose name is already in the bucket
- **THEN** it plays at once and is not generated

Verified by: `packages/kit/modules/tts/tests/speech.test.mts` — the name is stable across PEOPLE, not just across runs: the same words give the same recording whoever asks, an edited or retitled chapter is a different one, and a chapter’s summary never collides with its text

#### Scenario: no content read by the kit's engine

- **WHEN** a site's books and read-aloud articles all name a site engine, and neither the copilot nor the bots module is on
- **THEN** the warm-up fetches none of the kit's engine's weights

Verified by: `packages/kit/modules/tts/tests/engines.test.mts` — the engines the content uses. NOT VERIFIED in a browser: every fixture site's books use the kit's engine
