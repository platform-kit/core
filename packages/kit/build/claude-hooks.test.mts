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

console.log('\nOpenSpec drives the work\n')
{
  const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30)
  const g = (dir: string, ...a: string[]) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t.example', ...a], { encoding: 'utf8' })
  const repo = (dir: string) => { fs.mkdirSync(dir, { recursive: true }); g(dir, 'init', '-q'); fs.writeFileSync(path.join(dir, 'README'), 'x\n'); g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'start') }
  const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-gate-'))
  repo(ws); fs.writeFileSync(path.join(ws, '.gitignore'), 'sites/external/\n')
  put(path.join(ws, 'packages/kit/theme/a.css'), 'h1{}\n'); put(path.join(ws, 'packages/kit/src/player.ts'), 'x\n')
  put(path.join(ws, 'openspec/specs/media/spec.md'), '# media\n\n## Requirements\n\n### Requirement: The player shows time\nThe player in `packages/kit/src/player.ts` SHALL show the time played.\n')
  g(ws, 'add', '-A'); g(ws, 'commit', '-qm', 'files')
  const shop = path.join(ws, 'sites', 'external', 'shop'); repo(shop); put(path.join(shop, 'src/site.ts'), 'x\n'); g(shop, 'add', '-A'); g(shop, 'commit', '-qm', 'files')
  const answers = path.join(ws, 'answers.json')
  fs.writeFileSync(answers, JSON.stringify({
    'make the heading bigger': { kind: 'edit', changes: [], builds: false, reason: 'one style' },
    'add gift cards': { kind: 'change', changes: [], builds: false, reason: 'a new feature' },
    'approved, build the gift cards': { kind: 'change', changes: ['framework:gift-cards'], builds: true, reason: 'builds it' },
    'do the shared banner change': { kind: 'change', changes: ['framework:shared-banner'], builds: true, reason: 'builds it' },
    'split approved': { kind: 'change', changes: ['framework:shared-banner'], builds: false, reason: 'part of it' },
    'close the two open plans': { kind: 'change', changes: ['framework:plan-one', 'framework:plan-two'], builds: true, reason: 'finishes them' },
    'make the player quieter': { kind: 'edit', changes: [], builds: false, reason: 'one setting' },
    /* the model dropping what a go-ahead carries, as it has been seen to */
    'The changes the work before this message was on: framework:plan-one': { kind: 'edit', changes: [], builds: false, reason: 'a go-ahead' },
    'BREAKS-TIME': { untrue: [{ spec: 'media', requirement: 'The player shows time', why: 'the time is gone' }] },
    'KEEPS-TIME': { untrue: [] },
  }))
  let id = 0
  const hook = (mode: string, body: Record<string, unknown>, session = 'gate') => spawnSync(process.execPath, [path.join(HOOKS, 'openspec.mjs'), mode], {
    input: JSON.stringify({ session_id: `${session}-${process.pid}`, cwd: ws, ...body }), encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: ws, OPENSPEC_GATE_TEST_ANSWERS: answers },
  })
  const say = (prompt: string, session?: string) => { pause(); const r = hook('prompt', { prompt }, session); pause(); return r }
  const write = (file: string, session?: string) => hook('check', { tool_name: 'Write', tool_input: { file_path: path.join(ws, file), content: 'x' } }, session)
  const bash = (command: string, session?: string) => hook('check', { tool_name: 'Bash', tool_input: { command } }, session)
  const stop = (session?: string, active = false) => { const r = hook('stop', { stop_hook_active: active }, session); try { return JSON.parse(r.stdout.trim() || '{}') } catch { return {} } }
  const reset = () => { g(ws, 'checkout', '-q', '--', '.'); g(ws, 'clean', '-qfd', '-e', 'openspec', '-e', 'answers.json', '-e', 'sites'); g(shop, 'checkout', '-q', '--', '.'); g(shop, 'clean', '-qfd') }

  say('make the heading bigger', 's1')
  { const r = write('packages/kit/theme/a.css', 's1'); ok('a small edit is written without a change', !refused(r), r.stderr) }
  ok('a write outside the workspace is never held', !refused(hook('check', { tool_name: 'Write', tool_input: { file_path: path.join(os.tmpdir(), 'note.txt'), content: 'x' } }, 's1')))
  ok('a schema file makes it a change', refused(write('supabase/schemas/10-gifts.sql', 's1')))
  ok('so does a new page', refused(write('packages/kit/theme/src/pages/Gifts.vue', 's1')))
  ok('so does a new module', refused(write('packages/kit/modules/gifts/index.ts', 's1')))
  for (const f of ['b', 'c', 'd', 'e', 'f']) { write(`packages/kit/theme/${f}.css`, 's1'); put(path.join(ws, `packages/kit/theme/${f}.css`), 'x\n') }
  ok('so do more than five files changed since the message', refused(write('packages/kit/theme/g.css', 's1')))
  reset()

  say('make the heading bigger', 's7')
  for (const f of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) put(path.join(ws, `build-output/${f}.css`), 'x\n')
  ok('a folder git does not track, rewritten by a job, is not the assistant\'s change', !refused(write('packages/kit/theme/a.css', 's7')))
  reset()

  say('make the heading bigger', 's8')
  const script = "sed -i '' \"s/'one', 'two', 'three', 'four', 'five', 'six', 'seven'/x/\" packages/kit/theme/a.css"
  bash(`cd ${ws} && ${script}`, 's8')
  ok('the words of a quoted script are not counted as files', !refused(bash(`cd ${ws} && ${script}`, 's8')))
  for (const f of ['b', 'c', 'd', 'e', 'f', 'g']) { bash(`cd ${ws} && echo x > packages/kit/theme/${f}.css`, 's8'); put(path.join(ws, `packages/kit/theme/${f}.css`), 'x\n') }
  ok('files a shell command really wrote are', refused(bash(`cd ${ws} && ${script}`, 's8')))
  reset()

  say('add gift cards', 's2')
  const held = write('packages/kit/src/gifts.ts', 's2')
  ok('a change waits for an approved proposal', refused(held) && /OpenSpec change first/.test(held.stderr), held.stderr)
  ok('its own OpenSpec files are always written', !refused(write('openspec/changes/gift-cards/proposal.md', 's2')))
  ok('and the openspec command is not held', !refused(bash(`cd ${ws} && npx openspec validate gift-cards`, 's2')))
  put(path.join(ws, 'openspec/changes/gift-cards/proposal.md'), '# Gift cards\n\n## Why\nPeople give credit.\n')
  put(path.join(ws, 'openspec/changes/gift-cards/tasks.md'), '- [ ] 1.1 the card\n- [ ] 1.2 the page\n')
  const asked = say('approved, build the gift cards', 's2')
  ok('the reply approving the proposal shown is the approval', /approved: framework:gift-cards/.test(asked.stdout), asked.stdout)
  { const r = write('packages/kit/src/gifts.ts', 's2'); ok('and opens the code', !refused(r), r.stderr) }
  put(path.join(ws, 'packages/kit/src/gifts.ts'), 'x\n')
  ok('a turn that wrote code and left the task list is sent back', /every task list is as it was/.test(stop('s2').reason || ''))
  ok('but only once, so it never loops', !stop('s2', true).decision)
  put(path.join(ws, 'openspec/changes/gift-cards/tasks.md'), '- [x] 1.1 the card (gifts.ts)\n- [ ] 1.2 the page\n')
  ok('a ticked list lets the turn end', !stop('s2').decision)
  put(path.join(ws, 'openspec/changes/gift-cards/tasks.md'), '- [x] 1.1 the card (gifts.ts)\n- [x] 1.2 the page (Gifts.vue)\n')
  ok('a change with every task ticked is sent back to be archived', /npx openspec archive gift-cards/.test(stop('s2').reason || ''))
  ok('and a commit waits until it is', refused(bash(`cd ${ws} && git commit -m "gift cards"`, 's2')))
  fs.rmSync(path.join(ws, 'openspec/changes/gift-cards'), { recursive: true })
  ok('once archived, the commit goes', !refused(bash(`cd ${ws} && git commit -m "gift cards"`, 's2')))
  reset()

  put(path.join(ws, 'openspec/changes/shared-banner/proposal.md'), '# Banner\n\n## Why\nA banner for every page.\n\n## Split\n- Framework: the banner\n- Site: its words\n')
  put(path.join(ws, 'openspec/changes/shared-banner/tasks.md'), '- [ ] 1.1 banner\n')
  say('show me the banner plan', 's3')
  pause(); fs.utimesSync(path.join(ws, 'openspec/changes/shared-banner/proposal.md'), new Date(), new Date())
  const plain = say('approved', 's3')
  ok('a proposal with a split is not approved by a plain yes', /approve the split itself/.test(plain.stdout), plain.stdout)
  const both = say('split approved', 's3')
  ok('it is approved when the split is named', /approved: framework:shared-banner/.test(both.stdout), both.stdout)
  ok('and then opens the site side of its work', !refused(write('sites/external/shop/src/site.ts', 's3')))
  fs.rmSync(path.join(ws, 'openspec/changes/shared-banner'), { recursive: true }); fs.rmSync(path.join(ws, '.git', 'openspec-approved.json'), { force: true })

  put(path.join(ws, 'openspec/changes/shared-banner/proposal.md'), '# Banner\n\n## Why\nA banner for every page.\n')
  put(path.join(ws, 'openspec/changes/shared-banner/tasks.md'), '- [ ] 1.1 banner\n')
  say('do the shared banner change', 's4')
  ok('asking for a one-sided change by name approves it, with no split to approve', !refused(write('packages/kit/src/banner.ts', 's4')))
  ok('its approval opens no other repository', refused(write('sites/external/shop/src/site.ts', 's4')))
  fs.rmSync(path.join(ws, 'openspec/changes/shared-banner'), { recursive: true })
  reset()

  put(path.join(ws, 'openspec/changes/plan-one/tasks.md'), '- [ ] 1.1 one\n'); put(path.join(ws, 'openspec/changes/plan-two/tasks.md'), '- [ ] 1.1 two\n')
  say('close the two open plans', 's6')
  ok('a message about several plans opens the work of each', !refused(write('packages/kit/src/one.ts', 's6')) && !refused(write('packages/kit/src/two.ts', 's6')))
  ok('a search with grep -ln is not a write', !refused(bash(`cd ${ws} && grep -ln x packages`, 's2')))
  say('continue', 's6')
  for (const f of ['a', 'b', 'c', 'd', 'e', 'f']) { write(`packages/kit/src/go-${f}.ts`, 's6'); put(path.join(ws, `packages/kit/src/go-${f}.ts`), 'x\n') }
  { const r = write('packages/kit/src/go-g.ts', 's6'); ok('a go-ahead carries on the approved plans before it, past five files', !refused(r), r.stderr) }
  fs.rmSync(path.join(ws, 'openspec/changes/plan-one'), { recursive: true }); fs.rmSync(path.join(ws, 'openspec/changes/plan-two'), { recursive: true })
  reset()

  say('make the player quieter', 's5')
  put(path.join(ws, 'packages/kit/src/player.ts'), '// BREAKS-TIME\n')
  const named = stop('s5')
  ok('a small edit that makes a requirement untrue is named at the end of the turn', /openspec\/specs\/media\/spec\.md, "The player shows time"/.test(named.reason || ''), JSON.stringify(named))
  ok('the same edit is not checked twice', !stop('s5').decision)
  put(path.join(ws, 'packages/kit/src/player.ts'), '// KEEPS-TIME\n')
  ok('an edit that leaves every requirement true ends the turn', !stop('s5').decision)
  reset()
  fs.rmSync(ws, { recursive: true, force: true })
}

console.log('\nthe hooks name no one\n')
for (const f of fs.readdirSync(HOOKS).filter((x) => x.endsWith('.mjs'))) {
  const text = fs.readFileSync(path.join(HOOKS, f), 'utf8')
  ok(`${f} refers to the person, never to someone by name`, !/\(\s*[A-Z][a-z]+,\s*20\d\d-\d\d-\d\d/.test(text) && !/\b(?:he|him|his)\b/.test(text.replace(/\/\/.*$/gm, '')))
}

console.log(`\n${n - bad} passed, ${bad} failed\n`)
process.exit(bad ? 1 : 0)
