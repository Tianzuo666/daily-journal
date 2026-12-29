<script setup lang="ts">
import AutoLoad from '../components/AutoLoad.vue'
import BackButton from '../components/BackButton.vue'
import SelectField from '../components/SelectField.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Icon as VanIcon, Popup as VanPopup, showConfirmDialog } from 'vant'
import 'vant/lib/icon/style'
import { useJournal, clone, errorMessage } from '../stores/journal'
import { id, type Category, type EntryType } from '../domain'
import CategoryIcon from '../components/CategoryIcon.vue'
import { categoryIcons, categoryColors, iconFor, colorFor } from '../categoryStyle'
import Sortable from 'sortablejs'
import { native } from '../native'

const store = useJournal(), router = useRouter(), type = ref<EntryType>('expense')
const categories = computed(() => store.data.categories.filter(c => c.type === type.value).sort((a, b) => a.position - b.position))
const expandedId = ref(''), categoryLimit = ref(40)
watch(type, () => { categoryLimit.value = 40 })
// 先按类别聚合一次引用数，避免每个分类反复扫描整库。
const usage = computed(() => {
  const map = new Map<string, {active: number; trash: number; rules: number; periods: number; templates: number}>()
  for (const c of store.data.categories) map.set(c.id, {active:0,trash:0,rules:0,periods:0,templates:0})
  for (const e of store.data.entries) { const row = map.get(e.categoryId); if (row) row[e.deletedAt ? 'trash' : 'active']++ }
  for (const key of ['rules','periods','templates'] as const) {
    const items = key === 'periods' ? store.data.occurrences : store.data[key]
    for (const item of items) { const row = map.get(item.categoryId); if (row) row[key]++ }
  }
  return map
})
// 每个分类只统计一次，其他引用按需展开，避免把仍被引用的分类标为未使用。
const categoryRows = computed(() => categories.value.slice(0, categoryLimit.value).map(category => {
  const { active, trash, rules, periods, templates } = usage.value.get(category.id)!
  const details = [
    trash && `回收站 ${trash} 笔`,
    rules && `周期规则 ${rules} 条`,
    periods && `周期期次 ${periods} 个`,
    templates && `模板 ${templates} 个`,
  ].filter(Boolean)
  const summary = active ? `${active} 笔` : details.length ? '已关联' : '未使用'
  return { category, summary, details }
}))
const editor = ref<Category | null>(null), error = ref(''), saving = ref(false)
const source = ref<Category | null>(null), targetId = ref(''), categoryList = ref<HTMLElement>()
// 切换收支分类时复用列表容器，仅在节点替换或页面卸载时清理拖拽实例。
watch(categoryList, (element, _, onCleanup) => {
  if (!element) return
  const sortable = Sortable.create(element, { handle: '.category-handle', animation: 150, delay: 160, delayOnTouchOnly: true,
    onEnd(event) {
      const order = [...element.children].map(child => (child as HTMLElement).dataset.id!)
      event.item.remove(); element.insertBefore(event.item, element.children[event.oldIndex ?? 0] ?? null)
      if (event.oldIndex !== event.newIndex) void store.reorderCategories(type.value, [...order, ...categories.value.filter(c => !order.includes(c.id)).map(c => c.id)]).catch(reason => store.notify(errorMessage(reason)))
    },
  })
  onCleanup(() => sortable.destroy())
}, { flush: 'post' })
async function merge() {
  if (!source.value || saving.value) return
  try { await showConfirmDialog({ title: `合并“${source.value.name}”？`, message: '先生成保护备份，再迁移全部账单、回收站、模板和周期引用。无单步撤销；整体恢复会覆盖之后的数据。', confirmButtonText: '备份并合并' }) } catch { return }
  saving.value = true
  try { await store.mergeCategory(source.value.id, targetId.value); source.value = null } catch (reason) { error.value = errorMessage(reason) } finally { saving.value = false }
}
function edit(category?: Category) { editor.value = category ? clone(category) : { id: id(), name: '', type: type.value, position: categories.value.length ? Math.max(...categories.value.map(c => c.position)) + 1 : 0 }; error.value = '' }
async function save() { if (!editor.value || saving.value) return; saving.value = true; try { await store.saveCategory(editor.value); editor.value = null } catch (reason) { error.value = errorMessage(reason) } finally { saving.value = false } }
async function remove(category: Category) {
  try { await showConfirmDialog({ title: `删除“${category.name}”？`, message: '有账单使用的分类需要先修改相关账单。', confirmButtonText: '删除', cancelButtonText: '取消' }) } catch { return }
  try { await store.deleteCategory(category.id) } catch (reason) { store.notify(errorMessage(reason)) }
}
function back(event: Event) { if (editor.value || source.value) { event.preventDefault(); if (!saving.value) { editor.value = null; source.value = null } } }
onMounted(() => window.addEventListener('journal-back', back))
onUnmounted(() => window.removeEventListener('journal-back', back))
</script>

<template>
  <header class="page-header subpage-header"><BackButton @click="router.push('/settings')" /><div><h1>记账分类</h1><p class="muted">修改名称会同步显示在历史账单中</p></div></header>
  <div class="segmented"><button :class="{ active: type === 'expense' }" @click="type = 'expense'">支出分类</button><button :class="{ active: type === 'income' }" @click="type = 'income'">收入分类</button></div>
  <p class="muted">拖动手柄排序；合并需要在安卓生成保护备份。</p>
  <div ref="categoryList">
    <div v-for="{ category, summary, details } in categoryRows" :key="category.id" :data-id="category.id" class="category-row">
      <button class="category-handle" aria-label="拖动分类排序">⠿</button>
      <CategoryIcon :category="category" />
      <div class="grow category-info">
        <div class="category-name">{{ category.name }}</div>
        <button v-if="details.length" class="usage-toggle" :aria-expanded="expandedId === category.id"
          :aria-label="`${category.name}，${summary}，关联详情`" @click="expandedId = expandedId === category.id ? '' : category.id">
          {{ summary }} <VanIcon :name="expandedId === category.id ? 'arrow-up' : 'arrow-down'" aria-hidden="true" />
        </button>
        <p v-else class="muted">{{ summary }}</p>
      </div>
      <div class="category-actions">
        <button class="text-link" @click="edit(category)">修改</button>
        <button class="text-link" :disabled="!native" @click="source = category; targetId = ''; error = ''">合并</button>
        <button class="danger" @click="remove(category)">删除</button>
      </div>
      <div v-if="details.length && expandedId === category.id" class="usage-details muted">
        <div v-for="detail in details" :key="detail">{{ detail }}</div>
      </div>
    </div>
  </div>
  <AutoLoad :finished="!(categories.length > categoryLimit)" @load="categoryLimit += 40" />
  <button class="primary full" style="margin-top:24px" @click="edit()">＋ 添加分类</button>
  <VanPopup :show="!!source" position="bottom" round :close-on-click-overlay="!saving" @update:show="value => { if (!value && !saving) source = null }"><section v-if="source" class="sheet stack"><h2>合并 {{ source.name }}</h2><p class="muted">正常 {{ store.categoryUse(source.id).active }} 笔，回收站 {{ store.categoryUse(source.id).trash }} 笔，周期规则 {{ store.categoryUse(source.id).rules }} 条，期次 {{ store.categoryUse(source.id).periods }} 个，模板 {{ store.categoryUse(source.id).templates }} 个。源分类将移除。</p><SelectField v-model="targetId" label="目标分类" :disabled="saving" :options="categories.filter(c => c.id !== source?.id).map(c => ({ text: c.name, value: c.id }))" /><p v-if="error" class="field-error">{{ error }}</p><button class="primary" :disabled="saving || !targetId" @click="merge">备份并合并</button><button class="secondary" :disabled="saving" @click="source = null">取消</button></section></VanPopup>
  <VanPopup :show="!!editor" position="bottom" round :close-on-click-overlay="!saving" @update:show="value => { if (!value && !saving) editor = null }"><section v-if="editor" class="sheet"><header class="page-header"><h2>{{ categories.some(c => c.id === editor?.id) ? '修改分类' : '新增分类' }}</h2><button class="icon-button" :disabled="saving" aria-label="关闭" @click="editor = null">×</button></header><form class="stack" @submit.prevent="save"><label>分类名称<input v-model="editor.name" maxlength="30" placeholder="输入分类名称" required></label>
    <div class="row"><CategoryIcon :category="editor" /><strong class="grow">{{ editor.name || '预览' }}</strong><button type="button" class="text-link" @click="editor.icon = undefined; editor.color = undefined">恢复默认</button></div>
    <div class="choices">
      <button v-for="(name, key) in categoryIcons" :key="key" type="button" :aria-label="name" :aria-pressed="iconFor(editor) === key" @click="editor.icon = String(key)">
        <CategoryIcon :category="{ ...editor, icon: String(key) }" />
      </button>
    </div>
    <div class="choices">
      <button v-for="color in categoryColors" :key="color" type="button" :aria-label="'分类颜色 ' + color" :aria-pressed="colorFor(editor) === color" @click="editor.color = color"><span :style="{ background: color }"></span></button>
    </div>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p><button class="primary full" :disabled="saving">{{ saving ? '正在保存…' : '保存分类' }}</button></form></section></VanPopup>
</template>
<style scoped>
.category-row { gap: 8px; padding: 10px 0; }
.category-row .bill-icon { flex: none; }
.category-handle { padding: 0; color: var(--muted); }
.category-info { position: relative; }
.category-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.usage-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  font-size: 13px;
  color: var(--onSoft);
}
/* 点击分类名称或笔数都能展开，手柄和操作按钮保留独立触区。 */
.usage-toggle::after { content: ''; position: absolute; inset: 0; }
.category-actions { display: flex; }
.category-actions button { min-width: 44px; min-height: 44px; padding: 0 6px; font-size: 14px; }
.usage-details {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--soft);
  color: var(--onSoft);
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(44px, 1fr));
  gap: 4px;
}
.choices button {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 0;
  border-radius: 12px;
}
.choices button[aria-pressed=true] { box-shadow: inset 0 0 0 2px var(--action); }
.choices button > span {
  width: 28px;
  height: 28px;
  border-radius: 50%;
}
</style>
