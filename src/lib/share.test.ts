import { describe, expect, it } from 'vitest'
import { hashToken, newShareId, newToken } from './server/shareStore'
import { buildShare, candidates, cleanShare, MAX_SHARE_ITEMS, TOKEN_RE } from './share'
import type { DailyTarget } from '@/types'

const at = (over: Partial<DailyTarget>): DailyTarget => ({
  _id: Math.random().toString(36).slice(2),
  title: 'Item',
  description: '',
  status: 'not_started',
  date: '2026-12-29',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
})

const week = { from: '2026-12-28', to: '2027-01-03' }

describe('buildShare', () => {
  const secret = at({
    title: 'Flight to Lagos',
    description: 'PRIVATE-NOTE confirmation XK29',
    tags: ['PRIVATE-TAG'],
    status: 'completed',
    goalId: 'PRIVATE-GOAL',
    ruleId: 'PRIVATE-RULE',
    subtasks: [{ id: 's', title: 'PRIVATE-SUBTASK', done: false }],
    links: [{ url: 'https://airline.example/booking?ref=PRIVATE-LINK' }],
    remindAt: '09:30',
    durationMin: 90,
  })

  it('shares only title and time by default: nothing else about the target can travel with it', () => {
    const json = JSON.stringify(buildShare([secret], { title: 'Trip', ...week }))
    expect(json).toContain('Flight to Lagos')
    expect(json).toContain('09:30')
    expect(json).toContain('11:00') // end = start + duration
    for (const s of ['PRIVATE', 'completed', 'not_started', secret._id, 'airline.example']) expect(json).not.toContain(s)
  })

  it('adds notes and links only when asked', () => {
    const p = buildShare([secret], { title: 'Trip', ...week, notes: true, links: true })
    expect(p.days[0].items[0]).toMatchObject({ note: 'PRIVATE-NOTE confirmation XK29', links: [{ url: 'https://airline.example/booking?ref=PRIVATE-LINK' }] })
    expect(JSON.stringify(p)).not.toContain('PRIVATE-TAG')
    expect(JSON.stringify(p)).not.toContain('PRIVATE-SUBTASK')
  })

  it('keeps to the range, leaves out ticked-off targets, drops empty days, and orders by time', () => {
    const a = at({ title: 'Late', remindAt: '18:00' })
    const b = at({ title: 'Early', remindAt: '08:00' })
    const c = at({ title: 'Untimed' })
    const out = at({ title: 'Outside', date: '2027-02-01' })
    const left = at({ title: 'Left out' })
    const p = buildShare([a, b, c, out, left], { title: 'T', ...week, exclude: new Set([left._id]) })
    expect(p.days).toHaveLength(1)
    expect(p.days[0].items.map((i) => i.title)).toEqual(['Early', 'Late', 'Untimed'])
    expect([...candidates([a, out], week.from, week.to).keys()]).toEqual(['2026-12-29'])
  })

  it('never includes the inbox, which sits far in the future', () => {
    const inbox = at({ title: 'Inbox thing', date: '2099-12-31', tags: ['inbox'] })
    expect(buildShare([inbox], { title: 'T', ...week }).days).toEqual([])
  })
})

describe('cleanShare (what the server accepts)', () => {
  const ok = { title: ' Trip ', from: '2026-12-28', to: '2027-01-03', days: [{ date: '2026-12-29', items: [{ title: 'Flight', time: '09:30', endTime: '11:00' }] }] }

  it('rebuilds a valid itinerary from known fields only', () => {
    const p = cleanShare({ ...ok, owner: 'me@example.com', days: [{ ...ok.days[0], secret: 1, items: [{ title: 'Flight', time: '09:30', status: 'done', tags: ['x'], id: 'abc' }] }] })
    expect(p).toEqual({ title: 'Trip', from: '2026-12-28', to: '2027-01-03', days: [{ date: '2026-12-29', items: [{ title: 'Flight', time: '09:30' }] }] })
  })
  it('cleans text and drops unsafe links', () => {
    const p = cleanShare({ ...ok, days: [{ date: '2026-12-29', items: [{ title: 'A\u0000B\nC', links: [{ url: 'javascript:alert(1)' }, { url: 'https://ok.example/x', title: 'OK' }] }] }] })
    expect(p?.days[0].items[0]).toEqual({ title: 'A B C', links: [{ url: 'https://ok.example/x', title: 'OK' }] })
  })
  it('rejects what is not an itinerary', () => {
    for (const bad of [null, 'x', [], {}, { ...ok, days: [] }, { ...ok, days: 'no' }, { ...ok, from: 'nope' }, { ...ok, from: '2027-01-05' }, { ...ok, to: '2027-06-01' }])
      expect(cleanShare(bad)).toBeNull()
  })
  it('rejects days outside the range, repeated days, and too many items', () => {
    expect(cleanShare({ ...ok, days: [{ date: '2030-01-01', items: [{ title: 'x' }] }] })).toBeNull()
    expect(cleanShare({ ...ok, days: [ok.days[0], ok.days[0]] })).toBeNull()
    const many = { ...ok, days: [{ date: '2026-12-29', items: Array.from({ length: MAX_SHARE_ITEMS + 1 }, (_, i) => ({ title: `t${i}` })) }] }
    expect(cleanShare(many)).toBeNull()
  })
  it('ignores bad times instead of trusting them', () => {
    const p = cleanShare({ ...ok, days: [{ date: '2026-12-29', items: [{ title: 'x', time: '25:99', endTime: '10:00' }, { title: 'y', time: '10:00', endTime: '09:00' }] }] })
    expect(p?.days[0].items).toEqual([{ title: 'x' }, { title: 'y', time: '10:00' }])
  })
})

describe('share tokens', () => {
  it('are unguessable, have the format the page checks, and are stored only as a hash', () => {
    const a = newToken()
    expect(a).toMatch(TOKEN_RE)
    expect(newToken()).not.toBe(a)
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(a)).not.toContain(a)
    expect(hashToken(a)).toBe(hashToken(a))
    expect(newShareId()).not.toBe(a.slice(0, 12))
  })
})
