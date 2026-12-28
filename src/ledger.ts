import { counted, localDate, monthBounds, type Entry, type LedgerFilter, type Occurrence, type Snapshot } from './domain'

export type Span = { from: string; to: string }
export const sum = (entries: Entry[]) => entries.reduce((n, e) => n + e.amountCents, 0)
export const offsetDay = (day: string, n: number) => {
  const d = new Date(day + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return localDate(d)
}
export const offsetMonth = (month: string, n: number) => {
  const [year, m] = month.split('-').map(Number)
  return localDate(new Date(year, m - 1 + n, 1)).slice(0, 7)
}
// 以自然日计数，避免跨夏令时少算或多算一天。
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
export function quickRanges(today: string): Record<string, Span> {
  const month = today.slice(0, 7), year = Number(today.slice(0, 4))
  const monday = offsetDay(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7))
  const yesterday = offsetDay(today, -1)
  return {
    今天: { from: today, to: today }, 昨天: { from: yesterday, to: yesterday },
    本周: { from: monday, to: offsetDay(monday, 6) }, 上周: { from: offsetDay(monday, -7), to: offsetDay(monday, -1) },
    本月: monthBounds(month), 上月: monthBounds(offsetMonth(month, -1)),
    今年: { from: year + '-01-01', to: year + '-12-31' }, 去年: { from: year - 1 + '-01-01', to: year - 1 + '-12-31' },
    '近7天': { from: offsetDay(today, -6), to: today }, '近30天': { from: offsetDay(today, -29), to: today },
  }
}
// 只比较完整自然月，当前月按今天对齐，前月较短时截到月末。
export function priorSpan({ from, to }: Span, today: string): Span | null {
  if (!from || !to || from > today || from === '1900-01-01') return null
  const month = from.slice(0, 7)
  if (from !== month + '-01' || to !== monthBounds(month).to) return null
  const prev = monthBounds(offsetMonth(month, -1))
  if (month === today.slice(0, 7)) prev.to = [prev.to, prev.from.slice(0, 8) + today.slice(8)].sort()[0]
  return prev
}
export function overview(rows: Entry[], span: Span, today: string) {
  const list = rows.filter(e => counted(e, today))
  const total = sum(list), active = new Set(list.map(e => e.date)).size
  const days = span.from && span.to ? Math.max(0, daysBetween(span.from, span.to < today ? span.to : today) + 1) : 0
  return { total, active, days, avg: days ? Math.round(total / days) : null, perBill: list.length ? Math.round(total / list.length) : null }
}
// 优先使用明确筛选的分类和单日，避免用备注或金额筛选值创建新账单。
export function prefill(data: Snapshot, filter: LedgerFilter, today: string) {
  const category = filter.categoryIds.length === 1 ? data.categories.find(c => c.id === filter.categoryIds[0] && (!filter.type || filter.type === c.type)) : undefined
  const type = category?.type || filter.type || 'expense'
  const available = data.categories.filter(c => c.type === type).sort((a, b) => a.position - b.position)
  const recent = data.recent[type].find(id => available.some(c => c.id === id))
  return { type, categoryId: category?.id || recent || available[0]?.id || '', date: filter.from && filter.from === filter.to ? filter.from : today }
}
export const periodRemark = (period: Pick<Occurrence, 'name' | 'remark'>) =>
  [...new Set([period.name.trim(), period.remark.trim()].filter(Boolean))].join(' · ')

// 仅统计已保存的同类备注，重复项展示最近一次的拼写。
export function remarkHints(entries: Entry[], draft: Entry, today: string) {
  const start = offsetDay(today, -89), keyword = draft.remark.trim().toLocaleLowerCase()
  const map = new Map<string, { text: string; count: number; last: number }>()
  for (const e of entries) {
    if (e.deletedAt || e.date < start || e.date > today || e.type !== draft.type || e.categoryId !== draft.categoryId) continue
    const text = e.remark.trim(), key = text.toLocaleLowerCase()
    if (!key || !key.includes(keyword)) continue
    const old = map.get(key)
    if (!old) map.set(key, { text, count: 1, last: e.createdAt })
    else {
      old.count++
      if (e.createdAt > old.last) { old.text = text; old.last = e.createdAt }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, 5).map(v => v.text)
}
