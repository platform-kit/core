/*
 * THE KIT NAMES NO SITE (AGENTS.md, "Repository boundaries").
 *
 * A downstream site's name, address and own words never go into PlatformKit's repository: not a file, not a path,
 * not a commit message. The words to refuse cannot be written here, or the kit would name the sites it refuses, so
 * they come from the sites themselves: every site fetched into `sites/external/` gives its name (the `name:` of its
 * platformkit.config.js) and the first word of its folder, and may list more words in its own repository, one per
 * line, in `.platformkit/boundary` (# starts a comment). With no site fetched (a clean clone, CI) there is nothing
 * to refuse and every check passes.
 *
 *   --staged             the files and paths a commit is about to record (the pre-commit hook)
 *   --message-file <f>   a commit's message (the commit-msg hook)
 *   --outgoing           every commit a push would send: messages, paths and added lines (the pre-push hook, which
 *                        passes on the refs Git gives it on stdin, so the commits checked are the ones being pushed)
 *   --history [rev]      every commit reachable from rev (HEAD by default): messages, paths and added lines, against the
 *                        sites' names and the titles, slugs, authors and names of their compiled content (contentTerms)
 *   (nothing)            every tracked file and path, as the working tree holds them (build/site-boundary.test.mts)
 *
 * A match prints where it is and exits 1.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

export type Hit = { where: string; term: string }

/* the words every fetched site gives; lower case, four letters or more, so no short word matches by accident */
export function siteTerms(root: string): string[] {
  const dir = path.join(root, 'sites', 'external')
  if (!fs.existsSync(dir)) return []
  const terms = new Set<string>()
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    const site = path.join(dir, e.name)
    terms.add(e.name.split(/[-_.]/)[0])
    const config = path.join(site, 'platformkit.config.js')
    if (fs.existsSync(config)) {
      const m = fs.readFileSync(config, 'utf8').match(/^\s*name:\s*['"]([^'"]+)['"]/m)
      if (m) terms.add(m[1])
    }
    const own = path.join(site, '.platformkit', 'boundary')
    if (fs.existsSync(own)) for (const l of fs.readFileSync(own, 'utf8').split('\n')) { const t = l.replace(/#.*/, '').trim(); if (t) terms.add(t) }
  }
  return [...new Set([...terms].map((t) => t.toLowerCase()))].filter((t) => t.length >= 4).sort()
}

export function find(text: string, terms: string[], where: string): Hit[] {
  if (!terms.length || !text) return []
  const low = text.toLowerCase(), hits: Hit[] = []
  for (const term of terms) {
    for (let i = low.indexOf(term); i !== -1; i = low.indexOf(term, i + term.length))
      hits.push({ where: `${where}:${low.slice(0, i).split('\n').length}`, term })
  }
  return hits
}

const git = (root: string, args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const blob = (root: string, sha: string) => execFileSync('git', ['cat-file', 'blob', sha], { cwd: root, maxBuffer: 1 << 28 })
const binary = (buf: Buffer) => buf.subarray(0, 8000).includes(0)
const inText = (buf: Buffer, terms: string[], where: string) => (binary(buf) ? [] : find(buf.toString('utf8'), terms, where))

/* what a commit is about to record: each staged file's path and its staged text (a link's text is its target) */
export function checkStaged(root: string, terms = siteTerms(root)): Hit[] {
  if (!terms.length) return []
  const changed = new Set(git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR']).split('\n').filter(Boolean))
  const hits: Hit[] = []
  for (const line of git(root, ['ls-files', '--stage']).split('\n').filter(Boolean)) {
    const [meta, file] = line.split('\t')
    if (!changed.has(file)) continue
    hits.push(...find(file, terms, `${file} (its path)`), ...inText(blob(root, meta.split(' ')[1]), terms, file))
  }
  return hits
}

/* every tracked file, as it stands in the working tree, so the test sees an edit before it is committed */
export function checkTree(root: string, terms = siteTerms(root)): Hit[] {
  if (!terms.length) return []
  const hits: Hit[] = []
  for (const file of git(root, ['ls-files']).split('\n').filter(Boolean)) {
    hits.push(...find(file, terms, `${file} (its path)`))
    const full = path.join(root, file)
    if (!fs.existsSync(full)) continue
    const st = fs.lstatSync(full)
    if (st.isSymbolicLink()) hits.push(...find(fs.readlinkSync(full), terms, `${file} (its link)`))
    else if (st.isFile()) hits.push(...inText(fs.readFileSync(full), terms, file))
  }
  return hits
}

export function checkMessage(text: string, terms: string[]): Hit[] {
  return find(text.split('\n').filter((l) => !l.startsWith('#')).join('\n'), terms, 'the commit message')
}

const ZERO = /^0+$/

/* the commits a push sends. Git gives the pre-push hook one line per ref, "<local ref> <local sha> <remote ref>
   <remote sha>": a new remote ref sends what no remote branch has; an update sends what the remote ref lacks; a
   deletion sends nothing. With no refs given (run by hand) it is the current branch against its upstream. */
export function outgoingCommits(root: string, refs = ''): string[] {
  const lines = refs.split('\n').map((l) => l.trim().split(/\s+/)).filter((f) => f.length === 4)
  const ranges: string[][] = []
  if (lines.length) {
    for (const [, local, , remote] of lines) {
      if (ZERO.test(local)) continue
      ranges.push(ZERO.test(remote) ? [local, '--not', '--remotes'] : [`${remote}..${local}`])
    }
  } else {
    try { git(root, ['rev-parse', '--verify', '-q', '@{u}']); ranges.push(['@{u}..HEAD']) } catch { ranges.push(['HEAD']) }
  }
  return [...new Set(ranges.flatMap((r) => git(root, ['rev-list', ...r]).split('\n').filter(Boolean)))]
}

/* every commit a push would send: its message, the paths it touches and the lines it adds */
export function checkOutgoing(root: string, terms = siteTerms(root), refs = ''): Hit[] {
  if (!terms.length) return []
  const hits: Hit[] = []
  for (const sha of outgoingCommits(root, refs)) {
    const at = `commit ${sha.slice(0, 8)}`
    hits.push(...find(git(root, ['log', '-1', '--format=%B', sha]), terms, `${at} message`))
    let file = ''
    for (const l of git(root, ['show', '--format=', '--no-color', '--unified=0', sha]).split('\n')) {
      if (l.startsWith('+++ b/')) { file = l.slice(6); hits.push(...find(file, terms, `${at} ${file} (its path)`)) }
      else if (l.startsWith('+') && !l.startsWith('+++')) hits.push(...find(l, terms, `${at} ${file}`).map((h) => ({ ...h, where: `${at} ${file}` })))
    }
  }
  return hits
}

/* THE IDENTIFIERS A SITE'S COMPILED CONTENT GIVES, for the history: a site's book or offer that leaked into an old
   commit leaves its title, not the site's name. Read from each fetched site's compiled content (.velite, so the site
   must have been built), less what the generic sites hold too, and less what the kit's own tracked files hold today:
   the tree is the tree check's and the boundary review's to judge, and an everyday phrase a site's content shares
   with the kit is not a leak of it. Six letters or more. */
/* the fields content is named by. Only fields that compiled content really has are listed: one that no record holds
   finds nothing and only looks like cover. A site that names things in a field of its own lists those words in its
   .platformkit/boundary, which every check here reads (siteTerms) */
const COMPILED_FIELDS = ['title', 'slug', 'author', 'name', 'heading', 'label']
function compiledWords(site: string): Set<string> {
  const out = new Set<string>(), dir = path.join(site, '.velite')
  if (!fs.existsSync(dir)) return out
  const walk = (x: unknown, depth = 0): void => {
    if (depth > 3 || !x || typeof x !== 'object') return
    if (Array.isArray(x)) { for (const y of x) walk(y, depth + 1); return }
    for (const k of COMPILED_FIELDS) { const v = (x as Record<string, unknown>)[k]; if (typeof v === 'string') out.add(v.toLowerCase().trim()) }
    for (const v of Object.values(x)) walk(v, depth + 1)
  }
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) { try { walk(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) } catch { /* not JSON */ } }
  return out
}
export function contentTerms(root: string): string[] {
  const ext = path.join(root, 'sites', 'external')
  if (!fs.existsSync(ext)) return []
  const site = new Set<string>()
  for (const e of fs.readdirSync(ext, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.')) for (const w of compiledWords(path.join(ext, e.name))) site.add(w)
  if (!site.size) return []
  const generic = new Set<string>()
  /* the generic sites are the ones the kit tracks; a folder it does not (a leftover copy of a site) is not one */
  const tracked = new Set(git(root, ['ls-files', 'sites']).split('\n').map((f) => f.split('/')[1]).filter(Boolean))
  for (const name of tracked) if (name !== 'external') for (const w of compiledWords(path.join(root, 'sites', name))) generic.add(w)
  const tree: string[] = []
  for (const file of git(root, ['ls-files']).split('\n').filter(Boolean)) {
    const full = path.join(root, file)
    try { const st = fs.lstatSync(full); if (st.isFile()) { const b = fs.readFileSync(full); if (!binary(b)) tree.push(b.toString('utf8').toLowerCase()) } } catch { /* gone */ }
  }
  const all = tree.join('\n')
  return [...site].filter((w) => w.length >= 6 && /[a-z]/.test(w) && !generic.has(w) && !all.includes(w)).sort()
}

/* every commit reachable from rev: its message, the paths it touches and the lines it adds */
export function checkHistory(root: string, terms: string[], rev = 'HEAD'): Hit[] {
  if (!terms.length) return []
  const hits: Hit[] = []
  let at = '', file = '', message = false
  const log = execFileSync('git', ['log', '-p', '--unified=0', '--no-color', '--format=%x00%h%n%B', rev], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 31 - 1 })
  for (const l of log.split('\n')) {
    if (l.startsWith('\0')) { at = `commit ${l.slice(1)}`; message = true; continue }
    if (l.startsWith('diff --git')) { message = false; continue }
    if (message) hits.push(...find(l, terms, `${at} message`).map((h) => ({ ...h, where: `${at} message` })))
    else if (l.startsWith('+++ b/')) { file = l.slice(6); hits.push(...find(file, terms, `${at} ${file} (its path)`)) }
    else if (l.startsWith('+') && !l.startsWith('+++')) hits.push(...find(l, terms, `${at} ${file}`).map((h) => ({ ...h, where: `${at} ${file}` })))
  }
  return hits
}

export function report(hits: Hit[], what: string): string {
  const uniq = [...new Map(hits.map((h) => [h.where + h.term, h])).values()]
  return `\nsite-boundary: ${what} names a managed site (${[...new Set(uniq.map((h) => h.term))].join(', ')}).\n` +
    `A site's name, address and own words stay in its own repository (AGENTS.md, Repository boundaries).\n` +
    uniq.slice(0, 40).map((h) => `  ${h.where}`).join('\n') + (uniq.length > 40 ? `\n  … and ${uniq.length - 40} more` : '') + '\n'
}

/* run as a script, by either name: the hooks call it as .mjs and the loader serves this .mts */
const bare = (f: string) => path.resolve(f).replace(/\.m?[jt]s$/, "")
if (process.argv[1] && bare(process.argv[1]) === bare(new URL(import.meta.url).pathname)) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim()
  const terms = siteTerms(root), a = process.argv.slice(2)
  let hits: Hit[] = [], what = 'the repository'
  if (a.includes('--staged')) { hits = checkStaged(root, terms); what = 'this commit' }
  else if (a.includes('--message-file')) { hits = checkMessage(fs.readFileSync(a[a.indexOf('--message-file') + 1], 'utf8'), terms); what = 'this commit message' }
  else if (a.includes('--history')) { const r = a[a.indexOf('--history') + 1]; hits = checkHistory(root, [...new Set([...terms, ...contentTerms(root)])], r && !r.startsWith('-') ? r : 'HEAD'); what = 'the history' }
  else if (a.includes('--outgoing')) { hits = checkOutgoing(root, terms, process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8')); what = 'this push' }
  else hits = checkTree(root, terms)
  if (hits.length) { process.stderr.write(report(hits, what)); process.exit(1) }
}
