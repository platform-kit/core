/*
 * A commit message the agent hands over must pass the commit's own checks first.
 *
 * Stop hook. When the agent's reply since the person last wrote holds a commit message (a fenced block after
 * "Summary:", with the fenced block after "Description:" as its body, or a ```commit block), the message is run
 * through the checks the commit will meet, against everything in the working tree as GitHub Desktop would commit
 * it: pre-commit's docs and site-name checks on the files, and commit-msg's docs and site-name checks on the
 * message. The real index is never touched: the files are added to a copy of it.
 *
 * A failure sends the agent back with the checks' own output (exit 2). After three refusals in one turn it lets
 * the turn end and tells the person plainly that the message was not verified, so it can never loop.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = process.env.CLAUDE_PROJECT_DIR || process.cwd()
let input = {}
try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}') } catch {}

/* the agent's text since the person last wrote */
const text = (() => {
  try {
    const rows = fs.readFileSync(input.transcript_path, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
    const out = []
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i], c = r.message?.content
      if (r.type === 'user' && (typeof c === 'string' || (Array.isArray(c) && c.some((b) => b.type === 'text')))) break
      if (r.type === 'assistant' && Array.isArray(c)) for (const b of c) if (b.type === 'text') out.unshift(b.text)
    }
    return out.join('\n')
  } catch { return '' }
})()

const after = (label) => { const m = text.match(new RegExp(`${label}[^\\n]*\\n+\`\`\`[^\\n]*\\n([\\s\\S]*?)\\n\`\`\``, 'i')); return m ? m[1] : '' }
const summary = after('Summary:')
/* a ```commit block, or any fenced block that carries the attribution line: a message handed over in a plain block is checked too */
const fenced = text.match(/```commit\n([\s\S]*?)\n```/) || [...text.matchAll(/```[^\n]*\n([\s\S]*?)\n```/g)].reverse().find((m) => /^Co-Authored-By:/m.test(m[1]))
const msg = summary ? [summary, after('Description:')].filter(Boolean).join('\n\n') : fenced ? fenced[1] : ''
if (!msg.trim()) process.exit(0)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-check-'))
const msgFile = path.join(tmp, 'MSG')
fs.writeFileSync(msgFile, msg + '\n')
const gitDir = spawnSync('git', ['rev-parse', '--git-dir'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim()
const index = path.join(tmp, 'index')
fs.copyFileSync(path.resolve(ROOT, gitDir, 'index'), index)
const env = { ...process.env, GIT_INDEX_FILE: index }
spawnSync('git', ['add', '-A'], { cwd: ROOT, env })

const node = (script, ...args) => spawnSync(process.execPath, ['--import', './packages/kit/build/workspace-ts.mjs', `packages/kit/build/${script}`, ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 240000 })
const checks = [
  ['docs (files)', node('docs-check.mjs', '--staged', '--no-message-rule')],
  ['site names (files)', node('site-boundary.mjs', '--staged')],
  ['docs (message)', node('docs-check.mjs', '--staged', '--message-file', msgFile)],
  ['site names (message)', node('site-boundary.mjs', '--message-file', msgFile)],
]
fs.rmSync(tmp, { recursive: true, force: true })
const failed = checks.filter(([, r]) => r.status !== 0)
if (!failed.length) process.exit(0)

const report = failed.map(([name, r]) => `-- ${name} --\n${((r.stderr || '') + (r.stdout || '')).trim().slice(0, 4000)}`).join('\n\n')
const count = path.join(os.tmpdir(), `claude-commit-check-${input.session_id || 'x'}`)
const n = input.stop_hook_active ? Number(fs.existsSync(count) ? fs.readFileSync(count, 'utf8') : 0) + 1 : 1
fs.writeFileSync(count, String(n))
if (n > 3) {
  console.log(JSON.stringify({ systemMessage: `Commit message NOT verified — the commit's checks still refuse it:\n${report.slice(0, 1500)}` }))
  process.exit(0)
}
console.error(`The commit message in your reply would be refused by the commit's own checks (run against the whole working tree, as it would be committed). Fix the cause or the message, then give the message again:\n\n${report}`)
process.exit(2)
