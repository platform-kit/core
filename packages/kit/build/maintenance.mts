/*
 * THE DEPLOY'S HALF OF THE PAUSE (openspec: maintenance-mode). `withMaintenance` runs the backend step's parts with
 * `maintenance.json` in the private `deploy` bucket saying so: written before the first part, its `at` rewritten
 * before each part (so a step longer than 10 minutes stays paused), and `deploying: false` written when the step
 * ends, whether it succeeds or fails. The functions read it in serve() (_shared/maintenance.ts).
 *
 * A file that cannot be written never stops the deploy: on a first deploy the bucket does not exist yet, and a pause
 * that is not written is no worse than the deploy before this change. MAINTENANCE_MODE=0 writes nothing.
 */
export const BUCKET = 'deploy'
export const OBJECT = 'maintenance.json'

type Opts = {
  url: string
  key: string
  build: string
  env?: Record<string, string | undefined>
  fetch?: typeof fetch
  log?: (m: string) => void
}

export const maintenanceOff = (env: Record<string, string | undefined> = {}) => /^(0|false|off|no)$/i.test(String(env.MAINTENANCE_MODE ?? '').trim())

export async function withMaintenance(o: Opts, parts: Array<() => unknown>) {
  const log = o.log ?? console.log
  const doFetch = o.fetch ?? fetch
  const on = !maintenanceOff(o.env) && !!o.url && !!o.key
  const write = async (deploying: boolean) => {
    if (!on) return
    try {
      const res = await doFetch(`${o.url.replace(/\/+$/, '')}/storage/v1/object/${BUCKET}/${OBJECT}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${o.key}`, apikey: o.key,
          'content-type': 'application/json', 'cache-control': 'no-cache', 'x-upsert': 'true',
        },
        body: JSON.stringify({ deploying, build: o.build, at: new Date().toISOString() }),
      })
      if (!res.ok) log(`! maintenance: the file was not written (${res.status}) — calls are not paused${deploying ? '' : ' and none were'}`)
    } catch (e: any) { log(`! maintenance: the file was not written (${e?.message || e}) — calls are not paused`) }
  }
  if (on) log('› maintenance: calls to the functions pause until the backend step ends')
  else if (maintenanceOff(o.env)) log('› maintenance: off (MAINTENANCE_MODE=0)')
  try {
    for (const part of parts) {
      await write(true)
      await part()
    }
  } finally {
    await write(false)
  }
}
