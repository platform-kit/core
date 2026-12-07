/*
 * THE KIT CHANGES ONLY WHEN JAMES ASKS FOR THE KIT.
 *
 * PlatformKit (packages/kit) is shared by other projects; a change asked for on DharmaLab's pages belongs in the site.
 * So an edit to packages/kit is refused unless James's latest message names the kit ("kit" or "PlatformKit").
 * Reading the kit is never refused.
 *
 *   UserPromptSubmit  `node kit-guard.mjs prompt`  records whether the latest message names the kit
 *   PreToolUse        `node kit-guard.mjs`         refuses an edit, or a shell command that writes, under packages/kit
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let input = ''
for await (const chunk of process.stdin) input += chunk
let payload
try { payload = JSON.parse(input) } catch (error) {
  console.error(`kit-guard could not parse Claude's input: ${error.message}`)
  process.exit(2)
}

const state = path.join(os.tmpdir(), `claude-kit-allowed-${String(payload.session_id || 'none').replace(/[^\w-]/g, '')}`)

if (process.argv[2] === 'prompt') {
  const named = /\b(?:platform\s*kit|kit)\b/i.test(String(payload.prompt || ''))
  fs.writeFileSync(state, named ? 'yes' : 'no')
  process.exit(0)
}

let allowed = false
try { allowed = fs.readFileSync(state, 'utf8') === 'yes' } catch { /* no message recorded yet: not allowed */ }
if (allowed) process.exit(0)

const tool = String(payload.tool_name || '')
const args = payload.tool_input || {}
const KIT = /(?:^|[\s'"=:(/])(?:\.\/)?(?:[\w./~-]*\/)?packages\/kit\//

let hit = false
if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) {
  const file = String(args.file_path || args.notebook_path || '')
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
  const rel = path.relative(root, path.resolve(root, file))
  hit = rel === 'packages/kit' || rel.startsWith('packages/kit/')
} else if (tool === 'Bash') {
  const cmd = String(args.command || '')
  if (KIT.test(cmd)) {
    hit = [
      /(?:^|[^<>&\d])>{1,2}\s*["']?[\w./~-]*packages\/kit\//,           /* a redirect into it */
      /\bsed\s+(?:-[a-zA-Z]*i|--in-place)[^|;&\n]*packages\/kit\//,     /* sed -i on it */
      /\btee\s+(?:-a\s+)?["']?[\w./~-]*packages\/kit\//,
      /\b(?:cp|mv|rm|rmdir|mkdir|touch|ln|install|truncate|patch)\b[^|;&\n]*packages\/kit\//,
      /\bgit\s+(?:checkout|restore|apply|mv|rm|clean)\b[^|;&\n]*packages\/kit\//,
      /\b(?:writeFileSync|writeFile|appendFileSync|rmSync|unlinkSync|renameSync|copyFileSync|mkdirSync)\b/,
      /\bperl\s+-[a-zA-Z]*i/,
    ].some((re) => re.test(cmd))
  }
}

if (hit) {
  console.error(
    'Blocked: this changes packages/kit, and James\'s latest message does not ask for the kit. PlatformKit is shared ' +
    'by other projects; a change asked for on DharmaLab\'s pages goes in sites/external/dharmalab-site (its own CSS ' +
    'or components, overriding the kit\'s tokens). If the kit itself is wrong, say so and ask James.'
  )
  process.exit(2)
}
