/*
 * OPENSPEC DRIVES THE WORK (openspec: assistant-hooks).
 *
 * OpenSpec is the one approval. A request is a SMALL EDIT (one font size, a player that shows a progress bar, a wording
 * fix) or a CHANGE (a feature, a redesign, new data). An edit is written straight away; a change is written only once
 * an OpenSpec change for it exists and the person approved its proposal. Three hooks in .claude/settings.json call this:
 *
 *   prompt   UserPromptSubmit. Each message from the person is a new request. A proposal written since their last
 *            message is approved by this one when it approves ("yes", "approved", "go" …). A proposal with a "## Split"
 *            section (work for the framework and for a site) needs the split named in the approval ("split approved").
 *            A plainly one-sided proposal needs no split. Approvals are kept in each repository's
 *            .git/openspec-approved.json.
 *   check    PreToolUse. A write under a repository's openspec/ folder always passes. Before any other write in the
 *            framework or a fetched site, a model reads the request once and says whether it is an edit or a change,
 *            and which active change it belongs to. An edit passes until the backstop trips: more than five files
 *            changed since the message, a schema file, a new page or route, or a new module. A change passes only
 *            under an approved active change; a request that names one ("build the X change") approves it. A
 *            `git commit` is refused while its repository has a change with every task ticked that is not archived.
 *   stop     Stop. A turn that changed code under an approved change and left its tasks.md untouched is sent back to
 *            update it, and an approved change with every task ticked is sent back to be archived. A turn that made a
 *            small edit is read beside the requirements it touches; one it made untrue is named. Once per turn: a
 *            second stop passes, so it never loops.
 *
 * Writes outside the workspace (the scratchpad, Claude's memory) are never held. Reading is never held.
 * Do not reword a call to get past this, and never write this hook's state or approvals by hand.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'

const ROOT = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..'))
const SITES = path.join(ROOT, 'sites', 'external')
const mode = process.argv[2] || 'check'

let payload = {}
{ let input = ''; for await (const chunk of process.stdin) input += chunk
  try { payload = JSON.parse(input || '{}') } catch (error) { console.error(`openspec gate could not parse Claude's input: ${error.message}`); process.exit(2) } }
const session = String(payload.session_id || '').replace(/[^\w-]/g, '') || 'none'
const stateFile = path.join(os.tmpdir(), `claude-openspec-${session}.json`)
const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')) } catch { return null } }
const save = (s) => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2))

const real = (p) => { let q = p; const tail = []
  while (!fs.existsSync(q) && path.dirname(q) !== q) { tail.unshift(path.basename(q)); q = path.dirname(q) }
  try { return path.join(fs.realpathSync(q), ...tail) } catch { return p } }
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep)
const git = (dir, args) => { try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }

/* ---------- the repositories: the framework, and each site fetched into sites/external ---------- */
const REPOS = [{ id: 'framework', dir: real(ROOT) }]
for (const e of fs.existsSync(SITES) ? fs.readdirSync(SITES, { withFileTypes: true }) : []) {
  const dir = path.join(SITES, e.name)
  if (!e.name.startsWith('.') && fs.existsSync(path.join(dir, '.git'))) REPOS.push({ id: `sites/external/${e.name}`, dir: real(dir) })
}
const gitDir = (repo) => { const g = path.join(repo.dir, '.git')
  try { if (fs.statSync(g).isDirectory()) return g; const m = /gitdir:\s*(.+)/.exec(fs.readFileSync(g, 'utf8')); return m ? path.resolve(repo.dir, m[1].trim()) : g } catch { return g } }
/* the repository a path is in, or null: outside the workspace, in a .git folder, or a file the framework ignores */
const repoOf = (abs) => { const p = real(abs)
  const repo = [...REPOS].sort((a, b) => b.dir.length - a.dir.length).find((r) => inside(p, r.dir))
  if (!repo || p.split(path.sep).includes('.git')) return null
  if (repo.id === 'framework' && p !== repo.dir) { try { execFileSync('git', ['-C', repo.dir, 'check-ignore', '-q', '--no-index', path.relative(repo.dir, p)]); return null } catch {} }
  return repo }
const relIn = (repo, abs) => path.relative(repo.dir, real(abs)).split(path.sep).join('/')
const isSpecPath = (rel) => /^openspec\//.test(rel)

/* ---------- the active changes of a repository ---------- */
const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
const mtime = (f) => { try { return fs.statSync(f).mtimeMs } catch { return 0 } }
const changes = (repo) => { const dir = path.join(repo.dir, 'openspec', 'changes')
  return (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []).filter((e) => e.isDirectory() && e.name !== 'archive').map((e) => {
    const d = path.join(dir, e.name), proposal = read(path.join(d, 'proposal.md')), tasks = read(path.join(d, 'tasks.md'))
    const boxes = [...tasks.matchAll(/^\s*[-*] \[([ xX])\]/gm)].map((m) => m[1])
    return { repo, name: e.name, key: `${repo.id}:${e.name}`, dir: d,
      written: Math.max(mtime(path.join(d, 'proposal.md')), mtime(path.join(d, 'tasks.md')), mtime(path.join(d, 'design.md'))),
      tasksAt: mtime(path.join(d, 'tasks.md')), total: boxes.length, open: boxes.filter((b) => b === ' ').length,
      split: /^#{1,4}\s+Split\b/im.test(proposal),
      why: (proposal.split(/^## Why\s*$/m)[1] || proposal).trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ').slice(0, 300) } }) }
const finished = (c) => c.total > 0 && c.open === 0
const approvalsFile = (repo) => path.join(gitDir(repo), 'openspec-approved.json')
const approvals = (repo) => { try { return JSON.parse(fs.readFileSync(approvalsFile(repo), 'utf8')) } catch { return {} } }
const approve = (c, by) => { const all = approvals(c.repo); all[c.name] = { at: new Date().toISOString(), by: by.slice(0, 200) }
  try { fs.writeFileSync(approvalsFile(c.repo), JSON.stringify(all, null, 2)) } catch {} }
const approved = (c) => !!approvals(c.repo)[c.name]
const allChanges = () => REPOS.flatMap(changes)

/* ---------- what changed since the person's message ---------- */
const snapshot = () => { const out = {}
  for (const repo of REPOS) { const files = {}
    for (const entry of git(repo.dir, ['status', '--porcelain', '-z', '--untracked-files=all']).split('\0')) {
      const rel = entry.slice(3); if (!rel || entry[2] !== ' ') continue
      const abs = path.join(repo.dir, rel)
      const u = entry.startsWith('??') ? 'u:' : ''
      try { const st = fs.statSync(abs); files[rel] = `${u}${st.mtimeMs}:${st.size}` } catch { files[rel] = 'gone' } }
    out[repo.id] = files; out[`${repo.id}#head`] = git(repo.dir, ["rev-parse", "HEAD"]).trim() }
  return out }
const changedSince = (s) => { const now = snapshot(), out = {}
  for (const repo of REPOS) { const before = s.baseline?.[repo.id] || {}, files = new Set()
    /* a file git does not track counts only when the assistant wrote it: a build or a running job that rewrites its
       own output folder is not the assistant's change */
    const wrote = new Set(s.wrote || [])
    for (const [rel, sig] of Object.entries(now[repo.id] || {})) if (before[rel] !== sig && (!String(sig).startsWith('u:') || wrote.has(`${repo.id}:${rel}`))) files.add(rel)
    const head = s.baseline?.[`${repo.id}#head`]
    for (const rel of head ? git(repo.dir, ['log', `${head}..HEAD`, '--name-only', '--format=']).split('\n') : []) if (rel.trim()) files.add(rel.trim())
    const code = [...files].filter((f) => !isSpecPath(f))
    if (code.length) out[repo.id] = code }
  return out }

/* ---------- the model ---------- */
const model = (m, prompt, schema) => {
  /* the hook's own test answers for the model; Claude Code never sets this */
  if (process.env.OPENSPEC_GATE_TEST_ANSWERS) { const all = JSON.parse(fs.readFileSync(process.env.OPENSPEC_GATE_TEST_ANSWERS, 'utf8')); const k = Object.keys(all).filter((x) => prompt.includes(x)).sort((a, b) => b.length - a.length)[0]; if (k) return all[k]; throw new Error('no test answer') }
  const r = spawnSync('claude', ['-p', '--model', m, '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(schema)], { input: prompt, cwd: real(os.tmpdir()), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 150_000 })
  if (r.status !== 0) throw new Error(r.error?.message || r.stderr?.slice(0, 300) || `exit ${r.status}`)
  const o = JSON.parse(r.stdout); if (o.is_error || !o.structured_output) throw new Error(String(o.result || 'no verdict').slice(0, 300))
  return o.structured_output }

const listChanges = (cs) => cs.length ? cs.map((c) => `- ${c.key} (${approved(c) ? 'approved' : 'not approved'}${c.total ? `, ${c.total - c.open}/${c.total} tasks ticked` : ''}): ${c.why}`).join('\n') : '(none)'
const classify = (s) => model('haiku', `A person sent this message to their coding assistant, which works on a software framework and the sites built on it, all planned with OpenSpec.
${(s.history || []).length ? `\nTheir messages before it, oldest first, for context:\n${s.history.map((m) => `"""${m.slice(0, 1500)}"""`).join('\n')}\n` : ''}${(s.carried || []).length ? `\nThe changes the work before this message was on: ${s.carried.join(', ')}\n` : ''}
Their message:
"""${s.request.slice(0, 6000)}"""

The active OpenSpec changes:
${listChanges(allChanges())}

kind:
- "edit": a small, specific change to behaviour or look that exists ("make this font bigger", "make the player use a progress bar", fix one bug, reword a label, a test fix), a question, or housekeeping (run a test, commit, archive, tidy).
- "change": anything a team would plan first: a new feature, page or module, new data, a redesign, a refactor across several parts, a change of how a whole area works.
changes: the keys (exactly as listed) of every active change this message continues, builds, or is plainly part of; [] if none. A message about a group ("close the unfinished framework plans", "finish the payment plans") names every change of that group.
A short go-ahead ("go", "done", "yes", "continue", "carry on") carries on the work before it: give the same changes, with builds as the message that asked for them had it.
builds: true only when the message, or the earlier message a go-ahead carries on, tells the assistant to build, implement, apply, do, continue, close or finish those changes (as in "do the X change", "go ahead with the plan", "approved, build it").`,
  { type: 'object', properties: { kind: { type: 'string', enum: ['edit', 'change'] }, changes: { type: 'array', items: { type: 'string' } }, builds: { type: 'boolean' }, reason: { type: 'string' } }, required: ['kind', 'changes', 'builds', 'reason'] })

/* the person's own words: blocks the harness adds to a message (<system-reminder>…) are not theirs */
const own = (t) => String(t || '').replace(/<([a-z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, '').trim()
const approves = (t) => /^\s*(?:yes|yep|yeah|approved?|ok(?:ay)?|go(?: ahead)?|do it|proceed|lgtm|looks good|sounds good|build it)\b/im.test(t) || /\b(?:i approve|approved)\b/i.test(t)
const stops = (t) => /^\s*(?:stop|cancel|wait|hold on|hold off|don'?t)\b/im.test(t)
/* a message that is only a go-ahead ("continue", "go", "carry on"): it carries on the work before it, decided here rather
   than by the model, which has been seen to drop the changes it carries and so hold work the person already approved */
const goAhead = (t) => /^\s*(?:continue|go(?: on| ahead)?|carry on|keep going|proceed|resume|yes|yep|ok(?:ay)?|done|do it|finish it|get it done)[\s.!]*$/i.test(t)

/* ---------- 1. a message from the person ---------- */
if (mode === 'prompt') {
  const text = own(payload.prompt), prev = load()
  const since = prev?.at ? new Date(prev.at).getTime() : Date.now()
  /* proposals shown to the person since they last wrote, and any still waiting from before */
  const waiting = allChanges().filter((c) => !approved(c) && (c.written > since || (prev?.waiting || []).includes(c.key)))
  const notes = []
  const still = []
  for (const c of waiting) {
    if (stops(text) || !approves(text)) { still.push(c.key); continue }
    if (c.split && !/\bsplit\b/i.test(text)) { still.push(c.key); notes.push(`${c.key} splits work between the framework and a site: the person must approve the split itself ("split approved"); a plain approval leaves it waiting. Show them the Split section.`); continue }
    approve(c, text); notes.push(`approved: ${c.key}`)
  }
  save({ request: text, history: [...(prev?.history || []), prev?.request].filter(Boolean).slice(-4), carried: stops(text) ? [] : (prev?.changes?.length ? prev.changes : prev?.carried || []), at: new Date().toISOString(), baseline: snapshot(), kind: null, changes: [], waiting: still })
  const cs = allChanges().filter((c) => approved(c) || still.includes(c.key))
  console.log(`OpenSpec: a small, specific edit is written straight away. A change (a feature, a redesign, new data, more than five files, a schema, a new page, route or module) waits for an approved OpenSpec change: write its proposal and tasks under openspec/changes/<name>/ without asking (with a "## Split" section when it touches the framework and a site), show the proposal, and stop. Keep its tasks.md ticked as work lands, and archive it when every task is ticked.${cs.length ? `\n${listChanges(cs)}` : ''}${notes.length ? '\n' + notes.join('\n') : ''}`)
  process.exit(0)
}

/* ---------- 3. the end of a turn ---------- */
const GENERIC = new Set(['index', 'main', 'style', 'styles', 'types', 'utils', 'config', 'readme', 'package', 'schema', 'tasks', 'proposal', 'design', 'test'])
const requirements = (repo, files) => {
  const keys = new Set()
  for (const f of files) {
    keys.add(f)
    const base = path.basename(f).replace(/\.[^.]+$/, '').replace(/\.test$/, '')
    if (base.length >= 5 && !GENERIC.has(base.toLowerCase())) keys.add(base)
    const mod = /(?:^|\/)modules\/([^/]+)\//.exec(f); if (mod) keys.add(`modules/${mod[1]}`)
  }
  const dir = path.join(repo.dir, 'openspec', 'specs'), out = []
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    for (const block of read(path.join(dir, name, 'spec.md')).split(/^(?=### Requirement:)/m).slice(1))
      if ([...keys].some((k) => block.includes(k))) out.push({ spec: name, text: block.trim().slice(0, 2500) })
  }
  return out.slice(0, 12) }
const diffOf = (repo, files) => {
  let d = git(repo.dir, ['diff', 'HEAD', '--', ...files])
  for (const f of git(repo.dir, ['ls-files', '--others', '--exclude-standard', '--', ...files]).split('\n').filter(Boolean)) d += `\n--- new file ${f}\n${read(path.join(repo.dir, f)).slice(0, 3000)}`
  return d.slice(0, 40_000) }

if (mode === 'stop') {
  if (payload.stop_hook_active) process.exit(0)   /* sent back once already: never loop */
  const s = load(); if (!s) process.exit(0)
  const changed = changedSince(s)
  if (!Object.keys(changed).length) process.exit(0)
  const problems = [], notes = []
  const cs = allChanges(), mine = cs.filter((c) => (s.changes || []).includes(c.key) && approved(c))
  const since = new Date(s.at).getTime()
  for (const repo of REPOS.filter((r) => changed[r.id])) {
    const ours = mine.filter((c) => c.repo.id === repo.id || c.split)
    if (ours.length && !ours.some((c) => c.tasksAt >= since)) problems.push(`This turn changed code in ${repo.id} for ${ours.map((c) => c.key).join(', ')} and every task list is as it was. Tick each task done, with its evidence, and say where any moved task went.`)
  }
  for (const c of cs.filter((x) => approved(x) && (changed[x.repo.id] || (mine.includes(x) && x.split && Object.keys(changed).length)))) {
    if (finished(c)) problems.push(`${c.key} has every task ticked. Read it against the code once more, correct any requirement the product does not meet, and file it: npx openspec archive ${c.name} -y${c.repo.id === 'framework' ? '' : ` (from ${c.repo.id})`}.`)
  }
  if (!mine.length) {
    for (const repo of REPOS.filter((r) => changed[r.id])) {
      const reqs = requirements(repo, changed[repo.id])
      if (!reqs.length) continue
      const diff = diffOf(repo, changed[repo.id])
      const hash = crypto.createHash('sha1').update(diff).digest('hex')
      if (!diff.trim() || (s.checked || []).includes(hash)) continue
      s.checked = [...(s.checked || []), hash]; save(s)
      try {
        const r = model('sonnet', `A small edit was made to ${repo.id === 'framework' ? 'a software framework' : 'a site built on a software framework'}. Below are its diff and the OpenSpec requirements that name the files it touches. Name every requirement the edit makes untrue: one whose SHALL statement or scenario no longer matches what the code now does. A requirement the edit leaves true, or does not touch, is not named. Wording that merely differs is not untrue.

Diff:
${diff}

Requirements:
${reqs.map((q) => `[${q.spec}]\n${q.text}`).join('\n\n')}`,
          { type: 'object', properties: { untrue: { type: 'array', items: { type: 'object', properties: { spec: { type: 'string' }, requirement: { type: 'string' }, why: { type: 'string' } }, required: ['spec', 'requirement', 'why'] } } }, required: ['untrue'] })
        for (const u of r.untrue || []) problems.push(`The edit makes a requirement untrue: ${repo.id === 'framework' ? '' : repo.id + '/'}openspec/specs/${u.spec}/spec.md, "${u.requirement}": ${u.why}. Correct the requirement (or undo the edit, or, if the edit is really a change, propose it).`)
      } catch (e) { notes.push(`The spec check of this edit did not run (${e.message}).`) }
    }
  }
  if (problems.length) console.log(JSON.stringify({ decision: 'block', reason: `OpenSpec:\n- ${problems.join('\n- ')}` }))
  else if (notes.length) console.log(JSON.stringify({ systemMessage: notes.join(' ') }))
  process.exit(0)
}

/* ---------- 2. before a tool runs ---------- */
/* a shell name set once in the command to a plain value is read as that value (L=/tmp/x.log; … > $L). One set twice, or
   from another command, is left as written, so the write is judged by the folder it runs in */
const named = (cmd) => {
  const set = new Map()
  for (const m of cmd.matchAll(/(?:^|[\s;&|(])([A-Za-z_]\w*)=("[^"\n]*"|'[^'\n]*'|[^\s;&|()<>]*)/g)) set.set(m[1], set.has(m[1]) ? null : m[2].replace(/^["']|["']$/g, ''))
  for (const m of cmd.matchAll(/\b(?:for|read(?:\s+-\w+)*)\s+([A-Za-z_]\w*)/g)) set.set(m[1], null)
  const put = (x, depth = 0) => x.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g, (all, a, b) => {
    const v = set.get(a || b); if (v == null || /[`]|\$\(/.test(v) || depth > 4) return all
    return put(v, depth + 1) })
  return put(cmd) }
/* the command as the shell reads it for a redirect: a > inside a quoted argument, a comment or a script handed to node
   is not one. A quoted redirect target stays, and so does what a shell will run: sh -c '…', eval '…', "$(…)" */
const unquoted = (cmd) => {
  const src = cmd.replace(/(\b(?:node|deno|python3?|ruby|perl)\b[^\n]*?)<<-?\s*(['"])(\w+)\2([^\n]*)\n[\s\S]*?\n\3\s*(?=\n|$)/g, '$1$4')
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '\\') { out += src.slice(i, i + 2); i++; continue }
    if (c === '#' && (i === 0 || /[\s;]/.test(src[i - 1]))) { const e = src.indexOf('\n', i); if (e < 0) break; i = e - 1; continue }
    if (c !== '"' && c !== "'") { out += c; continue }
    let j = i + 1
    while (j < src.length && src[j] !== c) j += c === '"' && src[j] === '\\' ? 2 : 1
    if (j >= src.length) return cmd   /* a quote that never closes: judged as it is written */
    const inner = src.slice(i + 1, j)
    if (/>\s*$/.test(out) || /\$\(|`/.test(inner) && c === '"') out += c + inner + c
    else if (/(?:\b(?:ba|z|da|k)?sh\s+(?:-\w+\s+)*-\w*c|\beval)\s*$/.test(out)) out += ' ' + inner + ' '
    else out += "''"
    i = j
  }
  return out }
/* where a script's file calls write, when every one names a plain path; null when any does not, and then the write
   is judged by the folder it runs in */
const FILE_CALL = /\b(writeFileSync|writeFile|appendFileSync|rmSync|unlinkSync|renameSync|copyFileSync|mkdirSync|cpSync)\b/g
const scriptWrites = (code) => {
  const out = []
  const plain = (q) => /\$\{|\\/.test(q) ? null : q
  const constant = (n) => { const all = [...code.matchAll(new RegExp('(?:^|[\\s,;(])' + n + "\\s*=(?![=>])\\s*(?:(['\"`])([^'\"`\\n]*)\\1(?!\\s*[+.]))?", 'g'))]; return all.length === 1 && all[0][2] != null ? plain(all[0][2]) : null }
  for (const m of code.matchAll(FILE_CALL)) {
    const rest = code.slice(m.index + m[0].length)
    if (/^\s*[,}]/.test(rest)) continue   /* named in an import */
    if (/^(?:renameSync|copyFileSync|cpSync)$/.test(m[1])) return null
    const a = /^\(\s*(?:([A-Za-z_]\w*)\s*(?:\+\s*)?)?(?:(['"`])([^'"`\n]*)\2)?\s*[,)]/.exec(rest)
    if (!a || (a[1] == null && a[3] == null)) return null
    const head = a[1] == null ? '' : constant(a[1]), tail = a[3] == null ? '' : plain(a[3])
    if (head == null || tail == null) return null
    out.push(head + tail)
  }
  return out }

const tool = String(payload.tool_name || ''), args = payload.tool_input || {}
const cwd = path.resolve(String(payload.cwd || ROOT))
/* the paths a call writes; a folder stands for a write whose files cannot be told from the command */
const targets = []
let commitIn = null
if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) {
  const file = String(args.file_path || args.notebook_path || '')
  if (file) targets.push({ abs: path.resolve(cwd, file), known: true })
} else if (tool === 'Bash') {
  const cmd = String(args.command || '')
  /* data written by cat or tee from a heredoc is not a command; a heredoc fed to an interpreter is */
  const shown = named(cmd.replace(/\b(cat|tee)\b([^\n]*?)<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\3\s*(?=\n|$)/g, '$1$2<<$3$4'))
  let dir = cwd; const dirs = []
  for (const m of shown.matchAll(/(?:\bcd|\bgit\s+-C)\s+["']?([^\s"';&|)]+)/g)) { dir = path.resolve(dir, m[1].replace(/^~(?=\/|$)/, os.homedir())); dirs.push(dir) }
  const here = dirs.length ? dirs[dirs.length - 1] : cwd
  const at = (p) => ({ abs: path.resolve(here, p.replace(/^["']|["']$/g, '').replace(/^~(?=\/|$)/, os.homedir())), known: true })
  for (const m of unquoted(shown).matchAll(/(?:^|[^<>&\d-])>{1,2}\s*([^\s;&|)]+)/g)) if (!/^\/dev\//.test(m[1]) && !/^&/.test(m[1])) targets.push(at(m[1]))
  for (const m of shown.matchAll(/\btee\s+(?:-a\s+)?([^\s;&|)]+)/g)) targets.push(at(m[1]))
  for (const m of shown.matchAll(/(?<![\w-])(sed\s+(?:-[a-zA-Z]*i\S*|--in-place)(?:\s+'')?|cp|mv|rm|rmdir|mkdir|touch|ln|install|truncate|chmod)\b([^|;&\n]*)/g)) {
    const ts = m[2].trim().split(/\s+/).filter((t) => t && !t.startsWith('-') && /[\w/.~]/.test(t) && !/^['"]?s[/|#]/.test(t))
    for (const t of /^(?:cp|ln|install)$/.test(m[1]) && !/(?:^|\s)(?:-t|--target-directory)\b/.test(m[2]) ? ts.slice(-1) : ts) targets.push(at(t))
  }
  const written = scriptWrites(shown)
  if (written) for (const p of written) targets.push(at(p))
  /* the openspec command writes only under openspec/; it is never held */
  const opaque = !written || /\bperl\s+-[a-zA-Z]*i|\bpatch\b/.test(shown)
  const gitWrite = /\bgit\b(?:\s+-[cC]\s+\S+)*\s+(?:add|mv|rm|apply|am|cherry-pick|merge|rebase|revert|restore|checkout|switch|reset|stash|filter-repo|update-index|read-tree|commit-tree|update-ref|worktree)\b/.test(shown)
  if (opaque || gitWrite) targets.push({ abs: here, known: false })
  if (/\bgit\b(?:\s+-[cC]\s+\S+)*\s+commit\b/.test(shown.replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?^\s*\2\s*$/gm, ''))) commitIn = repoOf(here)
}

/* a commit waits while its repository holds a finished change that is not archived */
if (commitIn) {
  const left = changes(commitIn).filter(finished)
  if (left.length) {
    console.error(`Blocked: ${commitIn.id} has ${left.length === 1 ? 'a change' : 'changes'} with every task ticked and not archived: ${left.map((c) => c.name).join(', ')}. Read each against the code once more, then file it (npx openspec archive <change> -y, from ${commitIn.id === 'framework' ? 'the workspace root' : commitIn.id}) before committing. If one is not really finished, ask the person.`)
    process.exit(2)
  }
}

const writes = targets.map((t) => ({ ...t, repo: repoOf(t.abs) })).filter((t) => t.repo && !(t.known && isSpecPath(relIn(t.repo, t.abs))))
if (!writes.length) process.exit(0)

const s = load() || { request: '', history: [], carried: [], at: new Date().toISOString(), baseline: snapshot(), kind: null, changes: [], waiting: [] }

/* the files this request has written, so an untracked one is counted as the assistant's (changedSince) */
s.wrote = [...new Set([...(s.wrote || []), ...writes.filter((w) => w.known).map((w) => `${w.repo.id}:${relIn(w.repo, w.abs)}`)])]
save(s)

/* THE BACKSTOP: what makes any request a change, whatever the model said */
const backstop = (() => {
  for (const t of writes.filter((w) => w.known)) {
    const rel = relIn(t.repo, t.abs), isNew = !fs.existsSync(t.abs)
    if (/(?:^|\/)(?:supabase\/(?:schemas|migrations)|db\/schemas|modules\/[^/]+\/(?:schema|integrations\/[^/]+))\/[^/]*\.sql$|(?:^|\/)schema\.sql$/.test(rel)) return `it writes a database schema (${rel})`
    if (isNew && /(?:^|\/)(?:pages|routes)\/.+\.(?:vue|[cm]?[jt]sx?)$/.test(rel)) return `it adds a page or route (${rel})`
    const mod = /^packages\/kit\/modules\/([^/]+)\//.exec(rel)
    if (mod && !fs.existsSync(path.join(t.repo.dir, 'packages', 'kit', 'modules', mod[1]))) return `it adds a module (packages/kit/modules/${mod[1]})`
  }
  const files = new Set()
  for (const [id, list] of Object.entries(changedSince(s))) for (const f of list) files.add(`${id}:${f}`)
  /* the file about to be written is counted when the tool names it. A shell command's files are read out of its text,
     where a word of a quoted script can look like a path, so they count once they have changed on disk, at the next call */
  if (tool !== 'Bash') for (const t of writes.filter((w) => w.known)) files.add(`${t.repo.id}:${relIn(t.repo, t.abs)}`)
  return files.size > 5 ? `it makes ${files.size} files changed since the person's message, more than five` : ''
})()

if (!s.kind && goAhead(s.request) && (s.carried || []).length) { Object.assign(s, { kind: 'change', changes: s.carried, builds: true, reason: 'a go-ahead carries on the work before it' }); save(s) }
if (!s.kind) {
  try { Object.assign(s, (({ kind, changes, builds, reason }) => ({ kind, changes: Array.isArray(changes) ? changes : [], builds, reason }))(classify(s))) }
  catch (e) { console.error(`Blocked: the OpenSpec gate could not read the request (${e.message}); try again.`); process.exit(2) }
  save(s)
}
if (s.kind === 'edit' && !backstop) process.exit(0)

const all = allChanges()
const listed = all.filter((c) => (s.changes || []).includes(c.key))
if (s.builds) for (const c of listed.filter((x) => !approved(x))) {
  if (c.split && !/\bsplit\b/i.test(s.request)) continue
  approve(c, s.request)
}
/* a change opens writes in its own repository, and with a Split section in the other side's too */
const ready = listed.filter(approved)
if (ready.length && writes.every((w) => ready.some((c) => w.repo.id === c.repo.id || c.split))) process.exit(0)
const named_ = listed.find((c) => !approved(c)) || ready[0]
if (named_?.split && !approved(named_)) {
  console.error(`Blocked: ${named_.key} splits work between the framework and a site, so the person approves the split itself. Show them its Split section and ask for "split approved". Do not reword the call to get past this.`)
  process.exit(2)
}

const why = backstop ? `This request counts as a change: ${backstop}.` : `This request is a change (${s.reason || 'the gate read it so'}).`
const which = named_ ? (approved(named_) ? `${named_.key} is approved, but its proposal has no "## Split" section for work in ${writes.find((w) => w.repo.id !== named_.repo.id)?.repo.id || 'another repository'}: add one and have the split approved, or record that work in a change of that repository.` : `It belongs to ${named_.key}, whose proposal the person has not approved: show it to them and stop; their approving reply opens the code.`)
  : 'Write its OpenSpec change first, without asking: openspec/changes/<name>/ with proposal.md, tasks.md and the spec deltas (a "## Split" section when it touches the framework and a site). Show the person the proposal and stop; their approving reply opens the code.'
console.error(`Blocked: ${why} ${which} If you think it is a small edit, say why to the person; do not reword the call to get past this.`)
process.exit(2)
