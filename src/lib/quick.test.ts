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

describe('durations and links in quick add', () => {
  const today = '2026-12-28'
  it('reads "for 45 min", "for 2h", "for 1.5 hours", "for an hour" and "for half an hour"', () => {
    expect(parseQuick('write report for 45 min', today)).toMatchObject({ title: 'write report', durationMin: 45 })
    expect(parseQuick('deep work tomorrow 9am for 2h #focus', today)).toMatchObject({ title: 'deep work', date: '2026-12-29', remindAt: '09:00', durationMin: 120, tags: ['focus'] })
    expect(parseQuick('read for 1.5 hours', today).durationMin).toBe(90)
    expect(parseQuick('walk for an hour', today).durationMin).toBe(60)
    expect(parseQuick('stretch for half an hour', today).durationMin).toBe(30)
  })
  it('does not treat other numbers as durations', () => {
    expect(parseQuick('5 min walk', today)).toEqual({ title: '5 min walk', tags: [] })
    expect(parseQuick('study for 5000 minutes', today).durationMin).toBeUndefined()
    expect(parseQuick('gift for 3 people', today).title).toBe('gift for 3 people')
  })
  it('lifts web addresses out of the title into links, without the trailing full stop', () => {
    const q = parseQuick('read https://arxiv.org/abs/1706.03762. then www.example.com/a #papers', today)
    expect(q.links).toEqual([{ url: 'https://arxiv.org/abs/1706.03762' }, { url: 'https://www.example.com/a' }])
    expect(q.title).toBe('read . then')
    expect(q.tags).toEqual(['papers'])
  })
  it('names a target after a lone address and ignores unsafe ones', () => {
    expect(parseQuick('https://arxiv.org/abs/1706.03762', today)).toMatchObject({ title: 'arxiv.org/abs/1706.03762', links: [{ url: 'https://arxiv.org/abs/1706.03762' }] })
    expect(parseQuick('javascript:alert(1) now', today).links).toBeUndefined()
  })
})

describe('parseQuick on the Weekly page', () => {
  const TODAY = '2026-12-29'
  it('keeps day names, "tomorrow" and times in the title', () => {
    expect(parseQuick('Tuesday, Dec 29, 2026 — Read the 10-K', TODAY, { days: false })).toMatchObject({ title: 'Tuesday, Dec 29, 2026 — Read the 10-K' })
    expect(parseQuick('Call the bank tomorrow at 5pm', TODAY, { days: false })).toEqual({ title: 'Call the bank tomorrow at 5pm', tags: [] })
  })
  it('still reads tags, lengths and links', () => {
    expect(parseQuick('Read paper for 45 min #research https://example.com/p', TODAY, { days: false })).toMatchObject({
      title: 'Read paper',
      durationMin: 45,
      tags: ['research'],
      links: [{ url: 'https://example.com/p' }],
    })
  })
  it('is unchanged on the Daily page', () => {
    expect(parseQuick('gym tomorrow 6pm', TODAY)).toMatchObject({ title: 'gym', date: '2026-12-30', remindAt: '18:00' })
  })
})

