/*
 * The deploy's order and its lock (openspec: serve-with-nginx, "The backend is changed last" and "One deploy changes
 * the backend at a time"). The order is runDeploy itself (build/deploy-order.mts, which build/deploy.mts runs), given
 * parts that record what ran. The lock is the real advisory lock against the end-to-end run's stack:
 * `platformkit test --e2e --run nginx-deploy.test.mts`; outside that run its half is skipped with a note.
 */
import assert from 'node:assert/strict'
import { runDeploy, takeDeployLock, DeployStopped } from './deploy-order.mjs'
import { stackOf, skip } from './test-stack.mjs'

let n = 0, bad = 0
const t = async (name: string, fn: () => Promise<void>) => { n++; try { await fn(); console.log('  ✓ ' + name) } catch (e: any) { bad++; console.log('  ✖ ' + name + '\n    ' + String(e.message || e).split('\n').slice(0, 6).join('\n    ')) } }
const quiet = () => {}

/* parts that write down what ran, in order */
const recorder = ({ siteFails = false, faults = [] as string[], backendFails = false } = {}) => {
  const ran: string[] = []
  return {
    ran,
    parts: {
      nginx: () => { ran.push('nginx') },
      site: () => { ran.push('site'); if (siteFails) throw new Error('vite build exited 1') },
      check: () => { ran.push('check'); return faults },
      backend: () => { ran.push('backend'); if (backendFails) throw new Error('the plan was refused') },
    },
  }
}

await t('the order: nginx, the site, the check, then the backend', async () => {
  const r = recorder()
  await runDeploy(r.parts, { log: quiet })
  assert.deepEqual(r.ran, ['nginx', 'site', 'check', 'backend'])
})

await t('the build fails: the deploy stops and the backend is not touched', async () => {
  const r = recorder({ siteFails: true })
  await assert.rejects(runDeploy(r.parts, { log: quiet }), (e: any) => e instanceof DeployStopped && /site build failed/.test(e.message) && /vite build exited 1/.test(e.message))
  assert.deepEqual(r.ran, ['nginx', 'site'])
})

await t('the check fails: the deploy stops before the backend, naming the request and the answer', async () => {
  const r = recorder({ faults: ['/pricing answered 301 (a redirect)'] })
  await assert.rejects(runDeploy(r.parts, { log: quiet }), (e: any) => e instanceof DeployStopped && e.message.includes('/pricing answered 301 (a redirect)'))
  assert.deepEqual(r.ran, ['nginx', 'site', 'check'])
})

await t('without --nginx: the site, then the backend', async () => {
  const r = recorder()
  const { nginx, check, ...plain } = r.parts
  await runDeploy(plain, { log: quiet })
  assert.deepEqual(r.ran, ['site', 'backend'])
})

await t('the lock is taken for the backend step alone, and released when it fails', async () => {
  const r = recorder({ backendFails: true })
  const events: string[] = []
  const lock = async () => { events.push('lock:' + r.ran.join(',')); return async () => { events.push('release') } }
  await assert.rejects(runDeploy(r.parts, { lock, log: quiet }), /the plan was refused/)
  assert.deepEqual(events, ['lock:nginx,site,check', 'release'])
})

/* ---------------------------------------------------------------- the real lock, on the stack */
const stack: any = stackOf()
if (!stack) skip('nginx-deploy: the deploy lock', 'no stack: the lock is checked against the end-to-end run\'s own database')
else {
  const KEY = 9000000000000001n   /* not the deploys' own key, so a real deploy is never held up by this test */
  const sleep = (ms: number) => new Promise((s) => setTimeout(s, ms))

  await t('two deploys at once: the second waits until the first releases, then takes it', async () => {
    const order: string[] = []
    const first = await takeDeployLock(stack.db, { key: KEY, log: quiet })
    order.push('first holds')
    const second = takeDeployLock(stack.db, { key: KEY, log: (m: string) => { if (/waiting/.test(m)) order.push('second waits') } }).then((rel) => { order.push('second holds'); return rel })
    await sleep(800)
    assert.deepEqual(order, ['first holds', 'second waits'], 'the second must not hold the lock while the first does')
    await first()
    const releaseSecond = await second
    assert.deepEqual(order, ['first holds', 'second waits', 'second holds'])
    await releaseSecond()
  })

  await t('a deploy that fails: the lock is released and the next deploy takes it at once', async () => {
    await assert.rejects(runDeploy({ site: () => {}, backend: () => { throw new Error('functions deploy failed') } }, { lock: () => takeDeployLock(stack.db, { key: KEY, log: quiet }), log: quiet }), /functions deploy failed/)
    const waited: string[] = []
    const next = await takeDeployLock(stack.db, { key: KEY, log: (m: string) => { if (/waiting/.test(m)) waited.push(m) } })
    assert.equal(waited.length, 0, 'the next deploy did not wait')
    await next()
  })
}

console.log(`\nnginx-deploy: ${n - bad}/${n} passed`)
process.exit(bad ? 1 : 0)
