/*
 * THE SITE'S FONTS, SERVED BY THE SITE (openspec: self-hosted-fonts). A Google Fonts stylesheet link makes the browser
 * paint every word in a system face, then fetch a stylesheet from one host and the files from another, and swap the
 * type when they land: the page visibly changes font on every load. The standard answer (next/font, Fontsource) is to
 * serve the files from the site's own origin, write their @font-face rules into the head and preload the faces the
 * first screen uses, so the files arrive with the page and nothing swaps.
 *
 * So every Google Fonts stylesheet link in index.html (the kit's own, for the three faces, and any a site adds, like a
 * fourth family) is fetched once, its woff2 files kept in a cache, and the link replaced by its rules pointing at
 * /_fonts/<file>. The dev server answers /_fonts/ from the cache; a build copies the files into the output. Google
 * unreachable (offline), the link stays as it was: the page still has its fonts, as before.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const FONT_BASE = '/_fonts/'
/* a current browser, so Google answers with woff2 split by unicode range */
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const LINK = /<link\b[^>]*\bhref="(https:\/\/fonts\.googleapis\.com\/css2?\?[^"]+)"[^>]*>/g
const PRECONNECT = /<link\b[^>]*\brel="preconnect"[^>]*\bhref="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>\s*/g

/* a stylesheet's rules, each file url replaced by its local name; the files to fetch beside them */
export function localise(css: string) {
  const files: Array<{ url: string; name: string }> = []
  const out = css.replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, (_m, url: string) => {
    const name = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16) + '.woff2'
    files.push({ url, name })
    return `url(${FONT_BASE}${name})`
  })
  return { css: out, files }
}

/* the files worth a preload: the latin, upright face of each family the head names first (the display, body and mono
   faces), one file each, since a variable face serves every weight from it */
export function preloadsOf(css: string, families: string[]) {
  const out: string[] = []
  const blocks = css.split(/\/\*\s*([\w-]+)\s*\*\//)
  for (let i = 1; i < blocks.length; i += 2) {
    if (blocks[i] !== 'latin') continue
    const rule = blocks[i + 1] || ''
    const fam = (rule.match(/font-family:\s*'([^']+)'/) || [])[1]
    if (!fam || !families.includes(fam) || /font-style:\s*italic/.test(rule)) continue
    const src = (rule.match(/url\(([^)]+)\)/) || [])[1]
    if (src && !out.includes(src)) out.push(src)
  }
  return out
}

export function fontHost(cacheDir: string) {
  const css = new Map<string, Promise<string | null>>()
  const kept = new Set<string>()
  async function fetchCss(href: string) {
    if (!css.has(href)) css.set(href, (async () => {
      try {
        const r = await fetch(href.replace(/&amp;/g, '&'), { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) })
        if (!r.ok) return null
        const { css: local, files } = localise(await r.text())
        fs.mkdirSync(cacheDir, { recursive: true })
        await Promise.all(files.map(async (f) => {
          kept.add(f.name)
          const at = path.join(cacheDir, f.name)
          if (fs.existsSync(at)) return
          const b = await fetch(f.url, { signal: AbortSignal.timeout(15000) })
          if (!b.ok) throw new Error('font file ' + b.status)
          fs.writeFileSync(at, Buffer.from(await b.arrayBuffer()))
        }))
        return local
      } catch { css.delete(href); return null }
    })())
    return css.get(href)!
  }
  return {
    /* index.html with each Google link replaced by its rules and the first faces preloaded */
    async transform(html: string, families: string[]) {
      const links = [...html.matchAll(LINK)]
      if (!links.length) return html
      const rules: string[] = []
      let out = html
      for (const m of links) {
        const local = await fetchCss(m[1])
        if (local == null) return html   /* offline: the links stay, the page keeps its fonts the old way */
        rules.push(local)
        out = out.replace(m[0], '')
      }
      const all = rules.join('\n')
      const pre = preloadsOf(all, families).map((h) => `<link rel="preload" href="${h}" as="font" type="font/woff2" crossorigin>`).join('')
      out = out.replace(PRECONNECT, '')
      return out.replace('</head>', `${pre}<style>${all}</style></head>`)
    },
    file: (name: string) => (kept.has(name) || /^[0-9a-f]{16}\.woff2$/.test(name)) ? path.join(cacheDir, name) : null,
    /* the files a build serves: copied into its output */
    copyTo(outDir: string) {
      if (!kept.size) return
      const to = path.join(outDir, FONT_BASE.slice(1))
      fs.mkdirSync(to, { recursive: true })
      for (const n of kept) fs.copyFileSync(path.join(cacheDir, n), path.join(to, n))
    },
  }
}
