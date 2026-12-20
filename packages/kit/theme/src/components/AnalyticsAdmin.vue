<script setup lang="ts">
import type { AdminReturns } from 'platformkit/lib/admin/shapes.js'
/*
 * The Analytics & KPI dashboard — the one admin surface that ships to
 * production (a lazy chunk; echarts loads only here). Two views over the same
 * window, as tabs — Overview (visitors, views, sessions, bounce, length; the goals with their rates; the traffic),
 * Acquisition (the channels and the referrers under them, campaigns, where they land and leave), Audience (new and
 * returning, devices, browsers, systems, time zones, languages, who, the hours), Content (and the diagnostic),
 * Commerce (the store, the membership as a business, the ads), Experiments, Explore — one at a time, remembered per
 * browser; an audience filter — everyone, guests, signed in, members — on every number; right now in the head;
 * every number with the previous window beside it for the delta, and the explore tab putting any metrics
 * on one chart over time. Reads admin_kpis() and admin_series(), both of which
 * refuse anyone who isn't an admin. Copy lives in content/app/ui/analytics.md.
 */
import { moduleOn } from 'platformkit/lib/modules.js'
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import VChart from 'vue-echarts'
import { base, tokens, PALETTE, chartKind, timeSeries, timeAxis } from '../lib/charts-theme.js'
import ChartKind from './ChartKind.vue'
import FilterChips from './FilterChips.vue'
import { useFilters } from '../lib/analytics-filters.js'
import { events as SITE_EVENTS, sources as SITE_SOURCES } from '#site/analytics'
import './analytics.css'
import 'rrweb-player/dist/style.css'
import { us } from 'platformkit/lib/content.js'
import { supabase, configured } from 'platformkit/lib/supabase.js'
import { isSignedIn } from 'platformkit/lib/auth.js'
import { statusOf, endsAt } from 'platformkit/lib/experiments.js'
import { TYPEN } from '#site/instrument'   /* the site's vocabulary for a reading, or the kit's empty default */
import { modules } from '#site'
import AdminHead from './admin/AdminHead.vue'
import UsageAdmin from './UsageAdmin.vue'
import { entries as contentEntries } from 'platformkit/lib/content-query.js'
import { keyOfChain, keysOfElement, placeOfChain, elementAt } from 'platformkit/lib/heatmap-keys.js'
/* the content through its queries (lib/content-query.ts) */
const EXPERIMENTS = (): any[] => contentEntries('experiments')
const PRODUCTS = (): any[] => contentEntries('products')
/* what the site has on decides what the dashboard reports: no store, no store card; no instrument, no diagnostic */
const STORE_ON = moduleOn('store'), MEMBERS_ON = moduleOn('memberships'), INSTRUMENT_ON = moduleOn('instrument'), FORMS_ON = moduleOn('forms'), SESSIONS_ON = moduleOn('sessions')

const T = us('analytics')
const H = T.page.head
const K = T.cards.kpi
const S = T.sections.heads
const EX = T.experiments.ui
const XP = T.explore.ui
const TN = T.tests.names
/* metric ids carry underscores; the strings file keys them with hyphens */
const MN = new Proxy(T.metrics.names, { get: (o, k) => { const key = String(k); const reg = (SITE_EVENTS || []).find((e: any) => (e as any).key === key); return reg ? (reg as any).label : o[key.replace(/_/g, '-')] } })
const METRICS = [...(SITE_EVENTS || []).map((e: any) => (e as any).key), 'visitors', 'pageviews', 'sessions', 'users', 'content_views', 'cta_impressions', 'cta_clicks', 'add_to_cart', 'checkouts', 'exposures', 'signups', 'purchases', 'revenue', 'rounds', 'answers', 'new_members']

/* ---- state ---- */
const days = ref(30)
/* the audience filter: everyone, guests, signed in, members — on every number of the page */
const AUD = ['all', 'guest', 'user', 'member']
const audience = ref('all')
/* the chips and the source (analytics-filters.js — in the address, shared by the three pages); the site's own events */
const FW = T.page.filters || {}
const { filters, toggle: toggleFilter, set: setFilter, has, forRead } = useFilters(FW)
const GOALS = (SITE_EVENTS || []).filter((e: any) => (e as any).goal)
const EVENT_LABEL = Object.fromEntries((SITE_EVENTS || []).map((e: any) => [(e as any).key, (e as any).label]))
const eventLabel = (k: string|number) => EVENT_LABEL[k] || k
const EV = T.events ? T.events.ui : {}
const events = ref<any>(null)
const bugReports = ref<any[]>([])
const bugBusy = ref('')
const bugFault = ref('')
/* heatmaps: the click groups (page × version × variant) admin_heatmaps returns, and the one drawn */
const heatmaps = ref<any[]>([])
const heatmapFault = ref('')
const hmPath = ref('')
const hmVersion = ref('')
const hmVariant = ref('')
const hmDoc = ref('')
const hmNoCopy = ref(false)
const hmTop = ref<Array<{ label: string; n: number }>>([])
const hmUnmatched = ref(0)
const hmFrame = ref<HTMLIFrameElement | null>(null)
const hmDevice = ref('desktop')
const hmMode = ref<'clicks' | 'scroll'>('clicks')
const hmCopyVariants = ref<string[]>([])   /* the variants the stored copy holds: the one shown, and each kept beside it */
const hmDraw = ref(0)   /* a new frame each draw: the same markup with another variant must load again */
const openBug = ref('')
const openEvent = ref('')
const retention = ref<any>(null)
/* the tabs: overview · acquisition · audience · content · commerce · experiments · explore, one at a time, remembered per browser */
const TB = T.page.tabs || {}
const BG = T.bugs ? T.bugs.ui : {}
const HM = T.heatmaps ? T.heatmaps.ui : {}
const AQ = T.acquisition ? T.acquisition.ui : {}
const AU = T.audience ? T.audience.ui : {}
const TAB_KEY = 'dl.analytics.tab'
const tab = ref((() => { try { return localStorage.getItem(TAB_KEY) || 'overview' } catch (e) { return 'overview' } })())
watch(tab, (v) => { try { localStorage.setItem(TAB_KEY, v) } catch (e) { /* private mode */ } })
const tabs = computed(() => [
  { key: 'overview', label: TB.overview }, { key: 'acquisition', label: TB.acquisition }, { key: 'audience', label: TB.audience }, { key: 'content', label: INSTRUMENT_ON ? TB.content : TB['content-only'] },
  { key: 'commerce', label: TB.commerce }, { key: 'usage', label: TB.usage }, { key: 'events', label: TB.events }, { key: 'bugs', label: TB.bugs || 'Bugs' }, { key: 'heatmaps', label: TB.heatmaps || 'Heatmaps' }, { key: 'experiments', label: TB.experiments }, { key: 'explore', label: TB.explore },
])
watch(tabs, (list) => { if (!list.some((t) => t.key === tab.value)) tab.value = 'overview' })
const state = ref('idle')      /* idle | loading | ok | denied | error */
const data = ref<any>(null)
const members = ref<any>(null)
const now = ref<any>(null)
const series = ref<any>([])         /* the window, one row per day */
const seriesPrev = ref<any>([])     /* the window before it, same length */
const tzHere = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch (e) { return 'UTC' } })()

async function load() {
  if (!configured || !isSignedIn.value) { state.value = 'idle'; data.value = null; return }
  state.value = 'loading'
  const goals = GOALS.map((g: any) => ({ key: (g as any).key, label: (g as any).label, value: (g as any).value || null }))
  const [k, s, m, r, e] = await Promise.all([
    supabase!.rpc('admin_kpis', { days: days.value, audience: audience.value, tz: tzHere, filters: forRead.value, goals }),
    supabase!.rpc('admin_series', { days: days.value * 2, audience: audience.value, filters: forRead.value, goals: (SITE_EVENTS || []).map((g: any) => ({ key: (g as any).key })) }),
    MEMBERS_ON ? supabase!.rpc('admin_members', { days: days.value }) : Promise.resolve({ data: null, error: null }),
    supabase!.rpc('admin_retention', { weeks: 8, audience: audience.value, filters: forRead.value }),
    supabase!.rpc('admin_events', { days: days.value, audience: audience.value, filters: forRead.value, event: openEvent.value || null }),
  ])
  const err = k.error || s.error || m.error || r.error || e.error
  if (err) { state.value = (err.code === '42501' || /admin only|permission/i.test(err.message || '')) ? 'denied' : 'error'; return }
  data.value = k.data
  members.value = m.data
  retention.value = r.data || []
  events.value = e.data || null
  void loadBugReports()
  void loadHeatmaps()
  const all = (s.data as AdminReturns['admin_series'] | null) || []
  series.value = all.slice(-days.value)
  seriesPrev.value = all.slice(0, all.length - days.value)
  state.value = 'ok'
  loadNow()
}

async function loadBugReports() {
  if (!supabase) return
  bugFault.value = ''
  try {
    const r = await (supabase as any).rpc('admin_bug_reports', { p_days: days.value, p_limit: 100 })
    if (!r?.error && Array.isArray(r?.data)) { bugReports.value = r.data; return }
    bugReports.value = []
    bugFault.value = r?.error?.message || (BG.fault || 'Could not load bug reports.')
  } catch (e: any) { bugReports.value = []; bugFault.value = e?.message || (BG.fault || 'Could not load bug reports.') }
}
async function loadHeatmaps() {
  if (!supabase) return
  heatmapFault.value = ''
  try {
    const { data, error } = await (supabase as any).rpc('admin_heatmaps', { p_days: days.value, p_path_prefix: '%' })
    if (error) throw error
    /* every click counts: one that carries no page version (made where no copy of the page was kept) is listed and
       totalled under its own entry, which says it has no copy to draw on */
    heatmaps.value = Array.isArray(data) ? data : []
    /* the home page first, when it has anything to show; else the busiest page */
    if (!hmPaths.value.includes(hmPath.value)) hmPath.value = hmPaths.value.includes('/') ? '/' : hmPaths.value[0] || ''
    else void drawHeatmap()
  } catch (e: any) { heatmaps.value = []; heatmapFault.value = e?.message || (HM.fault || 'Could not load heatmaps.') }
}
watch(tab, (t) => { if (t === 'bugs') void loadBugReports(); if (t === 'heatmaps') void loadHeatmaps() })
/* right now: asked on load and every minute while the tab is visible */
async function loadNow() { if (!configured || !isSignedIn.value) return; const { data: n } = await supabase!.rpc('admin_now'); if (n) now.value = n }
let nowTimer: any = null
const replayPlayers = new Map<string, any>()
onMounted(() => { nowTimer = setInterval(() => { if (document.visibilityState !== 'hidden' && state.value === 'ok') loadNow() }, 60000) })
onBeforeUnmount(() => {
  clearInterval(nowTimer)
  for (const p of replayPlayers.values()) { try { p?.$destroy?.() } catch { /* noop */ } }
  replayPlayers.clear()
})
onMounted(load)
watch([isSignedIn, days, audience, () => JSON.stringify(forRead.value)], load)
/* one event opened on the Events tab: its series, channels and values */
async function openTheEvent(type: string) { openEvent.value = openEvent.value === type ? '' : type; if (!openEvent.value) return; const { data: e } = await supabase!.rpc('admin_events', { days: days.value, audience: audience.value, filters: forRead.value, event: openEvent.value }); if (e) events.value = e }
async function setBugStatus(id: string|number, status: 'open'|'muted'|'resolved') {
  if (!supabase) return
  bugBusy.value = String(id)
  try {
    const { data, error } = await (supabase as any).rpc('admin_bug_report_set_status', { p_id: Number(id), p_status: status })
    if (error || !data?.ok) return
    const row = bugReports.value.find((r: any) => String(r.id) === String(id))
    if (row) row.status = status
  } finally { bugBusy.value = '' }
}

/* ---- helpers ---- */
const num = (n: any) => new Intl.NumberFormat().format(Math.round(n || 0))
const money = (n: any, cur: any) => new Intl.NumberFormat(undefined, { style: 'currency', currency: (cur || 'usd').toUpperCase(), maximumFractionDigits: 0 }).format((n || 0) / 100)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const pct1 = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const per100 = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const secs = (s: number) => (s >= 60 ? Math.floor(s / 60) + 'm ' + Math.round(s % 60) + 's' : Math.round(s || 0) + 's')
/* a top product arrives as its sku — the offer's own slug; the product file names it */
const offerName = (sku: any) => { const o = PRODUCTS().find((x: any) => x.sku === sku); return o ? o.title : sku }
/* a day arrives as a date, or a timestamp at midnight: the first ten characters are the date either way */
const dayKey = (d: any) => String(d || '').slice(0, 10)
const day = (d: any) => { const t = new Date(dayKey(d) + 'T00:00:00'); return isNaN(t.getTime()) ? '' : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
const rangeLabel = computed(() => H.range.replace('{days}', days.value))
const audienceLine = computed(() => (audience.value === 'all' ? '' : String(H['audience-line'] || '').replace('{audience}', H['audience-' + audience.value] || audience.value)))
const totals = computed(() => (data.value && data.value.totals) || {})
const prev = computed(() => (data.value && data.value.prev) || {})
const goals = computed(() => (data.value && data.value.goals) || {})
const rev = computed(() => (data.value && data.value.revenue) || { purchases: 0, total: 0, currency: 'usd', aov: 0 })
const mem = computed(() => (data.value && data.value.membership) || { active: 0, mrr: 0, new: 0, churned: 0, ending: 0 })
const diag = computed(() => (data.value && data.value.diagnostic) || { rounds: 0, answers: 0, readers: 0 })
const aud = computed(() => (data.value && data.value.audience) || {})
const cur = computed(() => rev.value.currency)
const delta: any = (now: number, before: number) => {
  if (!before) return null   /* nothing to compare with yet */
  const d = Math.round(((now - before) / before) * 100)
  return { dir: d > 0 ? 'up' : d < 0 ? 'down' : 'flat', text: (d > 0 ? '+' : '') + d + '%' }
}
/* a delta where lower is better (bounce): the colour follows the meaning */
const deltaDown = (now: number, before: number) => { const d = delta(now, before); return d ? { ...d, dir: d.dir === 'up' ? 'down' : d.dir === 'down' ? 'up' : 'flat' } : null }
const hasAny = computed(() => ((totals.value as any).pageviews || 0) + ((totals.value as any).content_views || 0) + (diag.value.answers || 0) + (rev.value.purchases || 0) > 0)
const channelName = (c: string) => AQ['channel-' + c] || c
const wordOf = (prefix: string, k: string) => AU[prefix + '-' + k] || k

/* the headline: visitors, views, sessions, views per visit, bounce, session length — each against the window before */
const bounceNow = computed(() => pct((totals.value as any).bounce_sessions, (totals.value as any).sessions))
const bouncePrev = computed(() => pct((prev.value as any).bounce_sessions, (prev.value as any).sessions))
const tiles = computed(() => [
  { label: K.visitors, value: num((totals.value as any).visitors), d: delta((totals.value as any).visitors, (prev.value as any).visitors), spark: 'visitors' },
  { label: K.pageviews, value: num((totals.value as any).pageviews), d: delta((totals.value as any).pageviews, (prev.value as any).pageviews), spark: 'pageviews' },
  { label: K.sessions, value: num((totals.value as any).sessions), d: delta((totals.value as any).sessions, (prev.value as any).sessions), spark: 'sessions' },
  { label: K['views-per-visit'], value: String((totals.value as any).views_per_visit || 0), d: delta((totals.value as any).views_per_visit, (prev.value as any).views_per_visit) },
  { label: K.bounce, value: bounceNow.value + '%', d: deltaDown(bounceNow.value, bouncePrev.value) },
  { label: K['session-length'], value: secs((totals.value as any).avg_session_seconds), d: delta((totals.value as any).avg_session_seconds, (prev.value as any).avg_session_seconds) },
])
/* the goals: a count, its rate per hundred visitors, against the window before; only the goals the site can have */
const goalRows = computed(() => {
  const g: any = goals.value, v = (totals.value as any).visitors || 0, pv = (prev.value as any).visitors || 0
  const row = (key: string, label: any, spark: string) => { const x: any = g[key] || { n: 0, prev: 0, credited: 0 }; return { key, label, n: x.n, prev: x.prev, credited: x.credited, rate: per100(x.n, v), prevRate: per100(x.prev, pv), d: delta(x.n, x.prev), spark } }
  const custom = (g.custom || []).map((c: any) => { const reg = GOALS.find((x: any) => (x as any).key === c.key); return { key: c.key, label: reg ? (reg as any).label : c.key, n: c.n, prev: c.prev, credited: c.n, rate: per100(c.n, v), prevRate: per100(c.prev, pv), d: delta(c.n, c.prev), spark: c.key, value: reg && (reg as any).value ? c.value : null } })
  return [row('signups', K['goal-signups'], 'signups'), ...(STORE_ON ? [row('purchases', K['goal-purchases'], 'purchases')] : []), ...(MEMBERS_ON ? [row('subscriptions', K['goal-subscriptions'], 'new_members')] : []),
    /* the conversions the modules record: form leads and bookings while their modules are on, applications once an offer has had one */
    ...(FORMS_ON ? [row('leads', K['goal-leads'], 'leads')] : []), ...(g.applications && (g.applications.n || g.applications.prev) ? [row('applications', K['goal-applications'], 'applications')] : []), ...(SESSIONS_ON ? [row('bookings', K['goal-bookings'], 'bookings')] : []), ...custom]
})
/* a spark only when the days have a shape; a flat line at zero says nothing */
const sparkOn = (key: string|number) => series.value.some((r: any) => (r[key] || 0) > 0)
const sparkPath = (key: string|number) => {
  const rows = series.value
  if (rows.length < 2) return ''
  const max = Math.max(1, ...rows.map((r: any) => r[key] || 0))
  return rows.map((r: any, i: number) => `${(i / (rows.length - 1)) * 100},${30 - ((r[key] || 0) / max) * 26 - 2}`).join(' ')
}

/* bars for the lists */
const bars = (list: any, key: string) => {
  const rows = list || []
  const max = Math.max(1, ...rows.map((x: any) => x[key] || 0))
  return rows.map((x: any) => ({ ...x, w: ((x[key] || 0) / max) * 100 }))
}
const typeName = (n: string|number) => (TYPEN as any)[n] || String(n)
const sum = (rows: any, k: string|number) => rows.reduce((n: any, r: any) => n + (r[k] || 0), 0)

/* ---- acquisition ---- */
const channels = computed(() => bars((data.value && data.value.channels) || [], 'visitors').map((c: any) => ({ ...c, bounce: pct(c.bounces, c.sessions), rate: per100(c.signups, c.visitors), d: delta(c.visitors, c.prev_visitors) })))
const openChannel = ref('')
const refsOf = (channel: any) => bars(((data.value && data.value.referrers) || []).filter((r: any) => (r as any).channel === channel), 'sessions')
const campaigns = computed(() => bars((data.value && data.value.campaigns) || [], 'visitors'))
const entryRows = computed(() => bars(pub(data.value && data.value.entry_pages), 'sessions').map((r: any) => ({ ...r, bounce: pct(r.bounces, r.sessions) })))
const exitRows = computed(() => bars(pub(data.value && data.value.exit_pages), 'sessions'))

/* ---- audience ---- */
const facet = (key: string|number, prefix?: any) => bars((((aud as any).value[key]) || []).map((r: any) => ({ ...r, label: prefix ? wordOf(prefix, r.key) : r.key })), 'n')
const who = computed(() => { const w = (aud.value as any).who || {}; return bars([{ key: 'guest', label: AU['who-guest'], n: w.guest || 0 }, { key: 'user', label: AU['who-user'], n: w.user || 0 }, { key: 'member', label: AU['who-member'], n: w.member || 0 }], 'n') })
const newShare = computed(() => pct((aud.value as any).new, ((aud.value as any).new || 0) + ((aud.value as any).returning || 0)))
const countryName = (() => { try { const dn = new Intl.DisplayNames(undefined, { type: 'region' }); return (c: string) => (c === 'unknown' ? AU['os-unknown'] || 'Unknown' : (() => { try { return dn.of(c) } catch (e) { return c } })()) } catch (e) { return (c: any) => c } })()
const countries = computed(() => bars((((aud.value as any).countries) || []).map((r: any) => ({ ...r, label: countryName(r.key) })), 'n'))
/* the retention grid: a row per week, the cohort's size, then the share back in each later week */
const cohorts = computed(() => (retention.value || []).map((r: any) => ({ ...r, label: new Date((r as any).week + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) })))
const cohortWeeks = computed(() => Math.max(0, ...cohorts.value.map((r: any) => (r.back || []).length)))
/* the events tab: every name sent, the registered ones by their label and first */
const eventRows = computed(() => { const list = ((events.value && events.value.events) || []).map((e: any) => ({ ...e, label: eventLabel((e as any).type), registered: !!EVENT_LABEL[(e as any).type], goal: GOALS.some((g: any) => (g as any).key === (e as any).type), perSession: events.value.sessions ? Math.round(((e as any).n / events.value.sessions) * 100) / 100 : 0, d: delta((e as any).n, (e as any).prev) })); const max = Math.max(1, ...list.map((e: any) => e.n)); return list.sort((a: { registered: number; n: number }, b: { registered: number; n: number }) => (b.registered - a.registered) || (b.n - a.n)).map((e: { n: number }) => ({ ...e, w: (e.n / max) * 100 })) })
const one = computed(() => (events.value && events.value.one) || null)
const oneOption = computed(() => { void chartKey.value; void chartKind.value; const b = base(), t = tokens(), rows = (one.value && (one.value as any).series) || []; return { ...b, xAxis: timeAxis({ ...b.xAxis, data: rows.map((r: any) => day((r as any).day)) }), yAxis: { ...b.yAxis, minInterval: 1 }, series: [timeSeries({ name: EV.count, color: t.accent, area: true, data: rows.map((r: any) => (r as any).n) }), timeSeries({ name: EV.people, color: PALETTE[1], data: rows.map((r: any) => (r as any).people) })] } })
/* the hours: a 7 × 24 grid, the rows the days of the week from Monday, each cell its share of the busiest hour */
const DOW = (() => { const b = new Date(2024, 0, 1); return [1, 2, 3, 4, 5, 6, 0].map((d) => { const t = new Date(b); t.setDate(b.getDate() + ((d - 1 + 7) % 7)); return { d, label: t.toLocaleDateString(undefined, { weekday: 'short' }) } }) })()
const hours = computed(() => {
  const cells: any = {}; let max = 0
  for (const [dow, hr, n] of (aud.value as any).hours || []) { cells[dow + ':' + hr] = n; max = Math.max(max, n) }
  return { max, rows: DOW.map((w) => ({ ...w, cells: Array.from({ length: 24 }, (_, h) => ({ h, n: cells[w.d + ':' + h] || 0, a: max ? (cells[w.d + ':' + h] || 0) / max : 0 })) })) }
})
const hourLabel = (h: number) => (h % 6 === 0 ? String(h).padStart(2, '0') : '')

/* ---- the membership as a business ---- */
const mm = computed<any>(() => members.value || null)
const membersSeries = computed(() => { const rows = (mm.value && (mm.value as any).series) || []; let acc = (mm.value && (mm.value as any).members) || 0; const back = rows.slice().reverse().map((r: any) => { const at = acc; acc -= ((r as any).joined || 0) - ((r as any).lapsed || 0); return { day: (r as any).day, members: at, joined: (r as any).joined, lapsed: (r as any).lapsed } }); return back.reverse() })
const membersOption = computed(() => {
  void chartKey.value; void chartKind.value
  const b = base(), t = tokens(), rows = membersSeries.value
  return { ...b, xAxis: timeAxis({ ...b.xAxis, data: rows.map((r: any) => day(r.day)) }), yAxis: { ...b.yAxis, minInterval: 1 }, series: [
    timeSeries({ name: K.members, color: t.accent, area: true, data: rows.map((r: any) => r.members) }),
    timeSeries({ name: K.joined, color: PALETTE[3], data: rows.map((r: any) => r.joined) }),
    timeSeries({ name: K.lapsed, color: PALETTE[4], data: rows.map((r: any) => r.lapsed) }),
  ] }
})

/* ---- charts ---- */
const chartKey = ref(0)
onMounted(() => { const mo = new MutationObserver(() => chartKey.value++); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }) })
const trafficOption = computed(() => {
  void chartKey.value; void chartKind.value   /* re-read the theme's tokens when it flips, redraw when the kind does */
  const b = base(), t = tokens()
  const x = series.value.map((r: any) => day((r as any).day))
  const line = (name: any, key: string, color: string, area?: boolean|undefined) => timeSeries({ name, color, area, data: series.value.map((r: any) => r[key] || 0) })
  return { ...b, xAxis: timeAxis({ ...b.xAxis, data: x }), series: [line(MN.visitors, 'visitors', t.accent, true), line(MN.pageviews, 'pageviews', PALETTE[1]), line(MN.sessions, 'sessions', PALETTE[2])] }
})
const typesOption = computed(() => {
  void chartKey.value
  const b = base(), t = tokens()
  const rows = ((data.value && data.value.types) || []).slice().reverse()
  return { ...b, grid: { left: 8, right: 30, top: 8, bottom: 8, containLabel: true }, tooltip: { ...b.tooltip, trigger: 'item' }, legend: { show: false },
    xAxis: { ...b.yAxis, type: 'value', minInterval: 1 }, yAxis: { ...b.xAxis, type: 'category', data: rows.map((r: any) => typeName((r as any).type)), boundaryGap: true },
    series: [{ type: 'bar', data: rows.map((r: any) => (r as any).readers), barMaxWidth: 16, itemStyle: { color: t.accent, borderRadius: [0, 6, 6, 0] }, label: { show: true, position: 'right', color: t.ink2, fontFamily: t.mono, fontSize: 11 } }] }
})

/* experiments: rate, leader, lift — and status, dates and the declared winner
   from the experiment's own record (content/experiments) when it still exists */
const experiments = computed(() => ((data.value && data.value.experiments) || []).map((e: { started_at: string }) => {
  const rec = EXPERIMENTS().find((x: any) => x.id === (e as any).experiment) || null
  const vs = ((e as any).variants || []).map((v: { exposures: number; conversions: number }) => ({ ...v, rate: v.exposures ? v.conversions / v.exposures : 0 }))
  const leader = vs.slice().sort((a: { rate: number }, b: { rate: number }) => b.rate - a.rate)[0] || null
  const others = vs.filter((v: any) => v !== leader)
  const baseRate = others.length ? Math.max(...others.map((v: any) => v.rate)) : 0
  const lift = leader && baseRate ? Math.round(((leader.rate - baseRate) / baseRate) * 100) : null
  const started = (e as any).started_at ? new Date((e as any).started_at) : null
  const endsMs = rec ? endsAt(rec, e) : (started ? started.getTime() + 14 * 86400000 : null)
  const ends = endsMs ? new Date(endsMs) : null
  const status = rec ? statusOf(rec, e) : (ends && Date.now() > ends.getTime() ? 'ended' : 'running')
  const winner = rec && rec.winner ? rec.winner : (status === 'ended' && leader ? leader.variant : '')
  return { ...e, title: rec ? rec.title : (e as any).experiment, kind: rec ? rec.kind : 'page', variants: vs, leader, lift, started, ends,
    status, ended: status === 'ended', winner, maxRate: Math.max(0.0001, ...vs.map((v: any) => v.rate)) }
}))
const fmtDate = (d: any) => {
  if (!d) return '—'
  const x = d instanceof Date ? d : new Date(String(d))
  return isNaN(x.getTime()) ? '—' : x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
const bugSummary = (m: any) => {
  const s = String(m || 'Unexpected error')
  return s.length > 120 ? s.slice(0, 117) + '…' : s
}
const fullDateTime = (d: any) => {
  if (!d) return '—'
  const x = d instanceof Date ? d : new Date(String(d))
  return isNaN(x.getTime()) ? '—' : x.toLocaleString()
}
const bugSourceLabel = (s: any) => {
  if (s === 'edge') return BG['source-edge'] || 'Server/edge'
  if (s === 'browser') return BG['source-browser'] || 'Browser'
  if (s === 'manual') return BG['source-manual'] || 'Manual report'
  return String(s || 'Unknown')
}
const esc = (s: unknown) => String(s || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const bugStackHtml = (stack: any) => {
  const raw = String(stack || '')
  if (!raw) return ''
  return esc(raw)
    .replace(/^(\w*Error:.*)$/gm, '<span class="an-stack-err">$1</span>')
    .replace(/^(\s*at\s+.*)$/gm, '<span class="an-stack-at">$1</span>')
    .replace(/(https?:\/\/[^\s)]+)/g, '<span class="an-stack-url">$1</span>')
}
const bugMeta = (r: any) => ({
  buildId: r?.payload?.buildId || '—',
  kitVersion: r?.payload?.kitVersion || '—',
  siteVersion: r?.payload?.siteVersion || '—',
  commitSha: r?.payload?.commitSha || '—',
})
const bugTrail = (r: any) => Array.isArray(r?.payload?.playbackTrail) ? r.payload.playbackTrail.slice(-12) : []
const replayIdOf = (r: any) => `bug-replay-${String(r?.id || '')}`
/* a replay is fetched when it is asked for: the list says only whether a report has one (admin_bug_reports) */
const replayBusy = ref('')
const replayFault = ref('')
async function mountReplay(r: any) {
  const id = String(r.id)
  if (replayPlayers.has(id) || replayBusy.value) return
  replayFault.value = ''
  replayBusy.value = id
  let events: any = null
  try { events = (await (supabase as any).rpc('admin_bug_replay', { p_id: Number(id) }))?.data } catch { /* said below */ } finally { replayBusy.value = '' }
  if (!Array.isArray(events) || events.length < 2) { replayFault.value = id; return }
  const target = document.getElementById(replayIdOf(r))
  if (!target) return
  target.innerHTML = ''
  const mod: any = await import('rrweb-player')
  const Player = mod.default || mod
  const player = new Player({
    target,
    props: {
      events,
      width: Math.min(860, Math.max(420, target.clientWidth || 640)),
      height: 360,
      autoPlay: false,
    },
  })
  replayPlayers.set(id, player)
}

/* ---- heatmaps (openspec: heatmap-build-mode-scope): a page version's stored copy, its clicks counted on its elements ----
   The copy comes from the private `heatmaps` bucket (build/heatmap-snapshots.mts): the page's markup with no script, its
   stylesheets inlined from the copies kept beside it, and the files they name as local addresses. It is drawn in a frame
   that runs nothing (sandbox without scripts), and each click's element chain is matched to an element by the one rule
   both sides share (lib/heatmap-keys.ts). */
/* the kinds of device a click or a view came from (the RPC's device), and the width each is laid out at */
const HM_DEVICES = [{ key: 'desktop', label: 'Desktop', width: 1440 }, { key: 'tablet', label: 'Tablet', width: 820 }, { key: 'phone', label: 'Phone', width: 390 }] as const
const hmGroups = computed(() => heatmaps.value.filter((g) => g.path === hmPath.value && g.version === hmVersion.value))
const hmPaths = computed(() => {
  const tot: Record<string, number> = {}
  for (const g of heatmaps.value) tot[g.path] = (tot[g.path] || 0) + (g.total || 0) + (g.views || 0)
  return Object.keys(tot).sort((a, b) => tot[b] - tot[a])
})
const hmVersions = computed(() => {
  const by: Record<string, { version: string; last_at: string }> = {}
  for (const g of heatmaps.value) if (g.path === hmPath.value) { const v = by[g.version]; if (!v || g.last_at > v.last_at) by[g.version] = { version: g.version, last_at: g.last_at } }
  /* newest first; the clicks that carry no version have no page to be drawn on, so they come last */
  return Object.values(by).sort((a, b) => (!a.version !== !b.version ? (a.version ? -1 : 1) : a.last_at < b.last_at ? 1 : -1))
})
/* what one group counts in the mode shown: its clicks, or its page views */
const hmCount = (g: any) => (hmMode.value === 'scroll' ? g.views || 0 : g.total || 0)
const hmDeviceCounts = computed(() => {
  const n: Record<string, number> = {}
  for (const g of hmGroups.value) if (!hmVariant.value || !g.variant || g.variant === hmVariant.value) n[g.device] = (n[g.device] || 0) + hmCount(g)
  return n
})
/* every variant the version holds (its stored copy names them all) and any a click or view carried, each with its count */
const hmVariants = computed(() => [...new Set([...hmCopyVariants.value, ...hmGroups.value.filter((g) => g.variant).map((g) => g.variant as string)])].sort())
const hmVariantCounts = computed(() => {
  const n: Record<string, number> = {}
  for (const g of hmGroups.value) if (g.variant && g.device === hmDevice.value) n[g.variant] = (n[g.variant] || 0) + hmCount(g)
  return n
})
const hmShown = (g: any) => g.device === hmDevice.value && (!hmVariant.value || !g.variant || g.variant === hmVariant.value)
/* the clicks drawn: each element chain with its count and the spots inside the element it was clicked at */
const hmClicks = computed(() => {
  const by: Record<string, { n: number; spots: Array<[number, number, number]> }> = {}
  for (const g of hmGroups.value) {
    if (!hmShown(g)) continue
    for (const c of g.clicks || []) { const e = (by[c.chain] ||= { n: 0, spots: [] }); e.n += c.n || 0; e.spots.push(...(c.spots || [])) }
  }
  return by
})
/* the page views drawn: each view's deepest block and the part of it seen */
const hmReach = computed(() => hmGroups.value.filter(hmShown).flatMap((g) => g.scroll || []) as Array<{ block: string; part: number; n: number }>)
const hmTotal = computed(() => hmGroups.value.filter(hmShown).reduce((s, g) => s + hmCount(g), 0))
const hmWhen = (at: string) => { try { return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) } catch { return at } }
/* a page opens on its newest version that has a copy to draw on, whatever newer clicks have none */
const hmCopies = async (v: string) => (await (supabase as any).storage.from('heatmaps').list('pages/' + v, { sortBy: { column: 'created_at', order: 'desc' }, limit: 1 })).data || []
watch(hmPath, async (page) => {
  let next = hmVersions.value[0]?.version || ''
  for (const { version } of supabase ? hmVersions.value : []) if (version && (await hmCopies(version)).length) { next = version; break }
  if (hmPath.value !== page) return
  if (hmVersion.value === next) void drawHeatmap(); else hmVersion.value = next
})
watch(hmVersion, () => void drawHeatmap())
/* the same copy drawn again: another variant, device or map needs a fresh frame, never a new download */
watch([hmVariant, hmDevice, hmMode], () => { if (hmDoc.value) hmDraw.value++ })
/* the frame is laid out at the device's width and scaled to fit the card, never enlarged */
const hmBox = ref<HTMLElement | null>(null)
const hmBoxW = ref(0)
let hmBoxWatch: ResizeObserver | null = null
watch(hmBox, (el) => { hmBoxWatch?.disconnect(); hmBoxWatch = null; if (el) { hmBoxWatch = new ResizeObserver(() => { hmBoxW.value = el.clientWidth }); hmBoxWatch.observe(el) } })
const hmFrameStyle = computed(() => {
  const dw = (HM_DEVICES.find((x) => x.key === hmDevice.value) || HM_DEVICES[0]).width
  const W = hmBoxW.value || dw
  const scale = Math.min(1, W / dw)
  return { inset: 'auto', top: '0', left: Math.max(0, (W - dw * scale) / 2) + 'px', width: dw + 'px', height: Math.round(720 / scale) + 'px', transform: `scale(${scale})`, transformOrigin: '0 0' }
})

const hmBlobs: string[] = []
async function drawHeatmap() {
  hmTop.value = []; hmUnmatched.value = 0; hmNoCopy.value = false; hmCopyVariants.value = []
  for (const u of hmBlobs.splice(0)) URL.revokeObjectURL(u)
  const v = hmVersion.value
  if (!supabase) { hmDoc.value = ''; return }
  if (!v) { hmNoCopy.value = hmVersions.value.length > 0; hmDoc.value = ''; return }
  const bucket = (supabase as any).storage.from('heatmaps')
  /* the newest copy of this version: a styling change keeps the version and adds a copy beside it */
  const name = (await hmCopies(v))[0]?.name
  const got = name ? await bucket.download(`pages/${v}/${name}`) : null
  if (!got || !got.data) { hmNoCopy.value = true; hmDoc.value = ''; return }
  let doc = await got.data.text()
  const asset = async (p: string) => {
    const r = await bucket.download('assets/' + p.replace(/^\//, ''))
    if (!r.data) return null
    const u = URL.createObjectURL(r.data); hmBlobs.push(u); return u
  }
  /* each stylesheet inlined, the files it names pointed at local copies */
  for (const m of [...doc.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)]) {
    const href = (/href=["']([^"']+)["']/i.exec(m[0]) || [])[1]
    if (!href || !href.startsWith('/')) continue
    const r = await bucket.download('assets/' + href.replace(/^\//, ''))
    let css = r.data ? await r.data.text() : ''
    for (const u of [...new Set([...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((x) => x[1]))]) {
      if (/^(data:|https?:|#|%23)/i.test(u)) continue   /* an inline image, another site, or a reference inside the page (#id, written %23id inside an inline SVG) */
      const abs = (u.startsWith('/') ? u : href.replace(/[^/]*$/, '') + u).split(/[?#]/)[0]
      const local = await asset(abs)
      if (local) css = css.split(u).join(local)
    }
    doc = doc.replace(m[0], () => `<style>${css}</style>`)
  }
  /* the variants this copy holds: the one in the page, and each kept beside it for the visitors shown another */
  let shown = ''
  try { shown = JSON.parse(((/<meta name="pk-heatmap" content="([^"]*)"/.exec(doc) || [])[1] || '{}').replace(/&quot;/g, '"').replace(/&amp;/g, '&')).shown || '' } catch { /* none */ }
  hmCopyVariants.value = [...new Set([shown, ...[...doc.matchAll(/id="pk-variant-([^"]+)"/g)].map((x) => x[1])].filter(Boolean))]
  if (hmVariants.value.length && !hmVariants.value.includes(hmVariant.value)) hmVariant.value = shown || hmVariants.value[0]
  else if (!hmVariants.value.length) hmVariant.value = ''
  hmDraw.value++
  hmDoc.value = doc
}

/* heatmap.js as it is published: a plain script that sets window.h337. Bundled as a module it runs in strict mode,
   where its colouring step assigns to ImageData.data and throws, so it is loaded the way it was written to be */
let heatmapJs: Promise<any> | null = null
const loadHeatmapJs = () => (heatmapJs ||= import('heatmap.js/build/heatmap.min.js?url').then((m) => new Promise((resolve, reject) => {
  const w = window as any
  if (w.h337) return resolve(w.h337)
  const script = document.createElement('script')
  script.src = m.default
  script.onload = () => (w.h337 ? resolve(w.h337) : reject(new Error('heatmap.js did not load')))
  script.onerror = () => { heatmapJs = null; reject(new Error('heatmap.js did not load')) }
  document.head.appendChild(script)
})))

/* the frame drawn: the chosen variant put in place, the page made view-only, then the map chosen — the clicks as a heat
   layer (heatmap.js) on the elements and at the spots inside them where they landed, each element with its count; or
   the scroll map, the page shaded by the share of views that reached each part of it */
async function markHeatmap() {
  const d = hmFrame.value && hmFrame.value.contentDocument
  if (!d || !d.body) return
  let info: any = {}
  try { info = JSON.parse(d.querySelector('meta[name="pk-heatmap"]')?.getAttribute('content') || '{}') } catch { /* none */ }
  const app = d.getElementById('app')
  const t = hmVariant.value && hmVariant.value !== info.shown ? d.getElementById('pk-variant-' + hmVariant.value) as HTMLTemplateElement | null : null
  if (app && t) app.innerHTML = t.innerHTML
  /* VIEW-ONLY: the copy is looked at, never used. Nothing in it takes a pointer or the keyboard (inert), so no link is
     followed and no button or field reacts; the page itself still scrolls */
  for (const el of Array.from(d.body.children)) el.setAttribute('inert', '')
  const still = d.createElement('style')
  still.textContent = 'body *{pointer-events:none!important;user-select:none!important}html,body{pointer-events:auto}'
  d.head.appendChild(still)
  /* the copy is the page a guest is served and no app runs in it, so the header that waits for the session would
     never be shown; it is shown as a guest's is (build/prerender-app.mts, memberGuard) */
  d.documentElement.setAttribute('data-guest', '')
  const root = app || d.body
  let render: () => Promise<void> | void
  if (hmMode.value === 'scroll') {
    const rows = hmReach.value
    render = () => { hmUnmatched.value = drawScroll(d, root, rows) }
    hmTop.value = []
  } else {
    /* each chain placed: by its element's place in the page, confirmed by its key; else by its key alone */
    const byKey = new Map<string, Element>()
    for (const el of Array.from(root.querySelectorAll('*'))) for (const k of keysOfElement(el)) if (!byKey.has(k)) byKey.set(k, el)
    const hits = new Map<Element, { n: number; spots: Array<[number, number, number]> }>()
    let unmatched = 0
    for (const [chain, c] of Object.entries(hmClicks.value)) {
      const key = keyOfChain(chain)
      if (key === null) continue   /* an ad: counted by the ads */
      const placed = elementAt(root, placeOfChain(chain))
      const el = placed && keysOfElement(placed).includes(key) ? placed : byKey.get(key)
      if (!el) { unmatched += c.n; continue }
      const h = hits.get(el) || { n: 0, spots: [] }
      h.n += c.n; h.spots.push(...c.spots)
      hits.set(el, h)
    }
    render = async () => { hmUnmatched.value = unmatched + await drawHeat(d, hits) }
    hmTop.value = [...hits.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([el, h]) => ({ label: `${el.tagName.toLowerCase()} ${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)}`.trim(), n: h.n }))
  }
  await render()
  /* THE MAP IS DRAWN FROM WHERE THE ELEMENTS ARE NOW, and again whenever the copy is laid out again (a font arriving,
     an image loading): watched from this page, as the copy runs no script of its own */
  let size = d.documentElement.clientWidth + 'x' + d.documentElement.scrollHeight, queued = 0
  const watcher = new ResizeObserver(() => {
    if (queued) return
    queued = requestAnimationFrame(() => {
      queued = 0
      if (!d.defaultView) { watcher.disconnect(); return }   /* the frame was replaced: another page, version or map */
      const now = d.documentElement.clientWidth + 'x' + d.documentElement.scrollHeight
      if (now !== size) { size = now; void render() }
    })
  })
  watcher.observe(hmFrame.value as HTMLIFrameElement)
  watcher.observe(d.body)
}

/* the layer a map is drawn on: the copy's own, inside the frame, over the page and scrolling with it. The page's own
   stylesheets reach into the copy (a rule on div or img could hide, move or shrink it), so what the layer is made of
   is set so nothing of the page's can change it */
const fix = (el: HTMLElement, css: Record<string, string>) => { for (const [k, v] of Object.entries(css)) el.style.setProperty(k, v, 'important') }
function heatLayer(d: Document) {
  d.querySelector('[data-pk-heat]')?.remove()
  const width = d.documentElement.scrollWidth, height = d.documentElement.scrollHeight
  const layer = d.createElement('div')
  layer.setAttribute('data-pk-heat', '')
  fix(layer, { position: 'absolute', left: '0', top: '0', width: width + 'px', height: height + 'px', 'pointer-events': 'none', 'z-index': '2147483646', display: 'block', opacity: '1', visibility: 'visible', margin: '0', padding: '0', transform: 'none' })
  d.body.style.position = 'relative'
  return { layer, width, height, view: d.defaultView as Window }
}
const badgeOf = (d: Document, text: string, x: number, y: number) => {
  const b = d.createElement('span')
  b.textContent = text
  fix(b, { position: 'absolute', left: x + 'px', top: y + 'px', 'min-width': '20px', padding: '2px 6px', 'border-radius': '999px', background: 'rgba(20,20,20,.82)', color: '#fff', font: '600 11px/16px system-ui,sans-serif', 'text-align': 'center', 'z-index': '1', 'white-space': 'nowrap' })
  return b
}

/* THE CLICKS: a point at each spot inside its element (shares of its width and height, so it lands on the same part
   of the element at any width), or at the element's middle for a click that has no spot; the count at each element.
   Answers the clicks on elements the copy holds but does not show at this width, which are counted as not shown. */
async function drawHeat(d: Document, hits: Map<Element, { n: number; spots: Array<[number, number, number]> }>): Promise<number> {
  const { layer, width, height, view } = heatLayer(d)
  const points: { x: number; y: number; value: number; radius: number }[] = []
  const badges: HTMLElement[] = []
  let hidden = 0
  for (const [el, h] of hits) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) { hidden += h.n; continue }
    const left = r.left + view.scrollX, top = r.top + view.scrollY
    let rest = h.n
    const spotRadius = Math.round(Math.min(40, Math.max(18, Math.min(r.width, r.height) / 1.5)))
    for (const [sx, sy, n] of h.spots) { points.push({ x: Math.round(left + sx * r.width), y: Math.round(top + sy * r.height), value: n, radius: spotRadius }); rest -= n }
    if (rest > 0) points.push({ x: Math.round(left + r.width / 2), y: Math.round(top + r.height / 2), value: rest, radius: Math.round(Math.min(90, Math.max(28, Math.max(r.width, r.height) / 2))) })
    badges.push(badgeOf(d, String(h.n), Math.round(left + r.width) - 10, Math.round(top) - 12))
  }
  if (points.length) {
    const max = Math.max(1, ...points.map((p) => p.value))
    const h337 = await loadHeatmapJs()
    /* IN BANDS: a browser does not show a canvas much taller than 16,000 pixels, and a page can be far longer, so the
       colour is a stack of heatmap.js maps 4,000 pixels tall, each given the points within its reach (a point near an
       edge is drawn in both bands, so its glow crosses the seam) */
    const BAND = 4000
    for (let top = 0; top < height; top += BAND) {
      const h = Math.min(BAND, height - top)
      const mine = points.filter((p) => p.y + p.radius >= top && p.y - p.radius <= top + h).map((p) => ({ ...p, y: p.y - top }))
      if (!mine.length) continue
      /* heatmap.js makes its container position:relative, so each band is a box inside one that holds it in place */
      const at = d.createElement('div')
      fix(at, { position: 'absolute', left: '0', top: top + 'px', width: width + 'px', height: h + 'px', display: 'block', margin: '0', padding: '0' })
      const box = d.createElement('div')
      fix(box, { width: width + 'px', height: h + 'px', display: 'block', margin: '0', padding: '0' })
      /* heatmap.js draws on a canvas; the copy shows the drawing as an image. A canvas in a document whose scripts are
         off (the frame's sandbox allows none) shows nothing (HTML standard, the canvas element: with scripting disabled
         it represents its fallback content), and an image shows in any document */
      const canvas = d.createElement('canvas')
      box.appendChild(canvas)
      at.appendChild(box)
      layer.appendChild(at)
      h337.create({ container: box, canvas, width, height: h, maxOpacity: 0.65, minOpacity: 0.05, blur: 0.85 }).setData({ max, min: 0, data: mine })
      const img = d.createElement('img')
      img.alt = ''
      img.src = canvas.toDataURL('image/png')
      fix(img, { position: 'absolute', left: '0', top: '0', width: width + 'px', height: h + 'px', 'max-width': 'none', 'max-height': 'none', display: 'block', opacity: '1', visibility: 'visible', margin: '0', padding: '0', border: '0' })
      box.replaceChildren(img)
    }
  }
  for (const b of badges) layer.appendChild(b)
  d.body.appendChild(layer)
  return hidden
}

/* THE SCROLL MAP: each view reached a block (its place in the page) and a part of it; that depth is read from the
   copy as laid out now, so the map holds at any width. The page is shaded from hot (every view got this far) to cool
   (few did), with a line where the share falls past three quarters, a half and a quarter, named by the share below. Answers the views whose
   block the copy does not hold or does not show at this width, which are counted as not shown. */
function drawScroll(d: Document, root: Element, rows: Array<{ block: string; part: number; n: number }>): number {
  const { layer, width, height, view } = heatLayer(d)
  const ends: { y: number; n: number }[] = []
  let lost = 0
  for (const r of rows) {
    const el = elementAt(root, r.block)
    const b = el && el.getBoundingClientRect()
    if (!b || (!b.width && !b.height)) { lost += r.n; continue }
    ends.push({ y: Math.round(b.top + view.scrollY + b.height * (r.part ?? 1)), n: r.n })
  }
  const views = ends.reduce((s, e) => s + e.n, 0)
  if (views) {
    ends.sort((a, b) => a.y - b.y)
    /* the share still reading below each depth: every view at the top, less each one as it ends */
    const colour = (share: number) => `hsla(${Math.round((1 - share) * 240)}, 90%, 50%, 0.34)`
    const stops = [`${colour(1)} 0px`]
    const lines: { y: number; share: number }[] = []
    let left = views
    for (const e of ends) {
      const before = left / views
      left -= e.n
      const after = left / views
      stops.push(`${colour(before)} ${e.y}px`, `${colour(after)} ${e.y}px`)
      /* a line where the share falls past three quarters, a half or a quarter: one line at each depth, named by the
         share still reading below it */
      if ([0.75, 0.5, 0.25].some((at) => before >= at && after < at)) { const same = lines.find((l) => l.y === e.y); if (same) same.share = after; else lines.push({ y: e.y, share: after }) }
    }
    stops.push(`${colour(left / views)} ${height}px`)
    const shade = d.createElement('div')
    fix(shade, { position: 'absolute', left: '0', top: '0', width: width + 'px', height: height + 'px', display: 'block', margin: '0', padding: '0', background: `linear-gradient(to bottom, ${stops.join(', ')})` })
    layer.appendChild(shade)
    for (const l of lines) {
      const line = d.createElement('div')
      fix(line, { position: 'absolute', left: '0', top: l.y + 'px', width: width + 'px', height: '0', 'border-top': '2px dashed rgba(20,20,20,.75)', display: 'block', margin: '0', padding: '0' })
      layer.appendChild(line)
      layer.appendChild(badgeOf(d, Math.round(l.share * 100) + '%', 12, l.y + 4))
    }
  }
  d.body.appendChild(layer)
  return lost
}

/* ---- explore ---- */
const picked = ref(['pageviews', 'sessions'])
const gran = ref('day')
const smooth = ref(true)
const cumulative = ref(false)
const compare = ref(false)
function toggleMetric(k: any) { picked.value = picked.value.includes(k) ? picked.value.filter((x) => x !== k) : picked.value.concat(k) }
/* by week: sum each metric over Monday-to-Sunday buckets */
function bucket(rows: any) {
  if (gran.value === 'day') return rows
  const out = [], byKey: any = {}
  for (const r of rows) {
    const d = new Date(dayKey(r.day) + 'T00:00:00'); if (isNaN(d.getTime())) continue
    const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const k = mon.toISOString().slice(0, 10)
    if (!byKey[k]) { byKey[k] = { day: k }; out.push(byKey[k]) }
    for (const m of METRICS) byKey[k][m] = (byKey[k][m] || 0) + (r[m] || 0)
  }
  return out
}
const shaped = computed(() => bucket(series.value))
const shapedPrev = computed(() => bucket(seriesPrev.value))
const values = (rows: any, k: string) => {
  let acc = 0
  return rows.map((r: any) => { const v = k === 'revenue' ? (r[k] || 0) / 100 : (r[k] || 0); acc += v; return cumulative.value ? acc : v })
}
const exploreOption: any = computed(() => {
  void chartKey.value; void chartKind.value
  const b = base(), t = tokens()
  const rows = shaped.value
  const x = rows.map((r: any) => day(r.day))
  const out: any = []
  picked.value.forEach((k, i) => {
    const color = PALETTE[i % PALETTE.length]
    out.push(timeSeries({ name: MN[k], color, smooth: smooth.value, symbol: rows.length > 60 ? 'none' : 'circle', area: picked.value.length === 1, data: values(rows, k) }))
    if (compare.value) out.push(timeSeries({ name: MN[k] + ' · ' + XP.previous, color, smooth: smooth.value, reference: true, data: values(shapedPrev.value, k) }))
  })
  return { ...b, grid: { left: 8, right: 16, top: 34, bottom: 56, containLabel: true }, xAxis: timeAxis({ ...b.xAxis, data: x }),
    yAxis: { ...b.yAxis, minInterval: picked.value.includes('revenue') ? undefined : 1 },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 18, bottom: 8, borderColor: t.hair, backgroundColor: 'transparent', fillerColor: t.hair, handleStyle: { color: t.paper, borderColor: t.ink3 }, textStyle: { color: t.ink3 } }],
    series: out }
})
function exportCsv() {
  const rows = shaped.value
  const cols = ['day'].concat(picked.value)
  const csv = [cols.join(',')].concat(rows.map((r: any) => cols.map((c) => (c === 'day' ? dayKey(r.day) : c === 'revenue' ? (r[c] || 0) / 100 : r[c] || 0)).join(','))).join('\n')
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `the site-${days.value}d.csv`; a.click()
}
/* lists: the admin's own routes are never audience; long lists show eight rows
   and open on request */
const open = reactive<any>({})
const PRIVATE = /^\/(admin|__preview)(\/|$)/
const pub = (rows: any, key = 'path') => (rows || []).filter((r: any) => !PRIVATE.test(r[key] || ''))
function L(name: string|number, arr: any, key: any, cap = 8) { const all = bars(arr || [], key); return { rows: open[name] ? all : all.slice(0, cap), more: all.length > cap, open: !!open[name], total: all.length } }
const toggle = (name: string|number) => { open[name] = !open[name] }
function openAuth() { if ((window as any).DLauth) (window as any).DLauth.open() }
</script>

<template>
  <div class="ui-page an">
    <AdminHead :title="H.title" :sub="H.subtitle">
      <template #afterTitle><span v-if="state === 'ok' && now" class="an-now" :class="{ some: now.visitors }"><i />{{ now.visitors ? H.now.replace('{n}', num(now.visitors)) : H['now-none'] }}</span></template>
      <template #actions>
        <div v-if="state === 'ok'" class="an-controls">
          <div class="an-seg an-audience" role="group">
            <button v-for="a in AUD" :key="a" type="button" :class="{ on: audience === a }" @click="audience = a">{{ H['audience-' + a] }}</button>
          </div>
          <label v-if="SITE_SOURCES.length" class="an-source"><span>{{ FW.source }}</span><select :value="filters.source || ''" @change="setFilter('source', ($event.target as any).value || null)"><option value="">{{ FW['this-site'] }}</option><option v-for="src in SITE_SOURCES" :key="src.name" :value="src.name">{{ src.name }}</option></select></label>
          <ChartKind />
          <div class="an-seg">
            <button v-for="d in [7, 30, 90, 365]" :key="d" type="button" :class="{ on: days === d }" @click="days = d">{{ d }}d</button>
            <button type="button" class="an-refresh" @click="load">{{ H.refresh }}</button>
          </div>
        </div>
      </template>
    </AdminHead>

    <!-- states -->
    <div v-if="state === 'idle'" class="an-note">
      <h2>{{ H['signin-heading'] }}</h2><p>{{ H['signin-subtitle'] }}</p>
      <button type="button" class="an-cta" @click="openAuth">{{ H['signin-cta'] }}</button>
    </div>
    <div v-else-if="state === 'denied'" class="an-note"><h2>{{ H['denied-heading'] }}</h2><p>{{ H['denied-subtitle'] }}</p></div>
    <div v-else-if="state === 'error'" class="an-note"><h2>{{ H['error-heading'] }}</h2><p>{{ H['error-subtitle'] }}</p></div>
    <p v-else-if="state === 'loading'" class="an-loading">{{ H.loading }}</p>

    <!-- ============================== THE TABS: one view at a time ============================== -->
    <template v-else-if="state === 'ok'">
      <div class="an-tabselect">
        <label class="an-k" for="an-tabselect">Section</label>
        <select id="an-tabselect" class="an-select" :value="tab" @change="tab = String(($event.target as HTMLSelectElement).value)">
          <option v-for="t in tabs" :key="'sel-' + t.key" :value="t.key">{{ t.label }}</option>
        </select>
      </div>
      <div class="an-tabs" role="tablist">
        <button v-for="t in tabs" :key="t.key" type="button" role="tab" :class="{ on: tab === t.key }" :aria-selected="tab === t.key" @click="tab = t.key">{{ t.label }}</button>
      </div>
      <div v-if="tab !== 'explore'" class="an-range"><span class="an-rangelabel">{{ rangeLabel }}</span><span class="an-vs">{{ H['vs-previous'].replace('{days}', days) }}<template v-if="audienceLine"> · <b class="an-audline">{{ audienceLine }}</b></template><template v-if="filters.source"> · <b class="an-audline">{{ filters.source }}</b></template></span></div>
      <FilterChips />

      <!-- ============ overview: the headline, the goals, the traffic ============ -->
      <template v-if="tab === 'overview'">
        <div class="an-panel" :data-n="tiles.length">
          <div v-for="t in tiles" :key="t.label" class="an-cell">
            <span class="an-k">{{ t.label }}</span>
            <div class="an-cellrow">
              <b>{{ t.value }}</b>
              <svg v-if="t.spark && sparkOn(t.spark)" class="an-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
                <polyline :points="sparkPath(t.spark)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              </svg>
            </div>
            <span class="an-delta" :class="t.d ? t.d.dir : 'none'">{{ t.d ? t.d.text + ' ' + H['vs-short'] : H['no-previous'] }}</span>
          </div>
        </div>

        <p v-if="!hasAny" class="an-empty">{{ H.empty }}</p>
        <template v-else>
          <!-- the goals -->
          <section class="an-card">
            <div class="an-ch"><h2>{{ K.goals }}</h2><p>{{ K['goals-subtitle'] }}</p></div>
            <div class="an-goals" :data-n="goalRows.length">
              <div v-for="g in goalRows" :key="g.key" class="an-goal">
                <span class="an-k">{{ g.label }}</span>
                <div class="an-goalrow"><b>{{ num(g.n) }}</b><span class="an-goalrate"><b>{{ g.rate }}</b><i>{{ K['goal-rate'] }}</i></span>
                  <svg v-if="g.spark && sparkOn(g.spark)" class="an-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline :points="sparkPath(g.spark)" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" /></svg></div>
                <span class="an-delta" :class="g.d ? g.d.dir : 'none'">{{ g.d ? g.d.text + ' ' + H['vs-short'] : H['no-previous'] }}<template v-if="g.credited < g.n"> · {{ K['goal-credited'].replace('{n}', num(g.credited)) }}</template><template v-if="g.value != null"> · {{ K['goal-value'] }} {{ num(g.value) }}</template></span>
              </div>
            </div>
          </section>

          <!-- traffic -->
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.traffic }}</h2><p>{{ S['traffic-subtitle'] }}</p></div>
            <VChart :key="'traffic' + chartKey" class="an-chart" :option="trafficOption" autoresize />
            <div class="an-quality">
              <div><span class="an-k">{{ K['pages-per-session'] }}</span><b>{{ totals.pages_per_session || 0 }}</b></div>
              <div><span class="an-k">{{ K.users }}</span><b>{{ num(totals.users) }}</b></div>
              <div><span class="an-k">{{ K.content }}</span><b>{{ num(totals.content_views) }}</b></div>
              <div><span class="an-k">{{ K['new-visitors'] }}</span><b>{{ num(totals.new_sessions) }}</b></div>
              <div><span class="an-k">{{ K.returning }}</span><b>{{ num(totals.returning_sessions) }}</b></div>
            </div>
          </section>
        </template>
      </template>

      <!-- ============ acquisition: the channels, the referrers under them, campaigns, entry and exit ============ -->
      <template v-else-if="tab === 'acquisition'">
        <section class="an-card">
          <div class="an-ch"><h2>{{ AQ.channels }}</h2><p>{{ AQ.subtitle }} · {{ FW['click-help'] }}</p></div>
          <p v-if="!channels.length" class="an-none">{{ AQ['no-rows'] }}</p>
          <table v-else class="an-table an-channels">
            <thead><tr><th>{{ AQ.channel }}</th><th class="an-td-num">{{ AQ.visitors }}</th><th class="an-td-num">{{ AQ.sessions }}</th><th class="an-td-num">{{ AQ.bounce }}</th><th class="an-td-num">{{ AQ.length }}</th><th class="an-td-num">{{ AQ.signups }}</th><th class="an-td-num" :title="AQ['rate-help']">{{ AQ.rate }}</th><th v-if="STORE_ON" class="an-td-num">{{ AQ.revenue }}</th><th v-for="g in GOALS" :key="g.key" class="an-td-num an-td-goal">{{ g.label }}</th><th></th></tr></thead>
            <tbody>
              <template v-for="c in channels" :key="c.channel">
                <tr class="an-chrow" :class="{ open: openChannel === c.channel, on: has('channel', c.channel) }" @click="openChannel = openChannel === c.channel ? '' : c.channel">
                  <td class="an-td-title"><button type="button" class="an-chname an-rowbtn" :aria-pressed="has('channel', c.channel)" @click.stop="toggleFilter('channel', c.channel)"><i class="an-chdot" :data-channel="c.channel" />{{ channelName(c.channel) }}</button><span class="an-track"><span class="an-fill" :style="{ width: c.w + '%' }" /></span></td>
                  <td class="an-td-num"><b>{{ num(c.visitors) }}</b><span v-if="c.d" class="an-delta" :class="c.d.dir">{{ c.d.text }}</span></td>
                  <td class="an-td-num">{{ num(c.sessions) }}</td><td class="an-td-num">{{ c.bounce }}%</td><td class="an-td-num">{{ secs(c.avg_seconds) }}</td>
                  <td class="an-td-num">{{ num(c.signups) }}</td><td class="an-td-num"><b>{{ c.rate }}</b></td><td v-if="STORE_ON" class="an-td-num">{{ money(c.revenue, cur) }}</td><td v-for="g in GOALS" :key="g.key" class="an-td-num an-td-goal">{{ num((c.custom || {})[g.key] || 0) }}</td>
                  <td class="an-td-open">{{ openChannel === c.channel ? '−' : '+' }}</td>
                </tr>
                <tr v-if="openChannel === c.channel" class="an-chrefs"><td :colspan="(STORE_ON ? 9 : 8) + GOALS.length">
                  <ol class="an-list an-list-tight">
                    <li v-for="r in refsOf(c.channel)" :key="r.ref" :class="{ on: has('ref', r.ref) }"><div class="an-rowtxt"><button type="button" class="an-rowbtn" :aria-pressed="has('ref', r.ref)" @click="toggleFilter('ref', r.ref === '(direct)' ? '' : r.ref)"><code>{{ r.ref }}</code></button><b>{{ num(r.visitors) }} <i>{{ AQ.visitors.toLowerCase() }}</i> · {{ num(r.sessions) }} <i>{{ AQ.sessions.toLowerCase() }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
                  </ol>
                  <p v-if="!refsOf(c.channel).length" class="an-none">{{ AQ['no-rows'] }}</p>
                </td></tr>
              </template>
            </tbody>
          </table>
        </section>

        <div class="an-grid3">
          <section class="an-card">
            <div class="an-ch"><h2>{{ AQ.campaigns }}</h2><p>{{ AQ['campaigns-subtitle'] }}</p></div>
            <ol v-if="campaigns.length" class="an-list">
              <li v-for="c in campaigns" :key="c.source + c.medium + c.campaign" :class="{ on: has('campaign', c.campaign) }"><div class="an-rowtxt stack"><span><button type="button" class="an-rowbtn" :aria-pressed="has('campaign', c.campaign)" @click="toggleFilter('campaign', c.campaign)"><b>{{ c.campaign || '—' }}</b></button> <small class="an-muted">{{ c.source }} · {{ c.medium }}</small></span><b>{{ num(c.visitors) }} <i>{{ AQ.visitors.toLowerCase() }}</i> · {{ num(c.signups) }} <i>{{ AQ.signups.toLowerCase() }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: c.w + '%' }" /></span></li>
            </ol>
            <p v-else class="an-none">{{ AQ['no-campaigns'] }}</p>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AQ.entry }}</h2><p>{{ AQ['entry-subtitle'] }}</p></div>
            <ol class="an-list">
              <li v-for="r in L('entry', entryRows, 'sessions', 8).rows" :key="r.path" :class="{ on: has('entry', r.path) }"><div class="an-rowtxt stack"><button type="button" class="an-rowbtn" :aria-pressed="has('entry', r.path)" @click="toggleFilter('entry', r.path)"><code>{{ r.path }}</code></button><b>{{ num(r.sessions) }} <i>· {{ r.bounce }}% {{ AQ.bounces }} · {{ num(r.signups) }} {{ AQ.signups.toLowerCase() }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            <p v-if="!entryRows.length" class="an-none">{{ AQ['no-rows'] }}</p>
            <button v-if="L('entry', entryRows, 'sessions', 8).more" type="button" class="an-more" @click="toggle('entry')">{{ open.entry ? S['show-less'] : S['show-all'] + ' ' + entryRows.length }}</button>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AQ.exit }}</h2><p>{{ AQ['exit-subtitle'] }}</p></div>
            <ol class="an-list">
              <li v-for="r in L('exit', exitRows, 'sessions', 8).rows" :key="r.path"><div class="an-rowtxt stack"><code>{{ r.path }}</code><b>{{ num(r.sessions) }} <i>· {{ r.share }}% {{ AQ.share }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            <p v-if="!exitRows.length" class="an-none">{{ AQ['no-rows'] }}</p>
            <button v-if="L('exit', exitRows, 'sessions', 8).more" type="button" class="an-more" @click="toggle('exit')">{{ open.exit ? S['show-less'] : S['show-all'] + ' ' + exitRows.length }}</button>
          </section>
        </div>
      </template>

      <!-- ============ audience: who they are, as their browsers say it ============ -->
      <template v-else-if="tab === 'audience'">
        <section class="an-card">
          <div class="an-ch"><h2>{{ AU['new-returning'] }}</h2><p>{{ AU['new-help'] }}</p></div>
          <div class="an-split"><span class="an-splitfill" :style="{ width: newShare + '%' }" /></div>
          <div class="an-splitlegend"><span><i class="an-dot a" />{{ AU.new }} <b>{{ num(aud.new) }}</b> · {{ newShare }}%</span><span><i class="an-dot b" />{{ AU.returning }} <b>{{ num(aud.returning) }}</b> · {{ 100 - newShare }}%</span></div>
        </section>
        <div class="an-grid3">
          <section v-for="f in [{ key: 'devices', prefix: 'device', title: AU.devices }, { key: 'browsers', prefix: 'browser', title: AU.browsers }, { key: 'os', prefix: 'os', title: AU.systems }]" :key="f.key" class="an-card">
            <div class="an-ch"><h2>{{ f.title }}</h2></div>
            <ol class="an-list"><li v-for="r in facet(f.key, f.prefix)" :key="r.key" :class="{ on: has(f.prefix, r.key) }"><div class="an-rowtxt"><button type="button" class="an-rowbtn" :aria-pressed="has(f.prefix, r.key)" @click="toggleFilter(f.prefix, r.key)">{{ r.label }}</button><b>{{ num(r.n) }} <i>· {{ pct(r.n, totals.visitors) }}%</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
            <p v-if="!facet(f.key, f.prefix).length" class="an-none">{{ AU['no-rows'] }}</p>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AU.countries }}</h2><p>{{ AU['countries-note'] }}</p></div>
            <ol class="an-list"><li v-for="r in countries" :key="r.key" :class="{ on: has('country', r.key) }"><div class="an-rowtxt"><button type="button" class="an-rowbtn" :aria-pressed="has('country', r.key)" @click="toggleFilter('country', r.key)">{{ r.label }}</button><b>{{ num(r.n) }} <i>· {{ pct(r.n, totals.visitors) }}%</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
            <p v-if="!countries.length" class="an-none">{{ AU['no-rows'] }}</p>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AU.zones }}</h2><p>{{ AU['zones-note'] }}</p></div>
            <ol class="an-list"><li v-for="r in facet('zones')" :key="r.key"><div class="an-rowtxt"><code>{{ r.key }}</code><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
            <p v-if="!facet('zones').length" class="an-none">{{ AU['no-rows'] }}</p>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AU.languages }}</h2></div>
            <ol class="an-list"><li v-for="r in facet('langs')" :key="r.key" :class="{ on: has('lang', r.key) }"><div class="an-rowtxt"><button type="button" class="an-rowbtn" :aria-pressed="has('lang', r.key)" @click="toggleFilter('lang', r.key)"><code>{{ r.key }}</code></button><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
            <p v-if="!facet('langs').length" class="an-none">{{ AU['no-rows'] }}</p>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ AU.who }}</h2></div>
            <ol class="an-list"><li v-for="r in who" :key="r.key"><div class="an-rowtxt"><span>{{ r.label }}</span><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
          </section>
        </div>
        <section class="an-card">
          <div class="an-ch"><h2>{{ AU.retention }}</h2><p>{{ AU['retention-subtitle'] }}</p></div>
          <p v-if="!cohorts.length" class="an-none">{{ AU['no-retention'] }}</p>
          <div v-else class="an-cohorts">
            <table class="an-table an-cohorttable"><thead><tr><th>{{ AU.cohort }}</th><th class="an-td-num">{{ AU.size }}</th><th v-for="n in cohortWeeks" :key="n" class="an-td-num">{{ AU.week.replace('{n}', n) }}</th></tr></thead>
              <tbody><tr v-for="r in cohorts" :key="r.week"><td class="an-td-title">{{ r.label }}</td><td class="an-td-num"><b>{{ num(r.size) }}</b></td><td v-for="n in cohortWeeks" :key="n" class="an-td-num an-cohortcell"><span v-if="(r.back || [])[n - 1] != null" class="an-cohortval" :class="{ hot: (r.back[n - 1] || 0) >= 55 }" :style="{ '--a': (r.back[n - 1] || 0) / 100 }">{{ r.back[n - 1] }}%</span></td></tr></tbody></table>
          </div>
        </section>
        <section class="an-card">
          <div class="an-ch"><h2>{{ AU.hours }}</h2><p>{{ AU['hours-subtitle'] }}</p></div>
          <div class="an-hours">
            <div class="an-heat">
              <div v-for="r in hours.rows" :key="r.d" class="an-heatrow"><span class="an-heatday">{{ r.label }}</span><span v-for="c in r.cells" :key="c.h" class="an-heatcell" :style="{ '--a': c.a }" :title="r.label + ' ' + String(c.h).padStart(2, '0') + ':00 · ' + num(c.n)" /></div>
              <div class="an-heatrow an-heataxis"><span class="an-heatday" /><span v-for="h in 24" :key="h" class="an-heath">{{ hourLabel(h - 1) }}</span></div>
            </div>
          </div>
        </section>
      </template>

      <!-- ============ content: the pages, the topics, and the diagnostic with the instrument on ============ -->
      <template v-else-if="tab === 'content'">
        <div class="an-grid3">
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.top }}</h2></div>
            <ol class="an-list">
              <li v-for="r in L('top', pub(data.top_pages), 'views').rows" :key="r.path"><div class="an-rowtxt"><code>{{ r.path }}</code><b>{{ num(r.views) }} <i>{{ S.views }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            <p v-if="!pub(data.top_pages).length" class="an-none">{{ S['no-rows'] }}</p>
            <button v-if="L('top', pub(data.top_pages), 'views').more" type="button" class="an-more" @click="toggle('top')">{{ open.top ? S['show-less'] : S['show-all'] + ' ' + pub(data.top_pages).length }}</button>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.engagement }}</h2></div>
            <ol class="an-list">
              <li v-for="r in L('eng', pub(data.engagement), 'avg_seconds').rows" :key="r.path"><div class="an-rowtxt"><code>{{ r.path }}</code><b>{{ secs(r.avg_seconds) }} <i>{{ S.seconds }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            <p v-if="!pub(data.engagement).length" class="an-none">{{ S['no-rows'] }}</p>
            <button v-if="L('eng', pub(data.engagement), 'avg_seconds').more" type="button" class="an-more" @click="toggle('eng')">{{ open.eng ? S['show-less'] : S['show-all'] + ' ' + pub(data.engagement).length }}</button>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.topics }}</h2></div>
            <ol class="an-list">
              <li v-for="r in L('topics', data.topics, 'views').rows" :key="r.topic"><div class="an-rowtxt"><code>{{ r.topic }}</code><b>{{ num(r.views) }} <i>{{ S.views }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            <p v-if="!(data.topics || []).length" class="an-none">{{ S['no-rows'] }}</p>
            <button v-if="L('topics', data.topics, 'views').more" type="button" class="an-more" @click="toggle('topics')">{{ open.topics ? S['show-less'] : S['show-all'] + ' ' + (data.topics || []).length }}</button>
          </section>
        </div>
        <div v-if="INSTRUMENT_ON">
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.diagnostic }}</h2></div>
            <div class="an-stats three">
              <div><span class="an-k">{{ K.rounds }}</span><b>{{ num(diag.rounds) }}</b></div>
              <div><span class="an-k">{{ K.answers }}</span><b>{{ num(diag.answers) }}</b></div>
              <div><span class="an-k">{{ S.readers }}</span><b>{{ num(diag.readers) }}</b></div>
            </div>
            <div class="an-two">
              <div>
                <h3 class="an-sub">{{ S.tests }}</h3>
                <ol class="an-list">
                  <li v-for="r in bars(data.tests, 'answers')" :key="r.test"><div class="an-rowtxt"><code>{{ TN[r.test] || r.test }}</code>
                    <b>{{ num(r.answers) }} <i>{{ S.answers }}</i> · {{ num(r.rounds) }} <i>{{ S.rounds }}</i> · {{ num(r.readers) }} <i>{{ S.readers }}</i></b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
                </ol>
              </div>
              <div>
                <h3 class="an-sub">{{ S.types }}</h3>
                <VChart v-if="(data.types || []).length" :key="'types' + chartKey" class="an-chart sm" :option="typesOption" autoresize />
                <p v-else class="an-none">{{ S['no-rows'] }}</p>
              </div>
            </div>
          </section>
        </div>
      </template>

      <!-- ============ commerce: the store, the membership as a business, the ads ============ -->
      <template v-else-if="tab === 'commerce'">
        <div class="an-grid4">
          <section v-if="STORE_ON" class="an-card an-span2">
            <div class="an-ch"><h2>{{ S.commerce }}</h2></div>
            <p v-if="!rev.purchases && !totals.add_to_cart && !totals.checkouts" class="an-none">{{ S['no-sales'] }}</p>
            <template v-else>
            <div class="an-stats">
              <div><span class="an-k">{{ K.revenue }}</span><b>{{ money(rev.total, cur) }}</b></div>
              <div><span class="an-k">{{ K.purchases }}</span><b>{{ num(rev.purchases) }}</b></div>
              <div><span class="an-k">{{ K.aov }}</span><b>{{ money(rev.aov, cur) }}</b></div>
              <div><span class="an-k">{{ K['store-conversion'] }}</span><b>{{ pct1(rev.purchases, totals.sessions) }}%</b></div>
            </div>
            <div class="an-two">
              <div>
                <h3 class="an-sub">{{ S.funnel }}</h3>
                <div class="an-funnel">
                  <div v-for="(f, i) in [{ l: K['add-to-cart'], v: totals.add_to_cart }, { l: K.checkouts, v: totals.checkouts }, { l: K.purchases, v: rev.purchases }]" :key="i" class="an-fstep">
                    <span class="an-fbar" :style="{ width: (totals.add_to_cart ? Math.max(4, (f.v / totals.add_to_cart) * 100) : 4) + '%' }" />
                    <span class="an-fl">{{ f.l }}</span><b>{{ num(f.v) }}</b>
                  </div>
                </div>
              </div>
              <div>
                <h3 class="an-sub">{{ S.products }}</h3>
                <ol class="an-list">
                  <li v-for="r in L('prod', data.top_products, 'revenue', 6).rows" :key="r.name"><div class="an-rowtxt"><span>{{ offerName(r.name) }}</span><b>{{ num(r.purchases) }} · {{ money(r.revenue, cur) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
                </ol>
                <p v-if="!(data.top_products || []).length" class="an-none">{{ S['no-rows'] }}</p>
                <template v-if="pub(data.converting_pages).length">
                  <h3 class="an-sub">{{ S.converting }}</h3>
                  <ol class="an-list">
                    <li v-for="r in L('conv', pub(data.converting_pages), 'purchases', 5).rows" :key="r.path"><div class="an-rowtxt"><code>{{ r.path }}</code><b>{{ num(r.purchases) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
                  </ol>
                </template>
              </div>
            </div>
            </template>
          </section>
          <section v-if="MEMBERS_ON" class="an-card an-span2">
            <div class="an-ch"><h2>{{ S.membership }}</h2></div>
            <p v-if="!mm || (!mm.members && !mm.now.joined && !mm.now.lapsed)" class="an-none">{{ S['no-members'] }}</p>
            <template v-else>
              <div class="an-stats">
                <div><span class="an-k">{{ K.members }}</span><b>{{ num(mm.members) }}</b></div>
                <div><span class="an-k">{{ K.mrr }}</span><b>{{ money(mm.mrr, mm.currency) }}</b></div>
                <div><span class="an-k">{{ K.joined }}</span><b>{{ num(mm.now.joined) }} <i class="an-muted">{{ delta(mm.now.joined, mm.prev.joined) ? delta(mm.now.joined, mm.prev.joined).text : '' }}</i></b></div>
                <div><span class="an-k">{{ K.lapsed }}</span><b>{{ num(mm.now.lapsed) }} <i class="an-muted">{{ delta(mm.now.lapsed, mm.prev.lapsed) ? delta(mm.now.lapsed, mm.prev.lapsed).text : '' }}</i></b></div>
                <div><span class="an-k">{{ K.free }}</span><b>{{ num(mm.free) }}</b></div>
                <div><span class="an-k">{{ K.ending }}</span><b>{{ num(mm.ending) }}</b></div>
              </div>
              <h3 class="an-sub">{{ K['members-line'] }}</h3>
              <VChart :key="'members' + chartKey" class="an-chart sm" :option="membersOption" autoresize />
              <div class="an-two">
                <div>
                  <h3 class="an-sub">{{ K['brought-by-content'] }}</h3>
                  <ol class="an-list"><li v-for="r in bars(mm.by_content, 'n')" :key="r.kind + r.id"><div class="an-rowtxt"><span>{{ r.title }}</span><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
                  <p v-if="!(mm.by_content || []).length" class="an-none">{{ S['no-rows'] }}</p>
                </div>
                <div>
                  <h3 class="an-sub">{{ K['brought-by-channel'] }}</h3>
                  <ol class="an-list"><li v-for="r in bars(mm.by_channel, 'n')" :key="r.channel"><div class="an-rowtxt"><span><i class="an-chdot" :data-channel="r.channel" />{{ channelName(r.channel) }}</span><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
                  <p v-if="!(mm.by_channel || []).length" class="an-none">{{ S['no-rows'] }}</p>
                  <h3 class="an-sub">{{ K['by-plan'] }}</h3>
                  <ol class="an-list"><li v-for="r in bars(mm.by_plan, 'n')" :key="r.sku"><div class="an-rowtxt"><span>{{ offerName(r.sku) }}</span><b>{{ num(r.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li></ol>
                </div>
              </div>
            </template>
          </section>
          <section class="an-card">
            <div class="an-ch"><h2>{{ S.ctas }}</h2></div>
            <p v-if="!totals.cta_impressions" class="an-none">{{ S['no-rows'] }}</p>
            <div v-else class="an-stats two">
              <div><span class="an-k">{{ S.impressions }}</span><b>{{ num(totals.cta_impressions) }}</b></div>
              <div><span class="an-k">{{ K.ctr }}</span><b>{{ pct1(totals.cta_clicks, totals.cta_impressions) }}%</b></div>
            </div>
            <ol class="an-list">
              <li v-for="r in L('ads', data.ctas, 'impressions', 6).rows" :key="r.ad"><div class="an-rowtxt stack"><code>{{ r.ad }}</code>
                <b>{{ num(r.impressions) }} <i>{{ S.impressions }}</i> · {{ num(r.clicks) }} <i>{{ S.clicks }}</i> · {{ pct(r.clicks, r.impressions) }}%</b></div><span class="an-track"><span class="an-fill" :style="{ width: r.w + '%' }" /></span></li>
            </ol>
            
          </section>
        </div>
      </template>

      <template v-else-if="tab === 'usage'">
        <UsageAdmin />
      </template>

      <!-- ============ events: every name sent, the site's own by their label ============ -->
      <template v-else-if="tab === 'events'">
        <section class="an-card">
          <div class="an-ch"><h2>{{ EV.title }}</h2><p>{{ EV.subtitle }}</p></div>
          <p v-if="!eventRows.length" class="an-none">{{ EV.none }}</p>
          <table v-else class="an-table an-events">
            <thead><tr><th>{{ EV.event }}</th><th class="an-td-num">{{ EV.count }}</th><th class="an-td-num">{{ EV.people }}</th><th class="an-td-num">{{ EV.sessions }}</th><th class="an-td-num">{{ EV['per-session'] }}</th><th class="an-td-num">{{ EV.change }}</th><th></th></tr></thead>
            <tbody>
              <template v-for="e in eventRows" :key="e.type">
                <tr class="an-chrow" :class="{ open: openEvent === e.type }" @click="openTheEvent(e.type)">
                  <td class="an-td-title"><span class="an-evname"><b>{{ e.label }}</b><small v-if="e.registered && e.label !== e.type" class="an-muted"><code>{{ e.type }}</code></small><span v-if="e.goal" class="an-pill on">{{ EV.goal }}</span></span><span class="an-track"><span class="an-fill" :style="{ width: e.w + '%' }" /></span></td>
                  <td class="an-td-num"><b>{{ num(e.n) }}</b></td><td class="an-td-num">{{ num(e.people) }}</td><td class="an-td-num">{{ num(e.sessions) }}</td><td class="an-td-num">{{ e.perSession }}</td>
                  <td class="an-td-num"><span class="an-delta" :class="e.d ? e.d.dir : ''">{{ e.d ? e.d.text : '—' }}</span></td><td class="an-td-open">{{ openEvent === e.type ? '−' : '+' }}</td>
                </tr>
                <tr v-if="openEvent === e.type && one && one.type === e.type" class="an-chrefs"><td colspan="7">
                  <div class="an-evdetail">
                    <div><h3 class="an-sub">{{ EV.series }} <small class="an-muted">· {{ EV['series-subtitle'] }}</small></h3><VChart :key="'ev' + chartKey + e.type" class="an-chart sm" :option="oneOption" autoresize /></div>
                    <div class="an-two">
                      <div><h3 class="an-sub">{{ EV.channels }}</h3><ol class="an-list an-list-tight"><li v-for="c in bars(one.channels, 'n')" :key="c.channel"><div class="an-rowtxt"><span><i class="an-chdot" :data-channel="c.channel" />{{ channelName(c.channel) }}</span><b>{{ num(c.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: c.w + '%' }" /></span></li></ol></div>
                      <div><h3 class="an-sub">{{ EV.properties }} <small class="an-muted">· {{ EV['properties-subtitle'] }}</small></h3>
                        <p v-if="!(one.properties || []).length" class="an-none">{{ EV['no-properties'] }}</p>
                        <div v-for="pr in one.properties" :key="pr.key" class="an-evprop"><code>{{ pr.key }}</code><ol class="an-list an-list-tight"><li v-for="v in bars(pr.values, 'n')" :key="v.value"><div class="an-rowtxt"><span>{{ v.value }}</span><b>{{ num(v.n) }}</b></div><span class="an-track"><span class="an-fill" :style="{ width: v.w + '%' }" /></span></li></ol></div>
                      </div>
                    </div>
                  </div>
                </td></tr>
              </template>
            </tbody>
          </table>
        </section>
      </template>

      <template v-else-if="tab === 'bugs'">
        <section class="an-card">
          <div class="an-ch"><h2>{{ BG.title || 'Bug reports' }}</h2><p>{{ BG.subtitle || 'ranked by how often they hit in this window' }}</p></div>
          <p v-if="bugFault" class="an-none">{{ bugFault }}</p>
          <p v-if="!bugReports.length" class="an-none">{{ BG.none || 'No bug reports in this range.' }}</p>
          <table v-else class="an-table an-events">
            <thead><tr><th>{{ BG.issue || 'Issue' }}</th><th>{{ BG.route || 'Function / route' }}</th><th class="an-td-num">{{ BG.hits || 'Hits' }}</th><th>{{ BG.status || 'Status' }}</th><th>{{ BG['last-seen'] || 'Last seen' }}</th><th></th></tr></thead>
            <tbody>
              <template v-for="r in bugReports" :key="r.id">
                <tr class="an-chrow" :class="{ open: openBug === String(r.id) }" @click="openBug = openBug === String(r.id) ? '' : String(r.id)">
                  <td class="an-td-title">
                    <b>{{ bugSummary(r.message) }}</b>
                    <div class="an-muted" style="margin-top:4px;font-size:12px;">Fingerprint: <code>{{ r.fingerprint }}</code></div>
                  </td>
                  <td><code>{{ r.function || '—' }}</code><div class="an-muted"><code>{{ r.route || '—' }}</code></div></td>
                  <td class="an-td-num"><b>{{ num(r.hits) }}</b></td>
                  <td>
                    <select class="an-select" :disabled="bugBusy === String(r.id)" :value="r.status" @click.stop @change="setBugStatus(r.id, ($event.target as any).value)">
                      <option value="open">open</option>
                      <option value="muted">muted</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </td>
                  <td>{{ fmtDate(r.last_seen) }}</td>
                  <td class="an-td-open">{{ openBug === String(r.id) ? '−' : '+' }}</td>
                </tr>
                <tr v-if="openBug === String(r.id)" class="an-chrefs">
                  <td colspan="6">
                    <div class="an-evdetail">
                      <div class="an-two">
                        <div>
                          <h3 class="an-sub">{{ BG.details || 'Report details' }}</h3>
                          <ol class="an-list an-list-tight">
                            <li><div class="an-rowtxt"><span>{{ BG.source || 'Source' }}</span><b>{{ bugSourceLabel(r.source) }}</b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['first-seen'] || 'First seen' }}</span><b>{{ fullDateTime(r.first_seen) }}</b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['last-seen'] || 'Last seen' }}</span><b>{{ fullDateTime(r.last_seen) }}</b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['total-hits'] || 'Total hits' }}</span><b>{{ num(r.hits) }}</b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['build-id'] || 'Build ID' }}</span><b><code>{{ bugMeta(r).buildId }}</code></b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['kit-version'] || 'Kit version' }}</span><b><code>{{ bugMeta(r).kitVersion }}</code></b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG['site-version'] || 'Site version' }}</span><b><code>{{ bugMeta(r).siteVersion }}</code></b></div></li>
                            <li><div class="an-rowtxt"><span>{{ BG.commit || 'Commit' }}</span><b><code>{{ bugMeta(r).commitSha }}</code></b></div></li>
                          </ol>
                        </div>
                        <div>
                          <h3 class="an-sub">{{ BG.stack || 'Stack trace' }}</h3>
                          <p v-if="!r.stack" class="an-none">{{ BG['no-stack'] || 'No stack trace was captured for this report.' }}</p>
                          <pre v-else class="an-stack" v-html="bugStackHtml(r.stack)"></pre>
                          <h3 class="an-sub">{{ BG.trail || 'Playback trail' }}</h3>
                          <p v-if="!bugTrail(r).length" class="an-none">{{ BG['no-trail'] || 'No playback trail was captured for this report.' }}</p>
                          <ol v-else class="an-list an-list-tight">
                            <li v-for="(t, i) in bugTrail(r)" :key="r.id + '-trail-' + i">
                              <div class="an-rowtxt stack"><span><code>{{ t.type || 'event' }}</code> · {{ t.data }}</span><small class="an-muted">{{ fullDateTime(t.t) }}</small></div>
                            </li>
                          </ol>
                          <h3 class="an-sub">{{ BG.replay || 'Visual replay' }}</h3>
                          <p v-if="!r.replay" class="an-none">{{ BG['no-replay'] || 'No visual replay was captured for this report.' }}</p>
                          <div v-else>
                            <button type="button" class="an-ghost" :disabled="replayBusy === String(r.id)" @click.stop="mountReplay(r)">{{ BG['load-replay'] || 'Load replay' }}</button>
                            <p v-if="replayFault === String(r.id)" class="an-none">{{ BG['replay-fault'] || 'Could not load the replay.' }}</p>
                            <div :id="replayIdOf(r)" class="an-replay"></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </section>
      </template>

      <!-- heatmaps -->
      <template v-else-if="tab === 'heatmaps'">
        <section class="an-card">
          <div class="an-ch"><h2>{{ HM.title || 'Heatmaps' }}</h2><p>{{ HM.subtitle || 'where people click on each page' }}</p></div>
          <p v-if="heatmapFault" class="an-none">{{ heatmapFault }}</p>
          <p v-else-if="!hmPaths.length" class="an-none">{{ HM.none || 'No clicks recorded in this window.' }}</p>
          <template v-else>
            <div class="an-hm-bar">
              <label class="an-source"><select v-model="hmPath" :aria-label="HM.title || 'Heatmaps'"><option v-for="p in hmPaths" :key="p" :value="p">{{ p }}</option></select></label>
              <label class="an-source"><span>{{ HM.version }}</span><select v-model="hmVersion"><option v-for="v in hmVersions" :key="v.version" :value="v.version">{{ v.version ? hmWhen(v.last_at) : (HM.unversioned || 'No page version') }}</option></select></label>
              <div class="an-seg" role="tablist" :aria-label="HM.map || 'Map'">
                <button type="button" role="tab" :aria-selected="hmMode === 'clicks'" :class="{ on: hmMode === 'clicks' }" @click="hmMode = 'clicks'">{{ HM.clicks || 'Clicks' }}</button>
                <button type="button" role="tab" :aria-selected="hmMode === 'scroll'" :class="{ on: hmMode === 'scroll' }" @click="hmMode = 'scroll'">{{ HM.scroll || 'Scroll' }}</button>
              </div>
              <div class="an-seg" role="tablist" :aria-label="HM.device || 'Device'">
                <button v-for="x in HM_DEVICES" :key="x.key" type="button" role="tab" :aria-selected="hmDevice === x.key" :class="{ on: hmDevice === x.key }" @click="hmDevice = x.key">{{ HM[x.key] || x.label }} <span class="an-hm-n">{{ hmDeviceCounts[x.key] || 0 }}</span></button>
              </div>
              <div v-if="hmVariants.length > 1" class="an-seg" role="tablist" :aria-label="HM.variant || 'Variant'">
                <button v-for="k in hmVariants" :key="k" type="button" role="tab" :aria-selected="hmVariant === k" :class="{ on: hmVariant === k }" @click="hmVariant = k">{{ k }} <span class="an-hm-n">{{ hmVariantCounts[k] || 0 }}</span></button>
              </div>
              <span class="an-hm-total">{{ hmTotal }} {{ hmMode === 'scroll' ? (HM.views || 'views') : (HM.clickcount || 'clicks') }}</span>
            </div>
            <p v-if="hmNoCopy" class="an-none">{{ HM.nocopy }}</p>
            <div v-else-if="hmDoc" ref="hmBox" class="an-hm-frame">
              <iframe :key="hmDraw" ref="hmFrame" class="an-hm-iframe" sandbox="allow-same-origin" :srcdoc="hmDoc" :title="hmPath" :style="hmFrameStyle" @load="markHeatmap" />
            </div>
            <ol v-if="hmTop.length" class="an-list an-list-tight an-hm-list">
              <li v-for="(c, i) in hmTop" :key="i" class="an-hm-row"><span class="an-hm-text">{{ c.label }}</span><span class="an-hm-num">{{ c.n }}</span></li>
            </ol>
            <p v-if="hmUnmatched" class="an-hm-unmatched">{{ hmUnmatched }} {{ hmMode === 'scroll' ? (HM.unplaced || 'views not shown') : (HM.unmatched || 'clicks not shown') }}</p>
          </template>
        </section>
      </template>

      <!-- experiments -->
      <template v-else-if="tab === 'experiments'">
        <section class="an-card">
          <p v-if="!experiments.length" class="an-none">{{ EX.none }}</p>
          <div v-for="e in experiments" :key="e.experiment" class="an-exp">
            <div class="an-exph">
              <b>{{ e.title }}</b>
              <span class="an-pill kind">{{ e.kind === 'ad' ? EX['kind-ad'] : EX['kind-page'] }}</span>
              <span class="an-pill" :class="e.status === 'ended' ? 'ended' : e.status === 'paused' ? 'paused' : 'live'">{{ EX['status-' + e.status] }}</span>
              <span class="an-muted">{{ EX.started }} {{ fmtDate(e.started) }} · {{ EX.ends }} {{ fmtDate(e.ends) }}</span>
              <span v-if="e.lift != null" class="an-lift" :class="{ up: e.lift > 0 }">{{ EX.lift }} {{ e.lift > 0 ? '+' : '' }}{{ e.lift }}%</span>
            </div>
            <table class="an-table">
              <thead><tr><th>{{ EX.variant }}</th><th class="n">{{ EX.exposures }}</th><th class="n">{{ EX.conversions }}</th><th class="n">{{ EX.rate }}</th><th></th></tr></thead>
              <tbody>
                <tr v-for="v in e.variants" :key="v.variant" :class="{ 'is-lead': e.leader && v.variant === e.leader.variant }">
                  <td><code>{{ v.variant }}</code>
                    <span v-if="e.winner && v.variant === e.winner" class="an-lead">{{ EX.winner }}</span>
                    <span v-else-if="!e.ended && e.leader && v.variant === e.leader.variant" class="an-lead">{{ EX.leader }}</span></td>
                  <td class="n">{{ num(v.exposures) }}</td><td class="n">{{ num(v.conversions) }}</td><td class="n">{{ (v.rate * 100).toFixed(1) }}%</td>
                  <td class="an-ratecell"><span class="an-rate" :style="{ width: (v.rate / e.maxRate) * 100 + '%' }" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <!-- explore: any metric on one chart -->
      <template v-else-if="tab === 'explore'">
      <div class="an-explore">
        <div class="an-xside">
          <h2 class="an-xtitle">{{ XP.title }}</h2>
          <p class="an-subtitle">{{ XP.subtitle }}</p>
          <h3 class="an-sub">{{ XP.metrics }}</h3>
          <div class="an-chips">
            <button v-for="k in METRICS" :key="k" type="button" class="an-chip" :class="{ on: picked.includes(k) }" :style="picked.includes(k) ? { '--c': PALETTE[picked.indexOf(k) % PALETTE.length] } : null" @click="toggleMetric(k)">
              <i /> {{ MN[k] }}
            </button>
          </div>
          <h3 class="an-sub">{{ XP.channel }}</h3>
          <select class="an-select" :value="filters.channel || ''" @change="setFilter('channel', ($event.target as any).value || null)"><option value="">{{ XP['any-channel'] }}</option><option v-for="c in ['direct', 'search', 'social', 'email', 'ai', 'referral', 'paid']" :key="c" :value="c">{{ channelName(c) }}</option></select>
          <template v-if="SITE_SOURCES.length"><h3 class="an-sub">{{ XP.source }}</h3>
          <select class="an-select" :value="filters.source || ''" @change="setFilter('source', ($event.target as any).value || null)"><option value="">{{ FW['this-site'] }}</option><option v-for="src in SITE_SOURCES" :key="src.name" :value="src.name">{{ src.name }}</option></select></template>
          <h3 class="an-sub">{{ XP.granularity }}</h3>
          <div class="an-seg">
            <button type="button" :class="{ on: gran === 'day' }" @click="gran = 'day'">{{ XP.day }}</button>
            <button type="button" :class="{ on: gran === 'week' }" @click="gran = 'week'">{{ XP.week }}</button>
          </div>
          <h3 class="an-sub">{{ XP.range }}</h3>
          <div class="an-seg">
            <button v-for="d in [7, 30, 90, 365]" :key="d" type="button" :class="{ on: days === d }" @click="days = d">{{ d }}d</button>
          </div>
          <label class="an-check"><input v-model="smooth" type="checkbox" /> {{ XP.smooth }}</label>
          <label class="an-check"><input v-model="cumulative" type="checkbox" /> {{ XP.cumulative }}</label>
          <label class="an-check"><input v-model="compare" type="checkbox" /> {{ XP.compare }}</label>
          <button type="button" class="an-ghost" @click="exportCsv">{{ H.export }}</button>
        </div>
        <div class="an-xmain an-card">
          <p v-if="!picked.length" class="an-empty">{{ XP.empty }}</p>
          <VChart v-else :key="'explore' + chartKey" class="an-chart xl" :option="exploreOption" autoresize />
          <div class="an-xsum">
            <div v-for="(k, i) in picked" :key="k"><i :style="{ background: PALETTE[i % PALETTE.length] }" /><span class="an-k">{{ MN[k] }}</span>
              <b>{{ k === 'revenue' ? money(sum(series, k), cur) : num(sum(series, k)) }}</b>
              <span v-if="compare" class="an-delta" :class="(delta(sum(series, k), sum(seriesPrev, k)) || {}).dir">{{ (delta(sum(series, k), sum(seriesPrev, k)) || {}).text }}</span>
            </div>
          </div>
        </div>
      </div>
      </template>
    </template>

  </div>
</template>

<style>
/* the shared idiom lives in analytics.css; nothing of this page's own is left here */
</style>
