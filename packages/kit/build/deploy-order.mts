/*
 * THE ORDER OF A DEPLOY (openspec: serve-with-nginx): the site is built, and with --nginx served and checked, before
 * anything in the backend changes; the backend comes last, under the deploy lock. A failure before the backend step
 * leaves the database, the functions, the secrets and the content bucket as they were.
 *
 * build/deploy.mts supplies the real parts; build/nginx-deploy.test.mts runs this same function with parts that record
 * what ran, so the order the test checks is the order a deploy runs.
 */
import pg from 'pg'

export type DeployParts = {
  nginx?: () => Promise<void> | void     /* --nginx: nginx found, or the pinned one placed */
  site: () => Promise<void> | void       /* the build: prepare, bundle, site steps */
  check?: () => Promise<string[]> | string[]   /* --nginx: the served result asked; a non-empty list is the faults */
  backend?: () => Promise<void> | void   /* the database, the functions, their secrets, the after steps, the content's writes */
}

export class DeployStopped extends Error {}

export async function runDeploy(parts: DeployParts, { lock = null as null | (() => Promise<() => Promise<void>>), log = console.log } = {}) {
  if (parts.nginx) await parts.nginx()
  try { await parts.site() } catch (e: any) { throw new DeployStopped('the site build failed, and nothing in the backend was changed — ' + (e.message || e)) }
  if (parts.check) {
    const faults = await parts.check()
    if (faults.length) throw new DeployStopped('the served site did not answer as it must, and nothing in the backend was changed:\n' + faults.map((f) => '  ' + f).join('\n'))
    log('› the served site answered every request of the check')
  }
  if (!parts.backend) return
  const release = lock ? await lock() : null
  try { await parts.backend() } finally { if (release) await release() }
}

/*
 * THE DEPLOY LOCK: a Postgres advisory lock taken on the deploy's own connection and held for the whole backend
 * step. A second deploy waits for it; the lock goes when the deploy ends, fails, or dies (its connection closes), so
 * there is no table to clean and nothing left behind. The connection is the session pooler's or a direct one: an
 * advisory lock is a session's, which a transaction pooler does not keep.
 */
export const LOCK_KEY = 7310452938817305n   /* one number for every PlatformKit deploy of a project */

export async function takeDeployLock(dbUrl: string, { log = console.log, key = LOCK_KEY } = {}) {
  const client = new pg.Client({ connectionString: dbUrl, keepAlive: true })
  await client.connect()
  await client.query('set statement_timeout = 0')
  const { rows } = await client.query('select pg_try_advisory_lock($1) as got', [String(key)])
  if (!rows[0].got) {
    log('› another deploy is changing the backend — waiting for it to finish')
    await client.query('select pg_advisory_lock($1)', [String(key)])
  }
  log('› the deploy lock is held')
  /* the connection sits idle while the CLI deploys functions: a ping keeps a pooler from closing it */
  const ping = setInterval(() => { client.query('select 1').catch(() => {}) }, 30000)
  let lost = false
  client.on('error', (e: Error) => { lost = true; log('! the deploy lock\'s connection closed (' + e.message + '); another deploy may now start') })
  return async () => {
    clearInterval(ping)
    if (!lost) { try { await client.query('select pg_advisory_unlock($1)', [String(key)]) } catch { /* the connection's end releases it */ } }
    try { await client.end() } catch { /* already closed */ }
  }
}
