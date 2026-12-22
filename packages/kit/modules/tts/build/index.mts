/*
 * The spoken books, as the build and Node reach them (openspec: modules-as-packages): how text is cut for the voice, and
 * the engine's pinned weights. The browser's door is ../index.ts.
 */
export { chunkText } from '../lib/chunk.js'
export { talkPieces, stepsFor, openingCut, TALK, FIRST_WORDS, PACK, recordingParts } from '../lib/chunks.js'
export { allowedPath, partKey } from '../functions/tts-speak/names.js'
export { OWN_VOICES, OWN_DEFAULT, voiceListFor, itemVoices, voiceEntries, voiceEntry, voiceFaults } from '../lib/voices.js'
export { OWN_ENGINE, servicesFor, itemServicesOf, enginesOf, browserOf, itemSpeechFaults, browserChoiceFor, enginesUsed, ENGINES_USED_FILE, modelSources, modelsFolder, voiceClips, clipPath, clipSources } from '../lib/engines.js'
export { REPO, REV, BROWSER_FILES, MODELS } from './setup.mjs'
export { mirrorEngineModels, enginesWithModels, mirrorVoiceClips, clipsOf } from './engine-models.mjs'
