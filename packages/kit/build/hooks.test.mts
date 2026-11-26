/* the site's git hooks (build/hooks.mjs): the kit's block added to a hook already there without touching its lines,
   replaced in place on a second run, and a hook of its own where there was none */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withBlock, BEGIN, END } from './hooks.mjs'

const LFS = '#!/bin/sh\ncommand -v git-lfs >/dev/null 2>&1 || exit 2\ngit lfs pre-commit "$@"\n'

test('a hook already there keeps every line, with the block added after them', () => {
  const out = withBlock(LFS, 'echo one')
  assert.ok(out.startsWith(LFS))
  assert.ok(out.includes(`${BEGIN}\necho one\n${END}`))
})

test('a second run replaces the block rather than adding another', () => {
  const twice = withBlock(withBlock(LFS, 'echo one'), 'echo two')
  assert.equal(twice.split(BEGIN).length - 1, 1)
  assert.ok(twice.includes('echo two') && !twice.includes('echo one'))
  assert.ok(twice.startsWith(LFS))
})

test('no hook: one of its own, a shell script', () => {
  assert.equal(withBlock(null, 'echo one'), `#!/bin/sh\n${BEGIN}\necho one\n${END}\n`)
  assert.equal(withBlock('', 'echo one'), `#!/bin/sh\n${BEGIN}\necho one\n${END}\n`)
})
