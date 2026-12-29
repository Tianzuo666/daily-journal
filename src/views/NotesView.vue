<script setup lang="ts">
import AutoLoad from '../components/AutoLoad.vue'
import { Search as VanSearch, Collapse as VanCollapse, CollapseItem as VanCollapseItem, Icon as VanIcon } from 'vant'
import 'vant/lib/collapse/style'
import 'vant/lib/collapse-item/style'
import { Checkbox as VanCheckbox } from 'vant'
import SelectField from '../components/SelectField.vue'
import DateField from '../components/DateField.vue'
import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Sortable from 'sortablejs'
import { useJournal, errorMessage } from '../stores/journal'
import { orderedNotes, noteDate, type Note } from '../domain'
import RecordCalendar from '../components/RecordCalendar.vue'
import SearchExcerpt from '../components/SearchExcerpt.vue'

defineOptions({ name: 'NotesView' })
const store = useJournal(), router = useRouter(), keyword = ref('')
const mode = ref<'list' | 'calendar'>('list'), sorting = ref<'manual' | 'date' | 'modified'>('manual'), from = ref(''), to = ref(''), hasImages = ref(false), hasTodo = ref(false)
const filterPanels = ref<string[]>([])
const filterCount = computed(() => Number(!!(from.value || to.value)) + Number(hasImages.value) + Number(hasTodo.value) + Number(sorting.value !== 'manual'))
const filtered = computed(() => !!(keyword.value.trim() || from.value || to.value || hasImages.value || hasTodo.value))
const draggable = computed(() => mode.value === 'list' && sorting.value === 'manual' && !filtered.value)
const matches = computed(() => store.data.notes.filter(n => {
  const q = keyword.value.trim().toLocaleLowerCase()
  const text = q ? `${n.title}\n${n.body}\n${n.todos.map(t => t.text).join('\n')}`.toLocaleLowerCase() : ''
  return !n.deletedAt && (!q || text.includes(q)) && (!from.value || noteDate(n) >= from.value) && (!to.value || noteDate(n) <= to.value) && (!hasImages.value || n.images.length > 0) && (!hasTodo.value || n.todos.some(t => !t.done))
}))
function group(pinned: boolean) { const notes = orderedNotes(matches.value, pinned); if (sorting.value === 'date') notes.sort((a, b) => noteDate(b).localeCompare(noteDate(a)) || b.createdAt - a.createdAt); if (sorting.value === 'modified') notes.sort((a, b) => b.updatedAt - a.updatedAt); return notes }
// 搜索或排序变化时重置批次，新增内容不丢失已有加载位置。
const noteLimit = ref(60)
watch([keyword, sorting, from, to, hasImages, hasTodo], () => { noteLimit.value = 60 })
const pinned = computed(() => group(true)), regular = computed(() => group(false))
const shownPinned = computed(() => pinned.value.slice(0, noteLimit.value))
const shownRegular = computed(() => regular.value.slice(0, Math.max(0, noteLimit.value - pinned.value.length)))
function clearFilters() { keyword.value = ''; from.value = ''; to.value = ''; hasImages.value = false; hasTodo.value = false }
// 搜索摘要定位到命中的正文或待办，较长正文后半段也能看到匹配上下文。
function excerpt(note: Note) {
  const text = keyword.value.trim() ? `${note.body}\n${note.todos.map(t => t.text).join('\n')}`.trim() : note.body
  const index = keyword.value.trim() ? text.toLocaleLowerCase().indexOf(keyword.value.trim().toLocaleLowerCase()) : 0
  const start = Math.max(0, index - 24), end = start + Math.max(90, keyword.value.trim().length)
  return `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}
const pinnedList = ref<HTMLElement>(), regularList = ref<HTMLElement>()
let sortables: Sortable[] = [], active = false
const stop = () => { sortables.forEach(sortable => sortable.destroy()); sortables = [] }
async function bindSort() {
  await nextTick(); stop()
  if (!active || mode.value !== 'list') return
  for (const [element, isPinned] of [[pinnedList.value, true], [regularList.value, false]] as const) {
    if (!element) continue
    sortables.push(Sortable.create(element, {
      handle: '.drag-handle', animation: 150, delay: 160, delayOnTouchOnly: true, touchStartThreshold: 4,
      ghostClass: 'drag-ghost', chosenClass: 'drag-chosen', disabled: !draggable.value, draggable: '.note-card',
      onEnd(event) {
        const order = [...element.children].map(child => (child as HTMLElement).dataset.id!)
        // 交回 Vue 管理 DOM，数据库保存成功后再通过数据更新显示顺序。
        event.item.remove(); element.insertBefore(event.item, element.children[event.oldIndex ?? 0] ?? null)
        if (event.oldIndex === event.newIndex) return
        // 将可见组的排序与隐藏尾部拼接，避免分批展示丢掉未加载记录。
        const group = isPinned ? pinned.value : regular.value
        void store.reorder(isPinned, [...order, ...group.filter(n => !order.includes(n.id)).map(n => n.id)]).catch(error => store.notify(errorMessage(error)))
      },
    }))
  }
}
watch([() => pinned.value.map(n => n.id).join(','), () => regular.value.map(n => n.id).join(','), draggable, mode, noteLimit], bindSort)
onActivated(() => { active = true; void bindSort() }); onDeactivated(() => { active = false; stop() }); onUnmounted(stop)
async function pin(noteId: string) { try { await store.togglePin(noteId) } catch (error) { store.notify(errorMessage(error)) } }
async function move(noteId: string, direction: number, isPinned: boolean) {
  const group = (isPinned ? pinned.value : regular.value).map(n => n.id), index = group.indexOf(noteId), target = index + direction
  if (target < 0 || target >= group.length || !draggable.value) return
  ;[group[index], group[target]] = [group[target], group[index]]
  try { await store.reorder(isPinned, group) } catch (error) { store.notify(errorMessage(error)) }
}
</script>

<template>
  <header class="page-header"><div><h1>我的记录</h1><p class="muted">{{ store.data.notes.filter(n => !n.deletedAt).length }} 篇 · {{ store.data.notes.filter(n => n.pinned && !n.deletedAt).length }} 篇置顶</p></div><button class="icon-button" aria-label="新增记录" @click="router.push('/notes/new')">＋</button></header>
  <div class="segmented"><button :class="{ active: mode === 'list' }" @click="mode = 'list'">列表</button><button :class="{ active: mode === 'calendar' }" @click="mode = 'calendar'">日历</button></div>
  <RecordCalendar v-if="mode === 'calendar'" />
  <template v-else>
  <section class="record-search" aria-label="搜索与筛选">
    <VanSearch v-model="keyword" shape="round" placeholder="搜索标题、正文和待办" aria-label="搜索记录" show-action>
      <template #action>
        <button type="button" class="record-filter-toggle" :class="{ active: filterCount || filterPanels.length }"
          :aria-expanded="!!filterPanels.length" aria-controls="record-filter-options"
          @click="filterPanels = filterPanels.length ? [] : ['filters']">
          筛选{{ filterCount ? ' ' + filterCount : '' }}
          <VanIcon :name="filterPanels.length ? 'arrow-up' : 'arrow-down'" aria-hidden="true" />
        </button>
      </template>
    </VanSearch>
    <VanCollapse v-model="filterPanels" :border="false" class="record-filter-collapse">
      <VanCollapseItem name="filters" title="更多筛选" :border="false">
        <div id="record-filter-options" class="stack">
          <SelectField v-model="sorting" label="排序" :options="[{value:'manual',text:'手动排序'},{value:'date',text:'记录日期倒序'},{value:'modified',text:'最近修改'}]" />
          <DateField v-model="from" v-model:end="to" range label="记录日期" />
          <p v-if="from && to && from > to" class="field-error">结束日期不能早于开始日期</p>
          <div class="row wrap">
            <VanCheckbox v-model="hasImages" shape="square">有图片</VanCheckbox>
            <VanCheckbox v-model="hasTodo" shape="square">含未完成待办</VanCheckbox>
          </div>
          <div class="pair">
            <button type="button" class="secondary" @click="clearFilters(); sorting = 'manual'">清空筛选</button>
            <button type="button" class="primary" @click="filterPanels = []">收起 · {{ matches.length }} 篇</button>
          </div>
        </div>
      </VanCollapseItem>
    </VanCollapse>
  </section>
  <p class="muted" style="margin-top:15px">{{ draggable ? '置顶优先 · 拖动手柄调整组内顺序' : '置顶优先 · 当前视图不支持拖拽' }} · {{ matches.length }} 篇</p>
  <div v-if="pinned.length" class="group-label">置顶 · {{ pinned.length }}</div>
  <div ref="pinnedList" class="note-list" :class="{ searching: !draggable }">
    <article v-for="note in shownPinned" :key="note.id" class="note-card" :data-id="note.id">
      <button class="note-open" @click="router.push(`/notes/${note.id}`)"><h2><SearchExcerpt :text="note.title || '无标题记录'" :keyword="keyword" /></h2><p v-if="note.body || keyword.trim() && note.todos.length" class="excerpt"><SearchExcerpt :text="excerpt(note)" :keyword="keyword" /></p><p v-if="note.todos.length" class="muted">{{ note.todos.filter(t => t.done).length }}/{{ note.todos.length }} 项待办完成</p><p v-if="note.images.length" class="muted">{{ note.images.length }} 张图片</p><p class="metadata">{{ noteDate(note) }}</p></button>
      <button class="pin-button active" aria-label="取消置顶" @click="pin(note.id)">取消</button><button class="drag-handle" aria-label="拖动排序，方向键可上下移动" @keydown.up.prevent="move(note.id, -1, true)" @keydown.down.prevent="move(note.id, 1, true)">⠿</button>
    </article>
  </div>
  <div v-if="shownRegular.length" class="group-label">其他记录 · {{ regular.length }}</div>
  <div ref="regularList" class="note-list" :class="{ searching: !draggable }">
    <article v-for="note in shownRegular" :key="note.id" class="note-card" :data-id="note.id">
      <button class="note-open" @click="router.push(`/notes/${note.id}`)"><h2><SearchExcerpt :text="note.title || '无标题记录'" :keyword="keyword" /></h2><p v-if="note.body || keyword.trim() && note.todos.length" class="excerpt"><SearchExcerpt :text="excerpt(note)" :keyword="keyword" /></p><p v-if="note.todos.length" class="muted">{{ note.todos.filter(t => t.done).length }}/{{ note.todos.length }} 项待办完成</p><p v-if="note.images.length" class="muted">{{ note.images.length }} 张图片</p><p class="metadata">{{ noteDate(note) }}</p></button>
      <button class="pin-button" aria-label="置顶这篇记录" @click="pin(note.id)">置顶</button><button class="drag-handle" aria-label="拖动排序，方向键可上下移动" @keydown.up.prevent="move(note.id, -1, false)" @keydown.down.prevent="move(note.id, 1, false)">⠿</button>
    </article>
  </div>
  <AutoLoad :finished="!(matches.length > noteLimit)" @load="noteLimit += 60" />
  <div v-if="!pinned.length && !regular.length" class="empty">{{ keyword.trim() ? '没有找到相关记录' : '写下第一篇记录，留住此刻的想法。' }}</div>
  </template>
</template>

<style scoped>
.record-search { margin-top: 12px; --van-search-input-height: 44px; }
.record-search :deep(.van-search) { padding: 0; }
.record-search :deep(.van-search .van-cell) { padding: 0 8px 0 0; align-items: center; }
.record-search :deep(.van-search__content) { align-items: center; min-height: 44px; }
/* 外框统一 44px，内部文字与图标按 24px 行高居中，避免撑出 Vant 默认高度。 */
.record-search :deep(.van-search__field) { height: 44px; line-height: 24px; }
.record-search :deep(.van-field__body) { height: 24px; min-height: 24px; align-items: center; }
.record-search :deep(input.van-field__control) { height: 24px; min-height: 24px; margin: 0; padding: 0; line-height: 24px; }
.record-search :deep(.van-field__left-icon) { display: flex; align-items: center; height: 24px; line-height: 24px; }
.record-search :deep(.van-search__action) { padding-right: 0; }
.record-filter-toggle { display: flex; align-items: center; gap: 5px; min-height: 44px; padding: 0 8px; color: var(--muted); font-size: 13px; }
.record-filter-toggle.active { color: var(--onSoft); font-weight: 600; }
.record-filter-collapse :deep(.van-collapse-item__title) { display: none; }
.record-filter-collapse :deep(.van-collapse-item__content) {
  margin-top: 10px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  color: var(--ink);
  background: var(--paper);
}
</style>
