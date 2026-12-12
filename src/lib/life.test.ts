import { describe, expect, it } from 'vitest'
import { billState, habitStats, inboxItems, isBillRule, upcomingDates } from './life'
import type { DailyTarget, Rule } from '@/types'

const rule = (over: Partial<Rule> = {}): Rule => ({ _id: 'h', what: 'target', title: 'Read', description: '', repeat: { freq: 'daily' }, startDate: '2026-12-01', tags: ['habit'], createdAt: '', updatedAt: '', ...over })
const t = (date: string, status = 'completed') => ({ ruleId: 'h', date, status }) as DailyTarget

describe('habits', () => {
  it('counts consecutive finished days and does not let an unfinished today break the streak', () => {
    const s = habitStats(rule(), [t('2026-12-24'), t('2026-12-25'), t('2026-12-26'), t('2026-12-27')], '2026-12-28')
    expect(s.streak).toBe(4)
    expect(s.doneToday).toBe(false)
    expect(s.last7.at(-1)).toBe('pending')
    expect(habitStats(rule(), [t('2026-12-27'), t('2026-12-28')], '2026-12-28')).toMatchObject({ streak: 2, doneToday: true })
  })
  it('a missed day resets the streak but keeps the best one', () => {
    const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-26', '2026-12-27']
    expect(habitStats(rule(), days.map((d) => t(d)), '2026-12-28')).toMatchObject({ streak: 2, best: 4 })
  })
  it('a weekday habit ignores weekends and is not due on them', () => {
    const r = rule({ repeat: { freq: 'weekdays' } })
    // Fri 25 Dec 2026 and Mon 28 Dec: the weekend between them is off.
    expect(habitStats(r, [t('2026-12-24'), t('2026-12-25'), t('2026-12-28')], '2026-12-28').streak).toBe(3)
    expect(habitStats(r, [], '2026-12-27').doneToday).toBeNull()
  })
})

describe('dates and inbox', () => {
  it('lists the next occurrence of each date within the window, soonest first', () => {
    const r1 = rule({ _id: 'a', title: 'Ada', tags: ['date', 'birthday'], repeat: { freq: 'yearly', month: 1, day: 2 }, startDate: '2020-01-01' })
    const r2 = rule({ _id: 'b', title: 'Rent', tags: ['date', 'bill'], repeat: { freq: 'monthly', day: 30 }, startDate: '2020-01-01' })
    const r3 = rule({ _id: 'c', title: 'Far', tags: ['date'], repeat: { freq: 'yearly', month: 6, day: 1 }, startDate: '2020-01-01' })
    const out = upcomingDates([r1, r2, r3, rule()], '2026-12-28', 14)
    expect(out.map((u) => [u.rule.title, u.date, u.inDays])).toEqual([['Rent', '2026-12-30', 2], ['Ada', '2027-01-02', 5]])
  })
  it('lists only open inbox items, newest first', () => {
    const mk = (id: string, createdAt: string, status = 'not_started', tags = ['inbox']) => ({ _id: id, createdAt, status, tags }) as unknown as DailyTarget
    expect(inboxItems([mk('a', '2026-12-01'), mk('b', '2026-12-03'), mk('c', '2026-12-02', 'completed'), mk('d', '2026-12-04', 'not_started', ['x'])]).map((x) => x._id)).toEqual(['b', 'a'])
  })
})

describe('someday inbox', () => {
  it('stays out of day summaries and streaks, and planning it does not look like a move', async () => {
    const { api } = await import('./api')
    const { SOMEDAY } = await import('./dates')
    const { dayMap } = await import('./game')
    const store = new Map<string, string>()
    ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) }
    ;(globalThis as { window?: unknown }).window = { dispatchEvent: () => true }
    const t = await api.daily.create(SOMEDAY, { title: 'Read later', description: '', tags: ['inbox'], links: [{ url: 'https://a.dev' }] })
    expect((await api.history.daily()).some((r) => r.key === SOMEDAY)).toBe(false)
    expect(dayMap([t]).size).toBe(0)
    const planned = await api.daily.update(t._id, { period: '2027-01-05', tags: [] })
    expect(planned.date).toBe('2027-01-05')
    expect(planned.movedFrom).toBeUndefined()
    expect(planned.tags).toBeUndefined()
  })
})

describe('billState', () => {
  const rule = { _id: 'r', what: 'target', title: 'Rent', description: '', tags: ['date', 'bill'], repeat: { freq: 'monthly', day: 1 }, startDate: '2026-01-01', createdAt: '', updatedAt: '' } as unknown as Rule
  const t = (date: string, status: 'completed' | 'not_started', ruleId = 'r') => ({ _id: `${ruleId}:${date}`, ruleId, date, status }) as unknown as DailyTarget
  it('is upcoming before anything is due', () => {
    expect(billState(rule, [], '2026-12-29')).toEqual({ state: 'upcoming' })
  })
  it('is due on the day, overdue after it, and counts the days late', () => {
    expect(billState(rule, [t('2026-12-29', 'not_started')], '2026-12-29')).toMatchObject({ state: 'due' })
    expect(billState(rule, [t('2026-12-26', 'not_started')], '2026-12-29')).toMatchObject({ state: 'overdue', daysLate: 3 })
  })
  it('is paid once the target is finished, showing when', () => {
    expect(billState(rule, [t('2026-12-01', 'completed')], '2026-12-29')).toEqual({ state: 'paid', on: '2026-12-01' })
  })
  it('looks at the oldest unpaid one first and ignores other rules', () => {
    const s = billState(rule, [t('2026-11-01', 'not_started'), t('2026-12-01', 'not_started'), t('2026-12-02', 'not_started', 'other')], '2026-12-29')
    expect(s).toMatchObject({ state: 'overdue', target: { date: '2026-11-01' } })
  })
  it('knows a bill when it sees one', () => {
    expect(isBillRule(rule)).toBe(true)
    expect(isBillRule({ ...rule, tags: ['date', 'birthday'] })).toBe(false)
  })
})

