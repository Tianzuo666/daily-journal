import { describe, expect, it } from 'vitest'
import { emptySnapshot, filterEntries, groupEntriesByDay, monthBounds, monthFilter, type Entry } from '../src/domain'
import { overview, priorSpan, quickRanges, periodRemark, prefill, remarkHints } from '../src/ledger'
import { makeManifest, parseManifest } from '../src/backup-format'

const today = '2026-12-10'
const month = monthBounds('2026-12')
const filter = { ...monthFilter(), ...month }
const bill = (id: string, changes: Partial<Entry> = {}): Entry => ({
  id, categoryId: 'expense-0', type: 'expense', date: today, createdAt: 1, remark: '午餐', amountCents: 7500, ...changes,
})

describe('三期账单与统计', () => {
  it('明细保留未来和代付，按日与概览排除同一批金额，日均包含空白日期', () => {
    const rows = [bill('one'), bill('two'), bill('three',{ date: '2026-12-05' }), bill('four',{ date: '2026-12-06' }),
      bill('tomorrow',{ date: '2026-12-11' }), bill('paid',{ excluded: true }), bill('trash',{ deletedAt:1 })]
    const details = filterEntries(rows,filter)
    expect(details).toHaveLength(6)
    expect(groupEntriesByDay(details,today).map(g=>g.expense)).toEqual([0,15000,7500,7500])
    expect(overview(details,month,today)).toEqual({ total:30000, days:10, active:3, avg:3000, perBill:7500 })
    expect(overview(details,month,'2026-12-11').total).toBe(37500)
    expect(filterEntries(rows,{...filter,scope:'excluded'}).map(e=>e.id)).toEqual(['paid'])
  })
  it('短月截断、跨年近七天、非整月不做同期比较', () => {
    expect(priorSpan(monthBounds('2024-03'),'2024-03-31')).toEqual(monthBounds('2024-02'))
    expect(priorSpan({from:'2026-12-02',to:today},today)).toBeNull()
    expect(quickRanges('2027-01-02')['近7天']).toEqual({ from:'2026-12-27',to:'2027-01-02' })
  })
  it('仅单日预填，收入分类优先，周期名称与备注去空去重', () => {
    const data = emptySnapshot()
    expect(prefill(data,{ ...filter, type:'', categoryIds:['income-0'], from:today, to:today },'2026-12-11'))
      .toEqual({type:'income',categoryId:'income-0',date:today})
    expect(prefill(data,filter,'2027-01-05').date).toBe('2027-01-05')
    expect(periodRemark({name:'房租',remark:' 含物业费 '})).toBe('房租 · 含物业费')
    expect(periodRemark({name:'房租',remark:'房租 '})).toBe('房租')
    expect(periodRemark({name:'房租',remark:''})).toBe('房租')
  })
  it('备注限定日期和分类，按频次排序，排除删除项', () => {
    const data = [bill('1'), bill('2'), bill('3',{remark:'晚餐'}), bill('4',{date:'2025-01-01',remark:'旧'}),
      bill('5',{categoryId:'expense-1',remark:'地铁'}), bill('6',{deletedAt:2,remark:'已删除'})]
    expect(remarkHints(data,bill('new',{remark:''}),today)).toEqual(['午餐','晚餐'])
  })
  it('同日按发生时分倒序，同分钟按创建时间倒序，无时分排在午夜之后', () => {
    const rows = [
      bill('legacy', { createdAt: 8 }), bill('midnight', { time: '00:00', createdAt: 7 }),
      bill('early', { time: '09:10', createdAt: 6, amountCents: 9000 }),
      bill('late', { time: '20:30', createdAt: 1 }), bill('same', { time: '20:30', createdAt: 2 }),
      bill('older', { createdAt: 5 }),
    ]
    const order = ['same', 'late', 'early', 'midnight', 'legacy', 'older']
    expect(filterEntries(rows, filter).map(e => e.id)).toEqual(order)
    expect(groupEntriesByDay(rows, today)[0].entries.map(e => e.id)).toEqual(order)
    expect(filterEntries(rows, { ...filter, sort: 'desc' }).map(e => e.id))
      .toEqual(['early', 'same', 'late', 'midnight', 'legacy', 'older'])
  })
  it('金额全局排序，边界不重复，空白备注去空格', () => {
    const rows = [bill('old',{date:'2026-12-01',remark:' ',amountCents:9999}),bill('low',{amountCents:4999}),
      bill('high',{amountCents:10000}),bill('next',{amountCents:5000,remark:''})]
    expect(filterEntries(rows,{...filter,min:'50',max:'99.99',sort:'desc',blank:true}).map(e=>e.id)).toEqual(['old','next'])
  })
})

describe('备份升级', () => {
  it('旧二期数据没有发生时分，不能拿创建时间补写', () => {
    const { templates, ...data } = emptySnapshot()
    data.entries.push(bill('old'))
    const parsed = parseManifest(JSON.stringify({format:'daily-journal',version:2,createdAt:1,data})).data
    expect(parsed.templates).toEqual([])
    expect(parsed.entries[0].time).toBeUndefined()
    expect(parsed.entries[0].excluded).toBeFalsy()
  })
  it('时分、排除标记、外观及模板往返保留，拒绝无效时间和孤立模板', () => {
    const data = emptySnapshot()
    data.entries.push(bill('new',{time:'09:03',excluded:true}))
    Object.assign(data.categories[0],{icon:'meal',color:'#123456'})
    data.templates.push({id:'t',name:'午饭',categoryId:'expense-0',type:'expense',remark:'午餐'})
    expect(parseManifest(makeManifest(data))).toMatchObject({version:3,data})
    data.entries[0].time='25:00'
    expect(()=>makeManifest(data)).toThrow()
    data.entries[0].time='00:00'
    data.templates[0].categoryId='missing'
    expect(()=>makeManifest(data)).toThrow()
  })
})
