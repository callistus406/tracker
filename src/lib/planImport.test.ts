import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { parsePlan, planTargetCount } from './planImport'
import { cleanLinks, cleanRecord, cleanUrl } from './records'

const WEEK = '2026-12-21'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

describe('parsePlan', () => {
  it('reads an object with a week and rich targets', () => {
    const p = parsePlan(
      JSON.stringify({
        week: '2026-12-30',
        targets: [{ title: ' Read papers ', description: 'Eval', tags: ['#Research'], durationMin: 90, status: 'in_progress', subtasks: ['A', { title: 'B', done: true }, ''] }, 'Just a title'],
      }),
      WEEK,
    )
    expect(p.weeks[0].week).toBe('2026-12-28') // any date in the week resolves to its Monday
    expect(p.weeks[0].targets).toHaveLength(2)
    expect(p.weeks[0].targets[0]).toMatchObject({ title: 'Read papers', description: 'Eval', tags: ['research'], durationMin: 90, status: 'in_progress' })
    expect(p.weeks[0].targets[0].subtasks!.map((s) => [s.title, s.done])).toEqual([['A', false], ['B', true]])
    expect(new Set(p.weeks[0].targets[0].subtasks!.map((s) => s.id)).size).toBe(2)
    expect(p.weeks[0].targets[1]).toEqual({ title: 'Just a title', description: '' })
    expect(p.problems).toEqual([])
  })
  it('accepts a bare list and uses the fallback week', () => {
    expect(parsePlan('[{"title":"x"}]', WEEK)).toMatchObject({ weeks: [{ week: WEEK, targets: [{ title: 'x' }] }] })
  })
  it('skips bad targets with a reason and keeps the good ones', () => {
    const p = parsePlan(JSON.stringify([{ title: 'ok' }, { title: '' }, { title: 'b', durationMin: 0 }, { title: 'c', status: 'nope' }, 7]), WEEK)
    expect(p.weeks[0].targets.map((t) => t.title)).toEqual(['ok'])
    expect(p.problems).toHaveLength(4)
    expect(p.problems.join('\n')).toMatch(/durationMin/)
  })
  it('throws on broken input', () => {
    expect(() => parsePlan('{nope', WEEK)).toThrow(/valid JSON/)
    expect(() => parsePlan('{"a":1}', WEEK)).toThrow(/targets/)
    expect(() => parsePlan('{"week":"soon","targets":[{"title":"x"}]}', WEEK)).toThrow(/week/)
    expect(() => parsePlan('[]', WEEK)).toThrow(/no targets/)
    expect(() => parsePlan('[{"title":""}]', WEEK)).toThrow(/title/)
    expect(() => parsePlan(' '.repeat(200_001), WEEK)).toThrow(/too large/)
  })
})

describe('multi-week plans', () => {
  const plan = {
    plan: '90-day plan',
    startDate: '2026-12-28',
    weeks: [
      { week: '2026-12-28', phase: 'Phase 1', title: 'Week 1', targets: [{ title: 'Mon', durationMin: 60, links: [{ url: 'https://a.dev', title: 'A' }] }, { title: 'Tue' }] },
      { week: '2027-01-04', targets: [{ title: 'Mon' }] },
    ],
  }
  it('reads a weeks list, ignoring the plan-level fields', () => {
    const p = parsePlan(JSON.stringify(plan), WEEK)
    expect(p.weeks.map((w) => [w.week, w.targets.length])).toEqual([['2026-12-28', 2], ['2027-01-04', 1]])
    expect(planTargetCount(p)).toBe(3)
    expect(p.problems).toEqual([])
  })
  it('puts a problem under the week it came from, and keeps the other weeks', () => {
    const bad = { weeks: [{ week: '2026-12-28', targets: [{ title: 'ok' }, { title: 'x', durationMin: 0 }] }] }
    expect(parsePlan(JSON.stringify(bad), WEEK).problems[0]).toMatch(/^Week 1: Target 2/)
  })
  it('refuses a week without a date or with a bad one', () => {
    expect(() => parsePlan(JSON.stringify({ weeks: [{ targets: [{ title: 'x' }] }] }), WEEK)).toThrow(/Week 1: each week needs/)
    expect(() => parsePlan(JSON.stringify({ weeks: [{ week: 'soon', targets: [{ title: 'x' }] }] }), WEEK)).toThrow(/Week 1: "week"/)
  })
  it('merges two entries for the same week', () => {
    const p = parsePlan(JSON.stringify({ weeks: [{ week: '2026-12-28', targets: ['a'] }, { week: '2026-12-30', targets: ['b'] }] }), WEEK)
    expect(p.weeks).toHaveLength(1)
    expect(p.weeks[0].targets.map((t) => t.title)).toEqual(['a', 'b'])
  })
})

describe('api.importPlan', () => {
  it('adds targets in file order and skips titles already in the week', async () => {
    const { weeks: [{ week, targets }] } = parsePlan('[{"title":"One"},{"title":"Two","durationMin":30},{"title":"one"}]', WEEK)
    expect(await api.importPlan(week, targets)).toEqual({ added: 2, skipped: 1 })
    expect((await api.weekly.list(week)).map((t) => t.title)).toEqual(['One', 'Two'])
    expect((await api.weekly.list(week))[1].durationMin).toBe(30)
    // Importing the same file again changes nothing.
    expect(await api.importPlan(week, targets)).toEqual({ added: 0, skipped: 3 })
    expect(await api.weekly.list(week)).toHaveLength(2)
    // Another week is independent.
    expect((await api.importPlan('2026-12-28', targets)).added).toBe(2)
  })
})

describe('reference links', () => {
  it('cleans addresses: http(s) only, bare hosts become https, duplicates collapse', () => {
    expect(cleanUrl('https://arxiv.org/abs/1706.03762')).toBe('https://arxiv.org/abs/1706.03762')
    expect(cleanUrl(' example.com/paper ')).toBe('https://example.com/paper')
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/x', 'file:///etc/passwd', 'localhost', 'not a url', '', 5, 'https://' + 'a'.repeat(2000) + '.com']) {
      expect(cleanUrl(bad)).toBeUndefined()
    }
    expect(cleanLinks(['example.com', { url: 'https://example.com/', title: ' Home ' }, 'javascript:x', { url: 3 }])).toEqual([{ url: 'https://example.com/' }])
    expect(cleanLinks(Array.from({ length: 20 }, (_, i) => `https://e${i}.com`))).toHaveLength(10)
  })
  it('stores links on targets, lets them be changed and cleared, and refuses a bad address', async () => {
    const t = await api.weekly.create(WEEK, { title: 'Read', description: '', links: [{ url: 'https://example.com/a', title: 'A' }, { url: 'example.org' }] })
    expect(t.links).toEqual([{ url: 'https://example.com/a', title: 'A' }, { url: 'https://example.org/' }])
    await expect(api.weekly.update(t._id, { links: [{ url: 'javascript:alert(1)' }] })).rejects.toThrow(/web addresses/)
    expect((await api.weekly.update(t._id, { links: [{ url: 'https://x.io/' }] })).links).toEqual([{ url: 'https://x.io/' }])
    expect((await api.weekly.update(t._id, { links: [] })).links).toBeUndefined()
  })
  it('drops unsafe links from synced or imported records', () => {
    const rec = { kind: 'weekly', id: 'w1', updatedAt: '2026-12-21T00:00:00.000Z', data: { _id: 'w1', title: 'x', description: '', status: 'not_started', weekStartDate: WEEK, weekEndDate: '2026-12-27', createdAt: '2026-12-21T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z', links: [{ url: 'javascript:alert(1)' }, { url: 'https://ok.dev/' }] } }
    expect((cleanRecord(rec)!.data as { links: unknown }).links).toEqual([{ url: 'https://ok.dev/' }])
  })
  it('imports links from a plan and reports the bad ones without losing the target', () => {
    const p = parsePlan(JSON.stringify([{ title: 'T', links: ['https://a.dev/x', { url: 'b.dev', title: 'B' }, 'javascript:x', 'https://a.dev/x'] }]), WEEK)
    expect(p.weeks[0].targets[0].links).toEqual([{ url: 'https://a.dev/x' }, { url: 'https://b.dev/', title: 'B' }])
    expect(p.problems).toHaveLength(1)
    expect(p.problems[0]).toMatch(/not a web address/)
  })
})
