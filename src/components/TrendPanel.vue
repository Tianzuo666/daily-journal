<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { money, monthBounds, type Entry, type LedgerFilter } from '../domain'
import { daysBetween, offsetDay, offsetMonth, sum, type Span } from '../ledger'
import { useJournal } from '../stores/journal'

const props = defineProps<{ filter: LedgerFilter; rows: Entry[]; recent: 6 | 12 | null }>()
const emit = defineEmits<{ recent: [6 | 12]; details: [range: Span] }>()
const store = useJournal()
const modes = ['日','周','月'] as const
const unit = ref<typeof modes[number]>('日'), page = ref(''), selected = ref('')
const extent = computed(() => {
  const dates = props.rows.map(e => e.date).sort()
  const from = props.filter.from || dates[0] || store.today
  const end = props.filter.to || dates.at(-1) || store.today
  return { from, to: end > store.today ? store.today : end }
})
// 日按月、周按季、月按年分屏，避免长日期范围生成大量空柱。
watch([() => props.filter.from, () => props.filter.to], () => {
  unit.value = extent.value.from.slice(0,7) === extent.value.to.slice(0,7) ? '日' : '月'
  page.value = ''
}, { immediate: true })
watch(unit, () => { page.value = ''; selected.value = '' })
const chart = computed(() => {
  const { from, to } = extent.value
  const end = page.value || to
  const month = end.slice(0,7)
  const step = unit.value === '日' ? 1 : unit.value === '周' ? 7 : 0
  const weekday = (d: string) => (new Date(d + 'T12:00:00').getDay() + 6) % 7
  const lower = step === 7 ? offsetDay(end, -weekday(end) - 7*11) : offsetMonth(month, step ? 0 : -11) + '-01'
  const start = lower < from ? from : lower
  const buckets: (Span & { label: string; amount: number; count: number })[] = []
  const rows = props.rows.filter(e => e.date >= start && e.date <= end)
  for (let d = start; d <= end;) {
    const last = step === 1 ? d : step === 7 ? offsetDay(d,6-weekday(d)) : monthBounds(d.slice(0,7)).to
    const until = last < end ? last : end
    const items = rows.filter(e => e.date >= d && e.date <= until)
    buckets.push({ from: d, to: until, amount: sum(items), count: items.length, label: step === 1 ? String(+d.slice(8)) : step === 7 ? d.slice(5) : d.slice(0,7) })
    if (until >= end) break
    d = offsetDay(until,1)
  }
  const daily = rows.length && step === 1 ? Math.round(sum(rows) / (daysBetween(start,end) + 1)) : 0
  const next = step === 7 ? offsetDay(end, 84) : monthBounds(offsetMonth(month, step ? 1 : 12)).to
  return { buckets, daily, max: Math.max(1,...buckets.map(b => b.amount)), start, end, prev: start > from ? offsetDay(start,-1) : '', next: end < to ? next < to ? next : '' : null }
})
const current = computed(() => chart.value.buckets.find(b => b.from === selected.value) || chart.value.buckets.at(-1))
function flip(end: string | null) {
  if (end === null) return
  selected.value = ''
  page.value = end
}
</script>
<template>
  <div class="stack compact-stack">
    <div class="toolbar">
      <button v-for="n in ([6,12] as const)" :key="n" class="filter-option" :class="{active:recent===n}" :aria-pressed="recent===n" @click="emit('recent',n)">近{{ n }}个月</button>
    </div>
    <div class="segmented"><button v-for="u in modes" :key="u" :class="{active:unit===u}" @click="unit=u">按{{ u }}</button></div>
    <template v-if="current">
      <div class="row">
        <button class="icon-button" aria-label="上一段" :disabled="!chart.prev" @click="flip(chart.prev)">‹</button>
        <span class="muted">{{ chart.start }} 至 {{ chart.end }}</span>
        <button class="icon-button" aria-label="下一段" :disabled="chart.next===null" @click="flip(chart.next)">›</button>
      </div>
      <div class="bars">
        <button v-for="b in chart.buckets" :key="b.from" :aria-pressed="current.from===b.from" :aria-label="b.from+' 至 '+b.to+' 金额 '+money(b.amount)" @click="selected=b.from">
          <i :style="{ height: Math.max(1, b.amount/chart.max*100)+'%' }"></i>
        </button>
        <span v-if="chart.daily" class="guide" :style="{ bottom: chart.daily/chart.max*100+'%' }"></span>
      </div>
      <div class="row muted"><span>{{ chart.buckets[0].label }}</span><span v-if="chart.daily">虚线 · 日均 ¥{{ money(chart.daily) }}</span><span>{{ chart.buckets.at(-1)?.label }}</span></div>
      <button class="secondary full" @click="emit('details',{from:current.from,to:current.to})">
        {{ current.from }}{{ current.from!==current.to?' 至 '+current.to:'' }} · {{ current.count }} 笔 · ¥{{ money(current.amount) }} ›
      </button>
    </template>
    <p v-else class="muted">所选日期尚未到达</p>
  </div>
</template>
<style scoped>
.bars {
  display: flex;
  height: 130px;
  position: relative;
}
.bars button {
  flex: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  min-width: 0;
  padding: 0 1px;
}
.bars i {
  width: 100%;
  max-width: 38px;
  background: var(--action);
  border-radius: 4px 4px 0 0;
  opacity: .55;
}
.bars button[aria-pressed=true] i { opacity: 1; }
.guide {
  position: absolute;
  width: 100%;
  border-top: 1px dashed var(--ink);
  pointer-events: none;
}
</style>
