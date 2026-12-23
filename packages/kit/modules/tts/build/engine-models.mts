/*
 * A SITE ENGINE'S MODEL FILES, COPIED TO THE SITE'S OWN STORAGE (openspec: article-tts). An engine that lists its model
 * files (tts.engines.<key>.models: the origin's address, pinned to a revision, and the names) has each file fetched
 * from the origin once and put in the site's public `models` bucket, under engines/<key>/<a hash of the address>/ (lib/
 * engines.ts modelsFolder), insert-only: a file already there is left alone, so a deploy after the first copies
 * nothing, and a new address (a new revision) is a new folder. The browser fetches from the origin first and from this
 * copy only when the origin does not answer (lib/engines.ts modelSources), as the kit's own engine's weights are
 * (./setup.mts mirror), so the site's bandwidth is spent only when the origin is down.
 *
 * Run by the deploy once the functions are live (./steps.mts, tts-engine-models), and by the dev server against the
 * local stack only (vite/index.mts); never by a dev server against a remote one. A file the bucket refuses (a hosted
 * plan's size cap) is reported and the rest go on: the origin stays the first source.
 *
 * The voice clips the site can be read in are copied the same way (mirrorVoiceClips), to clips/<a hash of the clip's
 * address> (lib/engines.ts clipPath): the clip's own address first in the browser, this copy when it fails.
 *
 * Each request has a time limit (LIMIT), so a transfer that stalls is reported and left for the next deploy.
 *
 *   mirrorEngineModels({ url, key, engines, fetch?, log? })   → { uploaded, present, refused }
 *   mirrorVoiceClips({ url, key, clips, fetch?, log? })       → { uploaded, present, refused }
 *   clipsOf(root, site)                                         the clips: the content build's list, and the config's
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { enginesOf, clipPath, ENGINES_USED_FILE, type EngineServer } from '../lib/engines.js'
import { readServices, voiceClips } from '../lib/services.js'

const typeOf = (f: string) => (f.endsWith('.json') ? 'application/json' : 'application/octet-stream')
type Go = typeof fetch
/* how long one request may take, its body included: long enough for a model of a few hundred megabytes */
export const LIMIT = 180_000
const limited = (go: Go, limit: number): Go => (at: any, init: any = {}) => go(at, { ...init, signal: AbortSignal.timeout(limit) })
/* one file into the bucket, unless it is there: 'uploaded', 'present' or the reason it was not copied */
async function copyOnce(go: Go, site: string, key: string, at: string, from: string, type: string): Promise<'uploaded' | 'present' | string> {
  const head = await go(`${site}/storage/v1/object/public/models/${at}`, { method: 'HEAD', cache: 'no-store' }).catch(() => null)
  if (head && head.ok) return 'present'
  const src = await go(from, { redirect: 'follow' }).catch(() => null)
  if (!src || !src.ok) return `the origin answered ${src ? src.status : 'nothing'}; not copied`
  const body = await src.arrayBuffer().catch(() => null)   /* cut off, or still arriving at the limit */
  if (!body) return 'did not arrive in time; not copied, the next deploy tries again'
  const bytes = new Uint8Array(body)
  const put = await go(`${site}/storage/v1/object/models/${at}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, apikey: key, 'content-type': type, 'cache-control': 'max-age=31536000', 'x-upsert': 'false' },
    body: bytes,
  }).catch(() => null)
  if (put && put.ok) return 'uploaded'
  /* taken meanwhile (two deploys at once): there is a copy, which is what was wanted */
  const why = put ? await put.text().catch(() => '') : ''
  if (put && (put.status === 409 || /already exists|Duplicate/i.test(why))) return 'present'
  return `(${(bytes.length / 1048576).toFixed(1)} MB) not copied — ${put ? put.status + ' ' + why.slice(0, 160) : 'no answer'}`
}

export async function mirrorEngineModels(o: { url: string, key: string, engines: Record<string, EngineServer>, fetch?: typeof fetch, log?: (m: string) => void, limit?: number }) {
  const log = o.log ?? console.log
  const go = limited(o.fetch ?? fetch, o.limit ?? LIMIT)
  const site = String(o.url || '').replace(/\/+$/, '')
  let uploaded = 0, present = 0, refused = 0
  if (!site || !o.key) return { uploaded, present, refused }
  for (const [name, e] of Object.entries(o.engines)) {
    const m = e.models
    if (!m) continue
    for (const file of m.files) {
      const r = await copyOnce(go, site, o.key, `${m.folder}/${file}`, m.base + file, typeOf(file))
      if (r === 'uploaded') uploaded++
      else if (r === 'present') present++
      else { refused++; log(`› read-aloud: ${name} ${file} ${r}`) }
    }
  }
  if (uploaded || refused) log(`› read-aloud: engine model files — ${uploaded} copied, ${present} already there${refused ? `, ${refused} not copied` : ''}`)
  return { uploaded, present, refused }
}

/* the site's engines that list model files */
export const enginesWithModels = (site: any) => Object.fromEntries(Object.entries(enginesOf(readServices(site?.tts).engines).server).filter(([, e]) => e.models))

/* the voice clips into the bucket, each once (lib/engines.ts clipPath) */
export async function mirrorVoiceClips(o: { url: string, key: string, clips: string[], fetch?: typeof fetch, log?: (m: string) => void, limit?: number }) {
  const log = o.log ?? console.log
  const go = limited(o.fetch ?? fetch, o.limit ?? LIMIT)
  const site = String(o.url || '').replace(/\/+$/, '')
  let uploaded = 0, present = 0, refused = 0
  if (!site || !o.key) return { uploaded, present, refused }
  for (const clip of o.clips) {
    const r = await copyOnce(go, site, o.key, clipPath(clip), clip, 'application/octet-stream')
    if (r === 'uploaded') uploaded++
    else if (r === 'present') present++
    else { refused++; log(`› read-aloud: voice clip ${clip} ${r}`) }
  }
  if (uploaded || refused) log(`› read-aloud: voice clips — ${uploaded} copied, ${present} already there${refused ? `, ${refused} not copied` : ''}`)
  return { uploaded, present, refused }
}

/* the clips the site can be read in: the content build's list (.velite/${ENGINES_USED_FILE}, the content's voices too)
   and the config's own, for a deploy that finds no content build */
export function clipsOf(root: string, site: any): string[] {
  const file = path.join(root || process.cwd(), '.velite', ENGINES_USED_FILE)
  let built: string[] = []
  try { if (existsSync(file)) { const j = JSON.parse(readFileSync(file, 'utf8')); if (Array.isArray(j.clips)) built = j.clips.map(String) } } catch { /* unreadable: the config's alone */ }
  return [...new Set([...built, ...voiceClips(site?.tts)])].sort()
}
