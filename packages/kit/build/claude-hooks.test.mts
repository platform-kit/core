/*
 * THE WORKSPACE'S CLAUDE CODE HOOKS, PROVED (.claude/hooks, turned on by .claude/settings.json).
 *
 * Every hook is run as Claude Code runs it: a JSON payload on stdin, exit 2 and a reason on stderr to refuse. Each runs
 * against a workspace made for the test, so what a fetched site declares never decides a result here.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { workspaceRoot } from './sites.mjs'

const ROOT = workspaceRoot(process.cwd())
const HOOKS = path.join(ROOT, '.claude', 'hooks')
let n = 0, bad = 0
const ok = (name: string, cond: boolean, detail = '') => { n++; if (cond) console.log(`  ✓ ${name}`); else { bad++; console.log(`  ✗ ${name}${detail ? '\n    ' + detail : ''}`) } }

/* a workspace of its own: sites/<name>/.claude/production.json as a site would write it */
const space = (lists: Record<string, unknown> = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-hooks-'))
  for (const [site, list] of Object.entries(lists)) {
    fs.mkdirSync(path.join(dir, 'sites', site, '.claude'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'sites', site, '.claude', 'production.json'), typeof list === 'string' ? list : JSON.stringify(list))
  }
  return dir
}
const run = (hook: string, root: string, tool: string, input: unknown, args: string[] = []) => spawnSync(process.execPath, [path.join(HOOKS, hook), ...args], {
  input: JSON.stringify({ tool_name: tool, tool_input: typeof input === 'string' ? { command: input } : input, session_id: 'claude-hooks-test' }),
  encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root },
})
const refused = (r: ReturnType<typeof run>) => r.status === 2

console.log('\nthe settings turn on hooks that exist\n')
const settings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'settings.json'), 'utf8'))
const commands = Object.values(settings.hooks).flat().flatMap((g: any) => g.hooks.map((h: any) => String(h.command)))
for (const c of commands) {
  const file = (c.match(/\.claude\/hooks\/([\w-]+\.mjs)/) || [])[1]
  ok(`${c} names a shipped hook`, !!file && fs.existsSync(path.join(HOOKS, file)))
}
ok('the settings hold no permission of one person', !settings.permissions)

console.log('\nthe production guard protects what a site lists, and holds no address of its own\n')
const LIST = {
  hosts: [{ name: 'example.com', what: 'the production site', read: true }, { name: 'admin.example.org', what: 'the hosting dashboard' }],
  patterns: [{ pattern: 'prj-0001', what: 'the production database' }],
  commands: [{ pattern: '\\bhostctl\\s+deploy\\b', what: 'the host deploy' }, { pattern: '\\bHOST_API_KEY\\b', what: 'a deploy credential' }],
}
const site = space({ shop: LIST })
const none = space()
const guard = (root: string, tool: string, input: unknown) => run('no-production.mjs', root, tool, input)
ok('a plain page read of a readable host passes', !refused(guard(site, 'Bash', 'curl -s https://example.com/pricing')))
ok('and of a page under it', !refused(guard(site, 'Bash', 'curl -s https://www.example.com/')))
ok('a request that sends something is refused', refused(guard(site, 'Bash', 'curl -X POST https://example.com/api')))
ok('a request with a header is refused', refused(guard(site, 'Bash', "curl -H 'Authorization: x' https://example.com/")))
ok('a host not marked readable is refused even to read', refused(guard(site, 'Bash', 'curl -s https://admin.example.org/')))
ok('a page fetch of a readable host passes', !refused(guard(site, 'WebFetch', { url: 'https://example.com/' })))
ok('a browser step that runs script on it is refused', refused(guard(site, 'mcp__claude-in-chrome__javascript_tool', { text: "fetch('https://example.com/api')" })))
ok('an email address on the host is not a request to it', !refused(guard(site, 'Bash', 'git log --author=someone@example.com')))
ok('a listed pattern is refused in any call', refused(guard(site, 'Bash', 'psql postgres://db.prj-0001.host/postgres')))
ok('a listed command is refused', refused(guard(site, 'Bash', 'hostctl deploy --prod')))
ok('a listed credential is refused', refused(guard(site, 'Bash', 'echo $HOST_API_KEY')))
ok('a similar name is not the host', !refused(guard(site, 'Bash', 'curl -s https://example.community/')))
ok('local work passes', !refused(guard(site, 'Bash', 'npm run dev')) && !refused(guard(site, 'Bash', 'curl http://localhost:54321/rest/v1/')))
ok("the framework's deploy is refused with no list at all", refused(guard(none, 'Bash', 'npx platformkit deploy')))
ok('and so is a schema comparison against production', refused(guard(none, 'Bash', 'platformkit check --production --db')))
ok('with no list, a host is no one\'s production', !refused(guard(none, 'Bash', 'curl -X POST https://example.com/api')))
const broken = space({ shop: '{ "hosts": [' })
const why = guard(broken, 'Bash', 'ls')
ok('a list that cannot be read refuses every call', refused(why))
ok('and names the file to correct', /sites\/shop\/\.claude\/production\.json/.test(why.stderr), why.stderr)
ok('an unknown key is a list that cannot be read', refused(guard(space({ shop: { host: [] } }), 'Bash', 'ls')))
const own = fs.readFileSync(path.join(HOOKS, 'no-production.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
ok('the guard names no host of its own', !/https?:\/\/|\b[\w-]+\.(?:com|net|org|co|io|app)\b/.test(own.replace(/example\.com/g, '')))

console.log('\nthe whole suite runs only when asked\n')
const scope = (cmd: string) => run('test-scope.mjs', none, 'Bash', cmd)
ok('the whole suite is refused', refused(scope('npm test')) && refused(scope('npx platformkit test')))
ok('one named test passes', !refused(scope('node packages/kit/build/claude-hooks.test.mts')))
ok('one test on a fresh stack passes', !refused(scope('platformkit test --e2e --run spaces.test.mts')))
ok('a run the person asked for passes', !refused(scope('ALLOW_FULL_TEST_SUITE=1 npm test')))

console.log('\nthe split between framework and site work\n')
const alone = space()
ok('with no site fetched, a write is not held', !refused(run('boundary.mjs', alone, 'Write', { file_path: path.join(alone, 'packages', 'x.ts'), content: 'x' })))
ok('and a message asks for no split', run('boundary.mjs', alone, '', {}, ['prompt']).stdout.trim() === '')

console.log('\nthe hooks name no one\n')
for (const f of fs.readdirSync(HOOKS).filter((x) => x.endsWith('.mjs'))) {
  const text = fs.readFileSync(path.join(HOOKS, f), 'utf8')
  ok(`${f} refers to the person, never to someone by name`, !/\(\s*[A-Z][a-z]+,\s*20\d\d-\d\d-\d\d/.test(text) && !/\b(?:he|him|his)\b/.test(text.replace(/\/\/.*$/gm, '')))
}

console.log(`\n${n - bad} passed, ${bad} failed\n`)
process.exit(bad ? 1 : 0)
