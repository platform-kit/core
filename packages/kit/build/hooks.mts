#!/usr/bin/env node
/*
 * THE SITE'S GIT HOOKS — platformkit hooks, run by a site's `prepare` script on npm install, so every checkout has them
 * without anybody setting them up. A site in a repository of its own has none of the workspace's (husky is the
 * workspace's); this puts the kit's into the site's repository:
 *
 *   pre-commit   platformkit host-config --stage — render.yaml regenerated from the site's content and staged where the
 *                site's .env asks for it (HOST_CONFIG=render); nothing otherwise
 *
 * Into whatever hooks folder git uses (core.hooksPath, else .git/hooks), as a block between markers: a hook already there
 * (Git LFS writes its own) keeps every line it had, and running this again replaces the block rather than adding another.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { isMain } from './is-main.mjs'

export const BEGIN = '# >>> platformkit (written by `platformkit hooks`; edit outside these lines)'
export const END = '# <<< platformkit'
export const HOOKS: Record<string, string> = {
  'pre-commit': 'npx --no-install platformkit host-config --stage || exit 1',
}

/* a hook's text with the kit's block in it: added to the end, or put in place of the block it already has */
export function withBlock(existing: string | null, body: string) {
  const block = `${BEGIN}\n${body}\n${END}`
  if (!existing || !existing.trim()) return `#!/bin/sh\n${block}\n`
  const at = existing.indexOf(BEGIN), to = existing.indexOf(END)
  if (at >= 0 && to > at) return existing.slice(0, at) + block + existing.slice(to + END.length)
  return existing.replace(/\n*$/, '\n') + '\n' + block + '\n'
}

export function installHooks(cwd = process.cwd()) {
  let dir: string
  try { dir = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd, encoding: 'utf8' }).trim() }
  catch { return { installed: [] as string[], skipped: 'not a git repository' } }
  dir = path.resolve(cwd, dir)
  fs.mkdirSync(dir, { recursive: true })
  const installed: string[] = []
  for (const [name, body] of Object.entries(HOOKS)) {
    const file = path.join(dir, name)
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    const after = withBlock(before, body)
    if (after !== before) fs.writeFileSync(file, after)
    fs.chmodSync(file, 0o755)
    installed.push(name)
  }
  return { installed, dir }
}

if (isMain(import.meta.url)) {
  const r = installHooks()
  if (r.skipped) console.log('platformkit hooks: ' + r.skipped + ' — nothing installed')
  else console.log(`✔ platformkit hooks: ${r.installed.join(', ')} in ${path.relative(process.cwd(), r.dir!) || r.dir}`)
}
