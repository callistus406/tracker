import { describe, expect, it } from 'vitest'
import { buildContext, parseReply } from './assistant'
import type { DailyTarget, Rule } from '@/types'

const day = '2026-12-28'
const d = (over: Partial<DailyTarget>) => ({ _id: Math.random().toString(), title: 't', description: 'PRIVATE NOTE', status: 'not_started', date: day, createdAt: '', updatedAt: '', links: [{ url: 'https://secret.example/x' }], ...over }) as DailyTarget

describe('buildContext', () => {
  it('lists titles, times and status, and leaves out notes, links and the journal', () => {
    const { text: ctx, refs } = buildContext(
      {
        daily: [d({ title: 'Read', remindAt: '09:00', durationMin: 60 }), d({ title: 'Done one', status: 'completed' }), d({ title: 'Too far', date: '2027-02-01' })],
        weekly: [],
        rules: [{ _id: 'h', what: 'target', title: 'Stretch', description: '', repeat: { freq: 'daily' }, startDate: '2026-12-01', tags: ['habit'], createdAt: '', updatedAt: '' } as Rule],
        marks: [{ _id: `journal:${day}`, type: 'journal', key: day, text: 'MY JOURNAL', createdAt: '', updatedAt: '' }],
      },
      day,
    )
    expect(ctx).toContain('Today is 2026-12-28.')
    expect(ctx).toContain('- [t1] [open] 09:00 Read (60 min)')
    expect(ctx).toContain('- [t2] [done] Done one')
    expect([...refs.keys()]).toEqual(['t1', 't2'])
    expect(ctx).toContain('Stretch: 0-day streak, not done today')
    expect(ctx).not.toMatch(/PRIVATE NOTE|secret\.example|MY JOURNAL|Too far/)
  })
})

describe('parseReply', () => {
  it('takes suggestions from a json block, defaults the date, and removes the block from the text', () => {
    const r = parseReply('Here is a plan.\n```json\n{"add":[{"title":" Draft memo ","date":"2026-12-30","durationMin":45,"remindAt":"14:00"},{"title":"No date"},{"title":"Past","date":"2020-01-01"},{"title":""},{"title":"Bad","durationMin":0,"remindAt":"2pm"}]}\n```', day)
    expect(r.text).toBe('Here is a plan.')
    expect(r.proposals).toEqual([
      { title: 'Draft memo', date: '2026-12-30', durationMin: 45, remindAt: '14:00' },
      { title: 'No date', date: day },
      { title: 'Past', date: day },
      { title: 'Bad', date: day },
    ])
  })
  it('drops a broken block without throwing', () => {
    expect(parseReply('Text ```json\n{nope\n``` more', day)).toEqual({ text: 'Text  more', proposals: [], changes: [] })
    expect(parseReply('Just words.', day)).toEqual({ text: 'Just words.', proposals: [], changes: [] })
  })
})

describe('changes to existing targets', () => {
  const refs = new Map([['t1', { id: 'id-1', title: 'Read' }], ['t2', { id: 'id-2', title: 'Write' }]])
  it('accepts a move or done only for a reference it was given, with a real date today or later', () => {
    const r = parseReply('Moving it.\n```json\n{"move":[{"ref":"t1","date":"2026-12-30"},{"ref":"t9","date":"2026-12-30"},{"ref":"t2","date":"2020-01-01"},{"ref":"t2"}],"done":[{"ref":"t2"},{"ref":"t2"},{"ref":"nope"}]}\n```', day, refs)
    expect(r.changes).toEqual([
      { kind: 'move', id: 'id-1', title: 'Read', date: '2026-12-30' },
      { kind: 'done', id: 'id-2', title: 'Write' },
    ])
    expect(r.text).toBe('Moving it.')
  })
  it('ignores moves and dones when no references were provided', () => {
    expect(parseReply('```json\n{"move":[{"ref":"t1","date":"2026-12-30"}],"done":[{"ref":"t1"}]}\n```', day).changes).toEqual([])
  })
  it('numbers every listed target so the model can point at it', async () => {
    const { text, refs } = buildContext({ daily: [d({ title: 'A' }), d({ title: 'B' })], weekly: [], rules: [], marks: [] }, day)
    expect(text).toMatch(/\[t1\].*A/)
    expect(refs.get('t2')?.title).toBe('B')
  })
})
