<script setup lang="ts">
import type { PropType } from 'vue'
/* A person in a conversation, drawn as the community draws everybody (SpaceAvatar): the picture they chose, else the face drawn
   from their own seed, never two letters in a circle (openspec: community-places-one-look). A caller with the person's record
   passes it, so the face survives a rename; one with only a name gets the face drawn from the name. */
import SpaceAvatar from '../spaces/SpaceAvatar.vue'

defineProps({
  name: { type: String, default: '' },
  size: { type: Number, default: 36 },
  person: { type: Object as PropType<any>, default: null },
  src: { type: String, default: '' },
  /* a coach: kept for the callers that say so; the face is the same */
  coach: { type: Boolean, default: false },
})
</script>

<template>
  <SpaceAvatar :name="name" :size="size" :person="person" :src="src || (person && (person.avatar_url || person.avatar)) || ''" />
</template>
