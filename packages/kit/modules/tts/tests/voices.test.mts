/*
 * Which voices an item offers, for either read-aloud voice (openspec: article-tts, lib/voices.ts): the item's own list,
 * the only one then; else the site's; and the starting voice, the item's where it is on the list.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { voiceListFor, itemVoices, OWN_VOICES, OWN_DEFAULT } from '../lib/voices.ts'

const SITE = { voices: OWN_VOICES, defaultVoice: OWN_DEFAULT }
/* the list and the starting voice, apart from the entries that say what each voice is marked with */
const vd = (c: { voices: string[], defaultVoice: string }) => ({ voices: c.voices, defaultVoice: c.defaultVoice })

test('no list of its own: the site\'s, starting in the site\'s default', () => {
  assert.deepEqual(vd(voiceListFor(SITE, null)), SITE)
  assert.deepEqual(vd(voiceListFor(SITE, { voice: 'F3' })), { voices: OWN_VOICES, defaultVoice: 'F3' })
})

test('a list of its own is the only one offered, whatever the site offers', () => {
  assert.deepEqual(vd(voiceListFor({ voices: ['alloy', 'nova'], defaultVoice: 'alloy' }, { voices: ['marin', 'cedar'] })), { voices: ['marin', 'cedar'], defaultVoice: 'marin' })
  assert.deepEqual(vd(voiceListFor(SITE, { voices: ['F1', 'M5'] })), { voices: ['F1', 'M5'], defaultVoice: 'M5' })
  assert.deepEqual(vd(voiceListFor(SITE, { voices: ['F1', 'M2'], voice: 'M2' })), { voices: ['F1', 'M2'], defaultVoice: 'M2' })
})

test('a name the engine cannot speak is dropped from its list; a list left empty is the site\'s', () => {
  assert.deepEqual(voiceListFor(SITE, { voices: ['F1', 'alloy'] }, OWN_VOICES).voices, ['F1'])
  assert.deepEqual(vd(voiceListFor(SITE, { voices: ['alloy'] }, OWN_VOICES)), SITE)
})

test('an item\'s setting, either voice\'s part: plain voice and voices are the provider\'s', () => {
  assert.equal(itemVoices(true, 'browser'), null)
  assert.deepEqual(itemVoices({ voices: ['nova'] }, 'provider'), { voice: undefined, voices: ['nova'] })
  assert.equal(itemVoices({ voices: ['nova'] }, 'browser'), null)
  assert.deepEqual(itemVoices({ voices: ['nova'], browser: { voices: ['F1'] } }, 'browser'), { voice: undefined, voices: ['F1'] })
  assert.deepEqual(itemVoices({ voices: ['nova'], provider: { voices: ['marin'] } }, 'provider'), { voice: undefined, voices: ['marin'] })
})

test('a recording\'s name carries its voice: the same words in two voices never share a name', async () => {
  const { ENGINE, hashInput } = await import('../../../src/lib/speech.ts')
  const words = 'The same words, read in two voices.'
  const names = OWN_VOICES.map((voice) => hashInput(words, { ...ENGINE, voice }))
  assert.equal(new Set(names).size, OWN_VOICES.length)
  /* the engine's default voice keeps the name recordings had before a voice could be chosen */
  assert.equal(hashInput(words), hashInput(words, { ...ENGINE, voice: OWN_DEFAULT }))
})
