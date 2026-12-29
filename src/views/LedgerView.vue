<script setup lang="ts">
import AutoLoad from '../components/AutoLoad.vue'
import { Search as VanSearch, Checkbox as VanCheckbox } from 'vant'
import CategoryGrid from '../components/CategoryGrid.vue'
import SelectField from '../components/SelectField.vue'
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { Switch as VanSwitch, Button as VanButton, Popup as VanPopup, showConfirmDialog } from 'vant'
import { useJournal, clone, errorMessage } from '../stores/journal'
import { amountText, cents, groupEntriesByDay, id, localDate, money, monthBounds, monthFilter, validateFilter, validDate, type Entry, type LedgerFilter, type EntryDayGroup, type EntryType, type BillTemplate, counted, localTime, filterEntries } from '../domain'
import { findEntries } from '../data/database'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { nextTick } from 'vue'
import AttachmentEditor from '../components/AttachmentEditor.vue'
import { prefill, periodRemark, remarkHints, quickRanges, offsetMonth, sum } from '../ledger'
import LedgerStats from '../components/LedgerStats.vue'
import ExpenseCalendar from '../components/ExpenseCalendar.vue'
import TemplateSheet from '../components/TemplateSheet.vue'
import CategoryIcon from '../components/CategoryIcon.vue'
import DateField from '../components/DateField.vue'
import TimeField from '../components/TimeField.vue'

defineOptions({ name: 'LedgerView' })
const store = useJournal(), filter = ref(monthFilter()), draftFilter = reactive(monthFilter())
const route = useRoute(), router = useRouter(), amountInput = ref<HTMLInputElement>(), picking = ref(false), occurrenceId = ref('')
type Tab = 'list' | 'stats' | 'calendar'
type Highlight = 'active' | 'empty' | undefined
const showFilter = ref(false), filterError = ref(''), tab = ref<Tab>('list')
const showTemplates = ref(false), outsideId = ref(''), highlight = ref<Highlight>()
const history = ref<{ tab: Tab; filter: LedgerFilter; y: number; highlight: Highlight; limit: number }[]>([])
const calendarDay = ref('')
const previousView = computed(() => history.value.at(-1))
const statsOrigin = computed(() => history.value.find(h => h.tab === 'stats'))
const periods = computed(() => quickRanges(store.today))
const amounts = [
  { label: '不足50', min: '', max: '49.99' }, { label: '50～不足100', min: '50', max: '99.99' },
  { label: '100～不足500', min: '100', max: '499.99' }, { label: '500及以上', min: '500', max: '' },
]
const sorted = computed(() => filter.value.sort === 'asc' || filter.value.sort === 'desc')
const excludedOnly = computed(() => filter.value.scope === 'excluded')
const recentPeriod = ref<6 | 12 | null>(null), rangeBeforeRecent = ref<{ from: string; to: string } | null>(null)
const defaultRange = computed(() => monthBounds(store.today.slice(0, 7)))
const hasDetailFilters = computed(() => !!(filter.value.photos || filter.value.blank || sorted.value || filter.value.scope && filter.value.scope !== 'all' || filter.value.categoryIds.length || filter.value.min.trim() || filter.value.max.trim() || filter.value.keyword.trim()))
const hasActiveFilters = computed(() => filter.value.from !== defaultRange.value.from || filter.value.to !== defaultRange.value.to || filter.value.type !== 'expense' || hasDetailFilters.value)
const filterCategories = computed(() => store.data.categories.filter(c => !draftFilter.type || c.type === draftFilter.type).sort((a, b) => a.type.localeCompare(b.type) || a.position - b.position))
const categoryKeyword = ref(''), filterCategoryLimit = ref(40)
const matchingFilterCategories = computed(() => filterCategories.value.filter(c => c.name.toLocaleLowerCase().includes(categoryKeyword.value.trim().toLocaleLowerCase())))
watch([categoryKeyword, () => draftFilter.type], () => { filterCategoryLimit.value = 40 })
const entries = ref<Entry[]>([]), querying = ref(false), queryError = ref(''), limit = ref(60)
const editor = ref<Entry | null>(null), amount = ref(''), formError = ref(''), submitting = ref(false)
const editorImages = computed({ get: () => editor.value?.images ?? [], set: images => { if (editor.value) editor.value.images = images } })
let queryId = 0
async function refresh() {
  const request = ++queryId
  querying.value = true; queryError.value = ''
  try { const result = await findEntries(filter.value, store.data.entries); if (request === queryId) entries.value = result }
  catch (error) { if (request === queryId) { entries.value = []; queryError.value = errorMessage(error); store.notify(queryError.value) } }
  finally { if (request === queryId) querying.value = false }
}
let reading: Promise<void>
watch([filter, () => store.data.entries], () => {
  limit.value = 60
  reading = refresh()
}, { deep: true, immediate: true })
const countedEntries = computed(() => entries.value.filter(e => counted(e,store.today)))
const income = computed(() => sum(countedEntries.value.filter(e => e.type === 'income')))
const expense = computed(() => sum(countedEntries.value.filter(e => e.type === 'expense')))
const dailyGroups = computed(() => groupEntriesByDay(entries.value, store.today))
// 按实际条数分批，单日大量账单也不突破上限；日小计仍取当天完整筛选结果。
const visibleGroups = computed(() => {
  if (sorted.value) return [{date: '', entries: entries.value.slice(0, limit.value), income: 0, expense: 0}]
  const groups: EntryDayGroup[] = []; let count = 0
  for (const group of dailyGroups.value) {
    if (count >= limit.value) break
    const shown = group.entries.slice(0, limit.value - count)
    groups.push({ ...group, entries: shown })
    count += shown.length
  }
  return groups
})
const visibleEntryCount = computed(() => visibleGroups.value.reduce((sum, group) => sum + group.entries.length, 0))
const summaryType = computed(() => filter.value.type === 'income' ? 'income' : 'expense')
const summaryTypeName = computed(() => summaryType.value === 'income' ? '收入' : '支出')
const summaryEntries = computed(() => countedEntries.value.filter(e => e.type === summaryType.value))
const summaryToday = computed(() => summaryEntries.value.filter(e => e.date === store.today).reduce((sum, e) => sum + e.amountCents, 0))
const summaryCategoryCount = computed(() => new Set(summaryEntries.value.map(e => e.categoryId)).size)
const includesToday = computed(() => (!filter.value.from || filter.value.from <= store.today) && (!filter.value.to || filter.value.to >= store.today))
const selectedMonth = computed(() => {
  const month = filter.value.from.slice(0, 7)
  if (!month || !validDate(month + '-01')) return ''
  const bounds = monthBounds(month)
  return filter.value.from === bounds.from && filter.value.to === bounds.to ? month : ''
})
const monthLabel = computed(() => selectedMonth.value ? `${Number(selectedMonth.value.slice(0, 4))}年${Number(selectedMonth.value.slice(5, 7))}月` : !filter.value.from && !filter.value.to ? '全部日期' : (filter.value.from || '不限') + ' 至 ' + (filter.value.to || '不限'))
const summaryLabel = computed(() => {
  const period = hasDetailFilters.value || !selectedMonth.value ? '筛选范围' : selectedMonth.value === store.today.slice(0, 7) ? '本月' : monthLabel.value
  return `${period}${summaryTypeName.value}`
})
const hints = computed(() => editor.value ? remarkHints(store.data.entries, editor.value, store.today) : [])
const isExisting = computed(() => store.data.entries.some(e => e.id === editor.value?.id))
const outside = computed(() => store.data.entries.find(e => e.id === outsideId.value && !e.deletedAt))
const categoryFor = (id: string) => store.data.categories.find(c => c.id === id)
const categoryName = (id: string) => categoryFor(id)?.name || '未分类'
function clearHistory() {
  history.value = []
  calendarDay.value = ''
  highlight.value = undefined
  recentPeriod.value = null
  rangeBeforeRecent.value = null
}
// 下钻保留来源视图及滚动位置，安卓返回与页面返回使用同一栈。
function jump(target: LedgerFilter, view: Tab = 'list', mark?: Highlight) {
  history.value.push({ tab: tab.value, filter: clone(filter.value), y: window.scrollY, highlight: highlight.value, limit: limit.value })
  filter.value = clone(target)
  tab.value = view
  highlight.value = mark
  window.scrollTo(0,0)
}
async function returnView() {
  const old = history.value.pop()
  if (!old) return
  filter.value = old.filter
  tab.value = old.tab
  highlight.value = old.highlight
  await nextTick()
  limit.value = old.limit
  await reading
  if (tab.value !== old.tab || filter.value !== old.filter) return
  await nextTick()
  window.scrollTo(0,old.y)
}
function switchTab(view: Tab) {
  if (view === tab.value && view !== 'stats') return
  if (view === previousView.value?.tab) { void returnView(); return }
  if (history.value.length) clearHistory()
  tab.value = view === 'stats' && tab.value === 'stats' ? 'list' : view
}
function showDay(day: string) {
  if (tab.value === 'calendar') calendarDay.value = day
  jump({ ...filter.value, from: day, to: day })
}
function calendarFromStats(type: EntryType, mark: Highlight) {
  calendarDay.value = ''
  jump({ ...filter.value, type, scope:'included' }, 'calendar', mark)
}
function clearChip(change: Partial<LedgerFilter>) {
  clearHistory()
  filter.value = { ...filter.value, ...change }
}
// 编辑筛选只改临时值，应用后同步明细、日历和统计。
function openFilter() { categoryKeyword.value = ''; filterCategoryLimit.value = 40; Object.assign(draftFilter, clone(filter.value)); filterError.value = ''; showFilter.value = true }
// 切换收支类型只清除不适用的已选分类；空数组表示不限分类。
function changeFilterType(type: LedgerFilter['type']) {
  draftFilter.type = type
  if (type === 'income') draftFilter.scope = 'all'
  draftFilter.categoryIds = draftFilter.categoryIds.filter(categoryId => store.data.categories.some(c => c.id === categoryId && (!type || c.type === type)))
}
// 首页快捷切换与弹窗筛选共用口径，保留日期/金额等条件，仅移除类型不适用的分类。
function selectType(type: LedgerFilter['type']) {
  const categoryIds = filter.value.categoryIds.filter(categoryId => store.data.categories.some(c => c.id === categoryId && (!type || c.type === type)))
  clearChip({type, categoryIds, scope: type === 'income' ? 'all' : filter.value.scope})
}
// 月份圆点只看当月是否有未删除的账单，不受明细筛选和统计状态影响。
function billMonths(year: number) {
  const months = new Set<string>()
  const prefix = `${year}-`
  for (const entry of store.data.entries) {
    if (!entry.deletedAt && entry.date.startsWith(prefix)) months.add(entry.date.slice(0, 7))
  }
  return months
}
// 选择月份切换至自然月，保留分类等其他筛选，清除旧趋势的返回状态。
function changeMonth(month: string) {
  if (!validDate(month + '-01')) return
  clearChip(monthBounds(month))
}
// 日期标题使用本地日历，跨年保留年份，补记账单不按创建时间分组。
function dayLabel(date: string) {
  const yesterday = new Date(store.today + 'T12:00:00'); yesterday.setDate(yesterday.getDate() - 1)
  const label = date === store.today ? '今天 · ' : date === localDate(yesterday) ? '昨天 · ' : ''
  const year = date.slice(0, 4) !== store.today.slice(0, 4) ? `${Number(date.slice(0, 4))}年` : ''
  return `${label}${year}${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`
}
const weekdayLabel = (date: string) => '周' + '日一二三四五六'[new Date(date + 'T12:00:00').getDay()]
function toggleFilterCategory(categoryId: string) {
  draftFilter.categoryIds = draftFilter.categoryIds.includes(categoryId) ? draftFilter.categoryIds.filter(value => value !== categoryId) : [...draftFilter.categoryIds, categoryId]
}
function applyFilter() {
  try { validateFilter(draftFilter); filter.value = clone(draftFilter); clearHistory(); if (excludedOnly.value) tab.value = 'list'; showFilter.value = false }
  catch (error) { filterError.value = errorMessage(error) }
}
// 编辑保留原账单时间，普通新增和补记预填当前时分。
function openEntry(entry?: Entry, day?: string) {
  occurrenceId.value = ''
  const defaults = prefill(store.data, filter.value, store.today)
  editor.value = entry ? clone(entry) : { id:id(), ...defaults, date: day || defaults.date, time:localTime(), amountCents:0, remark:'', createdAt:Date.now(), images:[], deletedAt:0 }
  amount.value = entry ? amountText(entry.amountCents) : ''
  formError.value = ''
}
// 模板只替换录入字段，保留当前表单的日期、时间和图片。
function useTemplate(item: BillTemplate) {
  if (!editor.value) return
  Object.assign(editor.value, {type:item.type, categoryId:item.categoryId, remark:item.remark, excluded:false})
  amount.value = item.amountCents ? amountText(item.amountCents) : ''
  showTemplates.value = false
  if (!amount.value) void nextTick(focusAmount)
}
watch(editor, value => { if (!value) showTemplates.value = false })
// 弹窗动画结束后再聚焦，避免键盘弹起与弹窗位移动画同时触发页面滚动。
function focusAmount() { if (editor.value && !submitting.value && !picking.value) amountInput.value?.focus({ preventScroll: true }) }
function changeType(type: Entry['type']) {
  if (!editor.value || editor.value.type === type) return
  editor.value.type = type
  editor.value.excluded = false
  editor.value.categoryId = prefill(store.data, { ...filter.value, type },store.today).categoryId
}
async function saveEntry(again = false) {
  if (!editor.value || submitting.value || picking.value) return
  submitting.value = true
  try {
    editor.value.amountCents = cents(amount.value)
    if (!validDate(editor.value.date)) throw new Error('请选择有效日期')
    if (!editor.value.time) delete editor.value.time
    await store.saveEntry(editor.value, occurrenceId.value || undefined)
    const previous = clone(editor.value); editor.value = null; occurrenceId.value = ''
    outsideId.value = filterEntries([previous],filter.value).length ? '' : previous.id
    store.notify(outsideId.value ? '已保存，不在当前筛选范围' : '账单已保存')
    if (again) { await nextTick(); openEntry(); Object.assign(editor.value!, { type: previous.type, categoryId: previous.categoryId, date: previous.date }); amount.value = '' }
  } catch (error) { formError.value = errorMessage(error) } finally { submitting.value = false }
}
async function removeEntry() {
  if (!editor.value) return
  try { await showConfirmDialog({ title: '移入回收站？', message: '账单及图片保留30天，可在设置中恢复。', confirmButtonText: '移入', cancelButtonText: '保留' }) } catch { return }
  submitting.value = true
  try { await store.deleteEntry(editor.value.id); editor.value = null; store.notify('账单已删除') } catch (error) { formError.value = errorMessage(error) } finally { submitting.value = false }
}
let active = false
const back = (event: Event) => {
  if (!active) return
  if (editor.value || showFilter.value) {
    event.preventDefault()
    if (!submitting.value && !picking.value) { editor.value = null; showFilter.value = false }
  } else if (history.value.length) { event.preventDefault(); void returnView() }
}
function copyEntry() { if (!editor.value) return; const original = clone(editor.value); openEntry({ ...original, id: id(), excluded:false, time:localTime(), date: localDate(), createdAt: Date.now(), images: [], deletedAt: 0 }) }
function consumeQuery() {
  if (route.path !== '/ledger') return
  const entry = store.data.entries.find(e => e.id === route.query.entry && !e.deletedAt), period = store.pending.find(o => o.id === route.query.period)
  if (entry) openEntry(entry)
  if (period) { openEntry({ id: id(), type: period.type, categoryId: period.categoryId, amountCents: period.amountCents, remark: periodRemark(period), time:localTime(), date: localDate(), createdAt: Date.now(), images: [] }); occurrenceId.value = period.id }
  if (typeof route.query.day === 'string') { filter.value = { ...monthFilter(), from: route.query.day, to: route.query.day }; tab.value = 'list'; clearHistory() }
  if (Object.keys(route.query).length) void router.replace('/ledger')
}
// 合并分类同步替换所有保留中的筛选，并去重已选分类。
function merged(event: Event) {
  const { sourceId, targetId } = (event as CustomEvent<{ sourceId: string; targetId: string }>).detail
  for (const value of [filter.value, draftFilter, ...history.value.map(h => h.filter)]) if (value) value.categoryIds = [...new Set(value.categoryIds.map(categoryId => categoryId === sourceId ? targetId : categoryId))]
}
function range(from: string, to: string) { filter.value = { ...filter.value, from, to } }
// 同一快捷范围再次点击时恢复展开前日期；6/12月之间切换保留同一个返回点。
function toggleRecent(count: 6 | 12) {
  if (recentPeriod.value === count && rangeBeforeRecent.value) { range(rangeBeforeRecent.value.from, rangeBeforeRecent.value.to); recentPeriod.value = null; rangeBeforeRecent.value = null; return }
  if (!rangeBeforeRecent.value) rangeBeforeRecent.value = { from: filter.value.from, to: filter.value.to }
  const end = new Date(store.today + 'T12:00:00'), start = new Date(end.getFullYear(), end.getMonth() - count + 1, 1)
  range(localDate(start), monthBounds(store.today.slice(0, 7)).to); recentPeriod.value = count
}
watch(() => route.query, consumeQuery)
onBeforeRouteLeave(() => { if (picking.value || submitting.value) return false; editor.value = null; showFilter.value = false; return true })
onMounted(() => { window.addEventListener('journal-back', back); window.addEventListener('journal-category-merged', merged) }); onUnmounted(() => { window.removeEventListener('journal-back', back); window.removeEventListener('journal-category-merged', merged) })
onActivated(() => { active = true; consumeQuery() }); onDeactivated(() => { active = false })
</script>

<template>
  <header class="page-header ledger-header">
    <div class="grow">
      <h1>我的账单</h1>
      <div class="month-controls">
        <button v-if="selectedMonth" aria-label="上个月" :disabled="selectedMonth <= '2026-01'" @click="changeMonth(offsetMonth(selectedMonth,-1))">‹</button>
        <DateField month :model-value="selectedMonth || filter.from.slice(0,7)" :marked-months="billMonths" @update:model-value="changeMonth">{{ monthLabel }}</DateField>
        <button v-if="selectedMonth" aria-label="下个月" :disabled="selectedMonth === '9999-12'" @click="changeMonth(offsetMonth(selectedMonth,1))">›</button>
        <button v-if="selectedMonth !== store.today.slice(0,7)" class="text-link" @click="changeMonth(store.today.slice(0,7))">本月</button>
      </div>
    </div>
    <button class="icon-button filter-trigger" :class="{ active: hasActiveFilters }" :aria-label="hasActiveFilters ? '筛选账单，已启用筛选' : '筛选账单'" :aria-pressed="hasActiveFilters" :aria-expanded="showFilter" @click="openFilter"><span aria-hidden="true">☷</span><span class="filter-trigger-label">{{ hasActiveFilters ? '已筛选' : '筛选' }}</span></button>
  </header>
  <div v-if="hasDetailFilters" class="chips ledger-filter-chips">
    <button v-for="c in filter.categoryIds" :key="c" class="chip" @click="clearChip({categoryIds:filter.categoryIds.filter(id=>id!==c)})">{{ categoryName(c) }} ×</button>
    <button v-if="filter.min || filter.max" class="chip" @click="clearChip({min:'',max:''})">¥ {{ filter.min || '0' }} ～ {{ filter.max || '不限' }} ×</button>
    <button v-if="filter.keyword" class="chip" @click="clearChip({keyword:''})">{{ filter.keyword }} ×</button>
    <button v-if="filter.blank" class="chip" @click="clearChip({blank:false})">无备注 ×</button>
    <button v-if="filter.photos" class="chip" @click="clearChip({photos:false})">有图片 ×</button>
    <button v-if="sorted" class="chip" @click="clearChip({sort:'date'})">金额{{ filter.sort==='asc'?'↑':'↓' }} ×</button>
    <button v-if="filter.scope && filter.scope!=='all'" class="chip" @click="clearChip({scope:'all'})">{{ excludedOnly?'仅不计入':'仅计入' }} ×</button>
  </div>
  <button v-if="previousView" class="text-link" @click="returnView">‹ 返回{{ previousView.tab==='stats'?'统计':previousView.tab==='calendar'?'日历':'明细' }}</button>
  <button v-if="outside" class="secondary full" @click="openEntry(outside); outsideId=''">查看刚保存的账单 ›</button>
  <section v-if="excludedOnly" class="summary expense-summary">
    <span class="caption">未计入支出 · 单独合计</span>
    <div class="balance">{{ querying || queryError ? '—' : '¥'+money(sum(entries)) }}</div>
  </section>
  <section v-else class="summary expense-summary" :aria-label="summaryLabel" :aria-busy="querying">
    <span class="caption">{{ summaryLabel }}</span><div class="balance">{{ querying ? '…' : queryError ? '—' : `¥${money(summaryType === 'income' ? income : expense)}` }}</div>
    <p v-if="hasDetailFilters || !selectedMonth" class="summary-scope">{{ filter.from || '不限开始' }} 至 {{ filter.to || '不限结束' }} · 按当前筛选汇总</p>
    <div class="pair summary-metrics">
      <button v-if="includesToday && (filter.from!==filter.to || !filter.from)" class="today-total" :disabled="querying || !!queryError" @click="showDay(store.today)"><span class="caption">今日{{ hasDetailFilters ? '筛选' : '' }}{{ summaryTypeName }}</span><p>{{ querying || queryError ? '—' : `¥${money(summaryToday)}` }}</p></button>
      <div v-else><span class="caption">涉及分类</span><p>{{ querying || queryError ? '—' : `${summaryCategoryCount} 个` }}</p></div>
      <div><span class="caption">{{ hasDetailFilters || !selectedMonth ? '筛选' : selectedMonth===store.today.slice(0,7)?'本月':'当月' }}{{ !filter.type ? '支出':'' }}笔数</span><p>{{ querying || queryError ? '—' : `${summaryEntries.length} 笔` }}</p></div>
    </div>
    <p v-if="filter.type === '' && !querying && !queryError" class="summary-secondary">当前范围收入 ¥{{ money(income) }} · {{ countedEntries.filter(entry => entry.type === 'income').length }} 笔</p>
  </section>
  <button :class="store.pending.length ? 'recurring-entry':'recurring-link'" @click="router.push('/recurring')"><span class="recurring-symbol" aria-hidden="true">↻</span><span class="grow">周期账单</span><span v-if="store.pending.length" class="recurring-count">{{ store.pending.length }} 项待确认</span><span aria-hidden="true">›</span></button>
  <div class="ledger-tools">
    <div class="segmented ledger-type-switch" aria-label="账单类型"><button :class="{ active: filter.type === 'expense' }" :aria-pressed="filter.type === 'expense'" @click="selectType('expense')">支出</button><button :class="{ active: filter.type === '' }" :aria-pressed="filter.type === ''" @click="selectType('')">全部</button><button :class="{ active: filter.type === 'income' }" :aria-pressed="filter.type === 'income'" @click="selectType('income')">收入</button></div>
    <div class="tabs ledger-view-tabs">
      <button :class="{ active: tab === 'list' }" @click="switchTab('list')">明细</button>
      <button :class="{ active: tab === 'calendar' }" @click="switchTab('calendar')">日历</button>
      <button :disabled="excludedOnly" :class="{ active: tab === 'stats' }" @click="switchTab('stats')">统计</button>
    </div>
  </div>
  <div v-if="queryError" class="panel stack compact-stack" role="alert"><p class="field-error">账单查询失败：{{ queryError }}</p><button class="secondary" @click="refresh">重试查询</button></div>
  <template v-else-if="tab === 'list'">
    <div class="row muted ledger-list-caption"><span>{{ querying ? '正在查询…' : '明细 '+entries.length+' 笔 · 统计 '+countedEntries.length+' 笔' }}</span><span>{{ sorted?'按金额':'按天' }} · 点击编辑</span></div>
    <div v-if="querying" class="empty" role="status">正在读取账单…</div>
    <template v-else>
      <section v-for="group in visibleGroups" :key="group.date" class="ledger-day-card"
        :aria-label="sorted ? '按金额排序' : undefined" :aria-labelledby="sorted ? undefined : 'ledger-day-' + group.date">
        <header v-if="!sorted" class="ledger-day-heading">
          <h2 :id="'ledger-day-' + group.date">
            <span>{{ dayLabel(group.date) }}</span>
            <span class="ledger-weekday">{{ weekdayLabel(group.date) }}</span>
          </h2>
          <div v-if="!excludedOnly && group.date <= store.today" class="ledger-day-totals"><span v-if="filter.type !== 'income'">支出 ¥{{ money(group.expense) }}</span><span v-if="filter.type !== 'expense'">收入 ¥{{ money(group.income) }}</span></div>
        </header>
        <button v-for="entry in group.entries" :key="entry.id" class="ledger-row ledger-entry" @click="openEntry(entry)">
          <CategoryIcon :category="categoryFor(entry.categoryId)" />
          <span class="grow">
            <span class="ledger-line">
              <span class="ledger-category">{{ categoryName(entry.categoryId) }}</span>
              <time v-if="entry.time" :datetime="entry.time">{{ entry.time }}</time>
              <span v-if="sorted || entry.images?.length || entry.excluded || entry.date > store.today" class="ledger-meta">
                {{ [sorted ? entry.date : '', entry.images?.length ? entry.images.length+' 张图片' : '', entry.excluded ? '不计入' : '', entry.date > store.today ? '未来账单':''].filter(Boolean).join(' · ') }}
              </span>
              <span class="number" :class="{ income: entry.type === 'income' }">
                {{ entry.type === 'income' ? '+' : filter.type === '' ? '−' : '' }}¥{{ money(entry.amountCents) }}
              </span>
            </span>
            <span v-if="entry.remark.trim()" class="ledger-remark">{{ entry.remark.trim() }}</span>
          </span>
        </button>
      </section>
      <div v-if="!entries.length" class="empty">{{ hasActiveFilters ? '还没有符合条件的账单' : '这个月还没有支出，记下第一笔花费吧。' }}</div>
      <p v-if="!sorted && entries.length > visibleEntryCount" class="muted">日小计包含当天尚未加载的账单。</p>
      <AutoLoad :finished="!(entries.length > visibleEntryCount)" :disabled="querying || !!queryError" @load="limit += 60" />
    </template>
  </template>
  <div v-if="tab==='calendar' && !queryError">
    <p v-if="querying" class="muted">正在读取账单…</p>
    <ExpenseCalendar v-show="!querying" :return-day="calendarDay" :filter="filter" :rows="entries" :highlight="highlight"
      @month="changeMonth" @add="openEntry(undefined,$event)" @edit="openEntry" @details="showDay" />
  </div>
  <p v-if="tab==='stats' && querying" class="muted">正在汇总…</p>
  <LedgerStats v-if="tab==='stats' || statsOrigin" v-show="tab==='stats' && !queryError && !querying"
    :filter="statsOrigin?.filter || filter" :recent="recentPeriod" @recent="toggleRecent" @details="jump($event)" @edit="openEntry" @calendar="calendarFromStats" />
  <div v-if="tab!=='calendar'" class="floating-action"><button class="primary full" @click="openEntry()">＋ 记一笔</button></div>

  <VanPopup v-model:show="showFilter" position="bottom" round>
    <section class="sheet"><header class="page-header"><h2>筛选账单</h2><button class="icon-button" aria-label="关闭筛选" @click="showFilter = false">×</button></header><div class="stack">
      <div class="filter-options">
        <button v-for="(span,name) in periods" :key="name" class="filter-option" :class="{active:draftFilter.from===span.from && draftFilter.to===span.to}" @click="Object.assign(draftFilter,span)">{{ name }}</button>
      </div>
      <DateField v-model="draftFilter.from" v-model:end="draftFilter.to" range label="自定义日期" />
      <div><p class="filter-label">收支类型</p><div class="segmented"><button :class="{ active: draftFilter.type === '' }" :aria-pressed="draftFilter.type === ''" @click="changeFilterType('')">全部</button><button :class="{ active: draftFilter.type === 'expense' }" :aria-pressed="draftFilter.type === 'expense'" @click="changeFilterType('expense')">支出</button><button :class="{ active: draftFilter.type === 'income' }" :aria-pressed="draftFilter.type === 'income'" @click="changeFilterType('income')">收入</button></div></div>
      <div><p class="filter-label">分类（可多选）<span class="muted">{{ draftFilter.categoryIds.length ? ` · 已选${draftFilter.categoryIds.length}个` : ' · 不限分类' }}</span></p><VanSearch v-if="filterCategories.length > 40" v-model="categoryKeyword" placeholder="搜索分类" aria-label="搜索账单分类" /><div class="filter-options"><button class="filter-option" :class="{ active: !draftFilter.categoryIds.length }" :aria-pressed="!draftFilter.categoryIds.length" @click="draftFilter.categoryIds = []">全部分类</button><button v-for="category in matchingFilterCategories.slice(0, filterCategoryLimit)" :key="category.id" class="filter-option" :class="{ active: draftFilter.categoryIds.includes(category.id) }" :aria-pressed="draftFilter.categoryIds.includes(category.id)" @click="toggleFilterCategory(category.id)"><span v-if="draftFilter.categoryIds.includes(category.id)" aria-hidden="true">✓ </span>{{ category.name }}{{ !draftFilter.type ? category.type === 'income' ? '（收入）' : '（支出）' : '' }}</button></div><AutoLoad :finished="!(matchingFilterCategories.length > filterCategoryLimit)" @load="filterCategoryLimit += 40" /><p class="muted">多个分类匹配任意一个，与日期、金额和备注条件同时满足。</p></div>
      <div class="filter-options">
        <button v-for="a in amounts" :key="a.label" class="filter-option" :class="{active:draftFilter.min===a.min && draftFilter.max===a.max}" @click="draftFilter.min=a.min;draftFilter.max=a.max">{{ a.label }}</button>
      </div>
      <div><p class="muted">单笔金额（元，包含上下限）</p><div class="pair" style="margin-top:8px"><label>最低金额<input v-model="draftFilter.min" inputmode="decimal" placeholder="不限"></label><label>最高金额<input v-model="draftFilter.max" inputmode="decimal" placeholder="不限"></label></div></div>
      <label>备注关键词<input v-model="draftFilter.keyword" maxlength="500" placeholder="例如：咖啡"></label><p v-if="filterError" class="field-error" role="alert">{{ filterError }}</p>
      <div class="pair">
        <VanCheckbox v-model="draftFilter.photos" shape="square">有图片</VanCheckbox>
        <VanCheckbox v-model="draftFilter.blank" shape="square">无备注</VanCheckbox>
        <SelectField v-model="draftFilter.sort" label="明细排序" :options="[{'value':'date','text':'日期倒序'},{'value':'desc','text':'金额从高到低'},{'value':'asc','text':'金额从低到高'}]"  />
        <SelectField v-if="draftFilter.type !== 'income'" v-model="draftFilter.scope" label="统计状态" :options="[{text:'全部',value:'all'},{text:'仅计入',value:'included'},{text:'仅不计入',value:'excluded'}]" />
      </div>
      <div class="pair"><button class="secondary" @click="Object.assign(draftFilter, monthFilter()); filterError = ''">重置为本月</button><button class="primary" @click="applyFilter">应用筛选</button></div>
    </div></section>
  </VanPopup>
  <VanPopup :show="!!editor" position="bottom" round :close-on-click-overlay="!submitting && !picking" @opened="focusAmount" @update:show="value => { if (!value && !submitting && !picking) editor = null }">
    <section v-if="editor" class="sheet entry-editor"><header class="page-header"><h2>{{ isExisting ? '编辑账单' : '记一笔' }}</h2><button class="icon-button" :disabled="submitting || picking" aria-label="关闭账单编辑" @click="editor = null">×</button></header><form class="entry-editor-form" @submit.prevent="saveEntry()"><fieldset class="stack plain-fieldset entry-editor-content" :disabled="submitting || picking">
      <div class="segmented"><button type="button" :disabled="submitting" :class="{ active: editor.type === 'expense' }" @click="changeType('expense')">支出</button><button type="button" :disabled="submitting" :class="{ active: editor.type === 'income' }" @click="changeType('income')">收入</button></div>
      <p v-if="occurrenceId" class="muted">原到期日 {{ store.pending.find(o => o.id === occurrenceId)?.dueDate }}；请核对实际发生日期</p>
      <button v-if="!occurrenceId" type="button" @click="showTemplates=true">{{ isExisting ? '存为模板' : '常用模板 ›' }}</button>
      <label>金额（元）<input ref="amountInput" v-model="amount" :disabled="submitting || picking" inputmode="decimal" enterkeyhint="done" placeholder="0.00" required></label>
      <CategoryGrid :key="editor.type" v-model="editor.categoryId" :type="editor.type" />
      <div class="pair">
        <DateField v-model="editor.date" label="日期" />
        <TimeField v-model="editor.time" />
      </div>
      <p v-if="isExisting" class="muted">创建时间 {{ localDate(new Date(editor.createdAt)) }} {{ localTime(new Date(editor.createdAt)) }}</p>
      <p v-else-if="editor.date > store.today" class="muted">未来账单，到当天才计入统计</p>
      <label>备注<textarea v-model="editor.remark" :disabled="submitting" maxlength="500" rows="2" placeholder="这笔钱用在了哪里"></textarea></label>
      <p v-if="editor.remark.length>500" class="field-error">备注共 {{ editor.remark.length }} 字，请缩短至 500 字以内。</p>
      <div v-if="hints.length" class="hints">
        <button v-for="hint in hints" :key="hint" type="button" class="chip" @click="editor.remark=hint">{{ hint }}</button>
      </div>
      <details v-if="editor.type==='expense'" :open="!!editor.excluded">
        <summary>更多{{ editor.excluded ? ' · 不计入统计' : '' }}</summary>
        <div class="row"><span>不计入支出统计</span><VanSwitch v-model="editor.excluded" size="22" :disabled="submitting || picking" aria-label="不计入支出统计" /></div>
        <p v-if="editor.excluded" class="muted">仍保留在明细和导出中，不计入支出金额和笔数。</p>
      </details>
      <AttachmentEditor v-model="editorImages" :max="9" @busy="picking = $event" />

      <button v-if="isExisting" type="button" class="secondary full" :disabled="submitting || picking" @click="copyEntry">复制为新账单（不复制图片）</button>
      <button v-if="isExisting" type="button" class="danger" :disabled="submitting" @click="removeEntry">删除这笔账单</button>
    </fieldset>
      <footer class="entry-editor-footer">
        <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>
        <div class="entry-save-actions">
          <button type="button" class="secondary" :disabled="submitting || picking" @click="saveEntry(true)">保存再记</button>
          <VanButton native-type="submit" type="primary" block round :disabled="submitting || picking" :loading="submitting">保存账单</VanButton>
        </div>
      </footer>
    </form></section>
  </VanPopup>
  <TemplateSheet v-if="editor && showTemplates" :source="editor" :amount="amount" :create-only="isExisting" @close="showTemplates=false" @use="useTemplate" />
</template>

<style scoped>
/* 录入内容独立滚动，键盘缩小视口时仍保留底部保存入口。 */
.entry-editor {
  display: flex;
  flex-direction: column;
  height: min(760px, 88dvh);
  padding: 16px 20px 0;
  overflow: hidden;
}
.entry-editor > .page-header { flex: none; margin-bottom: 12px; }
.entry-editor-form {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.entry-editor-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
  align-content: start;
  padding-bottom: 16px;
}
.entry-editor-content::-webkit-scrollbar { display: none; }
.entry-editor-footer {
  flex: none;
  padding: 12px 0 max(12px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
  background: var(--paper);
}
.entry-editor-footer .field-error { margin-bottom: 8px; }
.entry-save-actions {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  align-items: stretch;
  gap: 10px;
}
.entry-save-actions :deep(.van-button--primary) {
  background: var(--action);
  border-color: var(--action);
  color: var(--onAction);
}

.ledger-header {
  margin-bottom: 12px;
}
.ledger-header h1 {
  font-size: 23px;
  line-height: 1.25;
}
.ledger-header .filter-trigger {
  min-height: 48px;
  padding: 6px 8px;
  font-size: 18px;
  line-height: 1.1;
}
.month-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  font-size: 14px;
  gap: 4px;
}
.month-controls > button {
  min-width: 30px;
  min-height: 40px;
  font-size: 22px;
}
.month-controls > .text-link { font-size: 14px; }
.today-total {
  text-align: left;
  padding: 0;
}
.recurring-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  margin: 3px 0 6px;
  color: var(--muted);
  font-size: 13px;
}
.hints {
  display: flex;
  gap: 8px;
  overflow-x: auto;
}
.hints .chip {
  flex: none;
  white-space: nowrap;
  max-width: 75%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ledger-filter-chips .chip { overflow-wrap: anywhere; }
.ledger-filter-chips {
  margin-bottom: 8px;
}
.expense-summary {
  margin-bottom: 0;
  padding: 16px;
  color: var(--ink);
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.expense-summary .caption {
  color: var(--muted);
  font-size: 12px;
}
.expense-summary .balance {
  margin: 6px 0 10px;
  font-size: clamp(28px, 7.4vw, 36px);
  font-weight: 650;
  letter-spacing: -.025em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.summary-scope {
  margin: -2px 0 10px;
  color: var(--muted);
  font-size: 12px;
}
.summary-metrics {
  padding-top: 10px;
  gap: 12px;
  border-top: 1px solid var(--line);
}
.summary-metrics > :first-child + div {
  padding-left: 14px;
  border-left: 1px solid var(--line);
}
.expense-summary .summary-metrics p {
  margin-top: 3px;
  font-size: 18px;
  font-weight: 550;
  overflow-wrap: anywhere;
}
.summary-secondary {
  margin-top: 8px;
  color: var(--muted);
  font-size: 12px;
}
.recurring-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  margin: 10px 0 12px;
  padding: 8px 12px;
  text-align: left;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 14px;
  font-size: 14px;
}
.recurring-symbol {
  color: var(--onSoft);
  font-size: 21px;
  line-height: 1;
}
.recurring-count {
  padding: 3px 8px;
  color: var(--onSoft);
  background: var(--soft);
  border-radius: 8px;
  font-size: 12px;
}
.ledger-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}
.ledger-type-switch {
  flex: 1;
  gap: 4px;
  min-width: 156px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--paper);
}
.ledger-type-switch button {
  min-height: 40px;
  padding: 7px 6px;
  border: 0;
  background: transparent;
}
.ledger-type-switch button.active {
  color: var(--onAccent);
  background: var(--accent);
}
.ledger-view-tabs {
  flex-shrink: 0;
  gap: 10px;
  margin-bottom: 0;
  border-bottom: 0;
}
.ledger-view-tabs button {
  min-height: 44px;
  padding: 8px 0;
  white-space: nowrap;
}
.ledger-list-caption {
  font-size: 12px;
}
.ledger-day-card {
  margin-top: 16px;
  padding: 0 15px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 17px;
}
.ledger-day-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 0;
  border-bottom: 1px solid var(--line);
}
.ledger-day-heading h2 {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 8px;
  font-size: 14px;
  font-weight: 600;
}
.ledger-weekday {
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
  white-space: nowrap;
}
.ledger-day-totals {
  display: grid;
  flex-shrink: 0;
  max-width: 58%;
  color: var(--muted);
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ledger-entry {
  gap: 10px;
  padding: 15px 0;
}
.ledger-entry:last-child {
  border-bottom: 0;
}
.ledger-entry .number {
  font-size: 16px;
  font-weight: 600;
}
</style>
