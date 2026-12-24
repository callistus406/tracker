import { describe, expect, it } from 'vitest'
import { computeDue, normalizeSettings } from './reminderRules'
import { localTime } from './server/localTime'

describe('localTime', () => {
  it('reads the wall clock in a time zone', () => {
    expect(localTime(new Date('2026-12-27T07:35:00Z'), 'Africa/Lagos')).toEqual({ day: '2026-12-27', minutes: 8 * 60 + 35, dow: 0 })
    expect(localTime(new Date('2026-12-27T23:30:00Z'), 'Pacific/Auckland').day).toBe('2026-12-28')
  })
  it('shows midnight as 0, not 24', () => {
    expect(localTime(new Date('2026-12-27T00:05:00Z'), 'UTC').minutes).toBe(5)
  })
})

describe('computeDue', () => {
  const settings = { ...normalizeSettings({}), morning: { on: true, time: '08:00' }, weekly: { on: true, time: '08:30' } }
  const db = { daily: [{ _id: 'a', title: 'Gym', date: '2026-12-27', status: 'not_started' as const, remindAt: '08:15' }], weekly: [], expenses: [] }
  it('lists what is due, in order, with the weekly one pointing at the review', () => {
    const due = computeDue(settings, db, localTime(new Date('2026-12-27T07:35:00Z'), 'Africa/Lagos'))
    expect(due.map((d) => d.id)).toEqual(['t:a:08:15', 'morning:2026-12-27', 'weekly:2026-12-27'])
    expect(due[2].url).toBe('/review/')
  })
  it('skips reminders that are more than three hours late', () => {
    expect(computeDue(settings, db, { day: '2026-12-27', minutes: 12 * 60, dow: 0 })).toEqual([])
  })
  it('replaces malformed settings with defaults', () => {
    expect(normalizeSettings({ morning: { on: true, time: '25:99' } }).morning).toEqual({ on: true, time: '08:00' })
  })
})
