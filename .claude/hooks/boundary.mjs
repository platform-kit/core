/*
 * EVERY REQUEST IS SPLIT INTO KIT AND SITE WORK, AND A PERSON APPROVES THE SPLIT BEFORE ANY WORK BEGINS.
 *
 * PlatformKit (the repo this workspace is) and the sites fetched into sites/external are worked on together, so one
 * request can touch both. The kit is public and never references a site or a site's changes. So:
 *
 *   1. Each message from the person is a new request with no approved split (UserPromptSubmit, `prompt`).
 *   2. Before any write to the kit or a site, Claude proposes the split (`node .claude/hooks/boundary.mjs propose
 *      <file.json>`): kit pieces, each stated as a capability any site would want and naming no site; site pieces
 *      carrying everything specific. A separate model reviews the split against the request; a kit piece it judges to
 *      be site work sends the split back for revision.
 *   3. The person approves it. A CLEAR split (the review puts every piece on the side Claude put it, and finds none that could
 *      sit on either) is approved by an ordinary approval of the work, such as the openspec proposal it is shown in: a
 *      message starting "yes", "approved", "ok", "go", "do it", "proceed" or "lgtm". An AMBIGUOUS split needs the split
 *      itself approved ("split approved"); a plain "approved" leaves it pending. A pending split waits across other
 *      messages until it is approved, replaced, or the person says stop.
 *   4. Writes then open (PreToolUse). A kit write needs kit pieces in the approved split; single edits are not checked
 *      one by one (the commit hooks check what lands in the kit). The approval also records, in the kit's
 *      .git/claude-platformkit, whether there is kit work; the kit's pre-commit reads it.
 *
 * With no site fetched into sites/external there is nothing to split, and the hook holds nothing.
 *
 * Writes outside the workspace (the scratchpad, Claude's memory) are never held. Reading is never held.
 * Do not reword a call to get past this, and never write this hook's state by hand.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const ROOT = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..'))
const SITES = path.join(ROOT, 'sites', 'external')
const mode = process.argv[2] || 'check'

let payload = {}
if (mode !== 'propose') {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  try { payload = JSON.parse(input) } catch (error) { console.error(`boundary could not parse Claude's input: ${error.message}`); process.exit(2) }
}
const session = String(payload.session_id || process.env.CLAUDE_SESSION_ID || '').replace(/[^\w-]/g, '')
const stateFile = (id) => path.join(os.tmpdir(), `claude-split-${id}.json`)
const load = (id) => { try { return JSON.parse(fs.readFileSync(stateFile(id), 'utf8')) } catch { return null } }
const save = (id, s) => fs.writeFileSync(stateFile(id), JSON.stringify(s, null, 2))
const marker = (yes) => { try { fs.writeFileSync(path.join(ROOT, '.git', 'claude-platformkit'), yes ? 'yes' : 'no') } catch { /* no kit .git */ } }

const real = (p) => { let q = p; const tail = []
  while (!fs.existsSync(q) && path.dirname(q) !== q) { tail.unshift(path.basename(q)); q = path.dirname(q) }
  try { return path.join(fs.realpathSync(q), ...tail) } catch { return p } }
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep)
const REAL_ROOT = real(ROOT), REAL_SITES = real(SITES)
const ignoredByKit = (abs) => { if (abs === REAL_ROOT) return false; try { execFileSync('git', ['-C', ROOT, 'check-ignore', '-q', '--no-index', path.relative(REAL_ROOT, abs)]); return true } catch { return false } }
/* no site fetched: every change is framework work, and there is no split to approve */
const fetched = fs.existsSync(SITES) && fs.readdirSync(SITES, { withFileTypes: true }).some((e) => !e.name.startsWith('.') && (e.isDirectory() || e.isSymbolicLink()))
if (!fetched && mode !== 'propose') process.exit(0)
/* 'site', 'kit' or '' (outside the workspace, or a file the kit ignores that is no site's) */
const side = (abs) => { const p = real(abs)
  if (inside(p, REAL_SITES)) return 'site'
  if (!inside(p, REAL_ROOT) || inside(p, path.join(REAL_ROOT, '.git'))) return ''
  return ignoredByKit(p) ? '' : 'kit' }

const profiles = () => { const out = []
  for (const e of fs.existsSync(SITES) ? fs.readdirSync(SITES, { withFileTypes: true }) : []) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    const s = path.join(SITES, e.name); let line = `sites/external/${e.name}`
    try { const m = fs.readFileSync(path.join(s, 'platformkit.config.js'), 'utf8').match(/^\s*name:\s*['"]([^'"]+)['"]/m); if (m) line += ` — ${m[1]}` } catch {}
    try { const d = JSON.parse(fs.readFileSync(path.join(s, 'package.json'), 'utf8')).description; if (d) line += `: ${d}` } catch {}
    out.push(line) }
  return out.join('\n') }

const model = (m, prompt, schema) => {
  const r = spawnSync('claude', ['-p', '--model', m, '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(schema)], { input: prompt, cwd: real(os.tmpdir()), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 180_000 })
  if (r.status !== 0) throw new Error(r.error?.message || r.stderr?.slice(0, 300) || `exit ${r.status}`)
  const o = JSON.parse(r.stdout); if (o.is_error || !o.structured_output) throw new Error(String(o.result || 'no verdict').slice(0, 300))
  return o.structured_output }

const CONTEXT = `PlatformKit is an open-source framework for building sites, public and used by many unrelated sites. Sites built on it live in their own repositories; these are fetched into the workspace so a person can work on a site and the framework together:
${profiles()}
The kit never references a site or a site's changes: no site content, names, offers, wording or subject matter, no site motivation in specs, docs or comments, and no capability that only one site would want.`

/* ---------- 1. a new message: a new request, nothing approved; or the approval of the pending split ---------- */
if (mode === 'prompt') {
  /* the person's own words: blocks the harness injects into a message (<browser_instruction>…, <system-reminder>…) are not theirs */
  const text = String(payload.prompt || '').replace(/<([a-z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, '').trim()
  const s = load(session)
  /* an approval is a line that starts with one (a message may open with a pasted error and approve below it),
     or "I approve" / "approved" anywhere in it */
  const approves = /^\s*(?:yes|yep|yeah|approved?|ok(?:ay)?|go(?: ahead)?|do it|proceed|lgtm|looks good|sounds good)\b/im.test(text) || /\b(?:i approve|approved)\b/i.test(text)
  /* "continue" and its like carry on the request already approved: the split stands */
  if (s?.approved && /^\s*(?:continue|carry on|keep going|go on|resume|finish)\b/i.test(text)) {
    marker(s.split.kit.length > 0)
    console.log(`Boundary: asked to carry on; the approved split still stands. Kit work: ${s.split.kit.length ? s.split.kit.map((k) => k.piece).join('; ') : 'none'}.`)
    process.exit(0)
  }
  const stops = /^\s*(?:stop|cancel|wait|hold on|hold off|don'?t)\b/im.test(text)
  if (s?.pending && !stops) {
    /* a split saved before clear/ambiguous was recorded counts as ambiguous */
    const clear = s.clear === true
    if (approves && (clear || /\bsplit\b/i.test(text))) {
      save(session, { ...s, latest: text, pending: false, approved: true, approvedAt: new Date().toISOString(), approval: text })
      marker(s.split.kit.length > 0)
      console.log(`Boundary: approved: ${clear ? 'the work, and its split is clear' : 'the split'}. Kit work: ${s.split.kit.length ? s.split.kit.map((k) => k.piece).join('; ') : 'none'}. If the message changes the split, propose the revised split again before writing.`)
      process.exit(0)
    }
    save(session, { ...s, latest: text })
    console.log(approves
      ? 'Boundary: this split is AMBIGUOUS (the review moved or flagged a piece), so a plain approval does not open writes. Show the person the split on its own and ask them to approve the split itself ("split approved").'
      : `Boundary: a proposed split is still waiting for approval (${clear ? 'clear: an ordinary approval of the work opens writes' : 'ambiguous: the split itself must be approved'}). If this message asks for different work, propose a new split (it replaces the waiting one).`)
    process.exit(0)
  }
  /*
   * AN APPROVED SPLIT STANDS across later messages — a question, a correction, "faster" — until a new split is
   * proposed (which replaces it, pending approval) or the person says stop, cancel or wait. Resetting it on every
   * message would ask for the same approval again and again. Nothing is loosened by it: every write is still
   * checked against the approved pieces (section 3), so work outside them is refused there and needs a revised split.
   */
  if (s?.approved && !stops) {
    save(session, { ...s, latest: text })
    marker(s.split.kit.length > 0)
    console.log(`Boundary: the approved split still stands (kit work: ${s.split.kit.length ? s.split.kit.map((k) => k.piece.slice(0, 120)).join('; ') : 'none'}). If this message asks for work outside it, propose a revised split (it replaces this one) and wait for approval before writing that work.`)
    process.exit(0)
  }
  save(session, { request: text, at: new Date().toISOString(), split: null, review: null, pending: false, approved: false })
  marker(false)
  console.log('Boundary: before any write to PlatformKit or a site, propose this request\'s split into kit and site work (node .claude/hooks/boundary.mjs propose <file.json>), show it to the person and wait for their approval. A question needing no writes needs no split.')
  process.exit(0)
}

/* ---------- 2. Claude proposes the split; a separate model reviews it ---------- */
if (mode === 'propose') {
  const file = process.argv[3]
  const id = (process.argv[4] || session || '').replace(/[^\w-]/g, '') || (fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('claude-split-')).map((f) => ({ f, t: fs.statSync(path.join(os.tmpdir(), f)).mtimeMs })).sort((a, b) => b.t - a.t)[0]?.f.slice(13, -5))
  const s = id && load(id)
  if (!s) { console.error('boundary: no request recorded for this session yet.'); process.exit(1) }
  let split
  try { split = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { console.error(`boundary: the split must be JSON {"kit":[{"piece":"…","files":["…"]}],"site":[{"piece":"…","files":["…"]}]} (${e.message})`); process.exit(1) }
  if (!Array.isArray(split.kit) || !Array.isArray(split.site) || [...split.kit, ...split.site].some((p) => typeof p?.piece !== 'string')) { console.error('boundary: kit and site must each be a list of {"piece": "…", "files": [...]}'); process.exit(1) }
  let review = { ok: true, pieces: [] }
  if (split.kit.length) {
    try {
      review = model('sonnet', `${CONTEXT}

The person asked:
"""${s.latest && s.latest !== s.request ? `${s.request}"""\n\nand most recently:\n"""${s.latest}` : s.request}"""

Claude split the work into kit and site parts:
${JSON.stringify(split, null, 2)}

Review each KIT piece. It belongs in the kit only if any site built on PlatformKit could reasonably want it, and it is stated in the framework's own terms with nothing of the fetched site in it: not its content, offers, vocabulary, people or subject. A piece that exists because this site wants it, or that the site could do itself with what the kit already offers (its own components, config, content, overrides), is site work. Also flag a SITE piece that is really framework work. Answer for every piece, naming it by its list ("kit" or "site") and its zero-based index in that list. Set ambiguous to true for a piece a careful reviewer could reasonably place on either side (part framework, part site; or framework work only this site wants yet), false when its side is plain. ok is true only if every kit piece is framework work.`,
        { type: 'object', properties: { ok: { type: 'boolean' }, pieces: { type: 'array', items: { type: 'object', properties: { list: { type: 'string', enum: ['kit', 'site'] }, index: { type: 'integer' }, belongs: { type: 'string', enum: ['kit', 'site'] }, ambiguous: { type: 'boolean' }, reason: { type: 'string' } }, required: ['list', 'index', 'belongs', 'ambiguous', 'reason'] } } }, required: ['ok', 'pieces'] })
    } catch (e) { console.error(`boundary: the split review did not answer (${e.message}); try again.`); process.exit(1) }
  }
  /* clear: every piece reviewed on the side Claude put it, none could sit on either. Site-only work is clear. */
  const clear = !!review.ok && (review.pieces || []).every((p) => p.list === p.belongs && !p.ambiguous)
  save(id, { ...s, split, review, clear, pending: !!review.ok, approved: false })
  const list = (xs) => xs.length ? xs.map((p) => `  - ${p.piece}${p.files?.length ? ` (${p.files.join(', ')})` : ''}`).join('\n') : '  (none)'
  console.log(`Split for: ${s.request.slice(0, 200)}\n\nPlatformKit:\n${list(split.kit)}\n\nSite:\n${list(split.site)}\n`)
  for (const p of review.pieces || []) {
    const piece = split[p.list]?.[p.index]?.piece || '(unknown piece)'
    console.log(`review: ${p.list} ${p.index + 1}, belongs in the ${p.belongs}${p.list === p.belongs ? (p.ambiguous ? ' ? EITHER SIDE' : ' ✓') : ' ✗ MOVE'}  ${piece.slice(0, 90)} — ${p.reason}`)
  }
  console.log(!review.ok ? '\nThe review moved a kit piece to the site: revise the split and propose it again before showing it.'
    : clear ? '\nCLEAR split. Include it in the proposal you show the person; an ordinary approval of the work opens writes.'
    : '\nAMBIGUOUS split. Show the person the split on its own, name the flagged pieces, and ask them to approve the split itself ("split approved"); a plain "approved" will not open writes.')
  process.exit(0)
}

/* ---------- 3. before a tool runs: is it a write, and where? ---------- */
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
/* where a script's file calls write, when every one names a plain path ('…', or NAME + '…' with NAME set once to a plain
   path); null when any does not, and then the write is judged by the folder it runs in */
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
let target = '', change = ''

if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) {
  const file = String(args.file_path || args.notebook_path || '')
  target = file ? side(path.resolve(cwd, file)) : ''
  change = `${tool} ${file}\n` + (args.content ?? (args.edits ? JSON.stringify(args.edits) : `- ${args.old_string ?? ''}\n+ ${args.new_string ?? ''}`))
} else if (tool === 'Bash') {
  const cmd = String(args.command || '')
  /* data written by cat or tee from a heredoc is not a command; a heredoc fed to an interpreter is */
  const shown = named(cmd.replace(/\b(cat|tee)\b([^\n]*?)<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\3\s*(?=\n|$)/g, '$1$2<<$3$4'))
  let dir = cwd; const dirs = []
  for (const m of shown.matchAll(/(?:\bcd|\bgit\s+-C)\s+["']?([^\s"';&|)]+)/g)) { dir = path.resolve(dir, m[1].replace(/^~(?=\/|$)/, os.homedir())); dirs.push(dir) }
  const where = (p) => side(path.resolve(dirs.length ? dirs[dirs.length - 1] : cwd, p.replace(/^["']|["']$/g, '').replace(/^~(?=\/|$)/, os.homedir())))
  const sides = new Set()
  for (const m of unquoted(shown).matchAll(/(?:^|[^<>&\d-])>{1,2}\s*([^\s;&|)]+)/g)) if (!/^\/dev\//.test(m[1]) && !/^&/.test(m[1])) sides.add(where(m[1]))
  for (const m of shown.matchAll(/\btee\s+(?:-a\s+)?([^\s;&|)]+)/g)) sides.add(where(m[1]))
  for (const m of shown.matchAll(/\b(sed\s+(?:-[a-zA-Z]*i\S*|--in-place)(?:\s+'')?|cp|mv|rm|rmdir|mkdir|touch|ln|install|truncate|chmod)\b([^|;&\n]*)/g)) {
    const ts = m[2].trim().split(/\s+/).filter((t) => t && !t.startsWith('-') && /[\w/.~]/.test(t) && !/^['"]?s[/|#]/.test(t))
    /* cp, ln and install write only their last argument; their sources are read */
    for (const t of /^(?:cp|ln|install)$/.test(m[1]) && !/(?:^|\s)(?:-t|--target-directory)\b/.test(m[2]) ? ts.slice(-1) : ts) sides.add(where(t))
  }
  const written = scriptWrites(shown)
  if (written) for (const p of written) sides.add(where(p))
  const opaque = !written || /\bperl\s+-[a-zA-Z]*i|\bpatch\b|\bopenspec\s+(?:new|archive|init|update)\b/.test(shown)
  const gitWrite = /\bgit\b(?:\s+-[cC]\s+\S+)*\s+(?:add|commit|mv|rm|apply|am|cherry-pick|merge|rebase|revert|restore|checkout|switch|reset|stash|filter-repo|update-index|read-tree|commit-tree|update-ref|tag|worktree|branch\s+-[dDfmMc])\b/.test(shown)
  const here = side(dirs.length ? dirs[dirs.length - 1] : cwd) || (inside(real(dirs.length ? dirs[dirs.length - 1] : cwd), REAL_ROOT) ? 'kit' : '')
  if (opaque || gitWrite) sides.add(here)
  sides.delete('')
  target = sides.has('kit') ? 'kit' : sides.has('site') ? 'site' : ''
  change = `Bash: ${cmd.slice(0, 6000)}`
}

if (!target) process.exit(0)
const s = load(session)
if (!s?.approved) {
  console.error(`Blocked: this writes to ${target === 'kit' ? 'PlatformKit' : 'the site'}, and no split is approved for the current request. Propose it first (node .claude/hooks/boundary.mjs propose <file.json>: kit pieces stated as framework capabilities naming no site; site pieces carrying everything specific), show the person, and wait for their approval. Do not reword the call to get past this.`)
  process.exit(2)
}
if (target === 'site') process.exit(0)
if (!s.split.kit.length) {
  console.error('Blocked: this writes to PlatformKit, and the approved split has no kit work. Do it in the site, or propose a new split with the kit piece and ask again.')
  process.exit(2)
}
/* NO CHECK PER EDIT. The approval is of the work and its split, not of each edit. What a site may never bring into the kit is caught when it is committed (the kit's commit hooks,
   build/site-boundary.test.mts and build/boundary-review.mts). */
process.exit(0)
