/*
 * THE TWO-STEP SIGN-IN POLICY, made real (openspec: two-factor-auth): content/two-factor.md compiled against the site's
 * own catalogue — so a tier no membership declares, or an offer the site does not sell, stops here with its name — and
 * written to the one row the database reads. Run by the deploy (the two-factor-push step), by `platformkit migrate
 * reset`, and by hand while writing one.
 *
 *   node modules/two-factor/build/push.mjs           # compile and project
 *   node modules/two-factor/build/push.mjs --check   # compile only: the faults, and nothing written
 */
import { createClient } from '@supabase/supabase-js'
import { supabaseUrl, serviceKey } from '../../../build/supabase-env.mjs'
import { isMain } from '../../../build/is-main.mjs'
import { catalogFrom } from '../../../build/spaces-disk.mjs'
import { readPolicy, compilePolicy, projectTwoFactor, DEFAULT_POLICY } from './io.mjs'

export async function pushTwoFactor({ root = process.cwd(), check = false, log = console.log, db: client = null as any } = {}) {
  const { loadSite } = await import('../../../build/site.mjs')
  const { isOn } = await import('../../../build/modules/manifest.mjs')
  if (!isOn('two-factor', (await loadSite(root)).modules || {})) { log('two-factor: the module is off — nothing to push'); return { policy: null } }
  const { data } = await readPolicy(root)
  let catalog = null
  try { catalog = catalogFrom(root) } catch { catalog = null }
  const { policy, faults } = compilePolicy(data ?? DEFAULT_POLICY, { catalog })
  if (faults.length) throw new Error('two-factor: the policy does not compile —\n  ' + faults.join('\n  '))
  const summary = `offered to ${typeof policy.offer === 'string' ? policy.offer : policy.offer.length + ' rule(s)'}, ${policy.require.length} requirement(s)${data ? '' : ' (no content/two-factor.md: the default)'}`
  if (check) { log('✔ two-factor: ' + summary); return { policy } }
  const url = client ? '' : supabaseUrl(), key = client ? '' : serviceKey()
  if (!client && (!url || !key)) { log('two-factor: no database to push to'); return { policy } }
  const db = client || createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  await projectTwoFactor({ policy, db })
  log('two-factor: ' + summary)
  return { policy }
}

if (isMain(import.meta.url)) {
  try { await pushTwoFactor({ check: process.argv.includes('--check') }) }
  catch (e: any) { console.error('✖ ' + e.message); process.exit(1) }
}
