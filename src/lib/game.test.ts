import { describe, expect, it } from 'vitest'
import { computeGame, computeStats, dayMap, levelFor, levelInfo, streaks } from './game'
import { insights, onThisDay, pickFocus, yearReview } from './insights'
import { addDays } from './dates'
import type { DailyTarget, Mark, Status } from '../types'

const TODAY = '2026-12-26'
const T = (date: string, status: Status, extra: Partial<DailyTarget> = {}): DailyTarget => ({
  _id: Math.random().toString(36).slice(2), title: 't', description: '', status, date, createdAt: `${date}T10:00:00.000Z`, updatedAt: `${date}T10:00:00.000Z`, ...extra,
})
const full = (d: string) => [T(d, 'completed'), T(d, 'completed')]
const mood = (key: string, value: number): Mark => ({ _id: `mood:${key}`, type: 'mood', key, value, createdAt: '', updatedAt: '' })

describe('streaks', () => {
  const days = dayMap([...full('2026-12-19'), ...full('2026-12-20'), ...full('2026-12-21'), ...full('2026-12-23'), ...full('2026-12-24'), ...full('2026-12-25'), T(TODAY, 'not_started')])
  it('stops at a missing day, and an unfinished today does not break it', () => {
    expect(streaks(days, new Set(), TODAY)).toEqual({ current: 3, best: 3 })
  })
  it('lets a rest day bridge a gap without counting', () => {
    expect(streaks(days, new Set(['2026-12-22']), TODAY)).toEqual({ current: 6, best: 6 })
  })
  it('counts today once it is finished, and is zero with no data', () => {
    expect(streaks(dayMap(full(TODAY)), new Set(), TODAY).current).toBe(1)
    expect(streaks(new Map(), new Set(), TODAY)).toEqual({ current: 0, best: 0 })
  })
})

describe('levels', () => {
  it('follows 0, 100, 300, 600 XP', () => {
    expect([0, 99, 100, 299, 300, 600].map(levelFor)).toEqual([1, 1, 2, 2, 3, 4])
    expect(levelInfo(150)).toMatchObject({ level: 2, into: 50, span: 200 })
  })
})

describe('XP and badges', () => {
  const data = {
    daily: [...full('2026-12-24'), T('2026-12-25', 'completed', { subtasks: [{ id: 'a', title: 'x', done: true }], focusMin: 25, ruleId: 'r' }), T('2026-12-25', 'completed'), T('2026-12-25', 'completed')],
    weekly: [{ ...T('2026-12-21', 'completed'), weekStartDate: '2026-12-21', weekEndDate: '2026-12-27' }] as never[],
    expenses: [{ date: '2026-12-25', amount: 5 }, { date: '2026-12-24', amount: 5 }],
    marks: [mood('2026-12-25', 4)],
  }
  it('adds up every source of XP', () => {
    // 5 daily x10, 1 weekly x25, 1 step x2, 25 min focus = 5, two full days x20, a full week x50, 2 logged days x3, 1 mood x2
    expect(computeGame(data, TODAY, 0).xp.total).toBe(50 + 25 + 2 + 5 + 40 + 50 + 6 + 2)
  })
  it('unlocks only what was earned and reports progress on the rest', () => {
    const by = Object.fromEntries(computeGame(data, TODAY, 0).achievements.map((a) => [a.id, a]))
    expect(by.first.unlocked).toBe(true)
    expect(by.ten).toMatchObject({ unlocked: false, progress: 5 })
    expect(by['perfect-day'].unlocked).toBe(true)
    expect(by['perfect-week'].unlocked).toBe(false)
  })
  it('counts consecutive past months under budget, and none without a budget', () => {
    const expenses = ['2026-08-10', '2026-09-10', '2026-10-10', '2026-12-01'].map((date) => ({ date, amount: 50 }))
    expect(computeStats({ ...data, expenses }, TODAY, 100).underBudgetMonths).toBe(3)
    expect(computeStats({ ...data, expenses }, TODAY, 0).underBudgetMonths).toBe(0)
    expect(computeStats({ ...data, expenses: [...expenses, { date: '2026-09-11', amount: 80 }] }, TODAY, 100).underBudgetMonths).toBe(1)
  })
})

describe('insights', () => {
  const none = { weekly: [], expenses: [], marks: [] }
  it('says nothing without enough data', () => {
    expect(insights({ ...none, daily: full('2026-12-25') }, TODAY, String)).toEqual([])
  })
  it('finds the best and worst weekday', () => {
    const daily: DailyTarget[] = []
    for (let i = 1; i <= 56; i++) {
      const d = addDays('2026-10-01', i)
      const dow = new Date(`${d}T12:00:00`).getDay()
      daily.push(T(d, dow === 2 ? 'completed' : 'not_started'), T(d, dow === 2 ? 'completed' : dow === 5 ? 'not_started' : 'completed'))
    }
    const [first] = insights({ ...none, daily }, TODAY, String)
    expect(first).toContain('Tuesdays')
    expect(first).toContain('Fridays')
  })
  it('does not call a single category a pattern', () => {
    const expenses = [{ date: '2026-12-25', amount: 5, category: 'food' }] as never[]
    expect(insights({ daily: [], weekly: [], expenses, marks: [] }, TODAY, String)).toEqual([])
  })
})

describe('on this day, focus pick, year review', () => {
  it('finds a month and a year back, and clamps to short months', () => {
    const out = onThisDay({ daily: [T('2026-11-26', 'completed', { title: 'Old' }), T('2025-12-26', 'not_started')], expenses: [{ date: '2025-12-26', amount: 9 }] }, TODAY)
    expect(out.map((m) => [m.label, m.done, m.total, m.spent])).toEqual([['A month ago', 1, 1, 0], ['A year ago', 0, 1, 9]])
    expect(onThisDay({ daily: [], expenses: [] }, '2026-03-31')).toEqual([])
    expect(onThisDay({ daily: [T('2026-02-28', 'completed')], expenses: [] }, '2026-03-31')[0].date).toBe('2026-02-28')
  })
  it('puts due reminders, then started, then the rest first', () => {
    const picks = pickFocus([T(TODAY, 'not_started', { _id: 'a' }), T(TODAY, 'in_progress', { _id: 'b' }), T(TODAY, 'not_started', { _id: 'c', remindAt: '08:00' }), T(TODAY, 'completed', { _id: 'd' }), T('2026-12-25', 'not_started', { _id: 'e' })], TODAY, '09:00')
    expect(picks.map((p) => p._id)).toEqual(['c', 'b', 'a'])
  })
  it('summarises one year only', () => {
    const data = { daily: [...full('2026-12-24'), T('2025-06-01', 'completed')], weekly: [], expenses: [{ date: '2026-12-25', amount: 10, category: 'food' as const }], marks: [mood('2026-12-25', 4)] }
    expect(yearReview(data, 2026, TODAY)).toMatchObject({ doneTargets: 2, spent: 10, moodAverage: 4, topCategory: { label: 'Food' } })
    expect(yearReview(data, 2025, TODAY).doneTargets).toBe(1)
  })
})
