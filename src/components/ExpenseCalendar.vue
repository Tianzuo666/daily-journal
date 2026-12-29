<script setup lang="ts">
import AutoLoad from './AutoLoad.vue'
import { computed, ref, watch } from 'vue'
import { counted, money, monthBounds, type Entry, type LedgerFilter } from '../domain'
import { useJournal } from '../stores/journal'
import { offsetMonth } from '../ledger'
import DateField from './DateField.vue'
import CategoryIcon from './CategoryIcon.vue'

const props = defineProps<{ filter: LedgerFilter; rows: Entry[]; returnDay: string; highlight?: 'empty' | 'active' }>()
const emit = defineEmits<{ add: [day: string]; edit: [entry: Entry]; details: [day: string]; month: [month: string] }>()
const store = useJournal()
const month = ref(''), day = ref('')
// 只在日期范围变化时重新定位，补记后保留所选日。
watch([() => props.filter.from, () => props.filter.to], ([from,to]) => {
  const remembered = props.returnDay
  const target = remembered && remembered >= from && (!to || remembered <= to) ? remembered
    : from > store.today ? from : to && to < store.today ? to : store.today
  month.value = target.slice(0,7)
  day.value = target
}, { immediate: true })
const within = (d: string) => (!props.filter.from || d >= props.filter.from) && (!props.filter.to || d <= props.filter.to)
const totals = computed(() => {
  const map = new Map<string, { expense: number; income: number }>()
  for (const e of props.rows) if (counted(e, store.today)) {
    const value = map.get(e.date) || { expense: 0, income: 0 }
    value[e.type] += e.amountCents
    map.set(e.date, value)
  }
  return map
})
const type = computed(() => props.filter.type || 'expense')
const dates = computed(() => {
  const { from, to } = monthBounds(month.value)
  const offset = (new Date(from + 'T12:00:00').getDay()+6)%7
  return [...Array<string>(offset).fill(''), ...Array.from({length:Number(to.slice(8))}, (_,i) => month.value + '-' + String(i+1).padStart(2,'0'))]
})
const amount = (d: string) => totals.value.get(d)?.[type.value] ?? 0
const peak = computed(() => Math.max(1,...dates.value.map(amount)))
const entryLimit = ref(40)
watch(day, () => { entryLimit.value = 40 })
const items = computed(() => props.rows.filter(e => e.date === day.value))
const short = (value: number) => value >= 10000000000 ? (value/10000000000).toFixed(1)+'亿' : value >= 1000000 ? (value/1000000).toFixed(1)+'万' : value >= 100000 ? (value/100000).toFixed(1)+'千' : String(+((value/100).toFixed(2)))
// 跨月筛选内翻页不收窄原范围，翻到范围外时切换至目标自然月。
function move(next: string, today = false) {
  const {from,to} = monthBounds(next)
  if ((props.filter.from && to < props.filter.from) || (props.filter.to && from > props.filter.to) || today && !within(store.today)) emit('month', next)
  month.value = next
  day.value = today ? store.today : within(from) ? from : props.filter.from
}
</script>
<template>
  <section class="panel stack compact-stack">
    <div class="row">
      <button class="icon-button" aria-label="上月" :disabled="month <= '2026-01'" @click="move(offsetMonth(month,-1))">‹</button>
      <DateField month :model-value="month" @update:model-value="move($event)" />
      <button class="icon-button" aria-label="下月" :disabled="month === '9999-12'" @click="move(offsetMonth(month,1))">›</button>
      <button class="text-link" @click="move(store.today.slice(0,7),true)">今天</button>
    </div>
    <div class="heat">
      <span v-for="w in '一二三四五六日'" :key="w" class="muted">{{ w }}</span>
      <button v-for="(d,i) in dates" :key="i" :disabled="!d || !within(d)" :aria-pressed="day===d"
        :class="{ today:d===store.today, future:d>store.today, highlight:highlight && d && within(d) && d<=store.today && (highlight === 'active' ? amount(d)>0 : !amount(d)) }"
        :style="{ '--heat': Math.round(Math.sqrt(amount(d)/peak)*36)+'%' }" @click="day=d">
        <span v-if="d">{{ Number(d.slice(8)) }}{{ !filter.type && totals.get(d)?.income ? '·' : '' }}</span>
        <small v-if="amount(d)">{{ short(amount(d)) }}</small>
      </button>
    </div>
    <p class="muted">本月筛选内{{ type === 'income' ? '收入' : '支出' }}（元）{{ !filter.type ? ' · 日期旁的点表示有收入' : '' }}{{ highlight ? highlight === 'active' ? ' · 已标出有记录日' : ' · 已标出无记录日' : '' }}</p>
    <div class="row wrap"><strong>{{ day }}</strong><button class="text-link" @click="emit('details',day)">查看当天明细 ›</button></div>
    <p v-if="day > store.today" class="muted">未来账单，到当天计入统计</p>
    <p v-else><span v-if="filter.type !== 'income'">支出 ¥{{ money(totals.get(day)?.expense || 0) }}　</span><span v-if="filter.type !== 'expense'">收入 ¥{{ money(totals.get(day)?.income || 0) }}</span></p>
    <button v-for="e in items.slice(0, entryLimit)" :key="e.id" class="ledger-row" @click="emit('edit', e)">
      <CategoryIcon :category="store.data.categories.find(c => c.id === e.categoryId)" />
      <span class="grow">
        <span class="ledger-line">
          <span class="ledger-category">{{ store.data.categories.find(c => c.id === e.categoryId)?.name || '未分类' }}</span>
          <time v-if="e.time" :datetime="e.time">{{ e.time }}</time>
          <span v-if="e.excluded" class="ledger-meta">不计入</span>
          <span class="number">{{ e.type === 'income' ? '+' : '−' }}¥{{ money(e.amountCents) }}</span>
        </span>
        <span v-if="e.remark.trim()" class="ledger-remark">{{ e.remark.trim() }}</span>
      </span>
    </button>
    <AutoLoad :finished="!(items.length > entryLimit)" @load="entryLimit += 40" />
    <p v-if="!items.length" class="muted">当天没有符合条件的账单</p>
    <button class="primary full" @click="emit('add',day)">＋ 记这一天</button>
  </section>
</template>
<style scoped>
.heat {
  display: grid;
  grid-template-columns: repeat(7,minmax(0,1fr));
  text-align: center;
  gap: 2px;
}
.heat button {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 54px;
  border-radius: 9px;
  padding: 0;
  background: color-mix(in srgb,var(--action) var(--heat),var(--paper));
}
.heat small {
  font-size: 11px;
  overflow-wrap: anywhere;
}
.heat .today { text-decoration: underline; }
.heat .future { color: var(--muted); }
.heat .highlight { box-shadow: inset 0 0 0 2px var(--action); }
.heat button[aria-pressed=true] {
  background: var(--action);
  color: var(--onAction);
}
</style>
