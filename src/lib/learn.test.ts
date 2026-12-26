import { describe, expect, it } from 'vitest'
import { INTERVALS, MAX_BOX, buildQueue, cleanProgress, counts, dailyPick, grade, type Progress } from './learn'
import { ENTRIES, ROLES, entriesFor } from './vocab'

describe('vocab content', () => {
  it('has unique ids and eight phrases and eight words for every role', () => {
    expect(new Set(ENTRIES.map((e) => e.id)).size).toBe(ENTRIES.length)
    for (const r of ROLES) {
      const list = entriesFor(r.id)
      expect(list.filter((e) => e.kind === 'phrase')).toHaveLength(8)
      expect(list.filter((e) => e.kind === 'word')).toHaveLength(8)
    }
  })
  it('gives every entry a meaning and an example', () => {
    for (const e of ENTRIES) {
      expect(e.term.trim(), e.id).not.toBe('')
      expect(e.meaning.trim(), e.id).not.toBe('')
      expect(e.example.trim(), e.id).not.toBe('')
    }
  })
})

describe('dailyPick', () => {
  it('is stable within a day, moves on the next, and stays in the role and kind', () => {
    const a = dailyPick(ENTRIES, 'engineer', 'phrase', '2026-12-26')!
    expect(dailyPick(ENTRIES, 'engineer', 'phrase', '2026-12-26')).toBe(a)
    expect(dailyPick(ENTRIES, 'engineer', 'phrase', '2026-12-27')).not.toBe(a)
    expect(a.role).toBe('engineer')
    expect(a.kind).toBe('phrase')
  })
  it('cycles through the whole pool', () => {
    const seen = new Set<string>()
    for (let d = 1; d <= 8; d++) seen.add(dailyPick(ENTRIES, 'marketer', 'word', `2026-12-${String(d).padStart(2, '0')}`)!.id)
    expect(seen.size).toBe(8)
  })
})

describe('grade', () => {
  it('climbs a box and waits longer each time it is remembered', () => {
    let p: Progress = {}
    p = grade(p, 'x', true, '2026-12-01')
    expect(p.x).toEqual({ box: 1, due: '2026-12-02' })
    p = grade(p, 'x', true, '2026-12-02')
    expect(p.x).toEqual({ box: 2, due: '2026-12-04' })
  })
  it('caps at the top box and resets when forgotten', () => {
    let p: Progress = { x: { box: MAX_BOX, due: '2026-12-01' } }
    p = grade(p, 'x', true, '2026-12-01')
    expect(p.x.box).toBe(MAX_BOX)
    expect(p.x.due).toBe('2026-12-17')
    expect(INTERVALS[MAX_BOX]).toBe(16)
    p = grade(p, 'x', false, '2026-12-17')
    expect(p.x).toEqual({ box: 0, due: '2026-12-17' })
  })
})

describe('queue and counts', () => {
  const list = entriesFor('product')
  it('puts due reviews first (weakest first), then a few new cards, within the limit', () => {
    const p: Progress = {
      [list[0].id]: { box: 3, due: '2026-12-01' },
      [list[1].id]: { box: 1, due: '2026-12-02' },
      [list[2].id]: { box: 2, due: '2027-01-01' },
    }
    const q = buildQueue(list, p, '2026-12-10', 10, 2)
    expect(q.slice(0, 2).map((e) => e.id)).toEqual([list[1].id, list[0].id])
    expect(q).toHaveLength(4)
    expect(q.map((e) => e.id)).not.toContain(list[2].id)
    expect(buildQueue(list, p, '2026-12-10', 3, 2)).toHaveLength(3)
  })
  it('counts due, new and learned cards', () => {
    const p: Progress = { [list[0].id]: { box: 4, due: '2026-12-01' }, [list[1].id]: { box: 1, due: '2027-01-01' } }
    expect(counts(list, p, '2026-12-10')).toEqual({ due: 1, fresh: list.length - 2, learned: 1, total: list.length })
  })
})

describe('cleanProgress', () => {
  it('keeps good cards and drops everything else', () => {
    const out = cleanProgress({ a: { box: 2, due: '2026-12-01' }, b: { box: 9, due: '2026-12-01' }, c: { box: 1, due: 'soon' }, d: null, e: 'x' })
    expect(out).toEqual({ a: { box: 2, due: '2026-12-01' } })
    expect(cleanProgress(null)).toEqual({})
    expect(cleanProgress([1, 2])).toEqual({})
  })
})
