/*
 * A PRICING RUNG, RESOLVED (openspec: store-pricing, "A pricing card reads its offer").
 *
 * An offer is described once, in its own file, and every card that shows it reads it there: a rung
 * that names a `sku` takes each word it does not write itself from that offer (the name from
 * `title`, the line from `subtitle`, the lines from `features`, the button from `cta`, and a plain
 * price from `price` and `period`). A word the rung writes wins, so a page that writes its rungs in
 * full is unchanged. A rung with no offer that several pages show (a free plan, say) is written once
 * in the storefront's `rungs` and named on a page as `use: <name>`.
 *
 * Nothing is derived from any other field of the offer — not a reply time, not a session count. What
 * a card says is text the site wrote; the kit ships no words for it.
 */

export type Offer = {
  sku: string
  title?: string
  subtitle?: string
  features?: string[]
  cta?: string
  price?: number
  period?: string
  billing?: string
  currency?: string
}

/* the words for a plain price's period: the store's `product.ui` strings, `pricing-per-week` and the rest */
export type PerWords = Record<string, string | undefined>

const has = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'string' && v === '')
const cash = (amount: number, currency = 'usd') =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase(), maximumFractionDigits: Math.round(amount * 100) % 100 ? 2 : 0 }).format(amount)

/* a plain price, said as the card says one: the amount, and its period from the store's words */
function plainPrice(offer: Offer, words: PerWords): { price: string; per: string } | null {
  if (typeof offer.price !== 'number') return null
  const key = offer.billing === 'subscription' ? (offer.period === 'weekly' ? 'pricing-per-week' : 'pricing-per-month') : 'pricing-per-once'
  return { price: cash(offer.price, offer.currency), per: words[key] || '' }
}

/*
 * One rung against the offers and the storefront's named rungs. Returns null for a `use` that names
 * nothing (no card rather than an empty one). `termed` says the offer's prices come from its terms
 * (the component's own pay switch), so no plain price is filled in for it.
 */
export function resolveRung(rung: any, offers: Offer[], named: Record<string, any> = {}, words: PerWords = {}, termed = false): any | null {
  if (!rung || typeof rung !== 'object') return null
  let base: any = {}
  if (has(rung.use)) {
    const shared = named && named[rung.use]
    if (!shared || typeof shared !== 'object') return null
    base = shared
  }
  const r: any = { ...base, ...Object.fromEntries(Object.entries(rung).filter(([k, v]) => k !== 'use' && has(v))) }
  const offer = has(r.sku) ? offers.find((o) => o && o.sku === r.sku) : undefined
  if (!offer) return r
  const fill = (key: string, value: unknown) => { if (!has(r[key]) && has(value)) r[key] = value }
  fill('name', offer.title)
  fill('tagline', offer.subtitle)
  if (!(Array.isArray(r.features) && r.features.length) && Array.isArray(offer.features) && offer.features.length) r.features = [...offer.features]
  fill('cta', offer.cta)
  if (!termed && !has(r.price)) {
    const p = plainPrice(offer, words)
    if (p) { r.price = p.price; if (!has(r.per)) r.per = p.per }
  }
  return r
}
