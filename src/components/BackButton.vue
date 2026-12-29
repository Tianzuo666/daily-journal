<script setup lang="ts">
import { Icon as VanIcon } from 'vant'
import 'vant/lib/icon/style'
defineProps<{ label?: string }>()
</script>

<template>
  <button type="button" class="icon-button" :aria-label="label || '返回'">
    <VanIcon name="arrow-left" size="20" aria-hidden="true" />
  </button>
</template>
