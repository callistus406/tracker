import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, localRecords, restoreRecord } from './api'
import { addConflicts, dismissConflict, findConflicts, loadConflicts, MAX_CONFLICTS, type Conflict } from './conflicts'
import { today } from './dates'
import type { SyncRecord } from './records'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

const rec = (id: string, updatedAt: string, title: string | null): SyncRecord => ({
  kind: 'daily',
  id,
  updatedAt,
  data: title === null ? null : ({ _id: id, title, description: '', status: 'not_started', date: '2026-12-29', createdAt: '2026-12-01T00:00:00.000Z', updatedAt } as never),
})

describe('findConflicts', () => {
  it('flags a local edit the server answered with a newer, different version', () => {
    const found = findConflicts([rec('a', '2026-12-29T10:00:00.000Z', 'Mine')], [rec('a', '2026-12-29T11:00:00.000Z', 'Theirs')], 5)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ key: 'daily:a', kind: 'daily', title: 'Mine', at: 5 })
  })
  it('ignores edits that won, matched, or came back unchanged', () => {
    const mine = rec('a', '2026-12-29T10:00:00.000Z', 'Mine')
    expect(findConflicts([mine], [rec('a', '2026-12-29T09:00:00.000Z', 'Older')])).toEqual([]) // mine is newer, so it wins
    expect(findConflicts([mine], [mine])).toEqual([]) // the server just echoed it back
    expect(findConflicts([mine], [rec('a', '2026-12-29T12:00:00.000Z', 'Mine')])).toEqual([]) // same content, only re-stamped
    expect(findConflicts([mine], [])).toEqual([])
  })
  it('counts a remote deletion, but not a deletion made here', () => {
    expect(findConflicts([rec('a', '2026-12-29T10:00:00.000Z', 'Mine')], [rec('a', '2026-12-29T11:00:00.000Z', null)])).toHaveLength(1)
    expect(findConflicts([rec('a', '2026-12-29T10:00:00.000Z', null)], [rec('a', '2026-12-29T11:00:00.000Z', 'Theirs')])).toEqual([])
  })
})

describe('the kept list', () => {
  const c = (n: number): Conflict => ({ key: `daily:${n}`, kind: 'daily', mine: rec(String(n), '2026-12-29T10:00:00.000Z', `T${n}`).data!, title: `T${n}`, at: n })
  it('keeps the newest first, replaces a repeat, and stops at the cap', () => {
    addConflicts([c(1)])
    addConflicts([c(2)])
    expect(loadConflicts().map((x) => x.key)).toEqual(['daily:2', 'daily:1'])
    addConflicts([{ ...c(1), at: 99 }])
    expect(loadConflicts().map((x) => x.key)).toEqual(['daily:1', 'daily:2'])
    addConflicts(Array.from({ length: 40 }, (_, i) => c(100 + i)))
    expect(loadConflicts()).toHaveLength(MAX_CONFLICTS)
  })
  it('can drop one, and survives damaged storage', () => {
    addConflicts([c(1), c(2)])
    dismissConflict('daily:1')
    expect(loadConflicts().map((x) => x.key)).toEqual(['daily:2'])
    localStorage.setItem('tt-conflicts', '{nope')
    expect(loadConflicts()).toEqual([])
  })
})

describe('restoreRecord', () => {
  it('puts the replaced copy back so it beats the version that replaced it', async () => {
    const t = await api.daily.create(today(), { title: 'Mine', description: '' })
    const replaced = (await api.daily.list(today())).find((x) => x._id === t._id)!
    // another device's newer edit arrives and wins
    const theirs = { ...replaced, title: 'Theirs', updatedAt: new Date(Date.parse(replaced.updatedAt) + 60_000).toISOString() }
    const { applyRemote } = await import('./api')
    applyRemote([{ kind: 'daily', id: t._id, updatedAt: theirs.updatedAt, data: theirs }])
    expect((await api.daily.list(today())).find((x) => x._id === t._id)?.title).toBe('Theirs')

    restoreRecord('daily', replaced)
    const back = (await api.daily.list(today())).find((x) => x._id === t._id)!
    expect(back.title).toBe('Mine')
    expect(back.updatedAt > theirs.updatedAt).toBe(true)
    expect(localRecords().filter((r) => r.id === t._id)).toHaveLength(1)
  })
  it('brings back an item that the other device deleted', async () => {
    const t = await api.daily.create(today(), { title: 'Gone elsewhere', description: '' })
    const mine = (await api.daily.list(today())).find((x) => x._id === t._id)!
    const { applyRemote } = await import('./api')
    applyRemote([{ kind: 'daily', id: t._id, updatedAt: new Date(Date.parse(mine.updatedAt) + 60_000).toISOString(), data: null }])
    expect((await api.daily.list(today())).some((x) => x._id === t._id)).toBe(false)
    restoreRecord('daily', mine)
    expect((await api.daily.list(today())).some((x) => x._id === t._id)).toBe(true)
    expect(localRecords().find((r) => r.id === t._id)?.data).not.toBeNull()
  })
})
