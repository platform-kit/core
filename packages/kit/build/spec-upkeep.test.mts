/*
 * A FINISHED CHANGE IS FILED (openspec: specification-upkeep). A change whose tasks are all ticked and which is still
 * under openspec/changes is named here, so the main specifications never fall behind the product. A change with a task
 * left is in progress and nothing is said of it. Only the framework's own workspace has these folders.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CHANGES = fileURLToPath(new URL('../../../openspec/changes', import.meta.url))

/* the changes under `dir` with tasks, none of them left */
export function unfiled(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'archive').map((e) => e.name).filter((name) => {
    const f = path.join(dir, name, 'tasks.md')
    const boxes = fs.existsSync(f) ? [...fs.readFileSync(f, 'utf8').matchAll(/^\s*[-*] \[([ xX])\]/gm)].map((m) => m[1]) : []
    return boxes.length > 0 && !boxes.includes(' ')
  }).sort()
}

test('a finished change is named, and one in progress is not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-upkeep-'))
  try {
    const put = (name: string, tasks: string) => { fs.mkdirSync(path.join(dir, name), { recursive: true }); fs.writeFileSync(path.join(dir, name, 'tasks.md'), tasks) }
    put('finished', '- [x] 1 one\n  - [x] 1.1 part of it\n')
    put('in-progress', '- [x] 1 one\n- [ ] 2 two\n')
    put('not-planned-yet', '# Tasks\n')
    put('archive/2020-01-01-filed', '- [x] 1 one\n')
    assert.deepEqual(unfiled(dir), ['finished'])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('no finished change of this repository is left unfiled', { skip: !fs.existsSync(CHANGES) }, () => {
  const left = unfiled(CHANGES)
  assert.deepEqual(left, [], 'finished and not filed (npx openspec archive <change>):\n  ' + left.join('\n  '))
})
