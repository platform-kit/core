/* the voices the engine speaks in, and the one it speaks in unless asked otherwise */
export const OWN_VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5']
export const OWN_DEFAULT = 'M5'

/*
 * A VOICE, AS A SITE OR AN ITEM NAMES ONE (openspec: article-tts). A plain name, or an entry: its id, and optionally
 * the name the picker shows (label), who to credit for it (credit, shown faintly after the name), a recorded clip to
 * clone it from (sample, an http(s) URL to a wav or mp3, for an engine that clones), and what the picker marks it with
 * (gender, country — a two-letter code, or a part of a country, like GB-SCT). Everything but the id is optional, and a plain name is an entry with only one.
 * In the picker a voice's id is its service and its name together (lib/services.ts voiceKey), and `name` is its own name.
 */
export type VoiceGender = 'female' | 'male' | 'neutral'
export type VoiceEntry = { id: string, label?: string, credit?: string, sample?: string, gender?: VoiceGender, country?: string, name?: string }
export type VoiceInput = string | VoiceEntry

const GENDERS: VoiceGender[] = ['female', 'male', 'neutral']
/* one entry from what a site or an item wrote; null for what is not one (checked properly at build time: voiceFaults) */
export function voiceEntry(v: unknown): VoiceEntry | null {
  if (typeof v === 'string') return v.trim() ? { id: v.trim() } : null
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = String(o.id || '').trim()
  if (!id) return null
  const e: VoiceEntry = { id }
  if (typeof o.label === 'string' && o.label.trim()) e.label = o.label.trim()
  if (typeof o.credit === 'string' && o.credit.trim()) e.credit = o.credit.trim()
  if (typeof o.sample === 'string' && o.sample.trim()) e.sample = o.sample.trim()
  if (GENDERS.includes(o.gender as VoiceGender)) e.gender = o.gender as VoiceGender
  if (typeof o.country === 'string' && /^[a-z]{2}(-[a-z0-9]{1,3})?$/i.test(o.country)) e.country = o.country.toUpperCase()
  return e
}
/* a list of them, each id once (the first one written wins) */
export function voiceEntries(list: unknown): VoiceEntry[] {
  const out: VoiceEntry[] = []
  for (const v of Array.isArray(list) ? list : []) { const e = voiceEntry(v); if (e && !out.some((x) => x.id === e.id)) out.push(e) }
  return out
}
/* what is wrong with a list a site or an item wrote, each fault naming the voice: not an entry, a second of one id, a
   gender or country that is not one, a sample that is not an http(s) URL */
export function voiceFaults(list: unknown, where: string): string[] {
  if (list == null) return []
  if (!Array.isArray(list)) return [`${where}: expected a list of voices`]
  const faults: string[] = [], seen = new Set<string>()
  for (const v of list) {
    const e = voiceEntry(v)
    if (!e) { faults.push(`${where}: ${JSON.stringify(v)} is not a voice (a name, or { id, label?, credit?, sample?, gender?, country? })`); continue }
    if (seen.has(e.id)) faults.push(`${where}: ${e.id} is listed twice`)
    seen.add(e.id)
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>
      if (o.gender != null && !GENDERS.includes(o.gender as VoiceGender)) faults.push(`${where}: ${e.id}'s gender is female, male or neutral`)
      if (o.country != null && !(typeof o.country === 'string' && /^[a-z]{2}(-[a-z0-9]{1,3})?$/i.test(o.country))) faults.push(`${where}: ${e.id}'s country is a two-letter code, like GB, or a part of one, like GB-SCT`)
      if (o.sample != null && !(typeof o.sample === 'string' && /^https?:\/\/\S+$/.test(o.sample))) faults.push(`${where}: ${e.id}'s sample is an http(s) URL to an audio clip`)
    }
  }
  return faults
}

/* the kit's own engine's voices, as entries: F1–F5 are women's voices, M1–M5 men's */
export const OWN_ENTRIES: VoiceEntry[] = OWN_VOICES.map((id) => ({ id, gender: id[0] === 'F' ? 'female' : 'male' }))

/*
 * Which voices an item offers (openspec: article-tts), for either read-aloud voice: the item's own list where it names
 * one, the only list then offered and allowed; else the site's; and the site's is the engine's own where the site
 * names none (the in-browser engine's, or the provider's configured list). The starting voice is the item's where it
 * is on the list, else the site's default where that is, else the list's first. `known`, where given, says which
 * voices the engine can speak: a name outside it is dropped (the kit's engine speaks only its own ten; a cloning engine
 * also any voice with a sample; the provider whatever names it accepts, so it is given none). An item's entry for a
 * voice the site also lists is the item's, with the site's details filling what it leaves out.
 */
export type VoiceChoice = { voices: string[], defaultVoice: string, entries?: VoiceEntry[] }
export function voiceListFor(site: VoiceChoice, item?: { voice?: string, voices?: unknown[] } | null, known?: string[] | ((e: VoiceEntry) => boolean)): Required<VoiceChoice> {
  const speaks = (e: VoiceEntry) => (!known ? true : Array.isArray(known) ? known.includes(e.id) : known(e))
  const siteEntries = site.entries && site.entries.length ? site.entries : site.voices.map((id) => ({ id }))
  const byId = new Map(siteEntries.map((e) => [e.id, e]))
  const own = voiceEntries(item?.voices).map((e) => ({ ...(byId.get(e.id) || {}), ...e })).filter(speaks)
  const entries = own.length ? own : siteEntries
  const voices = entries.map((e) => e.id)
  const want = String(item?.voice || '')
  const defaultVoice = want && voices.includes(want) ? want : voices.includes(site.defaultVoice) ? site.defaultVoice : voices[0] || ''
  return { voices, defaultVoice, entries }
}

/* an item's read-aloud setting, either voice's part of it: `provider` and `browser` each name a voice and a list (and
   `browser` the engine that speaks it); an article's plain `voice` and `voices` are the provider's, as they were before
   the in-browser voice could be chosen */
export function itemVoices(tts: unknown, which: 'provider' | 'browser'): { voice?: string, voices?: unknown[], engine?: string } | null {
  if (!tts || typeof tts !== 'object') return null
  const t = tts as Record<string, any>
  const own = t[which] && typeof t[which] === 'object' ? t[which] : null
  if (own) return { voice: own.voice, voices: own.voices, ...(which === 'browser' && own.engine ? { engine: String(own.engine) } : {}) }
  return which === 'provider' && (t.voice || t.voices) ? { voice: t.voice, voices: t.voices } : null
}
