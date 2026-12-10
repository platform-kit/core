<script setup lang="ts">
/*
 * What somebody has read: the books and articles they have opened, most recent first. A panel of
 * the member card's private half — it is drawn only where the database has already said this
 * reader may see it, and its own read asks the same rule again before answering, so the guard is
 * never only the surface's.
 * Words from the theme's content/ui/spaces.md (## member-panels), which a site rewords in its own.
 */
import { computed } from 'vue'
import { pageQuery } from 'platformkit/lib/page-data.js'
import WaitLines from 'platformkit/theme/components/WaitLines.vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { us } from 'platformkit/lib/content.js'

const props = defineProps({ user: { type: String, default: '' }, mine: { type: Boolean, default: false } })
const W = computed(() => us('spaces')['member-panels'].main)
/* awaited briefly, a placeholder holding its place until it answers (lib/page-data.ts, pageQuery); another person is another answer */
const who = computed(() => props.user)
const q = await pageQuery({ queryKey: ['member_read', who], enabled: computed(() => !!who.value),
  queryFn: async () => { const { data } = await supabase!.rpc('member_read', { p_user: who.value }); return data || [] } })
const rows = computed<any[]>(() => (q.data.value as any[]) || [])
const done = computed(() => !!who.value && q.isFetched.value)

const when = (v: string|number|Date) => {
  const d = new Date(v)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
</script>

<template>
  <ul v-if="rows.length" class="mr">
    <li v-for="r in rows" :key="r.kind + ':' + r.id">
      <b>{{ r.title || r.id }}</b>
      <i>{{ when(r.last_at) }}</i>
    </li>
  </ul>
  <p v-else-if="done" class="su-quiet">{{ W[mine ? 'read-none-own' : 'read-none'] }}</p>
  <WaitLines v-else-if="who" :lines="2" />
</template>

<style scoped>
/* the site's global stylesheet styles bare elements; these say what they want instead */
.mr { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px }
.mr li { display: flex; align-items: baseline; gap: 10px; padding: 5px 0 }
.mr b { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 500; color: var(--ink2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.mr i { flex: none; font-style: normal; font-family: var(--m); font-size: 10.5px; color: var(--ink3) }
</style>
