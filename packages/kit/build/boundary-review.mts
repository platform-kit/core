/*
 * A KIT COMMIT CARRIES ONLY KIT WORK (AGENTS.md, "Repository boundaries").
 *
 * PlatformKit and the sites built on it are worked on together in one workspace, so a request about a site can leave
 * part of itself in the kit: a site's content as sample data, a spec explaining what one site needs, or a feature
 * worded in purely technical terms that exists only because one site wanted it. A word list cannot see the last two,
 * so a model reviews every staged kit change and refuses what belongs in a site:
 *
 *   - a fetched site's content, offers, names, people or wording anywhere in the kit (code, tests, fixtures, docs, specs)
 *   - a site's motivation: a spec, doc or comment that justifies kit work by one site's need
 *   - a feature only a site uses: a new export whose only caller is in a fetched site, or a capability shaped around
 *     one site's offering rather than what any site built on PlatformKit would need
 *
 * What the fetched sites are is read from `sites/external/` at run time (their config, readme and compiled content
 * titles), so this file names no site. With no site fetched there is nothing to compare and the review passes.
 *
 * The review runs the `claude` CLI headless, with no tools, settings or session. Where it is not installed the review
 * is skipped with a note, except in a shell run by an assistant (CLAUDECODE set), where it is required. A person may
 * skip it for one commit with PLATFORMKIT_SKIP_BOUNDARY_REVIEW=1; an assistant may not.
 *
 *   --staged   review what the commit is about to record (the pre-commit hook)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

export type Finding = { file: string; problem: string; move: string }
export type Verdict = { verdict: 'kit' | 'site'; findings: Finding[] }
export type Runner = (prompt: string) => Verdict

const git = (root: string, args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const SKIP_DIRS = new Set(['node_modules', '.velite', 'dist', '.git', '.platformkit-build', 'public'])

/* what each fetched site is: its name, what it says about itself, and the titles of its own content */
export function siteProfiles(root: string): string[] {
  const dir = path.join(root, 'sites', 'external')
  if (!fs.existsSync(dir)) return []
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    const site = path.join(dir, e.name)
    const lines = [`Folder: sites/external/${e.name}`]
    const config = path.join(site, 'platformkit.config.js')
    if (fs.existsSync(config)) { const m = fs.readFileSync(config, 'utf8').match(/^\s*name:\s*['"]([^'"]+)['"]/m); if (m) lines.push(`Name: ${m[1]}`) }
    try { const d = JSON.parse(fs.readFileSync(path.join(site, 'package.json'), 'utf8')).description; if (d) lines.push(`Description: ${d}`) } catch { /* none */ }
    try { lines.push(`Readme: ${fs.readFileSync(path.join(site, 'README.md'), 'utf8').slice(0, 800).replace(/\s+/g, ' ')}`) } catch { /* none */ }
    const titles: string[] = []
    /* every collection the site compiled, whatever it is called: the kit guesses at no site's content types */
    const compiled = path.join(site, '.velite')
    for (const f of fs.existsSync(compiled) ? fs.readdirSync(compiled).filter((n) => n.endsWith('.json')) : []) {
      try {
        const d = JSON.parse(fs.readFileSync(path.join(compiled, f), 'utf8'))
        if (!Array.isArray(d) || d.length > 500) continue
        for (const x of d) for (const k of ['title', 'name', 'author', 'slug', 'sku']) if (typeof x?.[k] === 'string') titles.push(x[k])
      } catch { /* not readable as JSON */ }
    }
    if (titles.length) lines.push(`Its own content and offers: ${[...new Set(titles)].slice(0, 150).join(' | ')}`)
    out.push(lines.join('\n'))
  }
  return out
}

/* the staged kit change, each file cut to a readable length */
export function stagedDiff(root: string, perFile = 400, total = 150_000): string {
  const raw = git(root, ['diff', '--cached', '--no-color', '--unified=3', '--', '.', ':(exclude)package-lock.json', ':(exclude)*.lock'])
  const parts = raw.split(/^(?=diff --git )/m).map((p) => { const l = p.split('\n'); return l.length > perFile ? l.slice(0, perFile).join('\n') + `\n… (${l.length - perFile} more lines of this file not shown)` : p })
  const text = parts.join('')
  return text.length > total ? text.slice(0, total) + '\n… (the rest of the change is not shown)' : text
}

const walk = (dir: string, out: string[] = []) => {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out); else if (/\.(m?[jt]s|vue|md|json|ya?ml|sql)$/.test(e.name)) out.push(p)
  }
  return out
}

/* new exports whose only callers outside the kit's own definition are in a fetched site */
export function soleSiteUses(root: string, diff: string): string[] {
  const names = new Set<string>()
  for (const m of diff.matchAll(/^\+.*\bexport\s+(?:default\s+)?(?:async\s+)?(?:const|let|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]{3,})/gm)) names.add(m[1])
  if (!names.size) return []
  const siteFiles = walk(path.join(root, 'sites', 'external')).map((f) => ({ f, t: fs.readFileSync(f, 'utf8') }))
  const out: string[] = []
  for (const n of names) {
    const re = new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b`)
    const inSites = siteFiles.filter(({ t }) => re.test(t)).map(({ f }) => path.relative(root, f))
    if (!inSites.length) continue
    let inKit: string[] = []
    try { inKit = git(root, ['grep', '-lw', '--cached', n]).split('\n').filter(Boolean) } catch { /* no match */ }
    if (inKit.length <= 1) out.push(`${n}: used in ${inSites.slice(0, 3).join(', ')}; in the kit only where it is defined${inKit[0] ? ` (${inKit[0]})` : ''}`)
  }
  return out
}

export function prompt(profiles: string[], diff: string, sole: string[]): string {
  return `You review a commit to PlatformKit, an open-source TypeScript framework for building sites (content, store, community, courses, scheduling and more). It is public and used by many unrelated sites. Sites built on it live in their own repositories; some are fetched into this workspace so a person can work on a site and the framework together. Your job: make sure this commit carries ONLY framework work, and nothing that belongs to a site.

The sites fetched into this workspace right now:
${profiles.map((p, i) => `--- site ${i + 1}\n${p}`).join('\n')}

Refuse the commit (verdict "site") if any part of the change does one of these:
1. Brings a fetched site's content, offers, product names, people, teachers, books, quotes, wording, tone, branding or subject matter into the kit, in any file: code, tests, fixtures, seeds, sample data, docs, specs, comments. Sample data in the kit must be neutral and invented, unrelated to any fetched site's subject.
2. Justifies or describes kit work by a particular site's need, in a spec, doc, task list, comment or name ("so the site can sell its coaching", "for the community's diagnostics").
3. Adds a capability that only a fetched site would want: shaped around one site's offering or vocabulary rather than what any site built on PlatformKit needs, or a new export whose only caller is in a fetched site (evidence below). A framework feature is fine when any site could reasonably use it and it is described in the framework's own terms.

Do not refuse generic framework work just because a fetched site will also use it. Judge the change, not the people. Be specific: name the file and what must move to the site or be made neutral.

New exports whose only caller is in a fetched site:
${sole.length ? sole.map((s) => `- ${s}`).join('\n') : '(none)'}

The staged change:
${diff}`
}

const SCHEMA = { type: 'object', properties: { verdict: { type: 'string', enum: ['kit', 'site'] }, findings: { type: 'array', items: { type: 'object', properties: { file: { type: 'string' }, problem: { type: 'string' }, move: { type: 'string' } }, required: ['file', 'problem', 'move'] } } }, required: ['verdict', 'findings'] }

/* the claude CLI, headless: no tools, no settings, no session, run outside the workspace so no project file loads */
export const claudeRunner = (model = process.env.PLATFORMKIT_BOUNDARY_MODEL || 'sonnet'): Runner => (text) => {
  const r = spawnSync('claude', ['-p', '--model', model, '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA)], { input: text, cwd: fs.realpathSync(os.tmpdir()), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 240_000 })
  if (r.status !== 0) throw new Error(`the review model did not answer (${r.error?.message || r.stderr?.slice(0, 300) || `exit ${r.status}`})`)
  const out = JSON.parse(r.stdout)
  if (out.is_error || !out.structured_output) throw new Error(`the review model gave no verdict (${String(out.result || '').slice(0, 300)})`)
  return out.structured_output as Verdict
}

export type Outcome = { status: 'pass' | 'skip' | 'refuse'; message: string }

export function review(root: string, run: Runner): Outcome {
  const profiles = siteProfiles(root)
  if (!profiles.length) return { status: 'skip', message: 'no site is fetched, so there is nothing to keep out' }
  const diff = stagedDiff(root)
  if (!diff.trim()) return { status: 'pass', message: 'nothing staged' }
  const v = run(prompt(profiles, diff, soleSiteUses(root, diff)))
  if (v.verdict === 'kit' && !v.findings.length) return { status: 'pass', message: 'the change is framework work' }
  return { status: 'refuse', message: v.findings.map((f) => `  ${f.file}: ${f.problem}\n    → ${f.move}`).join('\n') || '  (the reviewer refused without findings)' }
}

const hasClaude = () => spawnSync('claude', ['--version'], { encoding: 'utf8' }).status === 0

const bare = (f: string) => path.resolve(f).replace(/\.m?[jt]s$/, '')
if (process.argv[1] && bare(process.argv[1]) === bare(new URL(import.meta.url).pathname)) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim()
  const assistant = !!process.env.CLAUDECODE
  if (!assistant && process.env.PLATFORMKIT_SKIP_BOUNDARY_REVIEW === '1') { console.error('boundary-review: skipped for this commit (PLATFORMKIT_SKIP_BOUNDARY_REVIEW=1)'); process.exit(0) }
  if (!siteProfiles(root).length) process.exit(0)
  if (!hasClaude()) {
    if (assistant) { console.error('boundary-review: refused — an assistant\'s kit commit must be reviewed, and the claude CLI is not installed.'); process.exit(1) }
    console.error('boundary-review: skipped — install the claude CLI to review kit commits against the fetched sites.'); process.exit(0)
  }
  let o: Outcome
  try { o = review(root, claudeRunner()) } catch (error) {
    console.error(`boundary-review: refused — ${(error as Error).message}. Retry the commit; a person may skip with PLATFORMKIT_SKIP_BOUNDARY_REVIEW=1.`); process.exit(1)
  }
  if (o.status === 'refuse') {
    console.error(`\nboundary-review: this commit carries site work into PlatformKit. Move it to the site's own repository, or make it neutral framework work:\n${o.message}\n`)
    process.exit(1)
  }
}
