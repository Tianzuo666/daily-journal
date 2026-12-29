<script setup lang="ts">
import AutoLoad from './AutoLoad.vue'
import { computed, ref, watch } from 'vue'
import { counted, filterEntries, money, refineEntries, type Entry, type LedgerFilter, type EntryType } from '../domain'
import { colorFor } from '../categoryStyle'
import { overview, priorSpan, sum, type Span } from '../ledger'
import { useJournal } from '../stores/journal'
import TrendPanel from './TrendPanel.vue'
import CategoryIcon from './CategoryIcon.vue'

const props = defineProps<{ filter: LedgerFilter; recent: 6 | 12 | null }>()
const emit = defineEmits<{
  recent: [value: 6 | 12]; details: [filter: LedgerFilter]; edit: [entry: Entry]
  calendar: [type: EntryType, mode: 'active' | 'empty']
}>()
const store = useJournal(), type = ref<EntryType>(props.filter.type || 'expense'), compare = ref(false)
watch(() => props.filter.type, value => { type.value = value || 'expense' })
const categoryLimit = ref(40)
watch([() => props.filter, type, compare], () => { categoryLimit.value = 40 }, { deep: true })
const categoryMap = computed(() => new Map(store.data.categories.map(c => [c.id, c])))
const expense = computed(() => type.value === 'expense')
const label = computed(() => expense.value ? '支出' : '收入')
const prior = computed(() => priorSpan(props.filter,store.today))
// 当前和上期只替换日期，金额、分类、图片和备注条件完全相同。
function select(span: Span) {
  return filterEntries(store.data.entries,{ ...props.filter, from: span.from, to: span.to, type: type.value }).filter(e => counted(e,store.today))
}
const rows = computed(() => select(props.filter))
const past = computed(() => prior.value ? select(prior.value) : [])
const stats = computed(() => overview(rows.value,props.filter,store.today))
const before = computed(() => sum(past.value))
const diff = computed(() => stats.value.total - before.value)
const top = computed(() => refineEntries(rows.value,{...props.filter,sort:'desc'}).slice(0,5))
const comparing = computed(() => compare.value && !!prior.value)
const amount = (v: number | null) => v === null ? '—' : '¥'+money(v)
function change(delta: number) {
  if (!delta) return '持平'
  const verb = expense.value ? delta > 0 ? '多花' : '少花' : delta > 0 ? '增加' : '减少'
  return verb + ' ' + amount(Math.abs(delta))
}
// 两期取并集，保留本期消失的分类。
const categories = computed(() => {
  const groups = new Map<string,{ total: number; old: number; count: number }>()
  for (const [data, key] of [[rows.value, 'total'], [past.value, 'old']] as const) {
    for (const e of data) {
      const item = groups.get(e.categoryId) ?? {total:0,old:0,count:0}
      item[key] += e.amountCents
      if (key === 'total') item.count++
      groups.set(e.categoryId, item)
    }
  }
  return [...groups].map(([id, g]) => ({ ...g, id, category:categoryMap.value.get(id),
    delta:g.total-g.old, ratio:stats.value.total ? g.total*100/stats.value.total : 0 }))
    .filter(g => comparing.value || g.count)
    .sort((a,b) => comparing.value ? Math.abs(b.delta)-Math.abs(a.delta) : b.total-a.total)
})
const summary = computed(() => categories.value.filter(g => g.delta*diff.value>0).slice(0,2).map(g => g.category?.name+' '+change(g.delta)).join('，'))
// 下钻只带入实际计入统计的账单，当前月排除未来日期。
function details(extra: Partial<LedgerFilter> = {}) {
  const filter: LedgerFilter = { ...props.filter, type:type.value, scope:'included', ...extra }
  if (!filter.to || filter.to > store.today) filter.to = store.today
  if (filter.from <= filter.to) emit('details',filter)
}
</script>

<template>
  <div class="analytics">
    <div v-if="!filter.type" class="segmented">
      <button :class="{active:expense}" @click="type='expense'">支出分析</button>
      <button :class="{active:!expense}" @click="type='income'">收入分析</button>
    </div>
    <details class="panel" open>
      <summary>{{ expense ? '消费' : '收入' }}概览 · {{ amount(stats.total) }}</summary>
      <p v-if="prior" class="muted">较 {{ prior.from }} 至 {{ prior.to }}<br>
        <strong>{{ change(diff) }}</strong> {{ before ? '（' + (diff>0?'+':'') + (diff/before*100).toFixed(1) + '%）' : '（上期无'+label+'）' }}
      </p>
      <div class="metrics">
        <div>日均{{ label }}<b>{{ amount(stats.avg) }}</b></div>
        <div>笔均{{ label }}<b>{{ amount(stats.perBill) }}</b></div>
        <button :disabled="!top.length" @click="emit('edit',top[0])">最大单笔<b>{{ top.length ? amount(top[0].amountCents) : '—' }}</b></button>
        <button :disabled="!rows.length" @click="details()">{{ label }}笔数<b>{{ rows.length }} 笔</b></button>
        <button :disabled="!stats.active" @click="emit('calendar',type,'active')">{{ label }}天数<b>{{ stats.active }} 天</b></button>
        <button :disabled="!stats.days" @click="emit('calendar',type,'empty')">无{{ label }}记录<b>{{ stats.days ? stats.days - stats.active + ' 天' : '—' }}</b></button>
      </div>
    </details>
    <details class="panel" open>
      <summary>{{ expense ? '钱花在哪' : '收入来源' }}</summary>
      <div class="row wrap">
        <span class="muted">{{ comparing ? '本期与上期 · 按差额大小' : '按金额从高到低' }}</span>
        <button v-if="prior" class="filter-option" :class="{active:comparing}" @click="compare=!compare">{{ comparing?'看占比':'与上期比' }}</button>
        <span v-else class="muted">选择自然月可对比上期</span>
      </div>
      <p v-if="comparing && summary" class="insight">{{ summary }}</p>
      <div v-for="item in categories.slice(0, categoryLimit)" :key="item.id" class="breakdown">
        <button class="row full" @click="details({categoryIds:[item.id]})">
          <CategoryIcon :category="item.category" />
          <span class="grow">{{ item.category?.name }}</span>
          <span>{{ comparing ? '本期' : item.ratio.toFixed(1)+'% · '+item.count+'笔 ·' }} {{ amount(item.total) }} ›</span>
        </button>
        <div v-if="comparing && prior" class="row wrap">
          <button class="text-link" @click="details({ ...prior, categoryIds:[item.id] })">上期 {{ amount(item.old) }} ›</button>
          <span>{{ change(item.delta) }}</span>
        </div>
        <div v-else class="stat-bar"><span :style="{ width: item.ratio+'%', background:colorFor(item.category) }"></span></div>
      </div>
      <AutoLoad :finished="!(categories.length > categoryLimit)" @load="categoryLimit += 40" />
      <p v-if="!categories.length" class="muted">没有符合条件的{{ label }}</p>
    </details>
    <details class="panel">
      <summary>{{ label }}趋势{{ recent ? ' · 近'+recent+'个月' : '' }}</summary>
      <TrendPanel :rows="rows" :filter="filter" :recent="recent" @recent="emit('recent',$event)" @details="details" />
    </details>
    <details v-if="expense" class="panel">
      <summary>大额支出 TOP 5</summary>
      <button v-for="(e,i) in top" :key="e.id" class="ledger-row" @click="emit('edit',e)">
        <strong>{{ i+1 }}</strong><span class="grow">{{ e.remark || store.data.categories.find(c=>c.id===e.categoryId)?.name }}<br><small>{{ e.date }} {{ e.time }}</small></span>
        {{ amount(e.amountCents) }}
      </button>
      <button v-if="top.length" class="text-link" @click="details({sort:'desc'})">查看全部支出 ›</button>
      <p v-else class="muted">暂无支出记录</p>
    </details>
  </div>
</template>

<style scoped>
.analytics {
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(88px,1fr));
  gap: 12px 6px;
  margin-top: 14px;
}
.metrics > * {
  color: var(--muted);
  font-size: 12px;
  text-align: left;
  padding: 0;
}
.metrics b {
  display: block;
  color: var(--ink);
  font-size: 16px;
  margin-top: 4px;
}
.breakdown {
  margin-top: 13px;
  font-size: 13px;
}
.breakdown button.row {
  padding: 0;
  text-align: left;
  gap: 6px;
}
.breakdown button.row span:last-child {
  max-width: 65%;
  text-align: right;
}
.insight {
  background: var(--soft);
  color: var(--onSoft);
  padding: 10px;
  border-radius: 10px;
  margin-top: 8px;
}
</style>
