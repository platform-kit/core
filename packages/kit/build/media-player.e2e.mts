/*
 * A PROVIDER VIDEO'S PLAYER HAS ITS VIDEO, IN A BROWSER. Run in a site's folder against its end-to-end stack:
 *   platformkit test --e2e --only <site> --run packages/kit/build/media-player.e2e.mts
 *
 * The player's elements (<video-player>, <video-skin>) and a provider's (<youtube-video>, <vimeo-video>) are loaded when
 * a player is on the page (theme/src/components/media/MediaPlayer.vue). A provider element finds its player by asking
 * up the page as it is defined, and only a defined <video-player> answers: one defined first had no player, the player
 * had no media, and its play button threw StoreError NO_TARGET and played nothing. So the player's own code is made to
 * arrive late here, which is the order that broke it, and then:
 *
 *   · the player has the provider's element attached as its media (its store's target)
 *   · pressing play raises no NO_TARGET
 *
 * Opened on the run's own app (its dev server, PLATFORMKIT_TEST_APP_URL). The page is the site's first written page
 * whose sections carry a YouTube or Vimeo address; a site with none has nothing to check. Nothing is asked of the
 * provider itself: the check is the player's wiring, not the provider's network.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { context as browserContext } from './browser.mjs'
import { requireStack, notHere, leave, skip } from './test-stack.mjs'

const NAME = "a provider video's player has its video"
const stack = requireStack(NAME)
const site = process.cwd()
/* how late the player's own code arrives: long enough that the provider's element is always defined first */
const PLAYER_LATE_MS = 1500

/* the first written page with a provider video in its sections, by its route */
const pagesDir = path.join(site, 'content', 'pages')
const route = (() => {
  if (!fs.existsSync(pagesDir)) return ''
  for (const f of fs.readdirSync(pagesDir).filter((n) => n.endsWith('.md')).sort()) {
    const text = fs.readFileSync(path.join(pagesDir, f), 'utf8')
    const r = /^route:\s*(\S+)/m.exec(text)
    if (r && /^\s*video:\s*https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//m.test(text)) return r[1]
  }
  return ''
})()
if (!route) { notHere(NAME, 'no written page carries a YouTube or Vimeo video'); process.exit(0) }
if (!stack.app) skip(NAME, 'the run gives no app address (PLATFORMKIT_TEST_APP_URL)')
const origin = stack.app as string

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined })
const failures: string[] = []
const check = (name: string, ok: boolean, detail = '') => { console.log(`  ${ok ? '✔' : '✖'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failures.push(name) }

try {
  const ctx = await browserContext(browser, { viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  /* the player's module (the dev server's pre-bundled @videojs/html video player), held back; the provider's is not */
  await ctx.route((u) => /videojs[_/]html[_/]video[_/]player/.test(u.pathname), async (r) => {
    await new Promise((ok) => setTimeout(ok, PLAYER_LATE_MS)); await r.continue().catch(() => {})
  })
  /* nothing goes to the provider: its iframe and scripts are refused, so the check never waits on the internet */
  await ctx.route((u) => /(^|\.)(youtube\.com|youtube-nocookie\.com|ytimg\.com|googlevideo\.com|vimeo\.com|vimeocdn\.com)$/.test(u.hostname), (r) => r.abort())
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto(origin + route, { waitUntil: 'load' })
  const player = await page.waitForSelector('video-player', { state: 'attached', timeout: 20000 }).catch(() => null)
  check(`the page ${route} draws a video player`, !!player)
  if (player) {
    await player.scrollIntoViewIfNeeded().catch(() => {})
    await page.waitForFunction(() => !!customElements.get('video-player') && !!(customElements.get('youtube-video') || customElements.get('vimeo-video')), null, { timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(1000)
    const media = await page.evaluate(() => {
      const p = document.querySelector('video-player') as any
      const m = p && p.store && p.store.target && p.store.target.media
      return m ? (m.tagName || 'attached') : ''
    })
    check("the player has the provider's element as its media", /YOUTUBE-VIDEO|VIMEO-VIDEO|attached/i.test(media), media || 'none')
    const button = await page.$('media-play-button')
    if (button) await button.click({ force: true }).catch(() => {})
    await page.waitForTimeout(800)
    const noTarget = errors.filter((e) => /NO_TARGET/.test(e))
    check('pressing play raises no NO_TARGET', !!button && !noTarget.length, button ? noTarget[0]?.slice(0, 120) || '' : 'no play button')
  }
  await ctx.close()
} finally {
  await browser.close()
}
if (failures.length) { console.log(`\n${failures.length} failed`); leave(1) }
console.log('\nall passed')
