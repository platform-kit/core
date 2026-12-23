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
 * The list names every cloud service on for the item (lib/services.ts servicesFor), each with the item's own voices for
 * it where it names them (the function allows only those then) or none (the service's). A service off for the item is
 * not on it, so the function refuses it; an item with no cloud service on has no list.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { speakable, bookChapters, chapterSpeech } from '../src/lib/speech.js'
import { recordingParts, allowedPath, partKey, voiceEntries, servicesFor, itemVoicesFor, type PublicTts } from '../modules/tts/build/index.mjs'

export const ALLOWED_FILE = '.velite/tts-allowed.json'
/* the collections read aloud with the provider as one text each, as the folder tts-speak keeps them under; books are
   read a page at a time, below */
const KINDS: Record<string, string> = { articles: 'articles' }

export type AllowList = { parts: string[], services: Record<string, string[]> }
export type AllowLists = Record<string, Record<string, AllowList>>

/* collection → slug → its parts' keys and the cloud services on for it, for every item with read-aloud on, words to
   read and a cloud service to read them */
export async function allowListsOf(collections: Record<string, any>, tts: PublicTts): Promise<AllowLists> {
  const out: AllowLists = {}
  const cloudsFor = (itemTts: unknown) => {
    const on = servicesFor(tts, itemTts)
    const clouds = on.filter((s) => s.kind === 'cloud')
    return clouds.length ? Object.fromEntries(clouds.map((s) => [s.key, [...new Set(voiceEntries(itemVoicesFor(itemTts, s, tts.services)?.voices).map((e) => e.id))]])) : null
  }
  for (const [collection, kind] of Object.entries(KINDS)) {
    for (const item of collections[collection] || []) {
      if (!item || !item.tts || item.published === false) continue
      const services = cloudsFor(item.tts)
      if (!services) continue
      const slug = String(item.id || item.slug || '')
      const parts = recordingParts(speakable(String(item.body || '')))
      if (!slug || !parts.length) continue
      ;(out[kind] ||= {})[slug] = { parts: await Promise.all(parts.map(partKey)), services }
    }
  }
  /* a book: every page it can be read in, as the reader reads it (lib/speech.ts chapterSpeech): the introduction, each
     chapter's text (not where the text is withheld) and each chapter's summary from its companion. One list for the
     whole book, its parts in reading order, each key once */
  const companions = new Map((collections.companions || []).map((c: any) => [String(c.book), c]))
  for (const book of collections.books || []) {
    if (!book || book.published === false) continue
    const services = cloudsFor(book.tts)
    if (!services) continue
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
    ;(out.books ||= {})[slug] = { parts: [...new Set(keys)], services }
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
