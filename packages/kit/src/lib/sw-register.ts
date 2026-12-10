/*
 * THE SERVICE WORKER, REGISTERED (openspec: caching; the worker itself: build/service-worker.mts). A production build
 * registers /sw.js with updateViaCache 'none', so the browser asks for the worker itself on every load and a deploy is
 * seen at once. A new worker waits rather than take over an open page. While one waits, the next navigation inside the
 * site activates it and loads that address in full: the page the reader asked for, drawn once, from the new build.
 * Off in dev, and wherever the site sets serviceWorker: false (that build's sw.js removes an earlier worker).
 */
import site from '#site'
import { takeNavigation } from './router.js'
import { makeTakeOver, type Waiting } from './sw-takeover.js'

let started = false
export async function registerServiceWorker() {
  if (started || typeof window === 'undefined' || import.meta.env.DEV || !('serviceWorker' in navigator)) return
  if ((site as any).serviceWorker === false) return
  started = true
  const { Workbox } = await import('workbox-window')
  const wb = new Workbox('/sw.js', { updateViaCache: 'none' })
  let waiting: Waiting | null = null
  wb.addEventListener('waiting', () => {
    waiting = {
      activate: () => new Promise<void>((resolve) => {
        wb.addEventListener('controlling', () => resolve())
        wb.messageSkipWaiting()
      }),
    }
  })
  takeNavigation(makeTakeOver({ waiting: () => waiting, load: (a) => location.assign(a) }))
  try { await wb.register() } catch { /* a browser that refuses (private mode, a policy) loads from the network as before */ }
}
