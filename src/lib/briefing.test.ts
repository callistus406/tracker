import { describe, expect, it } from 'vitest'
import { buildBriefing, greeting } from './briefing'
import type { DailyTarget, Rule } from '@/types'

const day = '2026-12-28'
const d = (over: Partial<DailyTarget>): DailyTarget => ({ _id: Math.random().toString(), title: 't', description: '', status: 'not_started', date: day, createdAt: '2026-12-28T00:00:00Z', updatedAt: '', ...over }) as DailyTarget
const rule = (over: Partial<Rule>): Rule => ({ _id: 'r', what: 'target', title: 'x', description: '', repeat: { freq: 'daily' }, startDate: '2026-12-01', createdAt: '', updatedAt: '', ...over })
const data = (o: Partial<Parameters<typeof buildBriefing>[0]> = {}) => ({ daily: [], weekly: [], rules: [], marks: [], ...o })

describe('briefing', () => {
  it('says so when nothing is planned', () => {
    expect(buildBriefing(data(), day, 9).map((l) => l.key)).toEqual(['today'])
  })
  it('summarises today, the first timed block, slipped items, dates, habits and the inbox', () => {
    const lines = buildBriefing(
      data({
        daily: [
          d({ title: 'Read', remindAt: '09:00', durationMin: 60 }),
          d({ title: 'Done one', status: 'completed' }),
          d({ title: 'Yesterday', date: '2026-12-27' }),
          d({ title: 'Saved link', tags: ['inbox'], carry: true }),
        ],
        rules: [
          rule({ _id: 'b', title: 'Ada birthday', tags: ['date', 'birthday'], repeat: { freq: 'yearly', month: 12, day: 30 } }),
          rule({ _id: 'h', title: 'Stretch', tags: ['habit'] }),
        ],
      }),
      day,
      9,
    )
    const text = Object.fromEntries(lines.map((l) => [l.key, l.text]))
    expect(text.today).toBe('1 target left today, 1 done.')
    expect(text.next).toBe('First on the schedule: 09:00–10:00 Read')
    expect(text.slipped).toMatch(/1 target from yesterday/)
    expect(text['date-b']).toMatch(/Ada birthday in 2 days/)
    expect(text.habits).toMatch(/1 habit to do today/)
    expect(text.inbox).toBe('1 item in your inbox.')
  })
  it('nudges for the journal only in the evening and only until it is written', () => {
    expect(buildBriefing(data(), day, 19).some((l) => l.key === 'journal')).toBe(true)
    expect(buildBriefing(data(), day, 10).some((l) => l.key === 'journal')).toBe(false)
    expect(buildBriefing(data({ marks: [{ _id: `journal:${day}`, type: 'journal', key: day, text: 'x', createdAt: '', updatedAt: '' }] }), day, 19).some((l) => l.key === 'journal')).toBe(false)
  })
  it('greets by time of day', () => {
    expect([greeting(8), greeting(13), greeting(20)]).toEqual(['Good morning', 'Good afternoon', 'Good evening'])
  })
})
