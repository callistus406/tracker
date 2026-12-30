import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, localRecords } from './api'
import { cleanItem, isMonday } from './records'
import { computeGame } from './game'
import { insights } from './insights'
import { makeSeed, SEED_PREFIX, type SeedData } from './seed'
import { weekStartOf } from './dates'

const TODAY = '2026-12-26'
const stubStorage = () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
}

describe('makeSeed', () => {
  it('gives the same data every time', () => {
    expect(makeSeed(TODAY, 60)).toEqual(makeSeed(TODAY, 60))
  })
  it('only fills days before today and scales with the number of days', () => {
    const s = makeSeed(TODAY, 90)
    expect(s.daily.every((t) => t.date < TODAY)).toBe(true)
    expect(s.expenses.every((e) => e.date < TODAY)).toBe(true)
    expect(makeSeed(TODAY, 30).daily.length).toBeLessThan(s.daily.length)
    expect(s.daily.length).toBeGreaterThan(200)
  })
  it('makes only valid items that survive the same cleaning as synced data', () => {
    const s = makeSeed(TODAY, 120)
    for (const kind of ['daily', 'weekly', 'expenses', 'rules', 'templates', 'marks'] as (keyof SeedData)[]) {
      for (const item of s[kind]) expect(cleanItem(kind, JSON.parse(JSON.stringify(item))), `${kind} ${item._id}`).not.toBeNull()
    }
  })
  it('prefixes ids, except marks whose ids are fixed', () => {
    const s = makeSeed(TODAY, 60)
    for (const k of ['daily', 'weekly', 'expenses', 'rules', 'templates'] as const) expect(s[k].every((x) => x._id.startsWith(SEED_PREFIX))).toBe(true)
    expect(new Set([...s.daily, ...s.weekly, ...s.expenses].map((x) => x._id)).size).toBe(s.daily.length + s.weekly.length + s.expenses.length)
  })
  it('starts weeks on Mondays and allows at most one rest day a week', () => {
    const s = makeSeed(TODAY, 180)
    expect(s.weekly.every((w) => isMonday(w.weekStartDate))).toBe(true)
    const rests = s.marks.filter((m) => m.type === 'rest').map((m) => weekStartOf(m.key))
    expect(new Set(rests).size).toBe(rests.length)
  })
  it('is rich enough to light up insights, badges and levels', () => {
    const s = makeSeed(TODAY, 180)
    const found = insights(s, TODAY, String)
    expect(found.some((t) => t.includes('Tuesdays') && t.includes('Fridays'))).toBe(true)
    expect(found.length).toBeGreaterThanOrEqual(2)
    const game = computeGame(s, TODAY, 5000)
    expect(game.level.level).toBeGreaterThan(3)
    expect(game.achievements.filter((a) => a.unlocked).length).toBeGreaterThan(6)
  })
})

describe('developer data tools', () => {
  beforeEach(stubStorage)

  it('adds test data without touching yours, and removes exactly that', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const mine = await api.daily.create(today, { title: 'Mine', description: '' })
    const realMood = await api.marks.setMood(today, 5)
    const added = api.dev.seed(makeSeed(today, 60))
    expect(added).toBeGreaterThan(100)
    expect(api.dev.stats().seeded).toBeGreaterThan(100)
    expect(api.dev.seed(makeSeed(today, 60))).toBe(0) // loading twice adds nothing

    api.dev.unseed()
    const left = localRecords().filter((r) => r.data)
    expect(left.map((r) => r.id).sort()).toEqual([mine._id, realMood._id].sort())
    expect(api.dev.stats().seeded).toBe(0)
    expect((await api.marks.list()).find((m) => m._id === realMood._id)?.value).toBe(5)
  })
  it('leaves deletion records so removed test data cannot return from a server', () => {
    api.dev.seed(makeSeed(TODAY, 30))
    api.dev.unseed()
    const records = localRecords()
    expect(records.length).toBeGreaterThan(0)
    expect(records.every((r) => r.data === null)).toBe(true)
  })
  it('reports the size of what is stored and wipes it', async () => {
    api.dev.seed(makeSeed(TODAY, 30))
    const before = api.dev.stats()
    expect(before.bytes).toBeGreaterThan(10_000)
    expect(before.counts.daily).toBeGreaterThan(0)
    api.dev.wipe()
    expect(api.dev.stats().counts.daily).toBe(0)
  })
})
