<script setup lang="ts">
import type { PropType } from 'vue'
/*
 * PROMOTIONS (openspec: social-promotion): turn a post that did well into a paid ad.
 *
 * Posts — the published posts on accounts whose network can promote, most engaging first, as cards with their image or
 * video and their numbers; an account with no ad account yet says so above them, and a manager chooses one there.
 * Promote opens a dialog: goal, audience, budget and schedule on one side, the post and a live summary on the other —
 * the most it can spend, the site's limits, who pays. Review asks the server (limits, eligibility) and shows its figure;
 * the person ticks that they understand and starts it, or sends it for approval. Nothing reaches the network before.
 * Promotions — every promotion with its status, spend against the most it can spend, and results; paused, resumed,
 * approved or rejected in place. Spending limits — a manager's.
 *
 * Everything through the social-promote function; every word from the social strings (## promotions).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { us } from 'platformkit/lib/strings.js'

defineProps({ accounts: { type: Array as PropType<any[]>, default: () => [] } })
const W = us('social').promotions?.main || {}
const t = (k: string, fill: Record<string, string | number> = {}) => String(W[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(fill[n] ?? ''))

type Tab = 'posts' | 'promotions' | 'limits' | 'tracking'
const tab = ref<Tab>('posts')
const loading = ref(true), loadError = ref(''), notice = ref(''), error = ref('')
const posts = ref<any[]>([]), promoAccounts = ref<any[]>([]), promotions = ref<any[]>([])
const policy = ref<any>({ max_per_promotion: null, max_per_day: null, approval_required: false }), canManage = ref(false)
const previews = reactive<Record<string, string>>({})
const accountFilter = ref('')
const filter = ref<'all' | 'running' | 'waiting' | 'ended'>('all')
const busyId = ref('')

async function call(action: string, fields: Record<string, unknown> = {}) {
  const { data, error: e } = await supabase!.functions.invoke('social-promote', { body: { action, ...fields } })
  if (e || data?.error) {
    let message = data?.error || ''
    const ctx = (e as any)?.context
    if (!message && ctx && typeof ctx.json === 'function') { try { message = (await ctx.json()).error } catch { /* no body */ } }
    throw new Error(message || (e as any)?.message || 'Something went wrong.')
  }
  return data || {}
}

/* ---- formatting ---- */
const currencyOf = (accountId?: string) => promoAccounts.value.find((a) => a.id === accountId)?.adAccount?.currency || promoAccounts.value.find((a) => a.adAccount)?.adAccount?.currency || 'USD'
const money = (minor: number | null | undefined, currency = 'USD') => (minor == null ? '—' : new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100))
const count = (n: number | null | undefined) => (n == null ? '—' : new Intl.NumberFormat(undefined, { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n))
const shortDate = (iso: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso))
const accountOf = (id: string) => promoAccounts.value.find((a) => a.id === id)
const handle = (id: string) => { const a = accountOf(id); return a ? '@' + a.username : '' }
const daysLabel = (n: number) => (n === 1 ? t('day-one') : t('days', { n }))

/* ---- loading ---- */
async function load() {
  loading.value = true; loadError.value = ''
  try {
    const [p, l] = await Promise.all([call('promotable'), call('policy')])
    posts.value = p.posts || []; promoAccounts.value = p.accounts || []
    policy.value = l.policy; canManage.value = !!l.canManage
    Object.assign(limits, { maxPerPromotion: minorToField(l.policy.max_per_promotion), maxPerDay: minorToField(l.policy.max_per_day), approvalRequired: !!l.policy.approval_required })
    await loadPromotions()
    await sign([...posts.value.map((x) => x.media), ...promotions.value.map((x) => x.post?.media)])
  } catch (e: any) { loadError.value = e.message } finally { loading.value = false }
}
async function loadPromotions() {
  const lists = canManage.value
    ? [await call('list')]
    : await Promise.all(promoAccounts.value.map((a) => call('list', { accountId: a.id }).catch(() => ({ promotions: [] }))))
  promotions.value = lists.flatMap((x: any) => x.promotions || []).sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))
}
/* signed previews of the posts' first image or video, as the composer shows them */
async function sign(media: Array<{ path: string; kind: string } | null | undefined>) {
  const paths = [...new Set(media.filter((m): m is { path: string; kind: string } => !!m?.path && !previews[m.path]).map((m) => m.path))]
  if (!paths.length) return
  const { data } = await supabase!.storage.from('social').createSignedUrls(paths, 3600)
  for (const d of data || []) if (d.path && d.signedUrl) previews[d.path] = d.signedUrl
}

/* ---- posts ---- */
const shownPosts = computed(() => posts.value.filter((p) => !accountFilter.value || p.accountId === accountFilter.value))
const topEngagement = computed(() => Math.max(0, ...posts.value.map((p) => p.engagement || 0)))
const runningFor = (deliveryId: string) => promotions.value.find((p) => p.delivery_id === deliveryId && ['active', 'paused', 'awaiting_approval', 'submitting'].includes(p.status))
const needingAdAccount = computed(() => promoAccounts.value.filter((a) => !a.adAccount && (!accountFilter.value || a.id === accountFilter.value)))

/* ---- the ad account ---- */
const picker = reactive({ accountId: '', list: [] as any[], loading: false, error: '', choice: '', saving: false })
async function openPicker(accountId: string) {
  Object.assign(picker, { accountId, list: [], loading: true, error: '', choice: '', saving: false })
  try { const r = await call('ad_accounts', { accountId }); picker.list = r.adAccounts || []; picker.choice = r.chosen?.external_id || picker.list[0]?.externalId || '' }
  catch (e: any) { picker.error = e.message } finally { picker.loading = false }
}
function choosePickerFromCard(accountId: string) {
  openPicker(accountId)
  nextTick(() => document.querySelector('.spp-banner-setup')?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
}
async function choosePicked() {
  picker.saving = true; picker.error = ''
  try {
    const r = await call('choose_ad_account', { accountId: picker.accountId, externalId: picker.choice })
    const a = accountOf(picker.accountId)
    if (a) a.adAccount = { externalId: r.chosen.external_id, name: r.chosen.name, currency: r.chosen.currency }
    picker.accountId = ''
  } catch (e: any) { picker.error = e.message } finally { picker.saving = false }
}

/* ---- the promote dialog ---- */
const DAY = 86400e3
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const addDays = (date: string, n: number) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const dialog = reactive({ open: false, post: null as any, stage: 'edit' as 'edit' | 'review', draft: null as any, understood: false, busy: false, error: '' })
const form = reactive({ objective: 'engagement', budgetKind: 'daily', amount: '10', start: today(), end: addDays(today(), 6), countries: 'US', ageMin: 18, ageMax: 65 })
const DURATIONS = [3, 7, 14, 30]
const AMOUNTS = [5, 10, 20, 50]
const AGES = Array.from({ length: 48 }, (_, i) => 18 + i)
const dialogEl = ref<HTMLElement | null>(null)
let opener: HTMLElement | null = null

const startsAt = computed(() => (form.start === today() ? new Date() : new Date(form.start + 'T00:00:00')))
const endsAt = computed(() => new Date(form.end + 'T23:59:00'))
const days = computed(() => Math.max(1, Math.ceil((endsAt.value.getTime() - startsAt.value.getTime()) / DAY)))
const amountMinor = computed(() => Math.round(Number(form.amount) * 100))
const countryList = computed(() => form.countries.split(/[,\s]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))
const problems = computed(() => {
  const out: Record<string, string> = {}
  if (!(amountMinor.value >= 100)) out.amount = t('amount-invalid')
  if (!(endsAt.value.getTime() > startsAt.value.getTime()) || form.start < today()) out.dates = t('dates-invalid')
  if (countryList.value.some((c) => !/^[A-Z]{2}$/.test(c)) || !countryList.value.length) out.countries = t('countries-invalid')
  return out
})
const localMax = computed(() => (form.budgetKind === 'daily' ? amountMinor.value * days.value : amountMinor.value))
const dialogCurrency = computed(() => currencyOf(dialog.post?.accountId))
const shownMax = computed(() => (dialog.stage === 'review' && dialog.draft ? dialog.draft.maxSpend : localMax.value))
const overPromotionLimit = computed(() => policy.value.max_per_promotion != null && localMax.value > policy.value.max_per_promotion)
const needsApproval = computed(() => policy.value.approval_required)
const currencySymbol = computed(() => (new Intl.NumberFormat(undefined, { style: 'currency', currency: dialogCurrency.value }).formatToParts(0).find((p) => p.type === 'currency')?.value) || '$')
const activeDuration = computed(() => (DURATIONS.includes(days.value) ? days.value : 0))

function setDuration(n: number) { form.end = addDays(form.start, n - 1) }
watch(() => form.start, (s, old) => { if (old) { const span = Math.round((new Date(form.end + 'T12:00:00').getTime() - new Date(old + 'T12:00:00').getTime()) / DAY); form.end = addDays(s, Math.max(0, span)) } })
watch(() => form.ageMin, (v) => { if (form.ageMax < v) form.ageMax = v })
watch(() => form.ageMax, (v) => { if (form.ageMin > v) form.ageMin = v })

async function openDialog(post: any, ev?: Event) {
  opener = (ev?.currentTarget as HTMLElement) || null
  Object.assign(form, { objective: 'engagement', budgetKind: 'daily', amount: '10', start: today(), end: addDays(today(), 6), countries: 'US', ageMin: 18, ageMax: 65 })
  Object.assign(dialog, { open: true, post, stage: 'edit', draft: null, understood: false, busy: false, error: '' })
  document.body.style.overflow = 'hidden'
  await nextTick(); dialogEl.value?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
}
async function closeDialog() {
  if (dialog.busy) return
  const draft = dialog.draft
  dialog.open = false; document.body.style.overflow = ''
  opener?.focus()
  if (draft) await call('discard', { promotionId: draft.promotion.id }).catch(() => null)
}
async function review() {
  if (Object.keys(problems.value).length) return
  dialog.busy = true; dialog.error = ''
  try {
    dialog.draft = await call('draft', {
      deliveryId: dialog.post.deliveryId, objective: form.objective, budgetKind: form.budgetKind, budget: amountMinor.value,
      startsAt: startsAt.value.toISOString(), endsAt: endsAt.value.toISOString(),
      audience: { countries: countryList.value, ageMin: form.ageMin, ...(form.ageMax < 65 ? { ageMax: form.ageMax } : {}) },
    })
    dialog.stage = 'review'; dialog.understood = false
  } catch (e: any) { dialog.error = e.message } finally { dialog.busy = false }
}
async function backToEdit() {
  const draft = dialog.draft
  Object.assign(dialog, { stage: 'edit', draft: null, understood: false, error: '' })
  if (draft) await call('discard', { promotionId: draft.promotion.id }).catch(() => null)
}
async function confirm() {
  dialog.busy = true; dialog.error = ''
  try {
    const r = await call('confirm', { promotionId: dialog.draft.promotion.id, maxSpend: dialog.draft.maxSpend })
    dialog.draft = null; dialog.busy = false
    await closeDialog()
    notice.value = r.promotion?.status === 'awaiting_approval' ? t('sent-for-approval') : r.promotion?.status === 'failed' ? '' : t('started')
    if (r.promotion?.status === 'failed') error.value = r.promotion.last_error || ''
    await loadPromotions(); await sign(promotions.value.map((x) => x.post?.media))
    tab.value = 'promotions'; filter.value = 'all'
  } catch (e: any) { dialog.error = e.message; dialog.busy = false }
}
function onKey(e: KeyboardEvent) {
  if (!dialog.open) return
  if (e.key === 'Escape') { e.preventDefault(); closeDialog() }
  if (e.key === 'Tab' && dialogEl.value) {
    const f = [...dialogEl.value.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]
    if (!f.length) return
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus() }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus() }
  }
}

/* ---- promotions ---- */
const ENDED = ['finished', 'rejected', 'failed']
const filtered = computed(() => promotions.value.filter((p) => {
  if (accountFilter.value && p.account_id !== accountFilter.value) return false
  if (filter.value === 'running') return ['active', 'paused', 'submitting'].includes(p.status)
  if (filter.value === 'waiting') return p.status === 'awaiting_approval'
  if (filter.value === 'ended') return ENDED.includes(p.status)
  return p.status !== 'draft'
}))
const totals = computed(() => {
  const live = promotions.value.filter((p) => p.status !== 'draft')
  const spent = live.reduce((n, p) => n + Number(p.results?.spend || 0), 0)
  const committed = live.filter((p) => ['active', 'paused', 'awaiting_approval', 'submitting'].includes(p.status)).reduce((n, p) => n + Math.max(0, Number(p.max_spend ?? p.max_spend_now ?? 0) - Number(p.results?.spend || 0)), 0)
  return { running: live.filter((p) => p.status === 'active').length, waiting: live.filter((p) => p.status === 'awaiting_approval').length, spent, committed }
})
const spentShare = (p: any) => { const max = Number(p.max_spend ?? p.max_spend_now ?? 0); return max > 0 ? Math.min(100, (Number(p.results?.spend || 0) / max) * 100) : 0 }
async function act(p: any, action: string) {
  if (action === 'reject' && !window.confirm(t('reject-confirm'))) return
  busyId.value = p.id + action; error.value = ''; notice.value = ''
  try { await call(action, { promotionId: p.id }); await loadPromotions() } catch (e: any) { error.value = e.message } finally { busyId.value = '' }
}
function showWaiting() { tab.value = 'promotions'; filter.value = 'waiting' }
function showPromotionOf(deliveryId: string) { tab.value = 'promotions'; filter.value = 'all'; nextTick(() => document.getElementById('spp-p-' + runningFor(deliveryId)?.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' })) }

/* ---- tracking: conversions to Meta (openspec: meta-conversion-tracking) ---- */
const CONVERSIONS = ['signed_up', 'form_submitted', 'applied', 'booked', 'purchased', 'subscribed'] as const
const tracking = reactive<any>({ loaded: false, loading: false, saving: false, pixelId: '', token: '', hasToken: false, testEventCode: '', events: [...CONVERSIONS], status: null })
const trackingOn = computed(() => !!(tracking.pixelId && tracking.hasToken))
async function callTracking(action: string, fields: Record<string, unknown> = {}) {
  const { data, error: e } = await supabase!.functions.invoke('social-conversions', { body: { action, ...fields } })
  if (e || data?.error) {
    let message = data?.error || ''
    const ctx = (e as any)?.context
    if (!message && ctx && typeof ctx.json === 'function') { try { message = (await ctx.json()).error } catch { /* no body */ } }
    throw new Error(message || (e as any)?.message || 'Something went wrong.')
  }
  return data || {}
}
function takeTracking(r: any) { Object.assign(tracking, { loaded: true, pixelId: r.pixelId || '', hasToken: !!r.hasToken, testEventCode: r.testEventCode || '', events: r.events || [...CONVERSIONS], status: r.status || null, token: '' }) }
async function loadTracking() {
  if (tracking.loading) return
  tracking.loading = true
  try { takeTracking(await callTracking('settings')) } catch (e: any) { error.value = e.message } finally { tracking.loading = false }
}
async function saveTracking(extra: Record<string, unknown> = {}) {
  tracking.saving = true; error.value = ''; notice.value = ''
  try { takeTracking(await callTracking('save', { pixelId: tracking.pixelId.trim(), token: tracking.token.trim(), testEventCode: tracking.testEventCode.trim(), events: tracking.events, ...extra })); notice.value = t('tracking-saved') }
  catch (e: any) { error.value = e.message } finally { tracking.saving = false }
}
function toggleEvent(key: string) { tracking.events = tracking.events.includes(key) ? tracking.events.filter((e: string) => e !== key) : [...tracking.events, key] }
watch(tab, (v) => { if (v === 'tracking' && !tracking.loaded) loadTracking() })
const sinceShort = (iso: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/* ---- limits ---- */
const minorToField = (v: number | null) => (v == null ? '' : String(v / 100))
const limits = reactive({ maxPerPromotion: '', maxPerDay: '', approvalRequired: false, saving: false })
async function saveLimits() {
  limits.saving = true; error.value = ''; notice.value = ''
  const minor = (v: string) => (String(v).trim() === '' ? null : Math.round(Number(v) * 100))
  try { const r = await call('save_policy', { maxPerPromotion: minor(limits.maxPerPromotion), maxPerDay: minor(limits.maxPerDay), approvalRequired: limits.approvalRequired }); policy.value = r.policy; notice.value = t('saved') }
  catch (e: any) { error.value = e.message } finally { limits.saving = false }
}

watch(tab, () => { notice.value = ''; error.value = '' })
onMounted(() => { window.addEventListener('keydown', onKey); load() })
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' })
</script>

<template>
  <section class="spp" :aria-busy="loading">
    <div class="spp-top">
      <div class="spp-heading">
        <h2>{{ t('title') }}</h2>
        <p>{{ t('lead') }}</p>
      </div>
      <label v-if="promoAccounts.length > 1" class="spp-account-filter">
        <span class="spp-sr">{{ t('all-accounts') }}</span>
        <select v-model="accountFilter" class="spp-input">
          <option value="">{{ t('all-accounts') }}</option>
          <option v-for="a in promoAccounts" :key="a.id" :value="a.id">{{ a.name }} · @{{ a.username }}</option>
        </select>
      </label>
    </div>

    <nav class="spp-tabs" role="tablist">
      <button type="button" role="tab" :aria-selected="tab === 'posts'" :class="{ on: tab === 'posts' }" @click="tab = 'posts'">{{ t('tab-posts') }}<span v-if="posts.length" class="spp-count">{{ posts.length }}</span></button>
      <button type="button" role="tab" :aria-selected="tab === 'promotions'" :class="{ on: tab === 'promotions' }" @click="tab = 'promotions'">{{ t('tab-promotions') }}<span v-if="totals.waiting && canManage" class="spp-count spp-count-alert">{{ totals.waiting }}</span></button>
      <button v-if="canManage" type="button" role="tab" :aria-selected="tab === 'limits'" :class="{ on: tab === 'limits' }" @click="tab = 'limits'">{{ t('tab-limits') }}</button>
      <button v-if="canManage" type="button" role="tab" :aria-selected="tab === 'tracking'" :class="{ on: tab === 'tracking' }" @click="tab = 'tracking'">{{ t('tab-tracking') }}</button>
    </nav>

    <p v-if="notice" class="spp-flash spp-flash-ok" role="status">{{ notice }}</p>
    <p v-if="error" class="spp-flash spp-flash-bad" role="alert">{{ error }}</p>

    <div v-if="loading" class="spp-skeleton" aria-hidden="true"><i v-for="n in 6" :key="n" /></div>
    <div v-else-if="loadError" class="spp-empty">
      <p class="spp-flash spp-flash-bad" role="alert">{{ loadError }}</p>
      <button type="button" class="spp-btn" @click="load">{{ t('retry') }}</button>
    </div>

    <template v-else>
      <!-- the running totals, above both lists -->
      <dl v-if="promotions.some((p) => p.status !== 'draft') && tab !== 'limits' && tab !== 'tracking'" class="spp-stats">
        <div><dt>{{ t('summary-running') }}</dt><dd>{{ totals.running }}</dd></div>
        <div><dt>{{ t('summary-waiting') }}</dt><dd>{{ totals.waiting }}</dd></div>
        <div><dt>{{ t('summary-spent') }}</dt><dd>{{ money(totals.spent, currencyOf()) }}</dd></div>
        <div><dt>{{ t('summary-committed') }}</dt><dd>{{ money(totals.committed, currencyOf()) }}</dd></div>
      </dl>
      <div v-if="canManage && totals.waiting && tab !== 'promotions'" class="spp-banner">
        <span>{{ totals.waiting === 1 ? t('waiting-banner-one') : t('waiting-banner', { count: totals.waiting }) }}</span>
        <button type="button" class="spp-btn spp-btn-small" @click="showWaiting">{{ t('review-waiting') }}</button>
      </div>

      <!-- POSTS -->
      <div v-if="tab === 'posts'" role="tabpanel" class="spp-panel-body">
        <div v-for="a in needingAdAccount" :key="a.id" class="spp-banner spp-banner-setup">
          <template v-if="picker.accountId !== a.id">
            <span>{{ canManage ? t('ad-account-needed', { account: '@' + a.username }) : t('ad-account-needed-staff', { account: '@' + a.username }) }}</span>
            <button v-if="canManage" type="button" class="spp-btn spp-btn-primary spp-btn-small" @click="openPicker(a.id)">{{ t('ad-account-choose') }}</button>
          </template>
          <div v-else class="spp-picker">
            <p v-if="picker.loading" class="spp-muted">{{ t('ad-account-loading') }}</p>
            <p v-else-if="picker.error" class="spp-flash spp-flash-bad" role="alert">{{ picker.error }}</p>
            <p v-else-if="!picker.list.length" class="spp-muted">{{ t('ad-account-empty') }}</p>
            <label v-if="picker.list.length" class="spp-field spp-grow">
              <span>{{ t('ad-account-pick') }} · @{{ a.username }}</span>
              <select v-model="picker.choice" class="spp-input">
                <option v-for="x in picker.list" :key="x.externalId" :value="x.externalId">{{ x.name }} · {{ x.currency }}</option>
              </select>
            </label>
            <div class="spp-picker-actions">
              <button type="button" class="spp-btn spp-btn-small" @click="picker.accountId = ''">{{ t('dialog-close') }}</button>
              <button v-if="picker.list.length" type="button" class="spp-btn spp-btn-primary spp-btn-small" :disabled="picker.saving || !picker.choice" @click="choosePicked">{{ t('ad-account-use') }}</button>
            </div>
          </div>
        </div>

        <div v-if="!shownPosts.length" class="spp-empty">
          <h3>{{ t('posts-empty-title') }}</h3>
          <p>{{ t('posts-empty') }}</p>
        </div>
        <ul v-else class="spp-grid">
          <li v-for="p in shownPosts" :key="p.deliveryId" class="spp-card">
            <div class="spp-media">
              <img v-if="p.media?.kind === 'image' && previews[p.media.path]" :src="previews[p.media.path]" alt="" loading="lazy" />
              <video v-else-if="p.media?.kind === 'video' && previews[p.media.path]" :src="previews[p.media.path] + '#t=0.1'" muted playsinline preload="metadata" />
              <p v-else class="spp-media-text">{{ p.body || '—' }}</p>
              <span v-if="topEngagement > 0 && p.engagement === topEngagement" class="spp-tag">{{ t('most-engagement') }}</span>
              <span v-if="runningFor(p.deliveryId)" class="spp-tag spp-tag-live" :data-status="runningFor(p.deliveryId).status">{{ t('status-' + runningFor(p.deliveryId).status) }}</span>
            </div>
            <div class="spp-card-body">
              <p class="spp-excerpt">{{ p.body || '—' }}</p>
              <p class="spp-meta">{{ handle(p.accountId) }} · {{ shortDate(p.publishedAt) }}</p>
              <p class="spp-numbers">
                <span><b>{{ count(p.likes) }}</b> {{ t('likes') }}</span>
                <span><b>{{ count(p.comments) }}</b> {{ t('comments') }}</span>
                <span v-if="p.views != null"><b>{{ count(p.views) }}</b> {{ t('views') }}</span>
              </p>
            </div>
            <div class="spp-card-foot">
              <button v-if="runningFor(p.deliveryId)" type="button" class="spp-btn spp-btn-wide" @click="showPromotionOf(p.deliveryId)">{{ t('view-promotion') }}</button>
              <button v-else-if="accountOf(p.accountId)?.adAccount" type="button" class="spp-btn spp-btn-primary spp-btn-wide" @click="openDialog(p, $event)">{{ t('promote') }}</button>
              <button v-else-if="canManage" type="button" class="spp-btn spp-btn-wide" @click="choosePickerFromCard(p.accountId)">{{ t('ad-account-choose') }}</button>
              <p v-else class="spp-muted spp-card-note">{{ t('ad-account-needed-staff', { account: handle(p.accountId) }) }}</p>
            </div>
          </li>
        </ul>
      </div>

      <!-- PROMOTIONS -->
      <div v-else-if="tab === 'promotions'" role="tabpanel" class="spp-panel-body">
        <div v-if="!promotions.some((p) => p.status !== 'draft')" class="spp-empty">
          <h3>{{ t('promotions-empty-title') }}</h3>
          <p>{{ t('promotions-empty') }}</p>
        </div>
        <template v-else>
          <div class="spp-chips" role="group">
            <button v-for="f in (['all', 'running', 'waiting', 'ended'] as const)" :key="f" type="button" :class="{ on: filter === f }" :aria-pressed="filter === f" @click="filter = f">{{ t('filter-' + f) }}</button>
          </div>
          <p v-if="!filtered.length" class="spp-muted spp-pad">{{ t('filter-empty') }}</p>
          <ul class="spp-list">
            <li v-for="p in filtered" :id="'spp-p-' + p.id" :key="p.id" class="spp-item">
              <div class="spp-thumb">
                <img v-if="p.post?.media?.kind === 'image' && previews[p.post.media.path]" :src="previews[p.post.media.path]" alt="" loading="lazy" />
                <video v-else-if="p.post?.media?.kind === 'video' && previews[p.post.media.path]" :src="previews[p.post.media.path] + '#t=0.1'" muted playsinline preload="metadata" />
                <span v-else>{{ (p.post?.body || '—').slice(0, 60) }}</span>
              </div>
              <div class="spp-item-main">
                <div class="spp-item-head">
                  <span class="spp-status" :data-status="p.status">{{ t('status-' + p.status) }}</span>
                  <span class="spp-meta">{{ handle(p.account_id) }} · {{ t(p.objective === 'reach' ? 'objective-reach' : 'objective-engagement') }} · {{ shortDate(p.starts_at) }} – {{ shortDate(p.ends_at) }}</span>
                </div>
                <p class="spp-excerpt spp-excerpt-one">{{ p.post?.body || '—' }}</p>
                <div class="spp-spend">
                  <div class="spp-bar" role="progressbar" :aria-valuenow="Math.round(spentShare(p))" aria-valuemin="0" aria-valuemax="100"><i :style="{ width: spentShare(p) + '%' }" /></div>
                  <span>{{ t('spent-of', { spent: money(p.results?.spend ?? 0, p.currency), max: money(p.max_spend ?? p.max_spend_now, p.currency) }) }} · {{ p.budget_kind === 'daily' ? t('budget-per-day', { amount: money(p.budget, p.currency) }) : t('budget-in-total', { amount: money(p.budget, p.currency) }) }}</span>
                </div>
                <dl v-if="p.results" class="spp-results">
                  <div><dt>{{ t('impressions') }}</dt><dd>{{ count(p.results.impressions) }}</dd></div>
                  <div><dt>{{ t('reach') }}</dt><dd>{{ count(p.results.reach) }}</dd></div>
                  <div><dt>{{ t('clicks') }}</dt><dd>{{ count(p.results.clicks) }}</dd></div>
                  <!-- what Meta attributes to it, once there is any (openspec: meta-conversion-tracking) -->
                  <div v-if="p.results.conversions?.leads != null"><dt>{{ t('leads') }}</dt><dd>{{ count(p.results.conversions.leads) }}</dd></div>
                  <div v-if="p.results.conversions?.applications != null"><dt>{{ t('applications') }}</dt><dd>{{ count(p.results.conversions.applications) }}</dd></div>
                  <div v-if="p.results.conversions?.purchases != null"><dt>{{ t('purchases') }}</dt><dd>{{ count(p.results.conversions.purchases) }}<small v-if="p.results.conversions.purchaseValue != null" class="spp-dd-sub">{{ money(p.results.conversions.purchaseValue, p.currency) }}</small></dd></div>
                </dl>
                <p v-else-if="['active', 'paused'].includes(p.status)" class="spp-muted">{{ t('not-collected') }}</p>
                <p v-if="p.last_error && p.status === 'failed'" class="spp-flash spp-flash-bad">{{ p.last_error }}</p>
              </div>
              <div class="spp-item-actions">
                <button v-if="p.status === 'active'" type="button" class="spp-btn spp-btn-small" :disabled="!!busyId" @click="act(p, 'pause')">{{ t('pause') }}</button>
                <button v-if="p.status === 'paused'" type="button" class="spp-btn spp-btn-small" :disabled="!!busyId" @click="act(p, 'resume')">{{ t('resume') }}</button>
                <template v-if="p.status === 'awaiting_approval' && canManage">
                  <button type="button" class="spp-btn spp-btn-small spp-btn-primary" :disabled="!!busyId" @click="act(p, 'approve')">{{ t('approve') }}</button>
                  <button type="button" class="spp-btn spp-btn-small spp-btn-quiet" :disabled="!!busyId" @click="act(p, 'reject')">{{ t('reject') }}</button>
                </template>
              </div>
            </li>
          </ul>
        </template>
      </div>

      <!-- LIMITS -->
      <form v-else-if="tab === 'limits' && canManage" role="tabpanel" class="spp-limits" @submit.prevent="saveLimits">
        <div class="spp-heading">
          <h3>{{ t('limits-heading') }}</h3>
          <p>{{ t('limits-lead') }}</p>
        </div>
        <div class="spp-limit-fields">
          <label class="spp-field">
            <span>{{ t('max-per-promotion') }}</span>
            <span class="spp-money"><i>{{ currencyOf() }}</i><input v-model="limits.maxPerPromotion" class="spp-input" type="number" min="1" step="1" inputmode="numeric" :placeholder="t('no-limit')" /></span>
          </label>
          <label class="spp-field">
            <span>{{ t('max-per-day') }}</span>
            <span class="spp-money"><i>{{ currencyOf() }}</i><input v-model="limits.maxPerDay" class="spp-input" type="number" min="1" step="1" inputmode="numeric" :placeholder="t('no-limit')" /></span>
          </label>
        </div>
        <label class="spp-check">
          <input v-model="limits.approvalRequired" type="checkbox" />
          <span>{{ t('approval-required') }}</span>
        </label>
        <div><button type="submit" class="spp-btn spp-btn-primary" :disabled="limits.saving">{{ t('save-limits') }}</button></div>
      </form>

      <!-- TRACKING -->
      <form v-else-if="tab === 'tracking' && canManage" role="tabpanel" class="spp-limits spp-tracking" @submit.prevent="saveTracking()">
        <div class="spp-tracking-head">
          <div class="spp-heading">
            <h3>{{ t('tracking-heading') }}</h3>
            <p>{{ t('tracking-lead') }}</p>
          </div>
          <span v-if="tracking.loaded" class="spp-status" :data-status="trackingOn ? 'active' : 'draft'">{{ trackingOn ? t('tracking-on') : t('tracking-off') }}</span>
        </div>
        <div v-if="!tracking.loaded" class="spp-skeleton spp-skeleton-short" aria-hidden="true"><i v-for="n in 3" :key="n" /></div>
        <template v-else>
          <dl v-if="trackingOn || tracking.status?.sent || tracking.status?.failed" class="spp-stats spp-stats-tight">
            <div><dt>{{ t('tracking-sent') }}</dt><dd>{{ count(tracking.status?.sent ?? 0) }}</dd></div>
            <div><dt>{{ t('tracking-failed') }}</dt><dd :class="{ 'spp-bad': tracking.status?.failed }">{{ count(tracking.status?.failed ?? 0) }}</dd></div>
            <div><dt>{{ t('tracking-waiting') }}</dt><dd>{{ count(tracking.status?.queued ?? 0) }}</dd></div>
          </dl>
          <p v-if="tracking.status?.lastError" class="spp-flash spp-flash-bad spp-last-error"><b>{{ t('tracking-last-error') }}</b> {{ tracking.status.lastError.message }} <span class="spp-muted">· {{ tracking.status.lastError.event }} · {{ sinceShort(tracking.status.lastError.at) }}</span></p>
          <div class="spp-limit-fields">
            <label class="spp-field">
              <span>{{ t('pixel-id') }}</span>
              <input v-model="tracking.pixelId" class="spp-input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" :placeholder="t('pixel-id-placeholder')" />
              <small class="spp-help">{{ t('pixel-id-help') }}</small>
            </label>
            <label class="spp-field">
              <span>{{ t('capi-token') }}</span>
              <input v-model="tracking.token" class="spp-input" type="password" autocomplete="new-password" spellcheck="false" :placeholder="tracking.hasToken ? t('capi-token-saved') : t('capi-token-placeholder')" />
              <small class="spp-help">{{ t('capi-token-help') }}<template v-if="tracking.hasToken"> · <button type="button" class="spp-link" :disabled="tracking.saving" @click="saveTracking({ clearToken: true })">{{ t('capi-token-remove') }}</button></template></small>
            </label>
          </div>
          <fieldset class="spp-field spp-events">
            <legend>{{ t('events-to-send') }}</legend>
            <div class="spp-event-grid">
              <label v-for="e in CONVERSIONS" :key="e" class="spp-event" :class="{ on: tracking.events.includes(e) }">
                <input type="checkbox" :checked="tracking.events.includes(e)" @change="toggleEvent(e)" />
                <span><b>{{ t('event-' + e) }}</b><small>{{ t('event-' + e + '-meta') }}</small></span>
              </label>
            </div>
          </fieldset>
          <label class="spp-field spp-field-narrow">
            <span>{{ t('test-event-code') }}</span>
            <input v-model="tracking.testEventCode" class="spp-input" type="text" autocomplete="off" spellcheck="false" placeholder="TEST12345" />
            <small class="spp-help">{{ t('test-event-code-help') }}</small>
          </label>
          <p class="spp-note">{{ t('tracking-privacy') }}</p>
          <div><button type="submit" class="spp-btn spp-btn-primary" :disabled="tracking.saving">{{ t('save-tracking') }}</button></div>
        </template>
      </form>
    </template>

    <!-- THE PROMOTE DIALOG -->
    <Teleport to="body">
      <div v-if="dialog.open" class="spp-scrim" @click.self="closeDialog">
        <div ref="dialogEl" class="spp-dialog" role="dialog" aria-modal="true" aria-labelledby="spp-dialog-title">
          <div class="spp-dialog-head">
            <h3 id="spp-dialog-title">{{ t('dialog-title') }}</h3>
            <button type="button" class="spp-close" :aria-label="t('dialog-close')" @click="closeDialog"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg></button>
          </div>
          <div class="spp-dialog-body">
            <fieldset class="spp-form" :disabled="dialog.stage === 'review' || dialog.busy">
              <div class="spp-sec">
                <h4>{{ t('section-goal') }}</h4>
                <div class="spp-options">
                  <label class="spp-option" :class="{ on: form.objective === 'engagement' }"><input v-model="form.objective" data-autofocus type="radio" value="engagement" /><span><b>{{ t('objective-engagement') }}</b><small>{{ t('objective-engagement-hint') }}</small></span></label>
                  <label class="spp-option" :class="{ on: form.objective === 'reach' }"><input v-model="form.objective" type="radio" value="reach" /><span><b>{{ t('objective-reach') }}</b><small>{{ t('objective-reach-hint') }}</small></span></label>
                </div>
              </div>
              <div class="spp-sec">
                <h4>{{ t('section-audience') }}</h4>
                <label class="spp-field">
                  <span>{{ t('countries') }}</span>
                  <input v-model="form.countries" class="spp-input spp-mono" autocomplete="off" spellcheck="false" :aria-invalid="!!problems.countries" />
                  <small :class="{ 'spp-bad': problems.countries }">{{ problems.countries || t('countries-hint') }}</small>
                </label>
                <div class="spp-field">
                  <span>{{ t('age') }}</span>
                  <div class="spp-inline">
                    <select v-model.number="form.ageMin" class="spp-input" :aria-label="t('age')"><option v-for="a in AGES" :key="a" :value="a">{{ a }}</option></select>
                    <span class="spp-muted">{{ t('age-to') }}</span>
                    <select v-model.number="form.ageMax" class="spp-input" :aria-label="t('age-to')"><option v-for="a in AGES" :key="a" :value="a">{{ a === 65 ? t('age-any-max') : a }}</option></select>
                  </div>
                </div>
              </div>
              <div class="spp-sec">
                <h4>{{ t('section-budget') }}</h4>
                <div class="spp-segment" role="radiogroup">
                  <label :class="{ on: form.budgetKind === 'daily' }"><input v-model="form.budgetKind" type="radio" value="daily" />{{ t('budget-daily') }}</label>
                  <label :class="{ on: form.budgetKind === 'total' }"><input v-model="form.budgetKind" type="radio" value="total" />{{ t('budget-total') }}</label>
                </div>
                <label class="spp-field">
                  <span>{{ t('amount') }}</span>
                  <span class="spp-money"><i>{{ currencySymbol }}</i><input v-model="form.amount" class="spp-input spp-amount" type="number" min="1" step="1" inputmode="decimal" :aria-invalid="!!problems.amount" /></span>
                  <small v-if="problems.amount" class="spp-bad">{{ problems.amount }}</small>
                </label>
                <div class="spp-chips spp-chips-small" role="group" :aria-label="t('amount')">
                  <button v-for="a in AMOUNTS" :key="a" type="button" :class="{ on: Number(form.amount) === a }" @click="form.amount = String(a)">{{ money(a * 100, dialogCurrency) }}</button>
                </div>
                <div class="spp-dates">
                  <label class="spp-field"><span>{{ t('starts') }}</span><input v-model="form.start" class="spp-input" type="date" :min="today()" /></label>
                  <label class="spp-field"><span>{{ t('ends') }}</span><input v-model="form.end" class="spp-input" type="date" :min="form.start" :aria-invalid="!!problems.dates" /></label>
                </div>
                <small v-if="problems.dates" class="spp-bad">{{ problems.dates }}</small>
                <div class="spp-field">
                  <span>{{ t('duration') }}</span>
                  <div class="spp-chips spp-chips-small" role="group">
                    <button v-for="d in DURATIONS" :key="d" type="button" :class="{ on: activeDuration === d }" @click="setDuration(d)">{{ daysLabel(d) }}</button>
                  </div>
                </div>
              </div>
            </fieldset>

            <aside class="spp-side">
              <div class="spp-preview">
                <img v-if="dialog.post?.media?.kind === 'image' && previews[dialog.post.media.path]" :src="previews[dialog.post.media.path]" alt="" />
                <video v-else-if="dialog.post?.media?.kind === 'video' && previews[dialog.post.media.path]" :src="previews[dialog.post.media.path] + '#t=0.1'" muted playsinline preload="metadata" />
                <div class="spp-preview-text">
                  <b>{{ handle(dialog.post?.accountId) }}</b>
                  <p>{{ dialog.post?.body || '—' }}</p>
                </div>
              </div>
              <div class="spp-summary">
                <h4>{{ t('summary-heading') }}</h4>
                <p>{{ form.budgetKind === 'daily' ? t('summary-budget-daily', { amount: money(amountMinor || 0, dialogCurrency), days: daysLabel(days) }) : t('summary-budget-total', { amount: money(amountMinor || 0, dialogCurrency), days: daysLabel(days) }) }}</p>
                <p class="spp-muted">{{ t('summary-dates', { start: shortDate(startsAt.toISOString()), end: shortDate(endsAt.toISOString()) }) }} · {{ countryList.join(', ') }} · {{ form.ageMin }}–{{ form.ageMax === 65 ? t('age-any-max') : form.ageMax }}</p>
                <div class="spp-most">
                  <span>{{ t('summary-most') }}</span>
                  <strong>{{ money(shownMax || 0, dialogCurrency) }}</strong>
                </div>
                <p v-if="overPromotionLimit" class="spp-bad">{{ t('summary-over-limit', { amount: money(policy.max_per_promotion, dialogCurrency) }) }}</p>
                <p v-else-if="policy.max_per_promotion != null" class="spp-muted">{{ t('summary-limit-promotion', { amount: money(policy.max_per_promotion, dialogCurrency) }) }}</p>
                <p v-if="policy.max_per_day != null" class="spp-muted">{{ t('summary-limit-day', { amount: money(policy.max_per_day, dialogCurrency) }) }}</p>
                <p v-if="needsApproval" class="spp-muted">{{ t('summary-approval') }}</p>
                <p class="spp-muted">{{ accountOf(dialog.post?.accountId)?.adAccount ? t('ad-account-paid-by', { name: accountOf(dialog.post?.accountId).adAccount.name }) + '. ' : '' }}{{ t('summary-billing') }}</p>
              </div>
            </aside>
          </div>
          <div class="spp-dialog-foot">
            <p v-if="dialog.error" class="spp-flash spp-flash-bad" role="alert">{{ dialog.error }}</p>
            <label v-if="dialog.stage === 'review'" class="spp-check spp-understood">
              <input v-model="dialog.understood" type="checkbox" />
              <span>{{ t('confirm-line', { amount: money(dialog.draft?.maxSpend, dialogCurrency) }) }}</span>
            </label>
            <div class="spp-foot-actions">
              <span class="spp-foot-most">{{ t('summary-most') }} <b>{{ money(shownMax || 0, dialogCurrency) }}</b></span>
              <button v-if="dialog.stage === 'review'" type="button" class="spp-btn" :disabled="dialog.busy" @click="backToEdit">{{ t('edit') }}</button>
              <button v-else type="button" class="spp-btn" @click="closeDialog">{{ t('dialog-close') }}</button>
              <button v-if="dialog.stage === 'edit'" type="button" class="spp-btn spp-btn-primary" :disabled="dialog.busy || !!Object.keys(problems).length || overPromotionLimit" @click="review">{{ dialog.busy ? t('reviewing') : t('review') }}</button>
              <button v-else type="button" class="spp-btn spp-btn-primary" :disabled="dialog.busy || !dialog.understood" @click="confirm">{{ dialog.busy ? t('confirming') : needsApproval ? t('confirm-approval') : t('confirm') }}</button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.spp { display: grid; gap: 1rem; min-width: 0; padding: 0; color: var(--ink, #25241f) }
.spp-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0) }
.spp-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap }
.spp-heading h2, .spp-heading h3 { margin: 0; color: var(--ink, #25241f); font-size: 1.2rem; line-height: 1.3 }
.spp-heading p { margin: 0.3rem 0 0; color: var(--ink2, #77736b); max-width: 62ch; font-size: 0.9rem }
.spp-account-filter select { min-width: 14rem }
.spp-muted { color: var(--ink2, #77736b); margin: 0; font-size: 0.85rem }
.spp-bad { color: #b3261e; font-size: 0.82rem; margin: 0 }
.spp-pad { padding: 0.5rem 0 }

/* controls */
.spp-input, .spp select, .spp input[type='date'], .spp input[type='number'] { font: inherit; color: var(--ink, #25241f); background: var(--paper, #fffefa); border: 1px solid var(--line, #ded9cf); border-radius: 0.55rem; padding: 0.55rem 0.7rem; min-width: 0 }
.spp-input:focus-visible, .spp-btn:focus-visible, .spp-tabs button:focus-visible, .spp-chips button:focus-visible, .spp-option:focus-within, .spp-segment label:focus-within { outline: 2px solid var(--accent, #b65c45); outline-offset: 2px }
.spp-input[aria-invalid='true'] { border-color: #b3261e }
.spp-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.02em }
.spp-btn { font: inherit; font-weight: 600; font-size: 0.9rem; color: var(--ink, #25241f); background: var(--paper, #fffefa); border: 1px solid var(--line, #ded9cf); border-radius: 0.6rem; padding: 0.55rem 0.95rem; cursor: pointer; white-space: nowrap; transition: background 0.12s, border-color 0.12s }
.spp-btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--ink, #25241f) 35%, transparent) }
.spp-btn:disabled { opacity: 0.5; cursor: not-allowed }
.spp-btn-primary { color: var(--paper, #fffefa); background: var(--ink, #25241f); border-color: var(--ink, #25241f) }
.spp-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--ink, #25241f) 86%, var(--accent, #b65c45)) }
.spp-btn-quiet { background: transparent; border-color: transparent; color: var(--ink2, #77736b) }
.spp-btn-small { padding: 0.38rem 0.7rem; font-size: 0.82rem }
.spp-btn-wide { width: 100% }
.spp-field { display: grid; gap: 0.35rem; font-size: 0.82rem; color: var(--ink2, #77736b) }
.spp-field small { font-size: 0.78rem }
.spp-grow { flex: 1; min-width: 12rem }
.spp-inline { display: flex; align-items: center; gap: 0.5rem }
.spp-inline select { flex: 1 }
.spp-money { display: flex; align-items: stretch }
.spp-money i { font-style: normal; display: grid; place-items: center; padding: 0 0.7rem; border: 1px solid var(--line, #ded9cf); border-right: 0; border-radius: 0.55rem 0 0 0.55rem; color: var(--ink2, #77736b); background: color-mix(in srgb, var(--ink, #25241f) 4%, var(--paper, #fffefa)); font-size: 0.85rem }
.spp-money input { border-radius: 0 0.55rem 0.55rem 0; flex: 1; width: 100% }
.spp-amount { font-size: 1.15rem !important; font-weight: 600 }
.spp-check { display: flex; gap: 0.6rem; align-items: flex-start; font-size: 0.9rem; cursor: pointer }
.spp-check input { margin-top: 0.2rem; accent-color: var(--accent, #b65c45); width: 1rem; height: 1rem; flex: none }

/* tabs, chips */
.spp-tabs { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--line, #ded9cf); overflow-x: auto }
.spp-tabs button { font: inherit; font-weight: 600; font-size: 0.9rem; color: var(--ink2, #77736b); background: none; border: 0; border-bottom: 2px solid transparent; padding: 0.6rem 0.8rem; margin-bottom: -1px; cursor: pointer; display: inline-flex; align-items: center; gap: 0.45rem; white-space: nowrap }
.spp-tabs button.on { color: var(--ink, #25241f); border-bottom-color: var(--accent, #b65c45) }
.spp-count { font-size: 0.72rem; font-weight: 700; padding: 0.05rem 0.45rem; border-radius: 99px; background: color-mix(in srgb, var(--ink, #25241f) 9%, transparent); color: var(--ink2, #77736b) }
.spp-count-alert { background: var(--ink, #25241f); color: var(--paper, #fffefa) }
.spp-chips { display: flex; gap: 0.4rem; flex-wrap: wrap }
.spp-chips button { font: inherit; font-size: 0.84rem; font-weight: 600; color: var(--ink2, #77736b); background: var(--paper, #fffefa); border: 1px solid var(--line, #ded9cf); border-radius: 99px; padding: 0.35rem 0.8rem; cursor: pointer }
.spp-chips button.on { color: var(--ink, #25241f); border-color: var(--ink, #25241f); background: color-mix(in srgb, var(--ink, #25241f) 6%, var(--paper, #fffefa)) }
.spp-chips-small button { padding: 0.28rem 0.65rem; font-size: 0.8rem }

/* flashes, banners, empty, loading */
.spp-flash { margin: 0; padding: 0.6rem 0.8rem; border-radius: 0.6rem; font-size: 0.88rem }
.spp-flash-ok { background: color-mix(in srgb, #2f7d4f 12%, var(--paper, #fffefa)); color: color-mix(in srgb, #2f7d4f 80%, var(--ink, #25241f)) }
.spp-flash-bad { background: color-mix(in srgb, #b3261e 10%, var(--paper, #fffefa)); color: color-mix(in srgb, #b3261e 85%, var(--ink, #25241f)) }
.spp-banner { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; flex-wrap: wrap; padding: 0.75rem 0.9rem; border: 1px solid color-mix(in srgb, var(--accent, #b65c45) 35%, var(--line, #ded9cf)); background: color-mix(in srgb, var(--accent, #b65c45) 6%, var(--paper, #fffefa)); border-radius: 0.8rem; font-size: 0.9rem }
.spp-picker { display: flex; align-items: flex-end; gap: 0.7rem; flex-wrap: wrap; width: 100% }
.spp-picker-actions { display: flex; gap: 0.5rem }
.spp-empty { display: grid; justify-items: center; text-align: center; gap: 0.5rem; padding: 3rem 1rem; border: 1px dashed var(--line, #ded9cf); border-radius: 0.9rem }
.spp-empty h3 { margin: 0; font-size: 1.05rem }
.spp-empty p { margin: 0; color: var(--ink2, #77736b); max-width: 46ch }
.spp-skeleton { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 1rem }
.spp-skeleton i { height: 19rem; border-radius: 0.9rem; background: linear-gradient(90deg, color-mix(in srgb, var(--ink, #25241f) 5%, transparent), color-mix(in srgb, var(--ink, #25241f) 9%, transparent), color-mix(in srgb, var(--ink, #25241f) 5%, transparent)); background-size: 200% 100%; animation: spp-shimmer 1.3s linear infinite }
@keyframes spp-shimmer { to { background-position: -200% 0 } }
@media (prefers-reduced-motion: reduce) { .spp-skeleton i { animation: none } }

/* stats */
.spp-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0; margin: 0; border: 1px solid var(--line, #ded9cf); border-radius: 0.9rem; background: var(--paper, #fffefa); overflow: hidden }
.spp-stats div { padding: 0.8rem 1rem; border-left: 1px solid var(--line, #ded9cf) }
.spp-stats div:first-child { border-left: 0 }
.spp-stats dt { font-size: 0.78rem; color: var(--ink2, #77736b) }
.spp-stats dd { margin: 0.2rem 0 0; font-size: 1.35rem; font-weight: 700; font-variant-numeric: tabular-nums }
.spp-panel-body { display: grid; gap: 1rem; min-width: 0 }

/* post cards */
.spp-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 1rem }
.spp-card { display: flex; flex-direction: column; border: 1px solid var(--line, #ded9cf); border-radius: 0.9rem; background: var(--paper, #fffefa); overflow: hidden; min-width: 0 }
.spp-media { position: relative; aspect-ratio: 4 / 5; background: color-mix(in srgb, var(--ink, #25241f) 6%, var(--paper, #fffefa)); overflow: hidden }
.spp-media img, .spp-media video { width: 100%; height: 100%; object-fit: cover; display: block }
.spp-media-text { margin: 0; padding: 1.1rem; font-size: 1rem; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 9; -webkit-box-orient: vertical; overflow: hidden; color: var(--ink, #25241f) }
.spp-tag { position: absolute; top: 0.6rem; left: 0.6rem; font-size: 0.72rem; font-weight: 700; padding: 0.22rem 0.55rem; border-radius: 99px; background: rgba(20, 20, 18, 0.78); color: #fff; backdrop-filter: blur(4px) }
.spp-tag-live { left: auto; right: 0.6rem; background: #2f7d4f }
.spp-tag-live[data-status='awaiting_approval'], .spp-tag-live[data-status='submitting'] { background: #8a5a12 }
.spp-tag-live[data-status='paused'] { background: rgba(20, 20, 18, 0.78) }
.spp-card-body { padding: 0.8rem 0.9rem 0.4rem; display: grid; gap: 0.35rem; flex: 1 }
.spp-excerpt { margin: 0; font-size: 0.9rem; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden }
.spp-excerpt-one { -webkit-line-clamp: 1; color: var(--ink2, #77736b) }
.spp-meta { margin: 0; font-size: 0.8rem; color: var(--ink2, #77736b) }
.spp-numbers { margin: 0.15rem 0 0; display: flex; gap: 0.8rem; flex-wrap: wrap; font-size: 0.8rem; color: var(--ink2, #77736b) }
.spp-numbers b { color: var(--ink, #25241f); font-variant-numeric: tabular-nums }
.spp-card-foot { padding: 0.6rem 0.9rem 0.9rem }
.spp-card-note { font-size: 0.78rem; line-height: 1.35 }

/* promotions list */
.spp-list { list-style: none; margin: 0; padding: 0; display: grid; border: 1px solid var(--line, #ded9cf); border-radius: 0.9rem; background: var(--paper, #fffefa); overflow: hidden }
.spp-list:empty { display: none }
.spp-item { display: grid; grid-template-columns: 4.5rem minmax(0, 1fr) auto; gap: 1rem; padding: 1rem; border-top: 1px solid var(--line, #ded9cf); align-items: start }
.spp-item:first-child { border-top: 0 }
.spp-thumb { width: 4.5rem; aspect-ratio: 4 / 5; border-radius: 0.5rem; overflow: hidden; background: color-mix(in srgb, var(--ink, #25241f) 6%, var(--paper, #fffefa)); font-size: 0.62rem; line-height: 1.3; color: var(--ink2, #77736b) }
.spp-thumb img, .spp-thumb video { width: 100%; height: 100%; object-fit: cover; display: block }
.spp-thumb span { display: block; padding: 0.35rem }
.spp-item-main { display: grid; gap: 0.45rem; min-width: 0 }
.spp-item-head { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap }
.spp-status { font-size: 0.74rem; font-weight: 700; padding: 0.18rem 0.55rem; border-radius: 99px; background: color-mix(in srgb, var(--ink, #25241f) 8%, transparent); color: var(--ink2, #77736b) }
.spp-status[data-status='active'] { background: color-mix(in srgb, #2f7d4f 16%, transparent); color: color-mix(in srgb, #2f7d4f 85%, var(--ink, #25241f)) }
.spp-status[data-status='awaiting_approval'], .spp-status[data-status='submitting'] { background: color-mix(in srgb, #b7791f 18%, transparent); color: color-mix(in srgb, #b7791f 80%, var(--ink, #25241f)) }
.spp-status[data-status='failed'], .spp-status[data-status='rejected'] { background: color-mix(in srgb, #b3261e 14%, transparent); color: color-mix(in srgb, #b3261e 85%, var(--ink, #25241f)) }
.spp-spend { display: grid; gap: 0.3rem; font-size: 0.82rem; color: var(--ink2, #77736b); font-variant-numeric: tabular-nums }
.spp-bar { height: 0.4rem; border-radius: 99px; background: color-mix(in srgb, var(--ink, #25241f) 9%, transparent); overflow: hidden; max-width: 26rem }
.spp-bar i { display: block; height: 100%; background: var(--accent, #b65c45); border-radius: inherit; transition: width 0.3s }
.spp-results { display: flex; gap: 1.6rem; margin: 0.15rem 0 0; flex-wrap: wrap }
.spp-results dt { font-size: 0.74rem; color: var(--ink2, #77736b) }
.spp-results dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums }
.spp-item-actions { display: flex; gap: 0.4rem; flex-wrap: wrap; justify-content: flex-end }

/* limits */
.spp-limits { display: grid; gap: 1.1rem; max-width: 40rem; padding: 1.2rem; border: 1px solid var(--line, #ded9cf); border-radius: 0.9rem; background: var(--paper, #fffefa) }
.spp-limit-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; align-items: end }

/* tracking */
.spp-tracking { max-width: 46rem }
.spp-tracking-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem }
.spp-tracking .spp-limit-fields { align-items: start }
.spp-help { font-size: 0.78rem; color: var(--ink2, #77736b); line-height: 1.4; font-weight: 400 }
.spp-link { border: 0; background: none; padding: 0; font: inherit; color: var(--ink, #25241f); text-decoration: underline; text-underline-offset: 2px; cursor: pointer }
.spp-events { border: 0; margin: 0; padding: 0; min-width: 0 }
.spp-events legend { padding: 0; margin-bottom: 0.5rem; font-size: 0.86rem; font-weight: 600 }
.spp-event-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0.5rem }
.spp-event { display: flex; gap: 0.55rem; align-items: flex-start; padding: 0.65rem 0.7rem; border: 1px solid var(--line, #ded9cf); border-radius: 0.65rem; cursor: pointer }
.spp-event.on { border-color: var(--ink, #25241f) }
.spp-event input { margin-top: 0.15rem; accent-color: var(--ink, #25241f) }
.spp-event span { display: grid; gap: 0.1rem; min-width: 0 }
.spp-event b { font-size: 0.88rem }
.spp-event small { font-size: 0.74rem; color: var(--ink2, #77736b) }
.spp-field-narrow { max-width: 20rem }
.spp-note { margin: 0; font-size: 0.82rem; color: var(--ink2, #77736b); line-height: 1.45; padding: 0.7rem 0.8rem; border-radius: 0.6rem; background: color-mix(in srgb, var(--ink, #25241f) 4%, transparent) }
.spp-stats-tight { margin: 0 }
.spp-bad { color: var(--bad, #b3261e) }
.spp-last-error { margin: 0 }
.spp-dd-sub { display: block; font-size: 0.74rem; font-weight: 500; color: var(--ink2, #77736b) }
.spp-skeleton-short { min-height: 0 }
@media (max-width: 720px) { .spp-tracking .spp-limit-fields { grid-template-columns: 1fr } .spp-tracking-head { flex-direction: column } }

/* dialog */
.spp-scrim { position: fixed; inset: 0; z-index: 1000; background: rgba(15, 14, 12, 0.5); display: grid; place-items: center; padding: 1.5rem; animation: spp-fade 0.14s ease-out }
@keyframes spp-fade { from { opacity: 0 } }
.spp-dialog { width: min(60rem, 100%); max-height: min(52rem, calc(100vh - 3rem)); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: var(--paper, #fffefa); color: var(--ink, #25241f); border-radius: 1rem; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28); overflow: hidden }
.spp-dialog-head { display: flex; align-items: center; justify-content: space-between; padding: 1rem 1.2rem; border-bottom: 1px solid var(--line, #ded9cf) }
.spp-dialog-head h3 { margin: 0; font-size: 1.1rem }
.spp-close { width: 2.1rem; height: 2.1rem; display: grid; place-items: center; border: 0; background: none; border-radius: 0.5rem; cursor: pointer; color: var(--ink2, #77736b) }
.spp-close:hover { background: color-mix(in srgb, var(--ink, #25241f) 7%, transparent) }
.spp-close svg { width: 1.1rem; height: 1.1rem; stroke: currentColor; stroke-width: 1.8; fill: none; stroke-linecap: round }
.spp-dialog-body { display: grid; grid-template-columns: minmax(0, 1fr) 20rem; overflow: auto }
.spp-form { border: 0; margin: 0; padding: 1.2rem; display: grid; gap: 1.4rem; min-width: 0; align-content: start }
.spp-form:disabled { opacity: 0.6 }
.spp-sec { display: grid; gap: 0.75rem }
.spp-form h4, .spp-summary h4 { margin: 0; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink2, #77736b) }
.spp-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem }
.spp-option { display: flex; gap: 0.6rem; align-items: flex-start; padding: 0.8rem; border: 1px solid var(--line, #ded9cf); border-radius: 0.7rem; cursor: pointer }
.spp-option.on { border-color: var(--accent, #b65c45); background: color-mix(in srgb, var(--accent, #b65c45) 6%, var(--paper, #fffefa)) }
.spp-option input { margin-top: 0.2rem; accent-color: var(--accent, #b65c45) }
.spp-option span { display: grid; gap: 0.2rem }
.spp-option b { font-size: 0.92rem }
.spp-option small { font-size: 0.8rem; color: var(--ink2, #77736b); line-height: 1.35 }
.spp-segment { display: inline-grid; grid-auto-flow: column; justify-self: start; padding: 0.2rem; border-radius: 0.65rem; background: color-mix(in srgb, var(--ink, #25241f) 6%, var(--paper, #fffefa)) }
.spp-segment label { padding: 0.4rem 0.9rem; border-radius: 0.5rem; font-size: 0.86rem; font-weight: 600; color: var(--ink2, #77736b); cursor: pointer }
.spp-segment label.on { background: var(--paper, #fffefa); color: var(--ink, #25241f); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12) }
.spp-segment input { position: absolute; opacity: 0; pointer-events: none }
.spp-dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem }
.spp-side { padding: 1.2rem; display: grid; gap: 1rem; align-content: start; border-left: 1px solid var(--line, #ded9cf); background: color-mix(in srgb, var(--ink, #25241f) 2.5%, var(--paper, #fffefa)) }
.spp-preview { border: 1px solid var(--line, #ded9cf); border-radius: 0.75rem; overflow: hidden; background: var(--paper, #fffefa) }
.spp-preview img, .spp-preview video { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; display: block; max-height: 15rem }
.spp-preview-text { padding: 0.6rem 0.75rem; font-size: 0.82rem }
.spp-preview-text p { margin: 0.2rem 0 0; color: var(--ink2, #77736b); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden }
.spp-summary { display: grid; gap: 0.5rem }
.spp-summary p { margin: 0; font-size: 0.88rem }
.spp-summary .spp-muted { font-size: 0.8rem; line-height: 1.4 }
.spp-most { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; padding: 0.7rem 0; border-top: 1px solid var(--line, #ded9cf); border-bottom: 1px solid var(--line, #ded9cf) }
.spp-most span { font-size: 0.85rem; color: var(--ink2, #77736b) }
.spp-most strong { font-size: 1.5rem; font-variant-numeric: tabular-nums }
.spp-dialog-foot { display: grid; gap: 0.7rem; padding: 0.9rem 1.2rem; border-top: 1px solid var(--line, #ded9cf) }
.spp-understood { padding: 0.7rem 0.8rem; border-radius: 0.6rem; background: color-mix(in srgb, var(--accent, #b65c45) 7%, var(--paper, #fffefa)) }
.spp-foot-actions { display: flex; justify-content: flex-end; align-items: center; gap: 0.6rem }
.spp-foot-most { display: none; margin-right: auto; font-size: 0.82rem; color: var(--ink2, #77736b) }
.spp-foot-most b { display: block; font-size: 1.05rem; color: var(--ink, #25241f); font-variant-numeric: tabular-nums }

@media (max-width: 900px) {
  .spp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)) }
  .spp-stats div:nth-child(3) { border-left: 0 }
  .spp-stats div:nth-child(n + 3) { border-top: 1px solid var(--line, #ded9cf) }
  .spp-dialog-body { grid-template-columns: minmax(0, 1fr) }
  .spp-side { border-left: 0; border-top: 1px solid var(--line, #ded9cf) }
  .spp-foot-most { display: block }
  .spp-preview { display: grid; grid-template-columns: 5rem minmax(0, 1fr) }
  .spp-preview img, .spp-preview video { aspect-ratio: 4 / 5; max-height: none }
}
@media (max-width: 600px) {
  .spp-scrim { padding: 0; place-items: stretch }
  .spp-dialog { max-height: none; height: 100%; border-radius: 0 }
  .spp-options, .spp-limit-fields { grid-template-columns: minmax(0, 1fr) }
  .spp-item { grid-template-columns: 3.5rem minmax(0, 1fr) }
  .spp-thumb { width: 3.5rem }
  .spp-item-actions { grid-column: 2; justify-content: flex-start }
  .spp-results { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem }
  .spp-results dd { font-size: 0.95rem }
  .spp-grid { grid-template-columns: minmax(0, 1fr); gap: 0.7rem }
  .spp-card { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); grid-template-rows: 1fr auto }
  .spp-media { grid-row: 1 / span 2; aspect-ratio: auto; min-height: 9rem }
  .spp-media-text { font-size: 0.78rem; padding: 0.6rem; -webkit-line-clamp: 7 }
  .spp-tag { top: 0.4rem; left: 0.4rem; font-size: 0.64rem; padding: 0.15rem 0.4rem; max-width: calc(100% - 0.8rem); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
  .spp-tag-live { top: auto; bottom: 0.4rem; right: auto; left: 0.4rem }
  .spp-card-body { padding: 0.7rem 0.8rem 0.2rem }
  .spp-card-foot { padding: 0.5rem 0.8rem 0.8rem }
  .spp-numbers { gap: 0.6rem }
  .spp-account-filter, .spp-account-filter select { width: 100%; min-width: 0 }
  .spp-foot-actions .spp-btn { flex: 1 }
  .spp-foot-actions .spp-foot-most { flex: none }
  .spp-banner .spp-btn { width: 100% }
  .spp-tabs button { padding: 0.6rem 0.6rem }
}
</style>
