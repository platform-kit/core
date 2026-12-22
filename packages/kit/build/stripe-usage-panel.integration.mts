/*
 * Real Stripe test-mode coverage of the usage page's own verification step (UsagePanel.vue,
 * confirmIncrementalPayment): Stripe.js loaded with the publishable key, confirmCardPayment on an
 * off-session charge that needs 3-D Secure. With the card named, Stripe.js shows the issuer's test
 * page and the charge waits on the customer; without it (the page before this test), Stripe.js
 * refuses the confirmation.
 *
 *   node build/stripe-usage-panel.integration.mjs [/path/to/private-stripe-test.env]
 *
 * The file (or the environment) needs a test-mode STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY
 * (VITE_STRIPE_PUBLISHABLE_KEY is read too); anything else is refused before a request is sent.
 * PLAYWRIGHT_CHROMIUM_EXECUTABLE names a Chromium build when Playwright's own is not installed.
 */
import { readFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const [environmentFile] = process.argv.slice(2)
const configured: Record<string, string | undefined> = environmentFile ? parseEnv(readFileSync(path.resolve(environmentFile), 'utf8')) : process.env
const secretKey = configured.STRIPE_SECRET_KEY
const publishableKey = configured.STRIPE_PUBLISHABLE_KEY || configured.VITE_STRIPE_PUBLISHABLE_KEY
if (!secretKey?.startsWith('sk_test_') || !publishableKey?.startsWith('pk_test_')) {
  throw new Error('This test needs a test-mode STRIPE_SECRET_KEY (sk_test_) and STRIPE_PUBLISHABLE_KEY (pk_test_); no request was sent.')
}

const stripe = async (method: string, route: string, body?: Record<string, string>) => {
  const response = await fetch(`https://api.stripe.com/v1/${route}`, {
    method,
    headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? new URLSearchParams(body) : undefined,
  })
  return { status: response.status, json: await response.json() as any }
}

/* what prepare_incremental leaves the page: an off-session charge on a card whose issuer asks for 3-D Secure */
async function actionRequired() {
  const customer = (await stripe('POST', 'customers', { description: 'platformkit usage-panel integration test' })).json
  const method = (await stripe('POST', `payment_methods/pm_card_authenticationRequired/attach`, { customer: customer.id })).json
  const attempt = await stripe('POST', 'payment_intents', {
    amount: '1250', currency: 'usd', customer: customer.id, payment_method: method.id,
    off_session: 'true', confirm: 'true', description: 'usage-panel integration test',
  })
  /* an off-session charge the issuer wants authenticated is refused (402), its PaymentIntent inside the error */
  const intent = attempt.json.error?.payment_intent ?? attempt.json
  if (intent?.status !== 'requires_action' && intent?.status !== 'requires_payment_method') {
    throw new Error(`Stripe did not ask for authentication: ${attempt.status} ${JSON.stringify(attempt.json).slice(0, 300)}`)
  }
  /* what retrievePaymentIntent hands usage-topup, and usage-topup the page: the card, from the refusal */
  const read = (await stripe('GET', `payment_intents/${intent.id}`)).json
  const card = read.payment_method?.id ?? read.payment_method ?? read.last_payment_error?.payment_method?.id
  if (typeof card !== 'string') throw new Error(`Stripe kept no card on the refused charge: ${JSON.stringify(read).slice(0, 300)}`)
  return { id: intent.id as string, client_secret: intent.client_secret as string, card }
}

/* the panel's own two calls, in its own order: loadPaymentSdk, then confirmCardPayment with a return URL */
const page = (key: string, secret: string, card: string | null) => `<!doctype html><meta charset="utf-8"><title>usage panel</title><body>
<script>
window.outcome = (async () => {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://js.stripe.com/v3/'
    script.async = true
    script.onload = resolve
    script.onerror = () => reject(new Error('Stripe.js could not be loaded'))
    document.head.append(script)
  })
  if (typeof window.Stripe !== 'function') throw new Error('Stripe.js did not initialize')
  const stripe = window.Stripe(${JSON.stringify(key)})
  const card = ${JSON.stringify(card)}
  const result = await stripe.confirmCardPayment(${JSON.stringify(secret)}, { ...(typeof card === 'string' ? { payment_method: card } : {}), return_url: window.location.href })
  return result.error ? { error: result.error.code || result.error.type || 'error' } : { status: result.paymentIntent && result.paymentIntent.status }
})().catch((error) => ({ error: String(error && error.message || error) }))
</script></body>`

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'package.json'))
const { chromium } = require('playwright-core')
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined

async function customer(mode: 'with-card' | 'no-card') {
  const intent = await actionRequired()
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end(page(publishableKey!, intent.client_secret, mode === 'no-card' ? null : intent.card))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  const browser = await chromium.launch({ executablePath })
  try {
    const tab = await browser.newPage()
    await tab.goto(`http://localhost:${port}/`)
    if (mode === 'no-card') return { outcome: await tab.evaluate('window.outcome'), shown: false, server: (await stripe('GET', `payment_intents/${intent.id}`)).json.status as string }
    /* Stripe.js draws the issuer's test page in its own modal, with the customer's two answers on it */
    let shown = false
    for (let attempt = 0; attempt < 120 && !shown; attempt++) {
      for (const frame of tab.frames()) {
        if (!frame.url().startsWith('https://testmode-acs.stripe.com/')) continue
        const button = frame.getByRole('button', { name: /^\s*complete\s*$/i })
        if (await button.count() && await button.first().isVisible()) { shown = true; break }
      }
      if (!shown) await tab.waitForTimeout(250)
    }
    return { outcome: null, shown, server: (await stripe('GET', `payment_intents/${intent.id}`)).json.status as string }
  } finally {
    await browser.close()
    server.close()
  }
}

let failed = 0
const ok = (what: string, pass: boolean, detail: unknown) => {
  console.log(`${pass ? '✔' : '✖'} ${what}${pass ? '' : ` — ${JSON.stringify(detail)}`}`)
  if (!pass) failed++
}

/* Pressing Complete inside Stripe's modal is not automated: in headless and full Chromium alike the
   issuer's frame takes the press but Stripe records no answer, so the charge stays requires_action.
   Stripe's own 3-D Secure completion is covered by stripe-usage-recovery.integration.mts (redirect flow). */
const withCard = await customer('with-card')
ok('with the card named, Stripe.js asks the customer for 3-D Secure on the panel', withCard.shown, withCard)
ok('and the charge waits on the customer, not refused', withCard.server === 'requires_action', withCard)

const bare = await customer('no-card')
ok('without the card named, Stripe.js refuses the confirmation (the fault this fixed)', (bare.outcome as any)?.error === 'payment_intent_incompatible_payment_method', bare)

console.log(failed ? `${failed} failed` : 'all passed')
process.exitCode = failed ? 1 : 0
