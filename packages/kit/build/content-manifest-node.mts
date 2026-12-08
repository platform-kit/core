/* #content-manifest under Node (the build's scripts, the tests): the same names the browser's build gives the router and
   the editor, made from the site's .velite (vite/entry-split.mts, manifestOf) */
import path from 'node:path'
import { manifestOf } from '../vite/entry-split.mjs'

export const { pageRoutes, entryModels, sectionModels, formSlugs } = manifestOf(path.resolve(process.cwd(), '.velite'))
