import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { review, siteProfiles, soleSiteUses, stagedDiff, type Verdict } from './boundary-review.mjs'
import { outgoingCommits } from './site-boundary.mjs'

/* a throwaway workspace: a kit with one fetched site, made-up throughout */
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'boundary-review-'))
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' })
const write = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t) }
git('init', '-q'); git('config', 'user.email', 'test@example.com'); git('config', 'user.name', 'Test'); git('config', 'core.hooksPath', '/dev/null')
write('.gitignore', 'sites/external/\n')
write('packages/kit/src/clock.ts', 'export const now = () => Date.now()\n')
git('add', '-A'); git('commit', '-qm', 'start')

/* the stand-in model: records what it was asked, answers what the test says */
let asked = ''
const answer = (v: Verdict) => (p: string) => { asked = p; return v }

assert.equal(review(root, answer({ verdict: 'kit', findings: [] })).status, 'skip', 'no site fetched: nothing to keep out')

write('sites/external/lantern-house/platformkit.config.js', "export default {\n  name: 'Lantern House',\n}\n")
write('sites/external/lantern-house/package.json', JSON.stringify({ description: 'A lighthouse keepers\' guild' }))
write('sites/external/lantern-house/.velite/books.json', JSON.stringify([{ title: 'The Fresnel Lens Handbook', slug: 'fresnel-lens-handbook', author: 'Ada Beam' }]))
write('sites/external/lantern-house/src/Beacon.vue', '<script setup>import { beaconRota } from "platformkit/rota"</script>\n')

const profile = siteProfiles(root).join('\n')
assert.match(profile, /Name: Lantern House/, 'a site gives its name')
assert.match(profile, /The Fresnel Lens Handbook/, 'and the titles of its own content')

/* a staged kit change: a new export only the site calls */
write('packages/kit/src/rota.ts', 'export function beaconRota(keepers: string[]) { return keepers }\n')
git('add', 'packages/kit/src/rota.ts')
const diff = stagedDiff(root)
assert.match(diff, /beaconRota/, 'the review sees the staged change')
assert.deepEqual(soleSiteUses(root, diff).map((s) => s.split(':')[0]), ['beaconRota'], 'a new export whose only caller is the site is evidence')

let o = review(root, answer({ verdict: 'site', findings: [{ file: 'packages/kit/src/rota.ts', problem: 'a rota only the guild uses', move: 'keep it in the site' }] }))
assert.equal(o.status, 'refuse', 'the model\'s refusal refuses the commit')
assert.match(o.message, /rota\.ts: a rota only the guild uses/, 'and says what to move')
assert.match(asked, /Lantern House/, 'the model is told what the fetched site is')
assert.match(asked, /beaconRota: used in sites\/external\/lantern-house\/src\/Beacon\.vue/, 'and given the sole-caller evidence')

o = review(root, answer({ verdict: 'kit', findings: [] }))
assert.equal(o.status, 'pass', 'framework work passes')

/* the push check reads the refs Git gives the pre-push hook */
git('commit', '-qm', 'rota')
const head = git('rev-parse', 'HEAD').trim(), first = git('rev-parse', 'HEAD~1').trim(), zero = '0'.repeat(40)
assert.deepEqual(outgoingCommits(root, `refs/heads/x ${head} refs/heads/x ${first}\n`), [head], 'an update sends what the remote ref lacks')
assert.equal(outgoingCommits(root, `refs/heads/x ${head} refs/heads/x ${zero}\n`).length, 2, 'a new ref sends what no remote has')
assert.deepEqual(outgoingCommits(root, `(delete) ${zero} refs/heads/x ${head}\n`), [], 'a deletion sends nothing')

fs.rmSync(root, { recursive: true, force: true })
console.log('boundary-review: site content, sole-caller evidence and the model\'s verdict are handled; pushes check the refs sent')
