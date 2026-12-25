import { describe, expect, it } from 'vitest'
import { parseTimer, timerDue, timerMessage } from './timerPush'

const NOW = 1_800_000_000_000
const ok = { endsAt: NOW + 600_000, title: ' Write ', minutes: 10, planned: true }

describe('parseTimer', () => {
  it('accepts a sane timer and trims the title', () => {
    expect(parseTimer(ok, NOW)).toEqual({ endsAt: NOW + 600_000, title: 'Write', minutes: 10, planned: true })
    expect(parseTimer({ ...ok, planned: 'yes' }, NOW)?.planned).toBe(false)
  })
  it('rejects bad shapes and values', () => {
    for (const bad of [null, 'x', 5, { ...ok, endsAt: 'soon' }, { ...ok, endsAt: Number.NaN }, { ...ok, endsAt: NOW - 3_600_000 }, { ...ok, endsAt: NOW + 30 * 3_600_000 }, { ...ok, minutes: 0 }, { ...ok, minutes: 1.5 }, { ...ok, minutes: 2000 }, { ...ok, title: '' }, { ...ok, title: '  ' }, { ...ok, title: 'x'.repeat(201) }, { ...ok, title: 5 }]) {
      expect(parseTimer(bad, NOW), JSON.stringify(bad)).toBeNull()
    }
  })
  it('still accepts one that ended a few seconds ago', () => {
    expect(parseTimer({ ...ok, endsAt: NOW - 5_000 }, NOW)).not.toBeNull()
  })
})

describe('timerDue and timerMessage', () => {
  it('is due only at or after its end', () => {
    const t = parseTimer(ok, NOW)!
    expect(timerDue(t, NOW)).toBe(false)
    expect(timerDue(t, t.endsAt)).toBe(true)
    expect(timerDue(null, NOW)).toBe(false)
    expect(timerDue(undefined, NOW)).toBe(false)
  })
  it('words a planned timer and a plain focus session differently', () => {
    expect(timerMessage({ title: 'Write', minutes: 45, planned: true })).toEqual({ title: 'Time’s up', body: 'Write · 45 min' })
    expect(timerMessage({ title: 'Write', minutes: 25, planned: false })).toEqual({ title: 'Focus session done', body: '25 min on Write' })
  })
})
