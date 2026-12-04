/*
 * The agent's design gate — "references first" enforced, not remembered. A note in memory does not stop an
 * agent designing landing sections from its own defaults (icon cards, a bento of empty tiles, page screenshots in a
 * browser frame). So an edit to a file that draws a landing section is refused until a design brief exists for it.
 *
 * The Taste Skill (tasteskill.dev) is required for this work. It is installed per user (~/.claude/skills/design-taste-frontend),
 * never copied into the repository: it carries no licence to redistribute it. Without it, a landing edit is refused with
 * the instruction to install it.
 *
 *   PreToolUse on Edit/Write/MultiEdit: a change to a landing section's component or a look's stylesheet
 *   — components/landing/** in the kit's theme or a site, a site's src/looks/** — is refused (exit 2) unless
 *   .claude/design-briefs/ holds a brief written in the last 24 hours that names at least three reference
 *   sites, each with a screenshot that exists on disk, and the pattern taken from them.
 *
 * A brief is markdown with frontmatter:
 *
 *   ---
 *   section: What's inside (home page)
 *   pattern: one sentence — what the references do that this section will do
 *   skill: design-taste-frontend   (the Taste Skill — tasteskill.dev, ~/.claude/skills/design-taste-frontend — was loaded,
 *                                   its finish gate armed with gate.mjs --start, and its checks run)
 *   references:
 *     - site: Kajabi — "All-in-one" tabs
 *       screenshot: /absolute/path/to/kajabi.png
 *     - …
 *   ---
 *
 * Every attempt, not once a day. Besides the brief, an edit is refused unless, since the user's latest prompt, the agent has
 * opened the Taste Skill's own material: invoked the skill, or read a file under ~/.claude/skills/design-taste-frontend
 * (a reference, a recipe, an asset), or run one of its scripts. A brief from this morning no longer covers a new ask.
 *
 * The gate covers every file under components/landing/ (skins/ included) and a look's stylesheet, and shell writes
 * to them as well as Edit/Write: a heredoc, sed -i, cp, tee, or a node script that writes one (the script's own text
 * is read for the paths it touches) — design work went around the gate through the shell before.
 *
 * Read-only; it never writes a brief itself.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BRIEFS = path.join(ROOT, '.claude', 'design-briefs')
const DAY = 24 * 60 * 60 * 1000

let input = {}
try { input = JSON.parse(await new Promise((r) => { let s = ''; process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => r(s || '{}')) })) } catch {}
const file = String((input.tool_input && (input.tool_input.file_path || input.tool_input.path)) || '')
const SKILL_DIR = 'skills/design-taste-frontend'
/* the Taste Skill is required: installed for this user, or this design work does not start */
const SKILL_INSTALLED = fs.existsSync(path.join(process.env.HOME || '', '.claude', SKILL_DIR))

/* the files that draw a landing section */
export const gated = (f) => /\/components\/landing\/.+\.(vue|css|ts|js)$/.test(f) && !/schemas\.(ts|js)$|sections\.js$|\/(md|icons|glyphs|tilt)\.(ts|js)$/.test(f) || /\/src\/looks\/[^/]+\.css$/.test(f)

/* the gated files a shell command writes: paths named in the command (or in a node script it runs) that it writes to */
const PATHS = /[\w./~-]*(?:components\/landing\/[\w./-]+\.(?:vue|css|ts|js)|src\/looks\/[\w.-]+\.css)/g
export function shellTargets(cmd, read = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return '' } }) {
  let text = cmd
  for (const m of cmd.matchAll(/node(?:\s+-\S+)*\s+([^\s;&|]+\.(?:c?js|mjs))/g)) text += '\n' + read(m[1].replace(/^~/, process.env.HOME || '~'))
  /* a redirect, never an arrow (=>) or a comparison inside a script */
  const writes = /(^|[^2&=\-<>])>{1,2}\s*[^\s&=]|\bsed\s+-i|\btee\b|\bcp\b|\bmv\b|\brm\b|writeFileSync|appendFileSync/.test(text)
  if (!writes) return []
  return [...new Set((text.match(PATHS) || []).filter(gated))]
}

/* since the user's latest prompt, was the Taste Skill's own material opened? (the transcript is the session's JSONL) */
export function skillConsulted(lines, dir = SKILL_DIR, skill = 'design-taste-frontend') {
  let consulted = false
  for (const raw of lines) {
    let e; try { e = JSON.parse(raw) } catch { continue }
    const c = e.message && e.message.content
    if (e.type === 'user') {
      const prompt = typeof c === 'string' ? c : Array.isArray(c) && !c.some((x) => x.type === 'tool_result') ? c.map((x) => x.text || '').join(' ') : null
      if (prompt != null && !/^\s*\[Image:/.test(prompt)) consulted = false   // a new ask: the skill is opened again
      continue
    }
    if (e.type !== 'assistant' || !Array.isArray(c)) continue
    for (const u of c) {
      if (u.type !== 'tool_use') continue
      const i = u.input || {}
      if (u.name === 'Skill' && String(i.skill || '').includes(skill)) consulted = true
      if (JSON.stringify(i).includes(dir)) consulted = true
    }
  }
  return consulted
}

/* the Taste Skill's finish gate, armed for the page being built: its build record in a .taste-skill folder at the
   workspace root or in any site (a workspace site under sites/, or a fetched one under sites/external/) */
const siteDirs = (dir) => { try { return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)) } catch { return [] } }
const armed = () => ['.', ...siteDirs('sites'), ...siteDirs('sites/external')].some((d) => fs.existsSync(path.join(ROOT, d, '.taste-skill', 'build.json')))

/* a brief that counts: recent, three references with screenshots on disk, a pattern */
export function validBrief(text, mtime, now = Date.now(), exists = fs.existsSync) {
  if (now - mtime > DAY) return 'older than a day'
  const fm = (text.match(/^---\n([\s\S]*?)\n---/) || [])[1] || ''
  if (!/^pattern:\s*\S/m.test(fm)) return 'no pattern'
  if (!/^skill:\s*design-taste-frontend\b/m.test(fm)) return 'the Taste Skill was not used (skill: design-taste-frontend)'
  if (!armed()) return "the Taste Skill's finish gate is not armed (node ~/.claude/skills/design-taste-frontend/scripts/gate.mjs --start <page url> …)"
  const shots = [...fm.matchAll(/screenshot:\s*(\S+)/g)].map((m) => m[1])
  if (shots.length < 3) return `${shots.length} reference(s); three are needed`
  const missing = shots.filter((s) => !exists(s))
  if (missing.length) return `screenshot not found: ${missing.join(', ')}`
  return ''
}

const targets = input.tool_name === 'Bash' ? shellTargets(String((input.tool_input && input.tool_input.command) || '')) : gated(file) ? [file] : []
if (process.argv[2] !== 'test' && targets.length && !SKILL_INSTALLED) {
  process.stderr.write(
    `Design gate: ${targets.map((t) => path.relative(ROOT, path.resolve(ROOT, t))).join(', ')} draws a landing section, and the Taste Skill is not installed.\n` +
    `Landing design work in this repository uses the Taste Skill. Install it from tasteskill.dev into ~/.claude/skills/design-taste-frontend, then start again from the skill.\n`)
  process.exit(2)
}
if (process.argv[2] !== 'test' && targets.length && input.transcript_path && fs.existsSync(input.transcript_path)) {
  const lines = fs.readFileSync(input.transcript_path, 'utf8').split('\n')
  /* Impeccable (impeccable.style, James 2026-12-03: "install this and enforce it") is required beside the Taste Skill */
  if (!skillConsulted(lines, 'skills/impeccable', 'impeccable')) {
    process.stderr.write(
      `Design gate: ${targets.map((t) => path.relative(ROOT, path.resolve(ROOT, t))).join(', ')} draws a landing section, and Impeccable has not been opened since the user's latest ask.\n` +
      `Impeccable (impeccable.style, ~/.claude/skills/impeccable) is required beside the Taste Skill: open its SKILL.md or the reference for what you are doing (reference/polish.md, critique.md, craft.md …), or invoke the skill, then design.\n`)
    process.exit(2)
  }
  if (!skillConsulted(lines)) {
    process.stderr.write(
      `Design gate: ${targets.map((t) => path.relative(ROOT, path.resolve(ROOT, t))).join(', ')} draws a landing section, and the Taste Skill has not been opened since the user's latest ask.\n` +
      `Every design attempt starts from the skill, not from memory: open the recipe for what you are building (~/.claude/skills/design-taste-frontend/references/*.md, an asset under assets/, or invoke the skill), look at its demo in a browser, then design. A brief from earlier does not cover a new ask.\n`)
    process.exit(2)
  }
}
if (process.argv[2] !== 'test' && targets.length) {
  const briefs = fs.existsSync(BRIEFS) ? fs.readdirSync(BRIEFS).filter((f) => f.endsWith('.md')) : []
  const reasons = briefs.map((b) => { const p = path.join(BRIEFS, b); return [b, validBrief(fs.readFileSync(p, 'utf8'), fs.statSync(p).mtimeMs)] })
  if (!reasons.some(([, why]) => !why)) {
    process.stderr.write(
      `Design gate: ${path.relative(ROOT, file)} draws a landing section, and no current design brief exists.\n` +
      `Load the Taste Skill first (Skill: design-taste-frontend; ~/.claude/skills/design-taste-frontend), arm its finish gate for the page (scripts/gate.mjs --start <url> --kind <kind> …), and follow its run. Then capture how at least three excellent landing pages solve this same section (Playwright full-page screenshots, ` +
      `sliced and looked at), name the pattern, and write it to .claude/design-briefs/<section>.md (see .claude/hooks/design.mjs for the format). ` +
      `Never show whole-page screenshots; compose the product's own pieces on a designed panel.\n` +
      (reasons.length ? `Briefs found but not valid: ${reasons.map(([b, why]) => `${b} (${why})`).join('; ')}\n` : ''))
    process.exit(2)
  }
}
