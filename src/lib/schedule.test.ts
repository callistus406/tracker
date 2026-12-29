import { describe, expect, it } from 'vitest'
import { addMinutes, buildSchedule } from './schedule'

const t = (id: string, remindAt?: string, durationMin?: number, status = 'not_started') => ({ _id: id, title: id, status, remindAt, durationMin })

describe('schedule', () => {
  it('adds minutes and stops at the end of the day', () => {
    expect(addMinutes('09:00', 60)).toBe('10:00')
    expect(addMinutes('09:30', 45)).toBe('10:15')
    expect(addMinutes('23:30', 120)).toBe('23:59')
  })
  it('orders timed targets, drops untimed ones and flags overlaps', () => {
    const s = buildSchedule([t('b', '10:30', 30), t('none'), t('a', '10:00', 60), t('c', '11:30', 15, 'completed')])
    expect(s.map((x) => [x.id, x.start, x.end, x.overlap, x.done])).toEqual([
      ['a', '10:00', '11:00', false, false],
      ['b', '10:30', '11:00', true, false],
      ['c', '11:30', '11:45', false, true],
    ])
  })
  it('a block without a duration does not hide a later overlap', () => {
    expect(buildSchedule([t('a', '09:00'), t('b', '09:00', 30)]).map((x) => x.overlap)).toEqual([false, true])
  })
})
