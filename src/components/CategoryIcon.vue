<script setup lang="ts">
import { Icon as VanIcon } from 'vant'
import 'vant/lib/icon/style'
import type { Category } from '../domain'
import { colorFor, iconFor } from '../categoryStyle'
defineProps<{ category?: Category }>()
</script>
<template>
  <span class="bill-icon" aria-hidden="true" :style="{ '--tone': colorFor(category) }">
    <svg v-if="iconFor(category) === 'meal'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 3v6a4 4 0 0 0 8 0V3M8 3v18M19 3q-4 5-4 11h4m0-11v18"/></svg>
    <VanIcon v-else :name="iconFor(category)" size="21" />
  </span>
</template>
<style scoped>
.bill-icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  color: var(--ink);
  background: var(--soft);
  background: color-mix(in srgb, var(--tone) 17%, var(--paper));
  color: color-mix(in srgb, var(--tone) 55%, var(--ink));
}
</style>
