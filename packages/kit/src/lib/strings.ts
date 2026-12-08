/*
 * App UI strings, bound from content/app/ui/*.md (the `ui` velite collection).
 *
 * Every reader-facing label, caption, button, prompt and explainer paragraph
 * that used to be hardcoded in a component is looked up here by scope + group,
 * so the words live in markdown and can be edited (or translated) in one place.
 * This is separate from the results-interpretation copy in content/app/**\/results.md
 * and never touches it.
 */
/*
 * EACH SCOPE ARRIVES WITH THE CODE THAT READS IT (vite/strings-split.mts, openspec: page-delivery). A module that calls
 * us('x') or ug('x', …) is given the import of scope x, which registers the site's words for it and the theme's here
 * (addScope) before that module's own code runs; a page loads the scopes of the code it runs and no others.
 */
const BY: any = {}
const THEME: any = {}
const known = new Set<string>()
export function addScope(scope: string, site: any, theme: any) {
  known.add(scope)
  BY[scope] = site || undefined
  THEME[scope] = theme || undefined
  delete merged[scope]
}
/* the `ui` collection as the live layer left it (lib/content-live.ts): the site's words for every scope it carries */
export function setSiteScopes(list: Array<{ scope: string; groups: any }>) {
  for (const f of list || []) if (f && f.scope) { known.add(f.scope); BY[f.scope] = f.groups; delete merged[f.scope] }
}

/*
 * THE THEME'S OWN WORDS ARE THE FLOOR, and this is what makes a missing string impossible rather
 * than merely unlikely.
 *
 * The site's `content/app/ui/*.md` is merged over the theme's when the `ui` collection is compiled,
 * so in the ordinary case everything is already here. What is not covered by that is the gap
 * between the two: a key the theme gained since this site last compiled its content, a scope a site
 * overrode wholesale and left a field out of, a dev server that has not rebuilt. In every one of
 * those the lookup used to answer `undefined`, and `undefined` on a label is a blank — on a button
 * whose label is the whole control, a control nobody can see or press. That is not a theoretical
 * failure: it folded the face designer behind an invisible button and read as the feature having
 * been deleted.
 *
 * So the theme's defaults are shipped as data and merged UNDER the compiled collection, field by
 * field. The site still wins wherever it has said anything, and no component carries an English
 * word to fall back on.
 */
const merged: any = {}
const under = (over: object, base: { [x: string]: any; }) => {
  if (!base) return over || {}
  if (!over) return base
  const out = { ...base }
  for (const [k, v] of Object.entries(over)) {
    out[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? under(v, base[k]) : v
  }
  return out
}
/* a scope read that no module registered: its reader names it some way the build cannot see (vite/strings-split.mts),
   so its words are not on the page. Said once per scope, as an error, so a check that reads the console fails on it. */
const unknown = new Set<string>()
const scopeOf = (scope: string|number) => {
  if (merged[scope]) return merged[scope]
  if (!known.has(String(scope)) && !unknown.has(String(scope))) { unknown.add(String(scope)); console.error('[strings] the scope ' + String(scope) + ' was read before its words were loaded: name the scope as written in the call') }
  merged[scope] = under(BY[scope], THEME[scope])
  return merged[scope]
}

/* one group as a plain { key: {fields} } object — the common case */
export function ug(scope: string, group: string) { return scopeOf(scope)[group] || {} }

/* the whole scope, for a component that reads several groups */
export function us(scope: string) { return scopeOf(scope) }
