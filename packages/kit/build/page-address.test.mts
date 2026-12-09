/*
 * A PAGE'S ADDRESS ENDS IN A SLASH (openspec: slash-addresses): the one function that says it (src/lib/address.ts),
 * the links of a piece of HTML, and the template transform that puts it into every link a component draws, the same
 * in the browser's compile and the server render's (vite/page-links.mts).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { parse, compileScript } from 'vue/compiler-sfc'
import { pageAddress, pageLinks } from '../src/lib/address.js'
import { templateTransform, pageLinksImport } from '../vite/page-links.mjs'
import { resolveHead } from '../src/lib/seo-head.js'

test('a page\'s address ends in a slash, its query and anchor kept', () => {
  assert.equal(pageAddress('/pricing'), '/pricing/')
  assert.equal(pageAddress('/content/articles/a-piece'), '/content/articles/a-piece/')
  assert.equal(pageAddress('/courses/intro?step=2#notes'), '/courses/intro/?step=2#notes')
  assert.equal(pageAddress('/api'), '/api/')
})

test('what is no page is left as it is', () => {
  for (const same of ['/', '/pricing/', '/pricing/?a=1', 'https://example.com/x', '//cdn.example.com/x', '#top', '?q=1', '', 'mailto:a@example.com',
    '/v1/unsubscribe', '/share/pages/pricing.png', '/assets/app.js', '/_data/x.json', '/_fonts/a.woff2', '/api/content/spaces/x', '/__preview',
    '/form/contact/form.md', '/robots.txt', '/sitemap.xml'])
    assert.equal(pageAddress(same), same, same)
  assert.equal(pageAddress(null), '')
  assert.equal(pageAddress(undefined), '')
})

test('the links of a piece of HTML take the slash form, nothing else in it changes', () => {
  assert.equal(pageLinks('<p>See <a href="/pricing">pricing</a>, <a class="x" href=\'/about#team\'>us</a> and <a href="https://example.com/a">them</a>.</p>'),
    '<p>See <a href="/pricing/">pricing</a>, <a class="x" href=\'/about/#team\'>us</a> and <a href="https://example.com/a">them</a>.</p>')
  assert.equal(pageLinks('<img src="/pricing"><link href="/pricing">'), '<img src="/pricing"><link href="/pricing">')
  assert.equal(pageLinks(null), '')
})

test('the canonical address is the slash form', () => {
  assert.equal(resolveHead({ path: '/pricing' }, { url: 'https://example.com/', name: 'S' }).url, 'https://example.com/pricing/')
  assert.equal(resolveHead({ path: '/' }, { url: 'https://example.com', name: 'S' }).url, 'https://example.com/')
})

/* a component compiled as the build compiles it, for the browser and for the server render */
const SFC = `<script setup>
const to = '/courses/intro'
const html = '<p>p</p>'
</script>
<template><nav><a href="/pricing">Pricing</a><a href="/v1/x">fn</a><a :href="to + '#top'">c</a><div v-html="html"></div><img src="/pricing">
<component :is="to ? 'a' : 'div'" :href="to">d</component><link rel="alternate" href="/feed"></nav></template>`
const compiled = (ssr: boolean) => {
  const { descriptor } = parse(SFC, { filename: 'Links.vue' })
  return compileScript(descriptor, { id: 'links', inlineTemplate: true, templateOptions: { ssr, ssrCssVars: [], compilerOptions: { nodeTransforms: [templateTransform] } } }).content
}

for (const ssr of [false, true]) test(`a template's links take the slash form (${ssr ? 'server render' : 'browser'})`, () => {
  const code = compiled(ssr)
  assert.match(code, /\/pricing\/"/, 'a written link')
  assert.doesNotMatch(code, /href="\/pricing"/, 'no written link left without its slash')
  assert.match(code, /\/v1\/x"/, 'a function\'s address left alone')
  assert.match(code, /__pkAddress\(/, 'a bound link drawn through pageAddress')
  assert.match(code, /__pkLinks\(/, 'a v-html drawn through pageLinks')
  assert.match(code, /src(="|: ")\/pricing"/, 'only links change')
  assert.equal((code.match(/__pkAddress\(/g) || []).length, 2, 'a <component :is> that may draw an <a> is drawn through pageAddress too')
  assert.match(code, /href(="|: ")\/feed"/, 'a <link> names a resource and is left as it is')
})

test('a component that calls them is given the two functions, on its first line', () => {
  const plugin: any = pageLinksImport()
  const out = plugin.transform('const a = 1\n__pkAddress(x)', '/x/Links.vue')
  assert.match(out.code.split('\n')[0], /^import \{ pageAddress as __pkAddress, pageLinks as __pkLinks \} from 'platformkit\/lib\/address\.js';/)
  assert.equal(out.code.split('\n').length, 2, 'every line keeps its number')
  assert.equal(plugin.transform('const a = 1', '/x/Links.vue'), null)
  assert.equal(plugin.transform('__pkAddress(x)', '/x/a.ts'), null)
})
