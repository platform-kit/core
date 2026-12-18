/*
 * Heatmaps: one rule that names an element, used on both sides of a match.
 *
 * A click arrives as PostHog's `$elements_chain` (the clicked element first, then its ancestors). A stored page
 * arrives as markup. Both become the same key — the element's tag, its own text, and the nearest named region it
 * sits in (an ancestor with an id, else the nearest header, nav, main, aside, footer or form) — so a click lands
 * on its element in the stored page even after the styling has moved it. Two elements with the same key in the
 * same region share one count; a click whose key the page does not hold is unmatched. An element with no text of its
 * own (an icon button) is named by its accessible name instead (aria-label, else title), so the empty buttons of a
 * region do not all answer to one key, and a click on one the stored page does not hold stays unmatched.
 *
 * The key is the fallback. A click is first placed by its element's PLACE in the page (placeOfChain / elementAt,
 * below), which tells identical elements apart; the key confirms the place, and answers where the place is not held.
 */

export type ChainElement = { tag: string; classes: string[]; attrs: Record<string, string> }

const ROOT_ID = 'app'
const LANDMARKS = new Set(['header', 'nav', 'main', 'aside', 'footer', 'form'])
/* the element a click is about: the nearest of these in the chain, else the element clicked */
const ACTIONABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'label', 'summary'])
/* an ad is counted by the ads, never by the page's heatmap (lib/ads.ts, AdCard.vue, ArticleCta.vue) */
const AD_CLASSES = ['cta-card', 'acta', 'cta-modal']

export const cleanText = (s: string) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 400)

/* `tag.class:attr="value"attr="value";parent…` — values escape their quotes as \" */
export function parseChain(chain: string): ChainElement[] {
  const out: ChainElement[] = []
  const s = String(chain || '')
  let i = 0
  while (i < s.length) {
    let head = ''
    while (i < s.length && s[i] !== ':' && s[i] !== ';') head += s[i++]
    const attrs: Record<string, string> = {}
    if (s[i] === ':') {
      i++
      while (i < s.length && s[i] !== ';') {
        let name = ''
        while (i < s.length && s[i] !== '=' && s[i] !== ';') name += s[i++]
        if (s[i] !== '=' || s[i + 1] !== '"') break
        i += 2
        let value = ''
        while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && s[i + 1] === '"') { value += '"'; i += 2 } else value += s[i++] }
        i++
        attrs[name] = value
      }
    }
    if (s[i] === ';') i++
    const [tag, ...classes] = head.split('.')
    if (tag) out.push({ tag: tag.toLowerCase(), classes: classes.filter(Boolean), attrs })
  }
  return out
}

const regionOfChain = (chain: ChainElement[], from: number) => {
  for (let j = from + 1; j < chain.length; j++) {
    const e = chain[j]
    if (e.attrs.attr_id) return '#' + e.attrs.attr_id
    if (LANDMARKS.has(e.tag)) return e.tag
  }
  return ''
}

/* the element a click is about, in its chain: the nearest actionable element or one with an id below the app's root,
   else the element clicked (actionableOf is the same rule on the page) */
const subjectOf = (els: ChainElement[]) => {
  for (let j = 0; j < els.length; j++) {
    const e = els[j]
    if (e.attrs.attr_id === ROOT_ID || e.tag === "body") break
    if (ACTIONABLE.has(e.tag) || !!e.attrs.attr_id) return j
  }
  return 0
}

/* the key a click names, or null for a click on an ad */
export function keyOfChain(chain: string): string | null {
  const els = parseChain(chain)
  if (!els.length) return ''
  if (els.some((e) => e.classes.some((c) => AD_CLASSES.includes(c)))) return null
  const at = subjectOf(els)
  const e = els[at]
  const text = cleanText(e.attrs.text || '')
  const name = cleanText(e.attrs['attr__aria-label'] || e.attrs.attr__title || '')
  return `${e.tag}|${text || (name ? '@' + name : '')}|${regionOfChain(els, at)}`
}

/* an element's own text as PostHog reads it: its text nodes, then (the other reading) with its spans' text too */
const ownText = (el: Element) => {
  let t = ''
  for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) t += n.textContent || ''
  return cleanText(t)
}
const spanText = (el: Element): string => {
  let t = ''
  for (const c of Array.from(el.children)) if (c.tagName.toLowerCase() === 'span') t += ' ' + ownText(c) + ' ' + spanText(c)
  return cleanText(t)
}
const regionOfElement = (el: Element) => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.id) return '#' + p.id
    if (LANDMARKS.has(p.tagName.toLowerCase())) return p.tagName.toLowerCase()
  }
  return ''
}

/* ---- an element's PLACE: its path from the app's root, each step a tag and its position among its same-tag siblings
   (`div:1>main:1>ul:2>li:3>a:1`). Within one page version the markup is fixed, so a place names one element, where two
   identical links share a key. Taken from the click's chain (which records each element's nth-of-type) and walked in
   the copy; a place the copy does not hold, or that lands on an element the key does not name, falls back to the key. */

/* the element a click is about, in the page: the nearest actionable element or one with an id, as keyOfChain picks */
export function actionableOf(el: Element): Element {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e.id === ROOT_ID || e.tagName.toLowerCase() === 'body') break
    if (ACTIONABLE.has(e.tagName.toLowerCase()) || e.id) return e
  }
  return el
}

export function placeOfChain(chain: string): string {
  const els = parseChain(chain)
  const at = subjectOf(els)
  const steps: string[] = []
  for (let j = at; j < els.length; j++) {
    const e = els[j]
    if (e.attrs.attr_id === ROOT_ID) return steps.reverse().join('>')
    const nth = Number(e.attrs['nth-of-type'])
    if (!nth) return ''
    steps.push(`${e.tag}:${nth}`)
  }
  return ''   /* not inside the app's root: no place */
}

/* an element's place under the app's root, or '' outside it */
export function placeOf(el: Element): string {
  const steps: string[] = []
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e.id === ROOT_ID) return steps.reverse().join('>')
    const tag = e.tagName.toLowerCase()
    let nth = 1
    for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName.toLowerCase() === tag) nth++
    steps.push(`${tag}:${nth}`)
  }
  return ''
}

/* the element at a place under the root, or null */
export function elementAt(root: Element, place: string): Element | null {
  if (!place) return null
  let at: Element | null = root
  for (const step of place.split('>')) {
    const [tag, n] = step.split(':')
    let seen = 0, next: Element | null = null
    for (const c of Array.from(at.children)) if (c.tagName.toLowerCase() === tag && ++seen === Number(n)) { next = c; break }
    if (!next) return null
    at = next
  }
  return at
}

/* every key an element answers to: PostHog reads a clicked element's text with or without its spans */
export function keysOfElement(el: Element): string[] {
  const tag = el.tagName.toLowerCase()
  const region = regionOfElement(el)
  const own = ownText(el)
  const withSpans = cleanText(own + ' ' + spanText(el))
  /* no text either way: its accessible name, as the click side reads it */
  const attr = (n: string) => (typeof el.getAttribute === 'function' ? el.getAttribute(n) || '' : '')
  const name = cleanText(attr('aria-label') || attr('title'))
  const label = (t: string) => t || (name ? '@' + name : '')
  return [...new Set([`${tag}|${label(own)}|${region}`, `${tag}|${label(withSpans)}|${region}`])]
}
