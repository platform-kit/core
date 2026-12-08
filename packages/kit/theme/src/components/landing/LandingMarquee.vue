<script setup lang="ts">
import type { PropType } from 'vue'
/* the moving line between the hero and the rest: benefits and qualifiers taking turns, from the
   page's markdown (the arrays are zipped, so keep them the same length). The default slot lets a
   look's skin replace the band. */
import { computed } from 'vue'
const props = defineProps({
  benefits: { type: Array as PropType<any[]>, default: () => ['Read anywhere', 'Keep your place', 'Learn by chapter', 'Ask a coach'] },
  qualifiers: { type: Array as PropType<any[]>, default: () => ['Free to start', 'No credit card', 'Cancel anytime', 'Private & secure'] },
})
/* drawn twice, so the -50% loop is seamless; the effects module animates it. Drawn with the page, so the band is
   full from the first paint (it was filled after the app started, and stood empty until then) */
const items = computed(() => {
  const out: Array<{ text: string; q: boolean }> = []
  for (let i = 0; i < Math.min(props.benefits.length, props.qualifiers.length); i++) out.push({ text: String(props.benefits[i]), q: false }, { text: String(props.qualifiers[i]), q: true })
  return [...out, ...out]
})
</script>

<template>
  <slot :benefits="benefits" :qualifiers="qualifiers">
    <div class="lpmq" aria-hidden="true"><div class="lpmqi" id="lpmq"><span v-for="(m, i) in items" :key="i" :class="{ lpmqq: m.q }" v-html="m.text"></span></div></div>
  </slot>
</template>
