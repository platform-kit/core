import assert from 'node:assert/strict'
import test from 'node:test'
import { localise, preloadsOf, FONT_BASE } from './font-host.mjs'

const CSS = `/* latin-ext */
@font-face { font-family: 'Alpha'; font-style: normal; src: url(https://fonts.gstatic.com/s/alpha/v1/a-ext.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Alpha'; font-style: italic; src: url(https://fonts.gstatic.com/s/alpha/v1/a-it.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Alpha'; font-style: normal; src: url(https://fonts.gstatic.com/s/alpha/v1/a.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'Beta'; font-style: normal; src: url(https://fonts.gstatic.com/s/beta/v1/b.woff2) format('woff2'); }`

test('every file Google names is served from the site, by a stable local name', () => {
  const { css, files } = localise(CSS)
  assert.equal(files.length, 4)
  assert.ok(!css.includes('fonts.gstatic.com'))
  assert.ok(files.every((f) => css.includes(FONT_BASE + f.name)))
  assert.equal(localise(CSS).files[0].name, files[0].name)
})

test('only the upright latin face of the families the head names is preloaded', () => {
  const { css } = localise(CSS)
  const pre = preloadsOf(css, ['Alpha'])
  assert.equal(pre.length, 1)
  assert.ok(pre[0].startsWith(FONT_BASE))
})
