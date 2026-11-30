/*
 * WHAT A RESET LEAVES A DATABASE HOLDING, after `supabase db reset` has applied the declaration, the
 * data and the seed: the projections the build's `after` phase writes (spaces, teams, events, comments,
 * providers, achievements, courses, bots, the search rows), the print bucket's type, and the developer's own
 * account. One list, read by `platformkit migrate reset` and by the end-to-end runner
 * (build/e2e.mjs), so a stack made for tests holds exactly what a reset dev stack does. A projection
 * added to the `after` phase is added here.
 */
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

export const SEED_STEPS = [
  ['spaces.mjs'], ['spaces-push.mjs', '--seed'], ['teams.mjs'], ['teams-push.mjs'], ['../modules/events/build/events.mjs'], ['../modules/events/build/events-push.mjs'],
  ['comments-push.mjs'], ['providers-push.mjs'], ['achievements-push.mjs'], ['../modules/courses/build/push.mjs'], ['../modules/two-factor/build/push.mjs'], ['../modules/bots/build/bots.mjs'], ['../modules/bots/build/bots-push.mjs'], ['search-push.mjs'],
  ['../modules/print/build/templates.mjs', '--fonts'], ['dev-account.mjs'],
]

/* the build step a seed script is, by its key: a kit script is named for its step; a module's script lives in its folder
   under a name of its own, so its key is said here (openspec: modules-as-packages) */
export const SEED_STEP_KEYS: Record<string, string> = { '../modules/courses/build/push.mjs': 'courses-push', '../modules/two-factor/build/push.mjs': 'two-factor-push', '../modules/events/build/events.mjs': 'events', '../modules/events/build/events-push.mjs': 'events-push', '../modules/bots/build/bots.mjs': 'bots', '../modules/bots/build/bots-push.mjs': 'bots-push' }
export const seedStepKey = (script: string): string => SEED_STEP_KEYS[script] ?? path.basename(script, '.mjs')

/* every step in the site's folder, with the stack's env; the first that fails stops the rest and is named. A step that
   is a build step of a module the site has off is left out: its tables are not in the site's declaration
   (openspec: module-switch-removes-backend), and the build step's own `module:` says whose it is */
export async function runSeedSteps({ cwd, env = process.env, stdio = 'inherit', skip = [] }: any = {}) {
  const { loadSite } = await import('./site.mjs')
  const { loadSteps } = await import('./steps.mjs')
  const { isOn } = await import('./modules/manifest.mjs')
  const site = await loadSite(cwd)
  const owner = new Map<string, string | undefined>((await loadSteps(site)).map((s: { key: string; module?: string }) => [s.key, s.module]))
  for (const [script, ...args] of SEED_STEPS) {
    if (skip.includes(script)) continue
    const module = owner.get(seedStepKey(script))
    if (module && !isOn(module, site.modules || {})) continue
    const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { cwd, env, stdio, encoding: 'utf8' })
    if (r.status !== 0) return { ok: false, step: script, output: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-12).join('\n') }
  }
  return { ok: true }
}
