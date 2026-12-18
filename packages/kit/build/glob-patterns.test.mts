/*
 * GLOB PATTERNS A PRODUCTION BUILD CAN READ. Vite resolves an import.meta.glob pattern that starts with an alias or a
 * package name, and in a production build its CommonJS plugin then opens whatever resolved to a name ending in .js or
 * .cjs: the pattern itself, as a file, so the build stops. The dev server has no such plugin and never shows it.
 * Write '#alias/*.{js,mjs}' instead; relative and root patterns are not resolved, and may end as they like.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = /\.(vue|[cm]?[jt]sx?)$/
const SKIP = new Set(['node_modules', 'dist', '.tsbuild', '.velite'])

/** the patterns in a source that a production build would try to open as a file */
export function unreadable(code: string) {
  const out: string[] = []
  for (const call of code.matchAll(/import\.meta\.glob\s*(?:<[^(]*>)?\s*\(\s*(\[[^\]]*\]|(['"`]).*?\2)/g))
    for (const [, , pattern] of call[1].matchAll(/(['"`])(.*?)\1/g))
      if (/^!?[^./!*]/.test(pattern) && pattern.includes('*') && /\.c?js$/.test(pattern)) out.push(pattern)
  return out
}

function* sources(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const at = path.join(dir, e.name)
    if (e.isDirectory()) yield* sources(at)
    else if (SOURCE.test(e.name) && !/\.test\./.test(e.name)) yield at
  }
}

test('the check knows a pattern that stops a build from one that does not', () => {
  assert.deepEqual(unreadable(`import.meta.glob<string>('#flags/*.js', { import: 'default' })`), ['#flags/*.js'])
  assert.deepEqual(unreadable(`import.meta.glob(['./a/*.js', 'pkg/*.cjs'])`), ['pkg/*.cjs'])
  for (const fine of ['#flags/[A-Z]*.{js,mjs}', './x/*.js', '../x/*.js', '/src/*.js', '#content/*.json']) assert.deepEqual(unreadable(`import.meta.glob('${fine}')`), [])
})

test('no aliased glob in the kit ends in a plain .js or .cjs', () => {
  const bad: string[] = []
  for (const at of sources(KIT)) for (const p of unreadable(fs.readFileSync(at, 'utf8'))) bad.push(`${path.relative(KIT, at)}: ${p}`)
  assert.deepEqual(bad, [])
})
