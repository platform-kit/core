/*
 * THE COMPILED ARTEFACTS, read the way a function should read them: the row where there is one, the
 * file the deploy shipped where there is not.
 *
 * The catalog, the forms, the funnels and the email designs are compiled from content by the build
 * and shipped beside these functions as JSON. That is right on every deployment that builds. It
 * leaves out the one that does not: cloud mode with the repository out of the cycle and no deploy
 * hook, where a publish is the last thing that ever happens to the site. There a publish compiles
 * what it changed into `public.compiled`, and this module puts that over the file.
 *
 * ONE READ PER ISOLATE, at import, and nothing downstream becomes asynchronous. A module that holds
 * a value from an artefact declares it `export let` and re-derives it in `onRefresh` — ESM exports
 * are live bindings, so every importer sees the new value without a single call site changing shape.
 *
 * An isolate that started before a publish keeps the older values until it is recycled — seconds to
 * minutes. That is the trade for keeping every call site synchronous, and it is stated rather than
 * hidden: where a deployment cannot bear it, the answer is a deploy hook, which rebuilds properly.
 */
/* the rows and their freshness are compiled-rows.ts's, shared with the one-artefact readers (compiled-catalog.ts) */
import catalogFile from './catalog.json' with { type: 'json' }
import formsFile from './forms.json' with { type: 'json' }
import funnelsFile from './emails/funnels.json' with { type: 'json' }
import designsFile from './emails/compiled.json' with { type: 'json' }
import { live } from './compiled-rows.ts'
export { onRefresh, refresh, fresh } from './compiled-rows.ts'

export const ARTEFACTS = ['catalog', 'forms', 'funnels', 'emails'] as const
const FILE: Record<string, unknown> = { catalog: catalogFile, forms: formsFile, funnels: funnelsFile, emails: designsFile }

export const of = <T>(name: string): T => ((live[name] ?? FILE[name] ?? {}) as T)
