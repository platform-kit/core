/*
 * The spoken books, as the browser reaches them (openspec: modules-as-packages): whether this browser can speak a chapter,
 * the warm-up of the voice's weights as a reader moves about the site, how text is cut for the voice, and the reader's
 * audiobook player — fetched only when asked for, since it carries the engine.
 */
export { ttsSupported, warmSpeech, warmFirst } from './lib/support.js'
export { chunkText } from './lib/chunk.js'
export { talkPieces, stepsFor, openingCut, TALK, FIRST_WORDS, PACK, recordingParts } from './lib/chunks.js'
export { OWN_VOICES, OWN_DEFAULT, OWN_ENTRIES, voiceListFor, itemVoices, voiceEntry, voiceEntries } from './lib/voices.js'
export type { VoiceEntry, VoiceGender } from './lib/voices.js'
/* the in-browser engines: which reads an item, and what a site's engine module implements (lib/engines.ts) */
export { OWN_ENGINE, browserChoiceFor, servicesFor } from './lib/engines.js'
export type { SpeechEngine, EngineFactory, EngineContext, EngineInfo, BrowserChoice } from './lib/engines.js'
export { timelineOf, nameRecordings } from './lib/parts.js'
/* the provider's recordings' names, the same the speech function and the build give them */
export { fileName, partKey, providerPath } from './functions/tts-speak/names.js'
export const loadAudiobook = () => import('./lib/audiobook.js')
/* a recording's parts joined into one file (mediabunny), fetched only when the last part is made */
export const loadJoin = () => import('./lib/join.js')
/* the voice's own worker, for a reader that speaks somewhere other than the book reader (the copilot); written out here so
   the bundler sees the worker it has to build */
export const createSpeechWorker = () => new Worker(new URL('./lib/tts.worker.ts', import.meta.url), { type: 'module' })
