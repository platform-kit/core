/*
 * The copy gate — "the agent never writes copy on its own", enforced, not remembered (James, 2026-12-03: "implement
 * this as a structural requirement so that you never ever ever again write copy on your own").
 *
 * Copy comes from three independent agents, each fresh and each with one method, so their ideas never mix:
 *   copy-taste        the Taste Skill's copy layer   (~/.claude/skills/design-taste-frontend)
 *   copy-copywriting  Corey Haines' copywriting      (~/.claude/skills/copywriting)
 *   copy-cro          Corey Haines' CRO              (~/.claude/skills/cro)
 * Definitions: .claude/agents/copy-*.md; the facts they all read: .claude/copy/context.md.
 *
 *   UserPromptSubmit (`node .claude/hooks/copy.mjs prompt`): an ask about words (a heading, a line, copy, a CTA …)
 *   gets the rule added to the turn: run all three agents, pitch each one's output separately, write nothing yourself.
 *
 *   PreToolUse on Edit/Write/MultiEdit/Bash: a change that puts PROSE into a reader-facing file — a site's content
 *   (sites/<site>/content/**, sites/external/<site>/content/**, but not the docs site, the books or their companions)
 *   or the kit's default strings (packages/kit/theme/src/content/ui/**) — is refused (exit 2) unless every new line of
 *   prose appears word for word in what a copy agent returned in this session, or in the user's own messages. Prose is a
 *   value with three or more words; a path, a link, a number, a slug or a two-word label is not, and passes. A shell
 *   write to such a file cannot be diffed, so it passes only once all three agents have run since the user's latest
 *   message.
 *
 * Read-only.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const AGENTS = ['copy-taste', 'copy-copywriting', 'copy-cro']

/* the reader-facing files */
export const gated = (f) =>
  /(^|\/)sites\/(external\/)?(?!docs\/)[^/]+\/content\/.+\.(md|ya?ml|json)$/.test(f) && !/\/content\/(books|companions)\//.test(f) ||
  /(^|\/)packages\/kit\/theme\/src\/content\/ui\/.+\.md$/.test(f)

/* words a line is compared on: letters and digits only, lower case (so YAML quoting, markdown and tags never matter) */
export const norm = (s) => String(s || '').toLowerCase().replace(/<[^>]+>/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()

/* a line's prose: its value without a YAML key or list dash; prose when it has three or more words */
export function prose(line) {
  const v = String(line).replace(/^\s*(-\s+)?([\w-]+:\s*)?/, '').replace(/^\s*[|>]-?\s*$/, '')
  if (/^\s*(\/|https?:|#|\.\.?\/)\S*\s*$/.test(v)) return ''
  const words = norm(v).split(' ').filter((w) => /[a-z]/.test(w))
  return words.length >= 3 ? norm(v) : ''
}

/* the new prose lines a tool call writes */
export function addedProse(tool, input, read = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return '' } }) {
  const pairs = tool === 'MultiEdit' ? (input.edits || []).map((e) => [e.old_string, e.new_string])
    : tool === 'Edit' ? [[input.old_string, input.new_string]]
    : tool === 'Write' ? [[read(input.file_path), input.content]] : []
  const out = []
  for (const [before, after] of pairs) {
    const had = new Set(String(before || '').split('\n').map(prose).filter(Boolean))
    for (const l of String(after || '').split('\n')) { const p = prose(l); if (p && !had.has(p)) out.push(p) }
  }
  return [...new Set(out)]
}

/* the shell commands that write a gated file (paths named in the command, or in a node script it runs) */
const PATHS = /[\w./~-]*(?:sites\/(?:external\/)?[\w.-]+\/content\/[\w./-]+\.(?:md|ya?ml|json)|packages\/kit\/theme\/src\/content\/ui\/[\w./-]+\.md)/g
export function shellTargets(cmd, read = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return '' } }) {
  /* a heredoc's body is text being written, not commands: it is checked only as the content of its own target */
  const shell = cmd.replace(/<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\s*(?=\n|$)/g, '<<HEREDOC$2')
  const found = []
  const named = (t) => {
    for (const p of t.match(PATHS) || []) if (gated(p)) found.push(p)
    /* a script that names a content file by a relative path ("content/pages/leap.md", after a cd into a site) */
    for (const m of t.matchAll(/["'`](content\/[\w./-]+\.(?:md|ya?ml|json))["'`]/g)) found.push('sites/x/' + m[1])
  }
  for (const seg of shell.split(/\s*(?:;|&&|\|\||\||\n)\s*/)) {
    /* where a redirect or tee writes */
    for (const m of seg.matchAll(/(?:^|[^2&=\-<>])>{1,2}\s*([^\s;&|<>]+)|\btee\s+(?:-a\s+)?([^\s;&|]+)/g)) named(m[1] || m[2] || '')
    /* what sed -i edits, and where cp and mv put a file */
    if (/\bsed\s+(-\S*\s+)*-i/.test(seg)) named(seg)
    const cpmv = seg.match(/^\s*(?:cp|mv)\b.*\s(\S+)\s*$/); if (cpmv) named(cpmv[1])
    /* a node script that writes files: the content files its text names (inline, or a script file it runs) */
    let script = /\bnode\b/.test(seg) ? seg : ''
    for (const m of seg.matchAll(/node(?:\s+-\S+)*\s+([^\s;&|]+\.(?:c?js|mjs))/g)) script += '\n' + read(m[1].replace(/^~/, process.env.HOME || '~'))
    if (/writeFileSync|appendFileSync|\.write\(|createWriteStream/.test(script)) named(script)
  }
  return [...new Set(found)]
}

/* the session read once: the user's words, what each copy agent returned, which agents ran since the latest message */
export function session(lines) {
  const users = [], returned = [], since = new Set(), kind = new Map()
  for (const raw of lines) {
    let e; try { e = JSON.parse(raw) } catch { continue }
    const c = e.message && e.message.content
    if (e.type === 'user') {
      /* a background agent's report or a task notification is recorded as a user turn: it is the agent's words, and
         it is no new ask from James */
      const flat = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text || '').join(' ') : ''
      if (/<task-notification>|Subagent hand-back|<agent-message\b|<system-reminder\b/.test(flat)) { returned.push(flat); continue }
      if (typeof c === 'string') { users.push(c); since.clear(); continue }
      if (!Array.isArray(c)) continue
      const results = c.filter((x) => x.type === 'tool_result')
      for (const r of results) {
        if (!kind.has(r.tool_use_id)) continue
        const t = typeof r.content === 'string' ? r.content : Array.isArray(r.content) ? r.content.map((x) => x.text || '').join('\n') : ''
        returned.push(t)
      }
      /* a message James sends while a turn is running reaches the transcript inside a tool's result: it is his */
      for (const r of results) {
        const t = typeof r.content === 'string' ? r.content : Array.isArray(r.content) ? r.content.map((x) => x.text || '').join('\n') : ''
        for (const m of t.matchAll(/The user sent a new message while you were working:\n([\s\S]*?)(?:\n\nThis is how Claude Code surfaces|$)/g)) users.push(m[1])
      }
      if (!results.length) {
        const t = c.map((x) => x.text || '').join(' ')
        if (t && !/^\s*\[Image:/.test(t)) { users.push(t); since.clear() }
      }
      continue
    }
    if (e.type !== 'assistant' || !Array.isArray(c)) continue
    for (const u of c) {
      if (u.type !== 'tool_use' || !['Agent', 'Task'].includes(u.name)) continue
      /* the agent by its type, or a general agent told to follow its definition (a session started before the
         definitions existed has not loaded them as types) */
      const i = u.input || {}, t = String(i.subagent_type || '')
      const named = AGENTS.includes(t) ? t : AGENTS.find((a) => String(i.prompt || '').includes(`.claude/agents/${a}.md`))
      if (named && i.subagent_type !== 'fork') { kind.set(u.id, named); since.add(named) }
    }
  }
  return { users, returned, ranSince: since }
}

const RULE =
  'Copy rule (James, 2026-12-03): you never write copy yourself. For any ask about words — a heading, a line, a ' +
  'section, a CTA, an email, a page — spawn the three copy agents in ONE message, each fresh (Agent with ' +
  'subagent_type copy-taste, copy-copywriting and copy-cro; never a fork, never one agent for two skills), give each ' +
  'the same task and nothing of the others, then pitch their three outputs separately, labelled by skill, without ' +
  'blending, editing or adding lines of your own. Only words an agent returned, or James\'s own words, may go into ' +
  'the site: .claude/hooks/copy.mjs refuses anything else.'

if (process.argv[2] === 'prompt') {
  let input = {}
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}') } catch {}
  const p = String(input.prompt || '')
  if (/\b(copy|copywrit\w*|heading|headline|sub-?head\w*|tagline|wording|phrasing|phrase|lines?|cta|button text|lead|eyebrow|slogan|messag\w*|email|text|words?|pitch)\b/i.test(p)) process.stdout.write(RULE + '\n')
  process.exit(0)
}

if (process.argv[2] !== 'test') {
  let input = {}
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}') } catch {}
  const tool = input.tool_name, ti = input.tool_input || {}
  const file = String(ti.file_path || ti.path || '')
  const lines = input.transcript_path && fs.existsSync(input.transcript_path) ? fs.readFileSync(input.transcript_path, 'utf8').split('\n') : []
  const s = session(lines)
  if (tool === 'Bash') {
    const targets = shellTargets(String(ti.command || ''))
    const missing = AGENTS.filter((a) => !s.ranSince.has(a))
    if (targets.length && missing.length) {
      process.stderr.write(
        `Copy gate: this command writes ${targets.join(', ')}, reader-facing words, and ${missing.join(', ')} ` +
        `ha${missing.length > 1 ? 've' : 's'} not run since the user's latest message.\n` +
        `A shell write cannot be checked line by line. For a change that is not wording (a path, a link, a number), use Edit. ` +
        `For wording: ${RULE}\n`)
      process.exit(2)
    }
    process.exit(0)
  }
  if (!['Edit', 'Write', 'MultiEdit'].includes(tool) || !gated(file)) process.exit(0)
  /* words already on the site are already approved: moving them (a section into a variant page) writes nothing new */
  const site = (() => {
    const m = path.resolve(ROOT, file).match(/^(.*\/content)\//)
    const out = []
    const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
      for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(books|companions|node_modules)$/.test(e.name)) walk(p) } else if (/\.(md|ya?ml|json)$/.test(e.name)) { try { out.push(fs.readFileSync(p, 'utf8')) } catch {} } } }
    if (m) walk(m[1])
    return out.join('\n')
  })()
  const corpus = norm([...s.returned, ...s.users, site].join('\n'))
  const unsourced = addedProse(tool, ti).filter((p) => !corpus.includes(p))
  if (unsourced.length) {
    process.stderr.write(
      `Copy gate: ${path.relative(ROOT, path.resolve(ROOT, file))} is reader-facing, and this change writes words that ` +
      `no copy agent returned and James did not write:\n${unsourced.map((u) => '  - ' + u).join('\n')}\n${RULE}\n`)
    process.exit(2)
  }
}
