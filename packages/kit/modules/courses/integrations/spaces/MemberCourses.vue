<script setup lang="ts">
/*
 * The courses somebody is taking, with how far they are: member_courses, which asks may_see_member first, so anybody
 * else is answered as somebody with nothing to show. Words from the theme's content/ui/courses.md (## member-panel).
 */
import { computed } from 'vue'
import { pageQuery } from 'platformkit/lib/page-data.js'
import WaitLines from 'platformkit/theme/components/WaitLines.vue'
import { supabase } from 'platformkit/lib/supabase.js'
import { us } from 'platformkit/lib/content.js'

const props = defineProps({ user: { type: String, default: '' }, mine: { type: Boolean, default: false } })
const W = computed(() => us('courses')['member-panel'].main)
/* awaited briefly, a placeholder holding its place until it answers (lib/page-data.ts, pageQuery); another person is another answer */
const who = computed(() => props.user)
const q = await pageQuery({ queryKey: ['member_courses', who], enabled: computed(() => !!who.value),
  queryFn: async () => { const { data } = await supabase!.rpc('member_courses', { p_user: who.value }); return data || [] } })
const rows = computed<any[]>(() => (q.data.value as any[]) || [])
const done = computed(() => !!who.value && q.isFetched.value)
const fill = (t: any, m: { [x: string]: any }) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => (m[k] == null ? '' : String(m[k])))
</script>

<template>
  <ul v-if="rows.length" class="mb">
    <li v-for="r in rows" :key="r.slug">
      <b><a :href="'/courses/' + r.slug">{{ r.title }}</a></b>
      <i>{{ r.completed_at ? W.finished : fill(W.progress, { done: r.done, total: r.total }) }}</i>
    </li>
  </ul>
  <p v-else-if="done" class="su-quiet">{{ W[mine ? 'empty-mine' : 'empty-theirs'] }}</p>
  <WaitLines v-else-if="who" :lines="2" />
</template>

<style scoped>
.mb { list-style: none; margin: 0; padding: 0; display: grid; gap: .45rem; }
.mb li { display: flex; justify-content: space-between; gap: .75rem; align-items: baseline; }
.mb b { font-weight: 600; }
.mb b a { color: inherit; text-decoration: none; }
.mb i { font-style: normal; font-size: .8rem; opacity: .65; white-space: nowrap; }
</style>
