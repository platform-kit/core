/*
 * Heatmaps (openspec: heatmap-build-mode-scope): a page's version comes from its content alone, its copy runs nothing,
 * a click's element chain and the stored page name an element the same way, and the door lets autocapture run.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageVersion, snapshotOf, stylesheetsOf } from './heatmap-snapshots.mjs'
import { keyOfChain, keysOfElement, parseChain, placeOfChain, elementAt, actionableOf } from '../src/lib/heatmap-keys.js'

/* a small element tree: what keysOfElement reads of the DOM (tag, text nodes, children, parent, id) */
type N = { tagName: string; id: string; childNodes: any[]; children: any[]; parentElement: any; textContent?: string }
const el = (tag: string, opts: { id?: string; kids?: Array<N | string> } = {}): N => {
  const n: N = { tagName: tag.toUpperCase(), id: opts.id || '', childNodes: [], children: [], parentElement: null }
  for (const k of opts.kids || []) {
    if (typeof k === 'string') n.childNodes.push({ nodeType: 3, textContent: k })
    else { k.parentElement = n; n.childNodes.push({ nodeType: 1, ...k }); n.children.push(k) }
  }
  return n
}

test('a styling change keeps the version; a content change or another variant makes a new one', () => {
  const v = pageVersion('<main><h2>Hi</h2></main>')
  assert.equal(v, pageVersion('<main><h2>Hi</h2></main>'))
  assert.notEqual(v, pageVersion('<main><h2>Hello</h2></main>'))
  assert.notEqual(v, pageVersion('<main><h2>Hi</h2></main>', { b: '<main><h2>Hey</h2></main>' }))
  assert.match(v, /^[0-9a-f]{16}$/)
})

test("the copy keeps the page's styles, drops its scripts and names the variant it shows", () => {
  const doc = '<html><head><link rel="stylesheet" href="/assets/a-1.css"><link rel="modulepreload" href="/assets/x.js"><script>alert(1)</script></head><body><div id="app"><a>Go</a></div><script src="/assets/x.js"></script></body></html>'
  const copy = snapshotOf(doc, { path: '/p', shown: 'a' })
  assert.doesNotMatch(copy, /<script/i)
  assert.doesNotMatch(copy, /modulepreload/)
  assert.match(copy, /href="\/assets\/a-1\.css"/)
  assert.match(copy, /<meta name="pk-heatmap" content="\{&quot;path&quot;:&quot;\/p&quot;,&quot;shown&quot;:&quot;a&quot;\}">/)
  assert.deepEqual(stylesheetsOf(doc), ['/assets/a-1.css'])
})

test("PostHog's chain is read with its escaped quotes", () => {
  const els = parseChain('a.btn.primary:attr__href="/x"nth-child="1"nth-of-type="1"text="Say \\"hi\\"";nav:attr_id="top"nth-child="1"nth-of-type="1"')
  assert.equal(els.length, 2)
  assert.deepEqual(els[0].classes, ['btn', 'primary'])
  assert.equal(els[0].attrs.text, 'Say "hi"')
  assert.equal(els[1].attrs.attr_id, 'top')
})

test('a click and the stored page name the same element: tag, own text, nearest named region', () => {
  const button = el('button', { kids: ['Start ', el('span', { kids: ['free'] })] })
  el('header', { kids: [el('div', { kids: [button] })] })
  const keys = keysOfElement(button as any)
  /* PostHog read the button's text with its span; the span itself was clicked */
  const chain = 'span:nth-child="1"nth-of-type="1"text="free";button:nth-child="1"nth-of-type="1"text="Start free";div:nth-child="1"nth-of-type="1";header:nth-child="1"nth-of-type="1"'
  assert.ok(keys.includes(keyOfChain(chain) as string), `${keyOfChain(chain)} not in ${keys.join(', ')}`)
  /* an id names the region before a landmark does */
  const link = el('a', { kids: ['Pricing'] })
  el('section', { id: 'plans', kids: [link] })
  assert.ok(keysOfElement(link as any).includes(keyOfChain('a:nth-child="1"nth-of-type="1"text="Pricing";section:attr_id="plans"nth-child="1"nth-of-type="1"') as string))
})

test('a click on an ad is left to the ads', () => {
  assert.equal(keyOfChain('a:nth-child="1"nth-of-type="1"text="Join";aside.cta-card:nth-child="1"nth-of-type="1"'), null)
})

test('the door leaves autocapture to the SDK and asks for the compact chain', async () => {
  const { FLAGS } = await import('../supabase/functions/_shared/posthog-wire.js')
  const f: any = FLAGS('k')
  assert.equal(f.autocapture_opt_out, false)
  assert.equal(f.elementsChainAsString, true)
  assert.equal(f.sessionRecording, false)
})

test('an icon button is matched by its accessible name, never by another empty button in its region', () => {
  const el = (attrs: Record<string, string>) => ({ tagName: 'BUTTON', id: '', childNodes: [], children: [], parentElement: null, getAttribute: (n: string) => attrs[n] ?? null })
  const speed = el({ 'aria-label': 'Speed' }), close = el({ 'aria-label': 'Close menu' })
  const click = 'button.wa-rate:attr__aria-label="Speed"attr__class="wa-rate"nth-child="1"nth-of-type="1"'
  assert.ok(keysOfElement(speed as any).includes(keyOfChain(click) as string))
  assert.ok(!keysOfElement(close as any).includes(keyOfChain(click) as string))
})

test("identical elements keep their own clicks: a click is placed by its element's place in the page, the key confirming it", () => {
  /* <div id=app><main><ul><li><a>Read more</a></li><li><a>Read more</a></li></ul></main></div> */
  const a1 = el('a', { kids: ['Read more'] }), a2 = el('a', { kids: ['Read more'] })
  const app = el('div', { id: 'app', kids: [el('main', { kids: [el('ul', { kids: [el('li', { kids: [a1] }), el('li', { kids: [a2] })] })] })] })
  const chain = 'a:nth-child="1"nth-of-type="1"text="Read more";li:nth-child="2"nth-of-type="2";ul:nth-child="1"nth-of-type="1";main:nth-child="1"nth-of-type="1";div:attr_id="app"nth-child="1"nth-of-type="1";body:nth-child="2"nth-of-type="1"'
  assert.equal(placeOfChain(chain), 'main:1>ul:1>li:2>a:1')
  const found = elementAt(app as any, placeOfChain(chain)) as any
  assert.equal(found, a2)
  assert.deepEqual(keysOfElement(a1 as any), keysOfElement(a2 as any))   /* the key alone could not tell them apart */
  assert.ok(keysOfElement(found as any).includes(keyOfChain(chain) as string))
  assert.equal(elementAt(app as any, 'main:1>ul:1>li:3>a:1'), null)   /* a place the copy does not hold: the key answers */
  assert.equal(placeOfChain('a:nth-child="1"nth-of-type="1";body:nth-child="1"nth-of-type="1"'), '')   /* outside the app: no place */
})

test('a click is about its actionable element, never the app root, on both sides', () => {
  const label = el('span', { kids: ['Go'] })
  const button = el('button', { kids: [label] })
  const para = el('p', { kids: ['Some words'] })
  el('div', { id: 'app', kids: [el('main', { kids: [button, para] })] })
  assert.equal(actionableOf(label as any), button)
  assert.equal(actionableOf(para as any), para)   /* plain text: the element clicked, not #app */
  assert.match(keyOfChain('p:nth-child="2"nth-of-type="1"text="Some words";main:nth-child="1"nth-of-type="1";div:attr_id="app"nth-child="1"nth-of-type="1"') as string, /^p\|Some words\|main$/)
})
