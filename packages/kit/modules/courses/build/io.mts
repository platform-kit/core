/*
 * A COURSE, as a file — the grammar, shared by the push, the admin's model and the tests (openspec: courses).
 *
 *   content/courses/<slug>.md
 *
 * Its frontmatter: `title`, `image`, `position`, `published`, `access` (`free: true` for anyone signed in, `skus`
 * bought in the store, `tiers` a membership includes), `release` (all · drip · cohort), `drip` (lesson · section:
 * what opens each time), `every` (days between them), `inOrder` (each lesson waits for the required one before it),
 * `certificate`, `cohorts` (each a `key`, a `starts` date and the `space` it meets in) and `lessons`, in order.
 *
 * A lesson is a `key`, a `title`, its `section`, whether it is `required` (it is, unless it says not) and its `kind`:
 *   text      its own words: the section of the body headed `## <key>`, with `media` (video or audio) and `downloads`
 *   chapter   a book's chapter: `ref: <book>#<n>`, the nth chapter counted from 1
 *   article   an article: `ref: <slug>`
 *   form      a form or quiz: `ref: <slug>`; finished when the reader has answered it (and passed, where it is scored)
 *   session   a booking type: `ref: <slug>`; finished when the reader has booked one
 * A text lesson may carry a workbook form (`form: <slug>`, a form that sets `#! workbook = true`), shown under its words,
 * with `answers: required` (the lesson isn't finished until the form is) or `answers: optional` (the default).
 * `workbook` is never a lesson's key: it is the address of the course's workbook.
 * and any kind the site registers (platformkit.config.js `courses.kinds`): its `ref` is what the site's check says it
 * is, its own component plays it, and it is finished as a text lesson is, by the reader. A kind nobody registers is
 * refused by name; with the registration gone, a course naming it is refused, never half-played.
 *
 * The body before the first `## ` heading is what the course is about. A file says what exists and the push makes the
 * database agree; nothing reads a row back into a file. A course whose file has gone is unpublished, never deleted:
 * people's enrolments, progress and certificates hang off it.
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import matter from 'gray-matter'
import { asStore } from '../../../build/store/index.mjs'

export const COURSES_DIR = 'content/courses'
export const KINDS = ['text', 'chapter', 'article', 'form', 'session']
export const RELEASES = ['all', 'drip', 'cohort']
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const list = (v: string|null) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => String(x).trim()).filter(Boolean)
const dateOf = (v: any) => { const d = v instanceof Date ? v : new Date(String(v || '')); return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10) }

/*
 * THE KINDS A SITE REGISTERS, ready for the parser: each name with its check, imported from the site's module (whose
 * default export is handed a lesson's ref and answers what is wrong with it). `courses.kinds` is read by site.mjs,
 * which refuses a malformed one; a root with no config registers nothing.
 */
export async function siteKinds(root = process.cwd()) {
  const { loadSite, courseKindsOf } = await import('../../../build/site.mjs')
  let c
  try { c = await loadSite(root) } catch (e: any) { if (e && e.code === 'ERR_MODULE_NOT_FOUND' && /platformkit\.config\.js/.test(String(e.message))) return {}; throw e }
  const out: any = {}
  for (const [name, k] of Object.entries(courseKindsOf(c))) {
    const mod = (k as any).check ? await import(pathToFileURL(path.resolve(root, (k as any).check)).href) : null
    const check = mod && (mod.default || mod.check)
    if ((k as any).check && typeof check !== 'function') throw new Error(`courses.kinds.${name}: ${(k as any).check} exports no check (its default export)`)
    out[name] = { check: check || null }
  }
  return out
}

/* what a site kind's check said, as a list of problems with the lesson named */
function checked(key: string, kind: string, ref: string, check: any) {
  let said
  try { said = check(ref) } catch (e: any) { said = e && e.message ? e.message : String(e) }
  return (Array.isArray(said) ? said : said ? [said] : []).map((x) => `lesson ${key}: ${String(x)}`)
}

/* the body, split: what the course is about, and each text lesson's words by its key */
export function bodyParts(body: string) {
  const parts: any = String(body || '').split(/^## +/m)
  const about = parts.shift().trim()
  const texts: any = {}
  for (const p of parts) { const nl = p.indexOf('\n'); const key = (nl < 0 ? p : p.slice(0, nl)).trim(); texts[key] = nl < 0 ? '' : p.slice(nl + 1).trim() }
  return { about, texts }
}

/* where a lesson that points at something sends the reader; the articles' base is the site's (articles.path), passed in because
   site.mjs reads this module (the bundle's own links come from ui/course-ui.ts pointerHref) */
export function lessonHref(l: any, articlesBase = '/content/articles') {
  const ref = String(l.ref || '')
  if (l.kind === 'chapter') { const [book, n] = ref.split('#'); return `/content/books/${book}${n ? `?chapter=${n}` : ''}` }
  if (l.kind === 'article') return `${articlesBase}/${ref}`
  if (l.kind === 'form') return `/form/${ref}`
  if (l.kind === 'session') return `/book/${ref}`
  return null
}

/* a course's file, parsed, with every problem in it named — a course with problems is not pushed */
export function parseCourse(slug: string, raw: string, { kinds = {}, forms = null }: { kinds?: any; forms?: Record<string, { workbook: boolean }> | null } = {}) {
  const f = matter(String(raw || ''))
  const d = f.data || {}
  const problems = []
  if (!SLUG.test(slug)) problems.push(`"${slug}" is not a course address: lowercase words joined by hyphens`)
  const title = String(d.title || '').trim()
  if (!title) problems.push('it has no title')
  const release = d.release == null ? 'all' : String(d.release)
  if (!RELEASES.includes(release)) problems.push(`release is ${release}; it is one of ${RELEASES.join(', ')}`)
  const drip = d.drip === 'section' ? 'section' : 'lesson'
  const every = d.every == null ? 7 : Number(d.every)
  if (!Number.isInteger(every) || every < 0) problems.push('every is a whole number of days')
  const a = d.access && typeof d.access === 'object' ? d.access : {}
  const access = { free: a.free === true, skus: list(a.skus), tiers: list(a.tiers) }
  if (!access.free && !access.skus.length && !access.tiers.length) problems.push('access says nobody: set free, skus or tiers')
  const cohorts = (Array.isArray(d.cohorts) ? d.cohorts : []).map((c, i) => {
    const key = String((c && c.key) || '').trim(), starts_on = dateOf(c && c.starts)
    if (!SLUG.test(key)) problems.push(`cohort ${i + 1} has no key`)
    if (!starts_on) problems.push(`cohort ${key || i + 1} has no starts date`)
    return { key, starts_on, space: c && c.space ? String(c.space) : null }
  })
  if (release === 'cohort' && !cohorts.length) problems.push('release is cohort and there are no cohorts')
  const { about, texts } = bodyParts(f.content)
  const seen = new Set<string>()
  const lessons = (Array.isArray(d.lessons) ? d.lessons : []).map((l, i) => {
    const key = String((l && l.key) || '').trim()
    const kind = l && l.kind ? String(l.kind) : 'text'
    if (!SLUG.test(key)) problems.push(`lesson ${i + 1} has no key`)
    else if (seen.has(key)) problems.push(`lesson ${key} is there twice`)
    seen.add(key)
    const own = Object.hasOwn(kinds, kind) ? (kinds as any)[kind] : null
    if (!KINDS.includes(kind) && !own) problems.push(`lesson ${key}: kind is ${kind}, which the site does not register; it is one of ${[...KINDS, ...Object.keys(kinds)].join(', ')}`)
    const ref = l && l.ref != null ? String(l.ref).trim() : null
    if (own && own.check && ref) problems.push(...checked(key, kind, ref, own.check))
    if (kind !== 'text' && !ref) problems.push(`lesson ${key} is a ${kind} and names none (ref)`)
    if (kind === 'chapter' && ref && !/^[a-z0-9-]+#\d+$/.test(ref)) problems.push(`lesson ${key}: a chapter is <book>#<n>, not ${ref}`)
    if (key === 'workbook') problems.push('lesson workbook: that key is the address of the course\'s workbook; call the lesson something else')
    /* THE LESSON'S WORKBOOK FORM, where it has one, and whether answering it is needed to finish the lesson */
    const form = l && l.form != null && String(l.form).trim() ? String(l.form).trim() : null
    const answers = l && l.answers != null ? String(l.answers) : 'optional'
    if (form && kind !== 'text') problems.push(`lesson ${key}: only a text lesson carries a form; a ${kind} lesson can't`)
    if (!['required', 'optional'].includes(answers)) problems.push(`lesson ${key}: answers is required or optional, not ${answers}`)
    if (l && l.answers != null && !form) problems.push(`lesson ${key}: answers says how its form is answered, and it names no form`)
    if (form && forms) {
      if (!forms[form]) problems.push(`lesson ${key}: there is no form called ${form}`)
      else if (!forms[form].workbook) problems.push(`lesson ${key}: form ${form} is not a workbook form; add #! workbook = true to it`)
    }
    return {
      key, position: i + 1, section: l && l.section ? String(l.section) : null,
      title: String((l && l.title) || key).trim(), kind, ref,
      body: kind === 'text' ? (texts[key] ?? '') : null,
      /* what plays beside it (video or audio, the shape a page's featured media has) and what it offers to download */
      media: [...(Array.isArray(l && l.media) ? l.media : l && l.media ? [l.media] : []), ...(Array.isArray(l && l.downloads) ? l.downloads : []).map((x: any) => ({ type: 'file', src: String(x.src || ''), title: String(x.title || '') }))].filter((m) => m && m.src),
      required: !(l && l.required === false),
      form, answers_required: !!form && answers === 'required',
    }
  })
  if (!lessons.length) problems.push('it has no lessons')
  /* what each quiz earns, where the file names it (`achievement: { title, sub, icon, colour }`) or says `achievement: false`;
     kept apart from the lesson, whose fields are the lesson table's */
  const awards: Record<string, boolean | ({ title: string | null; sub: string | null; icon: string | null; colour: string | null; })> = {}
  ;(Array.isArray(d.lessons) ? d.lessons : []).forEach((l) => {
    if (!l || l.achievement === undefined || !l.key) return
    if (l.achievement === false) awards[String(l.key)] = false
    else if (l.achievement && typeof l.achievement === 'object') awards[String(l.key)] = { title: l.achievement.title ? String(l.achievement.title) : null, sub: l.achievement.sub ? String(l.achievement.sub) : null, icon: l.achievement.icon ? String(l.achievement.icon) : null, colour: l.achievement.colour ? String(l.achievement.colour) : null }
    else problems.push(`lesson ${l.key}: achievement is an object (title, sub, icon, colour) or false`)
  })
  return {
    slug, title, about: about || null, image: d.image ? String(d.image) : null,
    position: Number.isFinite(Number(d.position)) ? Number(d.position) : 99,
    published: d.published !== false,
    access, release, drip, every_days: Number.isInteger(every) && every >= 0 ? every : 7,
    in_order: d.inOrder === true, certificate: d.certificate === true,
    cohorts, lessons, awards, problems,
  }
}

/*
 * THE ACHIEVEMENT EACH QUIZ EARNS (openspec: courses). One for every scored form lesson of a published course, declared
 * here for the achievements push, which is the only writer of achievement rules; the course schema records the
 * `quiz_passed` event the first time somebody passes the lesson, and the achievements trigger awards it. Titled after
 * the lesson's section unless the file names it; `scored(ref)` says whether the form keeps a score.
 */
export const QUIZ_EVENT = 'quiz_passed'
export const quizAwardSlug = (course: any, lesson: string|number) => `quiz-${course}-${lesson}`
export function quizAchievements(courses: any, { scored = (_ref: string | number) => true }: { scored?: (ref: string | number) => unknown } = {}) {
  const out: any = []
  for (const c of courses) {
    if (c.problems.length || !c.published) continue
    c.lessons.filter((l: { kind: string; ref: any }) => l.kind === 'form' && l.ref && scored(l.ref)).forEach((l: { key: string|number; section: any; title: any }, i: number) => {
      const own = (c.awards || {})[l.key]
      if (own === false) return
      const named = own || {}
      out.push({
        slug: quizAwardSlug(c.slug, l.key),
        title: named.title || l.section || l.title,
        sub: named.sub || `Passed the quiz in ${c.title}.`,
        icon: named.icon || 'star', colour: named.colour || null, cover: null, access: [],
        event: QUIZ_EVENT, match: { course: c.slug, lesson: l.key }, count: 1, distinct_key: null, shown: true,
        position: 50 + i,
      })
    })
  }
  return out
}

export async function readCourses(store: string|undefined, { kinds }: any = {}) {
  const st = asStore(store)
  const own = kinds || await siteKinds(typeof store === 'string' ? store : process.cwd())
  /* the site's forms, and which of them are workbooks, so a lesson naming one is checked against what there is */
  const forms: Record<string, { workbook: boolean }> = {}
  for (const n of (await st.list('content/forms', { ext: 'md' }).catch(() => [])).filter((x: string) => !x.includes('/'))) {
    const name = n.replace(/\.md$/, '')
    const raw = await st.read(`content/forms/${name}.md`).catch(() => '')
    forms[name] = { workbook: /^\s*#!\s*workbook\s*=\s*(true|yes|1|on)\s*$/im.test(String(raw)) }
  }
  const names = (await st.list(COURSES_DIR, { ext: 'md' })).filter((n: string|string[]) => !n.includes('/'))
  const out = []
  for (const n of names.sort()) { const slug = n.replace(/\.md$/, ''); out.push(parseCourse(slug, await st.read(`${COURSES_DIR}/${slug}.md`), { kinds: own, forms })) }
  return out
}

/*
 * THE DECLARATION, MADE REAL. Each course upserted by its slug, its lessons and cohorts made to match exactly, and a
 * course whose file has gone unpublished. A course with problems is left as it was, and named.
 */
export async function projectCourses({ courses, db }: any) {
  const out = { courses: 0, lessons: 0, unpublished: 0, refused: [] as string[] }
  const ok = courses.filter((c: { problems: any[]; slug: any }) => { if (c.problems.length) out.refused.push(`${c.slug}: ${c.problems.join('; ')}`); return !c.problems.length })
  const must = (r: any, what: string) => { if (r.error) throw new Error(`courses: ${what} — ${r.error.message}`); return r }
  for (const c of ok) {
    must(await db.from('courses').upsert({
      slug: c.slug, title: c.title, about: c.about, image: c.image, position: c.position, published: c.published,
      access: c.access, release: c.release, drip: c.drip, every_days: c.every_days, in_order: c.in_order, certificate: c.certificate,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'slug' }), `${c.slug} not written`)
    const keys = c.lessons.map((l: any) => l.key)
    must(await db.from('course_lessons').delete().eq('course', c.slug).not('key', 'in', `(${keys.map((k: any) => `"${k}"`).join(',')})`), `${c.slug}'s old lessons not removed`)
    must(await db.from('course_lessons').upsert(c.lessons.map((l: any) => ({ course: c.slug, ...l })), { onConflict: 'course,key' }), `${c.slug}'s lessons not written`)
    must(await db.from('course_cohorts').delete().eq('course', c.slug), `${c.slug}'s cohorts not cleared`)
    if (c.cohorts.length) must(await db.from('course_cohorts').insert(c.cohorts.map((h: any) => ({ course: c.slug, ...h }))), `${c.slug}'s cohorts not written`)
    out.courses++; out.lessons += c.lessons.length
  }
  const declared = new Set(courses.map((c: any) => c.slug))
  const { data: rows } = must(await db.from('courses').select('slug, published'), 'the courses not read')
  for (const r of rows || []) if (!declared.has(r.slug) && r.published) { must(await db.from('courses').update({ published: false }).eq('slug', r.slug), `${r.slug} not unpublished`); out.unpublished++ }
  return out
}
