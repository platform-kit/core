/*
 * A WRITTEN PAGE IS WHAT THE COMPONENTS RENDER (openspec: static-rendering). A fixture app that shares no class name
 * with the default theme is rendered as the server entry renders the theme (createSSRApp, renderToString) and written
 * with pageFile (build/prerender-app.mts): the file holds its markup and head as rendered before mount — nothing a
 * mounted hook changes — and the build tools that write it name no theme.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createSSRApp, defineComponent, h, onMounted, ref, Teleport } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { pageFile, linksIn, EXPERIMENT_GUARD_ID, MEMBER_GUARD_ID } from './prerender-app.mjs'

const shell = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Shell</title>
    <meta name="description" content="the shell's own">
    <meta property="og:title" content="Shell">
    <link rel="canonical" href="https://example.test/">
    <script type="module" src="/assets/index.js"></script>
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>
`

/* a theme of its own: its classes are nobody else's, and a mounted hook changes what it shows */
const Fixture = defineComponent({
  setup() {
    const word = ref('rendered')
    onMounted(() => { word.value = 'mounted' })
    return () => h('main', { class: 'zq-frame' }, [
      h('h1', { class: 'zq-title' }, word.value),
      h('a', { href: '/zq/next?x=1&y=2' }, 'next'),
      h(Teleport, { to: 'body' }, [h('div', { class: 'zq-overlay' })]),
    ])
  },
})
const ctx: { teleports?: Record<string, string> } = {}
const html = await renderToString(createSSRApp(Fixture), ctx)
const out = { html, title: 'A page & its title', head: '<meta name="description" content="its own">', look: 'zq', teleports: (ctx.teleports && ctx.teleports.body) || '' }
const doc = pageFile(shell, '/zq/page', out)

/* the components' markup before mount, and nothing a script changed after */
assert.ok(doc.includes(`<div id="app">${html}</div>`), 'the rendered markup is #app, as rendered')
assert.ok(/class="zq-title"[^>]*>rendered</.test(doc), 'the state before mount')
assert.ok(!doc.includes('mounted<'), 'nothing a mounted hook changed')

/* its own head in place of the shell's */
assert.ok(doc.includes('<title>A page &amp; its title</title>'))
assert.ok(doc.includes('<meta name="description" content="its own">'))
assert.ok(!doc.includes("the shell's own") && !doc.includes('og:title') && !doc.includes('rel="canonical"'), "the shell's defaults are gone")
assert.ok(doc.includes('<script type="module" src="/assets/index.js"></script>'), 'the app is still loaded')
assert.match(doc, /<html lang="en" data-prerendered="\/zq\/page" data-look="zq">/)

/* the teleported markup is the body's first child, where the browser looks for it when it takes the page over */
assert.match(doc, /<body><!--teleport start anchor--><div class="zq-overlay"><\/div><!--teleport anchor-->/)

/* the guards: a member's browser always; the variant scripts and the other variants only under a running test; the theme script first in <head> */
assert.ok(doc.includes(MEMBER_GUARD_ID))
assert.ok(!doc.includes(EXPERIMENT_GUARD_ID) && !doc.includes('pk-variant-'), 'no experiment, no variant scripts')
{
  const ab = pageFile(shell, '/zq', { ...out, html: '<section data-experiment="t">a</section>' }, { test: { id: 't', shown: 'a', variants: [{ key: 'a', weight: 1 }, { key: 'b', weight: 1 }] }, variants: { b: '<section data-experiment="t">b</section>' } })
  assert.ok(ab.includes('<div id="app"><section data-experiment="t">a</section></div><template id="pk-variant-b"><section data-experiment="t">b</section></template><script>'), 'the other variant after #app, the swap after it')
  assert.ok(ab.indexOf('dl.exp.v1') < ab.indexOf('</head>'), 'the variant is dealt in <head>')
}
assert.match(doc, /<head>\n\s*<script>try\{var t=JSON\.parse\(localStorage\.getItem\('dl\.kv'\)/)

/* each page from the shell: nothing of the one before */
assert.ok(!pageFile(shell, '/other', { html: '<p>other</p>', title: '', head: '', look: '' }).includes('zq-'), 'a second page carries nothing of the first')

/* the links it draws, decoded */
assert.deepEqual(linksIn(html), ['/zq/next?x=1&y=2'])

/* the tools that write pages name no theme: no selector, no class, no browser step over the page */
for (const f of ['prerender.mts', 'prerender-app.mts']) {
  const src = fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8')
  assert.ok(!/querySelector|classList|page\.evaluate|className/.test(src), `${f} reaches into no theme's markup`)
}

console.log('static-render: a written page is its components as rendered, in the shell, with its own head')
