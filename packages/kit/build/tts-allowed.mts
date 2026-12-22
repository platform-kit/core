/*
 * THE SPEECH FUNCTION'S ALLOW-LIST (openspec: article-tts). tts-speak records only the site's own published words: for
 * every item with read-aloud on, the keys of its parts (modules/tts/functions/tts-speak/names.ts), in order, cut
 * exactly as the reader's browser cuts them (speakable, then recordingParts). It never holds the words themselves, so
 * a members-only item's text does not reach the public audio bucket.
 *
 * Worked out in the content build's prepare step (velite.mts), where every item still has its whole text — a gated
 * item's included, before the gate takes it out of what is published — and written beside the content as
 * .velite/tts-allowed.json. From there a deploy sends it to the site's bucket (deploy.mts, after the page copies), and
 * the dev server to the local stack's whenever the content is built again (vite/index.mts); a remote stack is never
 * written to from a dev server. Each list replaces the one before, so an edited item's old parts stop being allowed.
 *
 * Where an item names its own provider voices, the list carries them too, and the function allows only those for it;
 * where it names none, the site's (lib/voices.ts, itemVoices). An item that turns the provider off (tts.services) has
 * no list, so the function refuses it.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { speakable, bookChapters, chapterSpeech } from '../src/lib/speech.js'
import { recordingParts, allowedPath, partKey, itemVoices, voiceEntries, itemServicesOf } from '../modules/tts/build/index.mjs'

export const ALLOWED_FILE = '.velite/tts-allowed.json'
/* the collections read aloud with the provider as one text each, as the folder tts-speak keeps them under; books are
   read a page at a time, below */
const KINDS: Record<string, string> = { articles: 'articles' }

export type AllowList = { parts: string[], voices?: string[] }
export type AllowLists = Record<string, Record<string, AllowList>>

/* collection → slug → its parts' keys (and its own provider voices, where it names them), for every item with
   read-aloud on and words to read */
export async function allowListsOf(collections: Record<string, any>): Promise<AllowLists> {
  const out: AllowLists = {}
  for (const [collection, kind] of Object.entries(KINDS)) {
    for (const item of collections[collection] || []) {
      if (!item || !item.tts || item.published === false || itemServicesOf(item.tts).provider === false) continue
      const slug = String(item.id || item.slug || '')
      const parts = recordingParts(speakable(String(item.body || '')))
      if (!slug || !parts.length) continue
      const voices: string[] = voiceEntries(itemVoices(item.tts, 'provider')?.voices).map((e) => e.id)
      ;(out[kind] ||= {})[slug] = { parts: await Promise.all(parts.map(partKey)), ...(voices.length ? { voices: [...new Set(voices)] } : {}) }
    }
  }
  /* a book: every page it can be read in, as the reader reads it (lib/speech.ts chapterSpeech): the introduction, each
     chapter's text (not where the text is withheld) and each chapter's summary from its companion. One list for the
     whole book, its parts in reading order, each key once */
  const companions = new Map((collections.companions || []).map((c: any) => [String(c.book), c]))
  for (const book of collections.books || []) {
    if (!book || book.published === false || itemServicesOf(book.tts).provider === false) continue
    const slug = String(book.slug || book.id || '')
    if (!slug) continue
    const chapters: any[] = bookChapters(String(book.raw || book.body || '').replace(/^---[\s\S]*?\n---\n?/, ''))
    const summaries = new Map(((companions.get(slug) as any)?.chapters || []).map((c: any) => [String(c.title), String(c.summaryMd || '')]))
    const texts: string[] = []
    if (book.introduction) texts.push(chapterSpeech({ intro: true, md: String(book.introduction).trim() }))
    for (const c of chapters) {
      if (book.fullText !== false) texts.push(chapterSpeech(c))
      const summary = summaries.get(String(c.title))
      if (summary) texts.push(chapterSpeech(c, String(summary)))
    }
    const keys: string[] = []
    for (const t of texts) for (const part of recordingParts(t)) keys.push(await partKey(part))
    if (!keys.length) continue
    const voices: string[] = voiceEntries(itemVoices(book.tts, 'provider')?.voices).map((e) => e.id)
    ;(out.books ||= {})[slug] = { parts: [...new Set(keys)], ...(voices.length ? { voices: [...new Set(voices)] } : {}) }
  }
  return out
}

export async function writeAllowLists(root: string, lists: AllowLists) {
  const file = path.join(root, ALLOWED_FILE)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(lists))
}

export async function readAllowLists(root: string): Promise<AllowLists> {
  try { return JSON.parse(await fs.readFile(path.join(root, ALLOWED_FILE), 'utf8')) } catch { return {} }
}

/* every list into the audio bucket, each replacing the one before. Nothing to send, nothing done. */
export async function uploadAllowLists(o: { url: string; key: string; root: string; fetch?: typeof fetch; log?: (m: string) => void }) {
  const log = o.log ?? console.log
  if (!o.url || !o.key) return { uploaded: 0, failed: 0 }
  const lists = await readAllowLists(o.root)
  const base = `${o.url.replace(/\/+$/, '')}/storage/v1/object/audio/`
  let uploaded = 0, failed = 0
  const jobs = Object.entries(lists).flatMap(([kind, items]) => Object.entries(items).map(([slug, list]) => ({ kind, slug, list })))
  const send = async ({ kind, slug, list }: { kind: string, slug: string, list: AllowList }) => {
    const rel = allowedPath(kind, slug)
    const r = await (o.fetch ?? fetch)(base + rel, {
      method: 'POST',
      headers: { Authorization: `Bearer ${o.key}`, apikey: o.key, 'content-type': 'application/json', 'cache-control': 'no-cache', 'x-upsert': 'true' },
      body: JSON.stringify(list),
    }).catch(() => null)
    if (r && r.ok) uploaded++; else failed++
  }
  for (let i = 0; i < jobs.length; i += 8) await Promise.all(jobs.slice(i, i + 8).map(send))
  if (jobs.length) log(`› read-aloud: ${uploaded} allow-list(s) sent${failed ? `, ${failed} failed` : ''}`)
  return { uploaded, failed }
}
