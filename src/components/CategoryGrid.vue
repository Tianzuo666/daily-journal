<script setup lang="ts">
import AutoLoad from './AutoLoad.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Grid as VanGrid, GridItem as VanGridItem, Icon as VanIcon, Popup as VanPopup, Search as VanSearch } from 'vant'
import 'vant/lib/grid/style'
import 'vant/lib/grid-item/style'
import 'vant/lib/search/style'
import { useJournal } from '../stores/journal'
import type { EntryType } from '../domain'
import CategoryIcon from './CategoryIcon.vue'
import BackButton from './BackButton.vue'

const props = defineProps<{ type: EntryType; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()
const store = useJournal(), open = ref(false), keyword = ref('')
const strip = ref<HTMLElement>(), categoryLimit = ref(40)

// 点击分类不改变排列，最近使用顺序在账单保存后更新。
const categories = computed(() => {
  const recent = store.data.recent[props.type]
  const rank = new Map(recent.map((id, index) => [id, index]))
  return store.data.categories.filter(c => c.type === props.type)
    .sort((a, b) => (rank.get(a.id) ?? recent.length) - (rank.get(b.id) ?? recent.length) || a.position - b.position)
})
// 横排只保留常用项及当前项，完整分类通过搜索弹层访问。
const quickCategories = computed(() => {
  const first = categories.value.slice(0, 8)
  const selected = categories.value.find(c => c.id === props.modelValue)
  return selected && !first.some(c => c.id === selected.id) ? [...first.slice(0, 7), selected] : first
})
watch(keyword, () => { categoryLimit.value = 40 })
const matches = computed(() => {
  const text = keyword.value.trim().toLocaleLowerCase()
  return categories.value.filter(c => c.name.toLocaleLowerCase().includes(text))
})

// 只滚动横向分类条，避免选择后整张表单跟着上下跳动。
async function revealSelected() {
  await nextTick()
  const container = strip.value
  if (!container) return
  const selected = Array.from(container.children).find(el => (el as HTMLElement).dataset.id === props.modelValue) as HTMLElement | undefined
  if (!selected) return
  const offset = selected.getBoundingClientRect().left - container.getBoundingClientRect().left
  if (offset < 0) container.scrollLeft += offset
  else if (offset + selected.offsetWidth > container.clientWidth) container.scrollLeft += offset + selected.offsetWidth - container.clientWidth
}
watch([() => props.modelValue, () => categories.value.map(c => c.id).join(',')], revealSelected, { immediate: true })

function show() {
  categoryLimit.value = 40
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  keyword.value = ''
  open.value = true
}
function choose(id: string) {
  emit('update:modelValue', id)
  open.value = false
  void revealSelected()
}

// 子组件挂载时注册，让返回键先关闭分类弹层，再交给模板或账单。
function back(event: Event) {
  if (!open.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
  open.value = false
}
onMounted(() => window.addEventListener('journal-back', back, true))
onUnmounted(() => window.removeEventListener('journal-back', back, true))
</script>

<template>
  <div class="category-select" role="group" aria-label="分类">
    <p v-if="!categories.length" class="field-error">请先在设置中添加{{ type === 'income' ? '收入' : '支出' }}分类</p>
    <div v-else class="category-row-scroll">
      <div ref="strip" class="category-strip" aria-label="分类，可左右滑动">
        <button v-for="category in quickCategories" :key="category.id" type="button" :data-id="category.id"
          class="category-chip" :aria-pressed="modelValue === category.id" @click="choose(category.id)">
          <CategoryIcon :category="category" />
          <span class="choice-name">{{ category.name }}</span>
          <VanIcon v-if="modelValue === category.id" name="success" aria-hidden="true" />
        </button>
      </div>
      <button type="button" class="all-categories" aria-haspopup="dialog" :aria-expanded="open" @click="show">
        全部 <VanIcon name="arrow" aria-hidden="true" />
      </button>
    </div>
  </div>
  <VanPopup v-model:show="open" teleport="body" round position="bottom" :close-on-popstate="false">
    <section v-if="open" class="category-sheet" aria-label="全部分类">
      <header class="row subpage-header">
        <BackButton @click="open = false" />
        <h2>全部{{ type === 'income' ? '收入' : '支出' }}分类</h2>
      </header>
      <VanSearch v-model="keyword" shape="round" placeholder="搜索分类" aria-label="搜索分类" />
      <div class="category-results">
        <VanGrid :column-num="4" :border="false" :gutter="6">
          <VanGridItem v-for="category in matches.slice(0, categoryLimit)" :key="category.id">
            <button type="button" class="category-choice" :aria-pressed="modelValue === category.id" @click="choose(category.id)">
              <CategoryIcon :category="category" />
              <span class="choice-name">{{ category.name }}</span>
              <VanIcon v-if="modelValue === category.id" class="choice-check" name="success" aria-hidden="true" />
            </button>
          </VanGridItem>
        </VanGrid>
        <AutoLoad :finished="!(matches.length > categoryLimit)" @load="categoryLimit += 40" />
        <p v-if="!matches.length" class="empty">没有找到相关分类</p>
      </div>
    </section>
  </VanPopup>
</template>

<style scoped>
.category-select { min-width: 0; }
.category-row-scroll { display: flex; align-items: center; gap: 8px; min-width: 0; }
.category-strip {
  display: flex;
  gap: 8px;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  padding: 2px 0 6px;
}
.category-strip::-webkit-scrollbar { display: none; }
.category-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 6px;
  max-width: 170px;
  min-height: 44px;
  padding: 5px 9px;
  border: 1px solid var(--line);
  border-radius: 12px;
  font-size: 13px;
  background: var(--paper);
}
.category-chip :deep(.bill-icon) { width: 26px; height: 26px; border-radius: 8px; }
.category-chip[aria-pressed=true], .category-choice[aria-pressed=true] {
  background: var(--soft);
  border-color: var(--onSoft);
  color: var(--onSoft);
  font-weight: 600;
}
.all-categories { display: flex; align-items: center; gap: 2px; flex: none; min-height: 44px; padding: 0 4px; color: var(--onSoft); font-size: 13px; }
.category-sheet {
  display: flex;
  flex-direction: column;
  max-height: 82dvh;
  padding: 14px 16px max(14px, env(safe-area-inset-bottom));
  background: var(--paper);
  --van-grid-item-content-padding: 0;
  --van-grid-item-content-background: transparent;
}
.category-results { overflow-y: auto; min-height: 0; overscroll-behavior: contain; }
.category-choice {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  position: relative;
  gap: 4px;
  width: 100%;
  padding: 8px 3px;
  border: 1px solid transparent;
  border-radius: 12px;
  font-size: 13px;
}
.choice-check { position: absolute; top: 4px; right: 4px; }
.choice-name { min-width: 0; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
