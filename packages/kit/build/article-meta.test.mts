import assert from 'node:assert/strict'
import test from 'node:test'
import { shortDate } from '../theme/src/components/content/meta.js'

test('short article dates use a compact, stable format', () => {
  assert.equal(shortDate('2026-12-03'), 'Dec 3, 2026')
  assert.equal(shortDate('not-a-date'), 'not-a-date')
})
