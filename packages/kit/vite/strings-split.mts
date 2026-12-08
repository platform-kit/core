/*
 * EACH PAGE CARRIES ONLY THE WORDS IT READS (openspec: page-delivery). The interface strings are read by scope —
 * us('checkout'), ug('checkout', 'main') — and every call names its scope as written. Each scope is its own small
 * module: the site's words for it (the compiled `ui` collection) over the theme's own (the floor, lib/strings.ts),
 * registered when it is imported. A module that reads a scope is given the import of that scope here, so the bundler
 * puts the words in the same chunk as the code that shows them, and a page loads the scopes of the code it runs.
 *
 *   virtual:pk-strings/<scope>     → registers { site, theme } for the scope with lib/strings.ts
 *   content/strings/<lang>/<ns>.md?pk-catalog → the catalog as `t()` reads it: its front matter, and its body as _body,
 *                                    parsed here rather than by a YAML parser in every page (lib/content.ts)
 *
 * A scope read before its module is imported cannot happen: the import is added to the module that reads it, and an
 * import is evaluated before the module's own code. A scope named some other way than as written would be missed, so
 * every call must write it (build/page-delivery.test.mts checks the sources).
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'

/* The kit's own files are scanned wherever they are installed. A site that takes the kit from npm (every production
   build) has it under node_modules; skipping node_modules whole left every kit component without its words. Other
   packages under node_modules are not scanned. */
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const ownCode = (id: string) => id.includes('/node_modules/platformkit/') || id.startsWith(KIT + '/') || id.startsWith(KIT + path.sep)

const PUBLIC = 'virtual:pk-strings/', ID = '\0pk-strings/'
/* us('scope') and ug('scope', …), however the function is reached ($setup.us, _unref(us), a plain call, or us2 where the
   compiler renamed a clashing binding) */
export const SCOPE_CALL = /\b(?:us|ug)\d*\)?\(\s*(['"])([\w-]+)\1/g
export const scopesIn = (code: string) => [...new Set([...code.matchAll(SCOPE_CALL)].map((m) => m[2]))]

export function stringsSplit(root: string, stringDirs: string | string[]): Plugin[] {
  const uiFile = path.join(root, '.velite', 'ui.json')
  const siteScope = (scope: string) => { try { const list = JSON.parse(fs.readFileSync(uiFile, 'utf8')); const f = (Array.isArray(list) ? list : []).find((x: any) => x && x.scope === scope); return (f && f.groups) || null } catch { return null } }
  const themeScope = async (scope: string) => { const { readScopes } = await import('../build/strings-io.mjs'); const s = readScopes(stringDirs)[scope]; return (s && s.groups) || null }
  const strings = fileOfStrings()
  return [
    {
      name: 'platformkit-strings-scopes',
      enforce: 'pre',
      resolveId(source) { return source.startsWith(PUBLIC) ? ID + source.slice(PUBLIC.length) : null },
      async load(id) {
        if (id.endsWith('?pk-catalog')) {
          const file = id.slice(0, -'?pk-catalog'.length)
          this.addWatchFile(file)
          const raw = fs.readFileSync(file, 'utf8')
          const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
          let data: any = {}
          if (m) { try { const { load } = await import('js-yaml'); data = load(m[1]) || {} } catch { data = {} } }
          const body = (m ? raw.slice(m[0].length) : raw).trim()
          return `export default ${JSON.stringify({ ...data, ...(body ? { _body: body } : {}) })}`
        }
        if (!id.startsWith(ID)) return null
        const scope = id.slice(ID.length)
        this.addWatchFile(uiFile)
        for (const d of ([] as string[]).concat(stringDirs)) { try { for (const f of fs.readdirSync(d)) if (f.endsWith('.md')) this.addWatchFile(path.join(d, f)) } catch { /* no folder */ } }
        return `import { addScope } from ${JSON.stringify(strings)}\naddScope(${JSON.stringify(scope)}, ${JSON.stringify(siteScope(scope))}, ${JSON.stringify(await themeScope(scope))})\n`
      },
    },
    {
      /* after the .vue files are compiled, so a template's calls are in the code read here */
      name: 'platformkit-strings-imports',
      enforce: 'post',
      transform(code, id) {
        if (id.startsWith(ID) || (id.includes('/node_modules/') && !ownCode(id)) || (!id.startsWith('\0') && !/\.(m?[jt]sx?|vue)(\?|$)/.test(id))) return null
        if (id.split('?')[0] === strings || !code.includes('us(') && !code.includes('ug(')) return null
        const scopes = scopesIn(code)
        if (!scopes.length) return null
        return { code: scopes.map((s) => `import ${JSON.stringify(PUBLIC + s)};`).join('') + code, map: null }
      },
    },
  ]
}

/* lib/strings.ts as this workspace or an installed kit has it */
function fileOfStrings() {
  const here = path.dirname(new URL(import.meta.url).pathname)
  const ts = path.resolve(here, '../src/lib/strings.ts')
  return fs.existsSync(ts) ? ts : path.resolve(here, '../src/lib/strings.js')
}
