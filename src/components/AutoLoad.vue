<script setup lang="ts">
import { nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { List as VanList, type ListInstance } from 'vant'
import 'vant/lib/list/style'

const props = defineProps<{ finished: boolean; disabled?: boolean }>()
const emit = defineEmits<{ load: [] }>()
const loading = ref(false), list = ref<ListInstance>(), anchor = ref<HTMLElement>()
let observer: ResizeObserver | undefined

// 父页同步增加可见数量，等 DOM 更新后解锁下一次触底检查。
async function load() {
  if (props.finished || props.disabled) return
  loading.value = true
  emit('load')
  await nextTick()
  loading.value = false
}
async function check() {
  await nextTick()
  list.value?.check()
}
// 弹窗、原生折叠区和缓存页面重新显示时补一次检查。
onMounted(() => {
  observer = new ResizeObserver(() => { void check() })
  if (anchor.value) observer.observe(anchor.value)
})
onActivated(check)
onBeforeUnmount(() => observer?.disconnect())
watch([() => props.finished, () => props.disabled], check, { flush: 'post' })
</script>

<template>
  <div ref="anchor" class="auto-load">
    <VanList ref="list" :loading="loading" :finished="finished" :disabled="disabled"
      :offset="80" loading-text="加载中…" @load="load" />
  </div>
</template>

<style scoped>
.auto-load { min-height: 1px; }
</style>
