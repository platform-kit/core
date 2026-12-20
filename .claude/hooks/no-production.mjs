/*
 * No tool call reaches production from this machine, except to read a page a site says may be read.
 *
 * What production is, each site says for itself: this file holds no address. A site lists what to protect in its own
 * .claude/production.json, read here for every site in the workspace (sites/*, sites/external/*):
 *
 *   {
 *     "hosts":    [{ "name": "example.com", "what": "the production site", "read": true }],
 *     "patterns": [{ "pattern": "example-project-id", "what": "the production database" }],
 *     "commands": [{ "pattern": "\\bhostctl\\s+deploy\\b", "what": "the production deploy" }]
 *   }
 *
 *   hosts     a host and everything under it, in any call. "read": true lets a plain page read through: a GET with no
 *             body, header, cookie or credentials, a page fetch, or looking at the page in a browser.
 *   patterns  a regular expression looked for in any call (a project's id, a family of addresses).
 *   commands  a regular expression looked for in shell commands only (a deploy command, a credential's name).
 *
 * The framework's own deploy is refused whether or not a site lists anything. A list that cannot be read refuses
 * every call it would have judged, and says which file to correct: a guard that quietly stopped guarding is worse
 * than none.
 *
 * A refusal is final: change the plan, do not reword the command to get past it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'))
let input = ''
for await (const chunk of process.stdin) input += chunk

let payload
try {
  payload = JSON.parse(input)
} catch (error) {
  console.error(`no-production hook could not parse Claude's input: ${error.message}`)
  process.exit(2)
}

const tool = String(payload?.tool_name || '')
const args = payload?.tool_input ?? {}
const text = tool === 'Bash' ? String(args.command || '') : JSON.stringify(args)

/* every site's own list */
const hosts = [], patterns = [], commands = [
  [/\bplatformkit\b[^|;&\n]*\s(?:deploy|functions\s+deploy)\b/, 'the production deploy'],
  [/\b(?:npm|pnpm|yarn)\s+(?:run\s+)?deploy\b|\bbuild\/deploy\.m[jt]s\b/, 'the production deploy'],
  [/\bplatformkit\b[^|;&\n]*\s--production\b[^|;&\n]*\s--db\b|\bplatformkit\b[^|;&\n]*\s--db\b[^|;&\n]*\s--production\b/, 'a schema comparison against the production database'],
]
const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\./g, '\\\\?\\.')   /* a dot may be written escaped, as in a regular expression */
for (const dir of ['sites', 'sites/external']) {
  const at = path.join(ROOT, dir)
  for (const name of fs.existsSync(at) ? fs.readdirSync(at) : []) {
    const file = path.join(at, name, '.claude', 'production.json')
    if (!fs.existsSync(file)) continue
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      const unknown = Object.keys(list).filter((k) => !['hosts', 'patterns', 'commands'].includes(k))
      if (unknown.length) throw new Error(`unknown key ${unknown.join(', ')}`)
      for (const h of list.hosts || []) { if (!h.name) throw new Error('a host without a name'); hosts.push({ name: escaped(h.name), what: h.what || h.name, read: h.read === true }) }
      for (const [key, into] of [['patterns', patterns], ['commands', commands]]) for (const p of list[key] || []) { if (!p.pattern) throw new Error(`an entry of ${key} without a pattern`); into.push([new RegExp(p.pattern, key === 'patterns' ? 'i' : ''), p.what || 'production']) }
    } catch (error) {
      console.error(`Blocked: ${path.relative(ROOT, file)}, the list of what to protect, cannot be read (${error.message}). Ask the person to correct it; until then no call is let through.`)
      process.exit(2)
    }
  }
}

/* an email address on a host is an address, not a request to it */
let scrubbed = text
for (const h of hosts) scrubbed = scrubbed.replace(new RegExp(`(^|[^\\w.+:/-])[\\w.+-]+@(?:[\\w-]+\\.)*${h.name}\\b`, 'gi'), '$1<address>')

/* a plain page read: allowed for a host whose site says so */
const reads = (() => {
  if (tool === 'WebFetch') return true
  if (/^mcp__claude-in-chrome__(?:navigate|read_page|get_page_text|find|read_console_messages|read_network_requests|tabs_context_mcp|tabs_create_mcp)$/.test(tool)) return true
  if (tool !== 'Bash' || !/\bcurl\b/.test(text) || /\b(?:wget|ssh|scp|rsync)\b/.test(text)) return false
  return !/\s(?:-X|--request|-d|--data[\w-]*|-F|--form[\w-]*|-T|--upload-file|-u|--user|-b|--cookie|-H|--header|-K|--config)\b/.test(text)
})()

const hit = patterns.find(([re]) => re.test(scrubbed))?.[1]
  ?? hosts.find((h) => !(h.read && reads) && new RegExp(`(?:^|[^\\w-])(?:[\\w-]+\\.)*${h.name}\\b`, 'i').test(scrubbed))?.what
  ?? (tool === 'Bash' ? commands.find(([re]) => re.test(text))?.[1] : undefined)

if (hit) {
  console.error(
    `Blocked: this ${tool} call would touch ${hit}. Production is never touched from this machine, ` +
    'except plain reads of a page its site says may be read: no CLI, request, browser visit or secret against it. Use the local or test stack; ' +
    'anything that needs production is for the person to do. Do not reword the call to get past this.'
  )
  process.exit(2)
}
