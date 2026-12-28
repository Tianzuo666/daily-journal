<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { Calendar as VanCalendar, Popup as VanPopup, type CalendarDayItem } from 'vant'
import 'vant/lib/calendar/style'
import { localDate, monthBounds, validDate } from '../domain'
import { offsetDay, offsetMonth } from '../ledger'

const props = defineProps<{ modelValue?: string; end?: string; label?: string; range?: boolean; month?: boolean; optional?: boolean; min?: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; 'update:end': [value: string] }>()
const open = ref(false), start = ref(''), finish = ref(''), side = ref<'start' | 'end'>('start')
const panel = ref(''), year = ref(0), choosingMonth = ref(false), today = ref(localDate())
const current = computed(() => side.value === 'start' ? start.value : finish.value)
const date = (s: string) => new Date(s + 'T12:00:00')
const minimum = computed(() => props.min || '1900-01-01')
const limit = computed(() => date(monthBounds(panel.value).to))
const first = computed(() => date([minimum.value, panel.value + '-01'].sort()[1]))
const selected = computed(() => current.value && current.value.startsWith(panel.value) ? date(current.value) : null)
const invalid = computed(() => !!(start.value && (start.value < minimum.value || finish.value && start.value > finish.value)))
const format = (s: string) => Number(s.slice(5, 7)) + '月' + Number(s.slice(8)) + '日'
const labelMonth = (s: string) => s.slice(0, 4) + '年' + Number(s.slice(5)) + '月'
const monthOf = (i: number) => year.value + '-' + String(i).padStart(2, '0')
const shortcuts = computed(() => ['今天', '昨天', '前天'].map((label, i) => ({ label, day: offsetDay(today.value, -i) })))

// 只在确认时回写，安卓返回键优先消费最上层弹窗。
function back(event: Event) {
  event.preventDefault()
  event.stopImmediatePropagation()
  if (choosingMonth.value && !props.month) choosingMonth.value = false
  else open.value = false
}
watch(open, visible => {
  if (visible) window.addEventListener('journal-back', back, true)
  else window.removeEventListener('journal-back', back, true)
}, { flush: 'sync' })
onUnmounted(() => window.removeEventListener('journal-back', back, true))

function selectSide(field: 'start' | 'end') {
  side.value = field
  panel.value = (current.value || start.value || finish.value || today.value).slice(0, 7)
  year.value = Number(panel.value.slice(0, 4))
  choosingMonth.value = false
}
// 先收起键盘，避免输入法和日历同时占用视口。
function show() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  today.value = localDate()
  start.value = props.month ? (props.modelValue || today.value.slice(0, 7)) + '-01' : props.modelValue || ''
  finish.value = props.end || ''
  side.value = 'start'
  panel.value = [minimum.value, start.value || finish.value || today.value].sort()[1].slice(0, 7)
  year.value = Number(panel.value.slice(0, 4))
  choosingMonth.value = !!props.month
  open.value = true
}
// 范围允许单边留空，选好开始日期后自动转到结束端。
function pick(value: string) {
  if (value) panel.value = value.slice(0, 7)
  if (side.value === 'end') finish.value = value
  else {
    start.value = value
    if (props.range && value) side.value = 'end'
  }
}
function chooseMonth(value: string) {
  panel.value = value
  if (props.month) start.value = value + '-01'
  else choosingMonth.value = false
}
function confirm() {
  if (invalid.value) return
  emit('update:modelValue', props.month ? start.value.slice(0, 7) : start.value)
  if (props.range) emit('update:end', finish.value)
  open.value = false
}
function markDay(item: CalendarDayItem) {
  if (item.date && localDate(item.date) === today.value) item.className = 'date-today'
  return item
}
</script>

<template>
  <div class="date-input" :class="{ compact: month }">
    <span v-if="label" class="muted">{{ label }}</span>
    <button type="button" class="date-open" :disabled="disabled" @click="show">
      <slot>{{ month ? labelMonth(modelValue || today.slice(0, 7)) : modelValue || (range ? '不限开始' : '请选择') }}{{ range ? ' 至 ' + (end || '不限结束') : '' }}</slot>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
    </button>
  </div>
  <VanPopup v-model:show="open" teleport="body" round position="bottom" :close-on-popstate="false">
    <section v-if="open" class="date-sheet">
      <div class="row"><h2>{{ month ? '选择月份' : range ? '选择日期范围' : '选择日期' }}</h2><button type="button" class="icon-button" aria-label="关闭" @click="open = false">×</button></div>
      <div class="date-scroll">
        <div v-if="range" class="pair">
          <button v-for="field in (['start','end'] as const)" :key="field" type="button" :class="side === field ? 'primary' : 'secondary'" @click="selectSide(field)">
            {{ field === 'start' ? start || '不限开始' : finish || '不限结束' }}
          </button>
        </div>
        <p v-else-if="!month && current" class="date-caption">{{ format(current) }} 周{{ '日一二三四五六'[date(current).getDay()] }}</p>
        <template v-if="choosingMonth">
          <div class="row">
            <button type="button" class="icon-button" :disabled="year <= 1900" @click="year--">‹</button>
            <input v-model.number="year" aria-label="年份" type="number" min="1900" max="9999" inputmode="numeric">
            <button type="button" class="icon-button" :disabled="year >= 9999" @click="year++">›</button>
          </div>
          <div class="month-grid">
            <button v-for="i in 12" :key="i" type="button" :class="panel === monthOf(i) ? 'primary' : 'secondary'" :disabled="!validDate(monthOf(i)+'-01') || monthOf(i) < minimum.slice(0,7)" @click="chooseMonth(monthOf(i))">{{ i }}月</button>
          </div>
        </template>
        <template v-else>
          <div class="toolbar">
            <button v-for="s in shortcuts" :key="s.day" type="button" class="filter-option" :class="{ active: current === s.day }" :disabled="s.day < minimum" @click="pick(s.day)">{{ s.label }}</button>
            <button v-if="optional || range" type="button" class="text-link" @click="pick('')">清除{{ range ? (side === 'start' ? '开始' : '结束') : '' }}</button>
          </div>
          <div class="row">
            <button type="button" class="icon-button" aria-label="上月" :disabled="panel <= minimum.slice(0,7)" @click="panel = offsetMonth(panel, -1)">‹</button>
            <button type="button" class="month-label" @click="year = Number(panel.slice(0,4)); choosingMonth = true">{{ labelMonth(panel) }} ⌄</button>
            <button type="button" class="icon-button" aria-label="下月" :disabled="panel === '9999-12'" @click="panel = offsetMonth(panel, 1)">›</button>
          </div>
          <VanCalendar :key="panel + side + current" :poppable="false" :show-title="false" :show-subtitle="false" :show-mark="false"
            :show-confirm="false" :safe-area-inset-bottom="false" :lazy-render="false" :first-day-of-week="1"
            :formatter="markDay" :row-height="44" :min-date="first" :max-date="limit" :default-date="selected"
            @select="pick(localDate($event as Date))" />
        </template>
      </div>
      <p v-if="invalid" class="field-error">结束日期不能早于开始日期</p>
      <footer>
        <button class="secondary" type="button" @click="open = false">取消</button>
        <button class="primary" type="button" :disabled="invalid || (choosingMonth && !month) || (!start && !range && !optional)" @click="confirm">
          {{ month ? '确认月份 · ' + labelMonth(start.slice(0,7)) : range ? '确认范围' : start ? '确认日期 · ' + format(start) : '确认清除' }}
        </button>
      </footer>
    </section>
  </VanPopup>
</template>

<style scoped>
.date-input { min-width: 0; }
.date-open {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  width: 100%;
  padding: 10px;
  min-height: 46px;
  border-radius: 12px;
  border: 1px solid var(--line);
  margin-top: 7px;
  color: var(--ink);
}
.compact .date-open {
  border: none;
  margin: 0;
  padding: 0;
  min-height: 36px;
}
.date-sheet {
  display: flex;
  flex-direction: column;
  max-height: 92vh;
  max-height: 92dvh;
  margin: auto;
  max-width: 640px;
  padding: 14px 16px max(14px, env(safe-area-inset-bottom));
  background: var(--paper);
  --van-calendar-selected-day-size: 36px;
  --van-calendar-selected-day-color: var(--onAction);
  --van-calendar-selected-day-background: var(--action);
  --van-calendar-header-shadow: none;
}
.date-scroll {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 12px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 0;
}
.date-scroll :deep(.van-calendar) { height: auto; }
.date-scroll :deep(.van-calendar__body) { flex: none; }
.date-scroll :deep(.van-calendar__selected-day) { border-radius: 50%; }
.date-scroll :deep(.date-today) { text-decoration: underline; }
.date-caption, .month-label {
  font-size: 18px;
  font-weight: 600;
}
.month-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.date-scroll input { text-align: center; }
.date-sheet footer {
  display: grid;
  grid-template-columns: 1fr 2.6fr;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.date-sheet button.primary {
  background: var(--action);
  color: var(--onAction);
  font-weight: 600;
  min-height: 50px;
  padding: 8px;
}
.date-sheet button.secondary { padding: 8px; }
</style>
