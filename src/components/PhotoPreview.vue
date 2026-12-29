<script setup lang="ts">
import { ref, watch } from 'vue'
import { ImagePreview as VanImagePreview } from 'vant'
import 'vant/lib/image-preview/style'
import type { Attachment } from '../domain'
import { imageUrl } from '../native'
import { useJournal } from '../stores/journal'

const store = useJournal()
const visible = ref(false), urls = ref<string[]>([]), start = ref(0)

// 预览只读取当前组的本地图片，文件的新增和清理由调用页管理。
function open(images: Attachment[], index: number) {
  urls.value = images.map(image => imageUrl(store.imageDirectory, image.file))
  start.value = index
  visible.value = true
}
defineExpose({ open })

// 优先关闭预览，避免安卓返回键同时关闭账单或退出记录编辑。
watch(visible, (shown, _, onCleanup) => {
  if (!shown) return
  function back(event: Event) {
    event.preventDefault()
    event.stopImmediatePropagation()
    visible.value = false
  }
  window.addEventListener('journal-back', back, true)
  onCleanup(() => window.removeEventListener('journal-back', back, true))
}, { flush: 'sync' })
</script>

<template>
  <VanImagePreview v-model:show="visible" :images="urls" :start-position="start" teleport="body"
    :loop="false" closeable close-icon-position="top-left" :close-on-popstate="false"
    @closed="urls = []" />
</template>
