import { describe, expect, it } from 'vitest'
import { parseQuick } from './quick'
import { instances, occursOn, repeatFor } from './recurrence'
import type { Rule } from '../types'

const SATURDAY = '2026-12-26'

describe('parseQuick', () => {
  it('reads a day, a time and tags and keeps the rest as the title', () => {
    expect(parseQuick('call mum tomorrow at 5pm #family', SATURDAY)).toEqual({ title: 'call mum', date: '2026-12-27', remindAt: '17:00', tags: ['family'] })
  })
  it('understands weekdays, relative days and 24-hour times', () => {
    expect(parseQuick('Gym monday 6:30', SATURDAY)).toMatchObject({ title: 'Gym', date: '2026-12-28', remindAt: '06:30' })
    expect(parseQuick('pay rent in 3 days', SATURDAY)).toMatchObject({ title: 'pay rent', date: '2026-12-29' })
    expect(parseQuick('meeting 17:30', SATURDAY)).toMatchObject({ remindAt: '17:30' })
    expect(parseQuick('finish report next week', SATURDAY)).toMatchObject({ date: '2027-01-02' })
  })
  it('names the next such weekday, a week ahead when it is that day today', () => {
    expect(parseQuick('x saturday', SATURDAY).date).toBe('2027-01-02')
  })
  it('leaves plain text alone and de-duplicates tags', () => {
    expect(parseQuick('buy milk', SATURDAY)).toEqual({ title: 'buy milk', tags: [] })
    expect(parseQuick('a #work #Work', SATURDAY).tags).toEqual(['work'])
  })
  it('never turns the whole input into a date or time', () => {
    expect(parseQuick('tomorrow', SATURDAY)).toEqual({ title: 'tomorrow', tags: [] })
    expect(parseQuick('at 5pm', SATURDAY)).toEqual({ title: 'at 5pm', tags: [] })
  })
  it('ignores impossible times', () => {
    expect(parseQuick('call at 25', SATURDAY).remindAt).toBeUndefined()
  })
})

const rule = (over: Partial<Rule>): Rule => ({
  _id: 'r1', what: 'target', title: 'x', description: '', repeat: { freq: 'daily' }, startDate: '2026-01-01', createdAt: '', updatedAt: '', ...over,
})

describe('recurrence', () => {
  it('puts monthly rules on the last day of short months', () => {
    const r = rule({ repeat: { freq: 'monthly', day: 31 } })
    expect(['2026-02-28', '2026-03-31', '2026-04-30'].every((d) => occursOn(r, d))).toBe(true)
    expect(occursOn(r, '2026-04-29')).toBe(false)
  })
  it('skips weekends for weekday rules and respects start and end', () => {
    const r = rule({ repeat: { freq: 'weekdays' }, startDate: '2026-12-01', endDate: '2026-12-31' })
    expect([occursOn(r, '2026-12-25'), occursOn(r, '2026-12-26'), occursOn(r, '2026-11-30'), occursOn(r, '2027-01-01')]).toEqual([true, false, false, false])
  })
  it('builds the repeat that matches a date', () => {
    expect(repeatFor('weekly', SATURDAY)).toEqual({ freq: 'weekly', day: 6 })
    expect(repeatFor('monthly', SATURDAY)).toEqual({ freq: 'monthly', day: 26 })
  })
  it('creates items with fixed ids and a fixed time, and skips ones that exist', () => {
    const out = instances(rule({ startDate: '2026-12-26' }), '2026-12-20', '2026-12-28', (_k, id) => id === 'r1:2026-12-27')
    expect(out.map((i) => i._id)).toEqual(['r1:2026-12-26', 'r1:2026-12-28'])
    expect(out[0].updatedAt).toBe('2026-12-26T00:00:00.000Z')
  })
})
