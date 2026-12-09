/*
 * EVERY LINK A TEMPLATE DRAWS IS A PAGE'S SLASH ADDRESS (openspec: slash-addresses). A page's file answers at
 * <address>/ on every host (src/lib/address.ts), so the links a page carries say that address — a crawler follows
 * them to the page's own HTML rather than to the app's shell. Written here, at compile time, rather than in each
 * component: a template's <a href="/pricing"> becomes "/pricing/" as it is compiled, an <a :href="expr"> draws
 * pageAddress(expr), and a v-html (a document's markdown, a string with a link in it) draws pageLinks(html). The
 * browser's build and the server render's compile the same templates with the same transform, so a page the
 * prerender wrote is taken over with no difference (build/hydration.test.mts). A site's own components get it too.
 *
 *   templateTransform   the compiler's node transform (vue({ template: { compilerOptions: { nodeTransforms } } }))
 *   pageLinksImport     the plugin that gives each compiled component that calls them the two functions
 */
import type { Plugin } from 'vite'
import { pageAddress } from '../src/lib/address.js'

const ELEMENT = 1, ATTRIBUTE = 6, DIRECTIVE = 7, SIMPLE_EXPRESSION = 4, COMPOUND_EXPRESSION = 8
const ADDRESS = '__pkAddress', LINKS = '__pkLinks'

/* an expression wrapped in a call, kept as the compiler already processed it (its identifiers resolved) */
const wrapped = (fn: string, exp: any) => ({ type: COMPOUND_EXPRESSION, loc: exp.loc, children: [fn + '(', exp, ')'] })

/* an href is an address wherever it is written: on an <a>, on a <component :is> that may draw one, on a component
   that takes it as a prop and draws its own <a>. A <link>'s names a resource (a stylesheet, a feed), so it is left be;
   and pageAddress itself leaves a file, an anchor and the backend's addresses as they are. */
const linksTo = (node: any) => node.tag !== 'link'

export function templateTransform(node: any) {
  if (node.type !== ELEMENT || !Array.isArray(node.props)) return
  for (let i = 0; i < node.props.length; i++) {
    const p = node.props[i]
    if (linksTo(node) && p.type === ATTRIBUTE && p.name === 'href' && p.value && typeof p.value.content === 'string') {
      p.value.content = pageAddress(p.value.content)
    } else if (linksTo(node) && p.type === DIRECTIVE && p.name === 'bind' && p.arg && p.arg.type === SIMPLE_EXPRESSION && p.arg.isStatic && p.arg.content === 'href' && p.exp) {
      p.exp = wrapped(ADDRESS, p.exp)
    } else if (p.type === DIRECTIVE && p.name === 'html' && p.exp) {
      p.exp = wrapped(LINKS, p.exp)
    }
  }
}

/* the import, added to a compiled component that calls either function; the bare names are never a component's own */
export function pageLinksImport(): Plugin {
  return {
    name: 'platformkit:page-links',
    enforce: 'post',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('.vue')) return null
      if (!code.includes(ADDRESS + '(') && !code.includes(LINKS + '(')) return null
      /* on the first line, so every line after it keeps its number */
      return { code: `import { pageAddress as ${ADDRESS}, pageLinks as ${LINKS} } from 'platformkit/lib/address.js';` + code, map: null }
    },
  }
}
