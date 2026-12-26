import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, applyRemote, ensureToday, exportData, importData, localRecords } from './api'
import { addDays, today, weekStartOf } from './dates'
import { cleanRecord } from './records'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

describe('targets', () => {
  it('cleans tags and lets the checklist drive the status', async () => {
    const t0 = today()
    const a = await api.daily.create(t0, { title: 'Write', description: '', tags: ['#Work', 'work', ' Home '], subtasks: [{ id: '1', title: 'a', done: false }, { id: '2', title: 'b', done: false }] })
    expect(a.tags).toEqual(['work', 'home'])
    expect(a.status).toBe('not_started')
    let u = await api.daily.update(a._id, { subtasks: [{ id: '1', title: 'a', done: true }, { id: '2', title: 'b', done: false }] })
    expect(u.status).toBe('in_progress')
    u = await api.daily.update(a._id, { subtasks: u.subtasks!.map((s) => ({ ...s, done: true })) })
    expect(u.status).toBe('completed')
    u = await api.daily.update(a._id, { subtasks: [] })
    expect(u.subtasks).toBeUndefined()
  })
  it('remembers where a target was moved from', async () => {
    const t = await api.daily.create(today(), { title: 'x', description: '' })
    expect((await api.daily.update(t._id, { period: addDays(today(), 1) })).movedFrom).toBe(today())
  })
  it('adds focus time and rejects nonsense', async () => {
    const t = await api.daily.create(today(), { title: 'Deep', description: '' })
    expect((await api.daily.update(t._id, { addFocus: 25 })).focusMin).toBe(25)
    expect((await api.daily.update(t._id, { addFocus: 10 })).focusMin).toBe(35)
    await expect(api.daily.update(t._id, { addFocus: 0 })).rejects.toThrow(/Invalid/)
  })
  it('moves open carry-over targets to today and leaves the others', async () => {
    const y = addDays(today(), -1)
    const c = await api.daily.create(y, { title: 'Carry me', description: '', carry: true })
    const stay = await api.daily.create(y, { title: 'Stay', description: '' })
    const list = await api.daily.list(today())
    expect(list.find((t) => t._id === c._id)?.movedFrom).toBe(y)
    expect(list.some((t) => t._id === stay._id)).toBe(false)
  })
  it('counts daily targets toward a weekly goal', async () => {
    const wk = weekStartOf(today())
    const w = await api.weekly.create(wk, { title: 'Ship it', description: '' })
    const g = await api.daily.create(today(), { title: 'Part 1', description: '', goalId: w._id })
    await api.daily.update(g._id, { status: 'completed' })
    expect((await api.goalProgress(wk))[w._id]).toEqual({ done: 1, total: 1 })
  })
})

describe('recurring', () => {
  it('creates one item per day and never brings back a deleted one', async () => {
    const t0 = today()
    const rule = await api.rules.create({ what: 'target', title: 'Stretch', repeat: { freq: 'daily' }, startDate: t0 })
    const mine = async (day: string) => (await api.daily.list(day)).filter((t) => t.ruleId === rule._id)
    const [inst] = await mine(t0)
    expect(inst._id).toBe(`${rule._id}:${t0}`)
    ensureToday()
    expect(await mine(t0)).toHaveLength(1)
    await api.daily.remove(inst._id)
    ensureToday()
    expect(await mine(t0)).toHaveLength(0)
  })
  it('generates future days when viewed but never past days', async () => {
    const rule = await api.rules.create({ what: 'target', title: 'x', repeat: { freq: 'daily' }, startDate: today() })
    expect((await api.daily.list(addDays(today(), 2))).some((t) => t.ruleId === rule._id)).toBe(true)
    expect((await api.daily.list(addDays(today(), -2))).some((t) => t.ruleId === rule._id)).toBe(false)
  })
  it('creates recurring expenses and rejects invalid rules', async () => {
    const t0 = today()
    await api.rules.create({ what: 'expense', title: 'Rent', amount: 500, category: 'bills', repeat: { freq: 'daily' }, startDate: t0 })
    const [e] = await api.expenses.list(t0, t0)
    expect([e.amount, e.note]).toEqual([500, 'Rent'])
    await expect(api.rules.create({ what: 'expense', title: 'x', repeat: { freq: 'daily' }, startDate: t0 })).rejects.toThrow(/amount/)
    await expect(api.rules.create({ what: 'target', title: 'x', repeat: { freq: 'weekly' }, startDate: t0 })).rejects.toThrow(/not valid/)
  })
})

describe('templates and search', () => {
  it('saves a day and applies it without duplicating', async () => {
    await api.daily.create(today(), { title: 'Carry me', description: '' })
    const tpl = await api.templates.saveFrom('Mon', today())
    const day = addDays(today(), 9)
    expect(await api.templates.apply(tpl._id, day)).toBe(1)
    expect(await api.templates.apply(tpl._id, day)).toBe(0)
  })
  it('searches titles, tags and expenses', async () => {
    await api.daily.create(today(), { title: 'Write report', description: '', tags: ['work'] })
    await api.expenses.create({ amount: 9, category: 'food', note: 'Lunch', date: today() })
    expect((await api.search('report')).daily).toHaveLength(1)
    expect((await api.search('#work')).daily).toHaveLength(1)
    expect((await api.search('lunch')).expenses).toHaveLength(1)
    expect((await api.search('#work')).expenses).toHaveLength(0)
  })
})

describe('marks', () => {
  it('keeps one mood per day and brings it back after it was cleared', async () => {
    const day = today()
    expect((await api.marks.setMood(day, 5))._id).toBe(`mood:${day}`)
    expect((await api.marks.setMood(day, 2)).value).toBe(2)
    await expect(api.marks.setMood(day, 9)).rejects.toThrow(/Invalid/)
    await expect(api.marks.setMood(addDays(day, 1), 3)).rejects.toThrow(/earlier/)
    await api.marks.clear('mood', day)
    await api.marks.setMood(day, 3)
    expect(localRecords().find((r) => r.id === `mood:${day}`)?.data).toMatchObject({ value: 3 })
  })
  it('allows one rest day per week', async () => {
    const d = today()
    const other = addDays(d, -1)
    await api.marks.setRest(d)
    if (weekStartOf(other) === weekStartOf(d)) await expect(api.marks.setRest(other)).rejects.toThrow(/already/)
    await api.marks.clear('rest', d)
    await api.marks.setRest(other)
  })
  it('stores a weekly intention and removes it when emptied', async () => {
    const wk = weekStartOf(today())
    await api.marks.setIntention(wk, '  Ship it  ')
    expect((await api.marks.list()).find((m) => m.type === 'intention')?.text).toBe('Ship it')
    await api.marks.setIntention(wk, '')
    expect((await api.marks.list()).some((m) => m.type === 'intention')).toBe(false)
    await expect(api.marks.setIntention(addDays(wk, 1), 'x')).rejects.toThrow(/Monday/)
  })
})

describe('backup and sync records', () => {
  it('round-trips a backup including rules, templates and marks', async () => {
    await api.rules.create({ what: 'target', title: 'r', repeat: { freq: 'daily' }, startDate: today() })
    await api.daily.create(today(), { title: 'a', description: '' })
    await api.templates.saveFrom('T', today())
    await api.marks.setMood(today(), 4)
    const snap = exportData()
    expect(snap.counts).toMatchObject({ rules: 1, templates: 1, marks: 1 })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    expect(() => importData(snap.json)).not.toThrow()
  })
  it('keeps every record valid after a JSON round trip, and rejects bad ones', async () => {
    await api.rules.create({ what: 'target', title: 'r', repeat: { freq: 'monthly', day: 5 }, startDate: today() })
    await api.marks.setMood(today(), 4)
    for (const r of localRecords()) expect(cleanRecord(JSON.parse(JSON.stringify(r)))).not.toBeNull()
    const bad = { _id: 'x', what: 'target', title: 't', repeat: { freq: 'monthly', day: 40 }, startDate: today() }
    expect(cleanRecord({ kind: 'rules', id: 'x', updatedAt: new Date().toISOString(), data: bad })).toBeNull()
    expect(cleanRecord({ kind: 'marks', id: 'mood:2026-12-25', updatedAt: '2026-12-25T00:00:00Z', data: { _id: 'rest:2026-12-25', type: 'mood', key: '2026-12-25', value: 3 } })).toBeNull()
  })
  it('applies newer remote records and ignores older ones', async () => {
    const t = await api.daily.create(today(), { title: 'Local', description: '' })
    const rec = localRecords().find((r) => r.id === t._id)!
    expect(applyRemote([{ ...rec, updatedAt: '2000-01-01T00:00:00.000Z', data: { ...rec.data!, title: 'Old' } as never }])).toBe(false)
    expect(applyRemote([{ ...rec, updatedAt: '2999-01-01T00:00:00.000Z', data: { ...rec.data!, title: 'New', updatedAt: '2999-01-01T00:00:00.000Z' } as never }])).toBe(true)
    expect((await api.daily.list(today())).find((x) => x._id === t._id)?.title).toBe('New')
  })
})

describe('ordering and undo', () => {
  it('lists targets by manual position and survives a backup round trip', async () => {
    const a = await api.daily.create(today(), { title: 'A', description: '' })
    const b = await api.daily.create(today(), { title: 'B', description: '' })
    await api.daily.update(b._id, { order: Date.parse(a.createdAt) - 1000 })
    expect((await api.daily.list(today())).map((t) => t.title)).toEqual(['B', 'A'])
    const text = exportData().json
    importData(text)
    expect((await api.daily.list(today())).map((t) => t.title)).toEqual(['B', 'A'])
    await expect(api.daily.update(a._id, { order: Number.NaN })).rejects.toThrow(/Invalid position/)
  })
  it('puts a stopped rule back, and keeps it after a later sync of the old deletion', async () => {
    const rule = await api.rules.create({ what: 'target', title: 'Stretch', repeat: { freq: 'daily' }, startDate: today() })
    await api.rules.remove(rule._id)
    expect(await api.rules.list()).toHaveLength(0)
    await api.rules.restore(rule)
    expect((await api.rules.list()).map((r) => r.title)).toEqual(['Stretch'])
    expect(localRecords().some((r) => r.kind === 'rules' && r.id === rule._id && r.data)).toBe(true)
  })
  it('puts a deleted template back', async () => {
    await api.daily.create(today(), { title: 'Plan', description: '' })
    const tpl = await api.templates.saveFrom('Monday', today())
    await api.templates.remove(tpl._id)
    expect(await api.templates.list()).toHaveLength(0)
    await api.templates.restore(tpl)
    expect((await api.templates.list()).map((t) => t.name)).toEqual(['Monday'])
  })
})

describe('durations', () => {
  it('saves, changes and clears a planned duration', async () => {
    const t = await api.daily.create(today(), { title: 'Write report', description: '', durationMin: 45 })
    expect(t.durationMin).toBe(45)
    expect((await api.daily.update(t._id, { durationMin: 90 })).durationMin).toBe(90)
    expect((await api.daily.update(t._id, { title: 'Write report v2' })).durationMin).toBe(90)
    expect((await api.daily.update(t._id, { durationMin: null })).durationMin).toBeUndefined()
    expect((await api.daily.create(today(), { title: 'No time set', description: '', durationMin: null })).durationMin).toBeUndefined()
  })
  it('works for weekly targets and rejects bad values', async () => {
    const w = await api.weekly.create(weekStartOf(today()), { title: 'Deep work', description: '', durationMin: 120 })
    expect(w.durationMin).toBe(120)
    for (const bad of [0, -5, 1.5, 1441, Number.NaN]) {
      await expect(api.daily.create(today(), { title: 'x', description: '', durationMin: bad })).rejects.toThrow(/Duration/)
    }
  })
  it('is kept by sync validation and dropped when malformed', async () => {
    const t = await api.daily.create(today(), { title: 'Timed', description: '', durationMin: 30 })
    const rec = localRecords().find((r) => r.id === t._id)!
    expect(cleanRecord(rec)?.data).toMatchObject({ durationMin: 30 })
    expect(cleanRecord({ ...rec, data: { ...rec.data!, durationMin: 5000 } as never })?.data).not.toHaveProperty('durationMin')
    expect(cleanRecord({ ...rec, data: { ...rec.data!, durationMin: '30' } as never })?.data).not.toHaveProperty('durationMin')
  })
})

describe('durations on rules and templates', () => {
  it('gives every target a recurring rule creates its duration', async () => {
    await api.rules.create({ what: 'target', title: 'Stretch', durationMin: 10, repeat: { freq: 'daily' }, startDate: today() })
    const [t] = await api.daily.list(today())
    expect(t.title).toBe('Stretch')
    expect(t.durationMin).toBe(10)
  })
  it('rejects a bad rule duration and drops it from untrusted records', async () => {
    await expect(api.rules.create({ what: 'target', title: 'x', durationMin: 2000, repeat: { freq: 'daily' }, startDate: today() })).rejects.toThrow(/Duration/)
    const rule = await api.rules.create({ what: 'target', title: 'Ok', durationMin: 20, repeat: { freq: 'daily' }, startDate: today() })
    const rec = localRecords().find((r) => r.id === rule._id)!
    expect(cleanRecord(rec)?.data).toMatchObject({ durationMin: 20 })
    expect(cleanRecord({ ...rec, data: { ...rec.data!, durationMin: 0 } as never })?.data).not.toHaveProperty('durationMin')
  })
  it('saves a day as a template with durations and applies them', async () => {
    await api.daily.create(today(), { title: 'Deep work', description: '', durationMin: 90 })
    await api.daily.create(today(), { title: 'Email', description: '' })
    const tpl = await api.templates.saveFrom('Monday', today())
    expect(tpl.items.find((i) => i.title === 'Deep work')?.durationMin).toBe(90)
    expect(tpl.items.find((i) => i.title === 'Email')?.durationMin).toBeUndefined()
    const next = addDays(today(), 1)
    await api.templates.apply(tpl._id, next)
    const added = await api.daily.list(next)
    expect(added.find((t) => t.title === 'Deep work')?.durationMin).toBe(90)
    const rec = localRecords().find((r) => r.id === tpl._id)!
    expect(cleanRecord({ ...rec, data: { ...rec.data!, items: [{ title: 'x', description: '', durationMin: 'long' }] } as never })?.data).toMatchObject({ items: [{ title: 'x' }] })
  })
})

