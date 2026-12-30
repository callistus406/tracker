import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, exportData, importData, localRecords, applyRemote } from './api'
import { byPerson, debtState, isOwing, owedOf, paidOf, side, totals } from './debts'
import { addDays, today } from './dates'
import { cleanItem, cleanRecord } from './records'
import type { Debt } from '@/types'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

const raw = (extra: Record<string, unknown> = {}) => ({ _id: 'd1', person: 'Ada', amount: 100, note: '', date: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', ...extra })

describe('cleaning a debt', () => {
  it('keeps good data, rounds money and drops a due date before the lent date', () => {
    const d = cleanItem('debts', raw({ amount: 10.456, due: '2026-11-01', person: '  Ada   ' })) as Debt
    expect(d).toMatchObject({ person: 'Ada', amount: 10.46 })
    expect(d.due).toBeUndefined()
    expect((cleanItem('debts', raw({ due: '2026-12-31' })) as Debt).due).toBe('2026-12-31')
  })
  it('refuses nonsense', () => {
    for (const bad of [{ person: '   ' }, { amount: 0 }, { amount: -5 }, { amount: 1e10 }, { amount: '5' }, { amount: NaN }, { date: 'nope' }]) expect(cleanItem('debts', raw(bad))).toBeNull()
  })
  it('keeps valid payments only, and no more than the limit', () => {
    const ok = { id: 'p1', amount: 5, date: '2026-12-02' }
    const d = cleanItem('debts', raw({ payments: [ok, { id: 'p2', amount: -1, date: '2026-12-02' }, { id: 'p3', amount: 5, date: 'x' }, 'junk', { amount: 5, date: '2026-12-02' }] })) as Debt
    expect(d.payments).toEqual([ok])
    const many = Array.from({ length: 80 }, (_, n) => ({ id: `p${n}`, amount: 1, date: '2026-12-02' }))
    expect((cleanItem('debts', raw({ payments: many })) as Debt).payments).toHaveLength(50)
  })
  it('travels through sync cleaning', () => {
    const r = cleanRecord({ kind: 'debts', id: 'd1', updatedAt: '2026-12-02T00:00:00.000Z', data: raw() })
    expect(r?.kind).toBe('debts')
    expect(cleanRecord({ kind: 'debts', id: 'other', updatedAt: '2026-12-02T00:00:00.000Z', data: raw() })).toBeNull() // id must match
  })
})

describe('what is owed', () => {
  const debt = (extra: Partial<Debt> = {}) => ({ ...(raw() as unknown as Debt), ...extra })
  it('subtracts payments, never below zero', () => {
    const d = debt({ payments: [{ id: 'a', amount: 30, date: '2026-12-02' }, { id: 'b', amount: 20.5, date: '2026-12-03' }] })
    expect(paidOf(d)).toBe(50.5)
    expect(owedOf(d)).toBe(49.5)
    expect(owedOf(debt({ payments: [{ id: 'a', amount: 150, date: '2026-12-02' }] }))).toBe(0)
  })
  it('is open, overdue after its due date, and settled once nothing is left', () => {
    expect(debtState(debt(), '2026-12-10')).toEqual({ state: 'open' })
    expect(debtState(debt({ due: '2026-12-10' }), '2026-12-10')).toEqual({ state: 'open' }) // due today is not late yet
    expect(debtState(debt({ due: '2026-12-07' }), '2026-12-10')).toEqual({ state: 'overdue', daysLate: 3 })
    expect(debtState(debt({ due: '2026-12-07', payments: [{ id: 'a', amount: 100, date: '2026-12-09' }] }), '2026-12-10')).toEqual({ state: 'settled', on: '2026-12-09' })
  })
  it('groups by person ignoring case, biggest first, and leaves settled ones out', () => {
    const list = [
      debt({ _id: '1', person: 'Ada', amount: 40 }),
      debt({ _id: '2', person: ' ada ', amount: 10, due: '2026-12-02' }),
      debt({ _id: '3', person: 'Bo', amount: 80 }),
      debt({ _id: '4', person: 'Cy', amount: 5, payments: [{ id: 'a', amount: 5, date: '2026-12-02' }] }),
    ]
    const g = byPerson(list, '2026-12-10')
    expect(g.map((p) => [p.person, p.owed, p.open.length, p.overdue])).toEqual([['Bo', 80, 1, 0], ['Ada', 50, 2, 1]])
    expect(totals(list, '2026-12-10')).toEqual({ owed: 130, overdue: 1, people: 2 })
  })
})

describe('api.debts', () => {
  it('creates, pays in parts, and settles', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 100, note: 'Dinner' })
    expect(d.date).toBe(today())
    let after = await api.debts.addPayment(d._id, 30)
    expect(owedOf(after)).toBe(70)
    after = await api.debts.addPayment(d._id, 70)
    expect(debtState(after, today()).state).toBe('settled')
  })
  it('refuses overpaying, nonsense amounts and a due date before the lent date', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 100 })
    await expect(api.debts.addPayment(d._id, 100.01)).rejects.toThrow(/still owed/)
    await expect(api.debts.addPayment(d._id, 0)).rejects.toThrow()
    await expect(api.debts.addPayment(d._id, NaN)).rejects.toThrow()
    await expect(api.debts.addPayment(d._id, 5, 'nope')).rejects.toThrow()
    await expect(api.debts.addPayment('missing', 5)).rejects.toThrow(/not found/)
    await expect(api.debts.create({ person: '', amount: 5 })).rejects.toThrow()
    await expect(api.debts.create({ person: 'A', amount: 5, date: '2026-12-10', due: '2026-12-01' })).rejects.toThrow(/due date/)
    expect(owedOf((await api.debts.list())[0])).toBe(100)
  })
  it('removes a payment, which makes a settled debt open again', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 50 })
    const paid = await api.debts.addPayment(d._id, 50)
    expect(debtState(paid, today()).state).toBe('settled')
    const back = await api.debts.removePayment(d._id, paid.payments![0].id)
    expect(back.payments).toBeUndefined()
    expect(owedOf(back)).toBe(50)
  })
  it('edits the person, amount, note and due date, and can clear the due date', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 50, due: addDays(today(), 7) })
    const e = await api.debts.update(d._id, { person: 'Ada L.', amount: 60, note: 'Rent', due: null })
    expect(e).toMatchObject({ person: 'Ada L.', amount: 60, note: 'Rent' })
    expect(e.due).toBeUndefined()
    await expect(api.debts.update(d._id, { amount: 0 })).rejects.toThrow()
  })
  it('deletes with undo, and a restored debt beats its own deletion when synced', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 50 })
    await api.debts.remove(d._id)
    expect(await api.debts.list()).toEqual([])
    expect(localRecords().find((r) => r.id === d._id)?.data).toBeNull()
    await api.debts.restore(d)
    expect((await api.debts.list()).map((x) => x._id)).toEqual([d._id])
    expect(localRecords().find((r) => r.id === d._id)?.data).not.toBeNull()
  })
  it('is in backups, restores from one, and reaches another device by sync', async () => {
    const d = await api.debts.create({ person: 'Ada', amount: 50 })
    await api.debts.addPayment(d._id, 20)
    const { json, counts } = exportData()
    expect(counts.debts).toBe(1)
    await api.debts.remove(d._id)
    expect(importData(json).debts).toBe(1)
    expect(owedOf((await api.debts.list())[0])).toBe(30)

    const sent = localRecords().filter((r) => r.kind === 'debts')
    localStorage.clear?.()
    const wiped = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => wiped.get(k) ?? null, setItem: (k: string, v: string) => void wiped.set(k, String(v)), removeItem: (k: string) => void wiped.delete(k) })
    expect(applyRemote(sent)).toBe(true)
    expect(owedOf((await api.debts.list())[0])).toBe(30)
  })
})

describe('money you owe', () => {
  const debt = (extra: Partial<Debt> = {}) => ({ ...(raw() as unknown as Debt), ...extra })
  it('keeps the direction only when it is exactly true, so older debts stay owed to you', () => {
    expect((cleanItem('debts', raw({ owing: true })) as Debt).owing).toBe(true)
    for (const v of [false, 'true', 1, null, undefined]) expect((cleanItem('debts', raw({ owing: v })) as Debt).owing).toBeUndefined()
    expect(isOwing(debt())).toBe(false)
    expect(isOwing(debt({ owing: true }))).toBe(true)
  })
  it('splits the two sides, with separate totals and late counts', () => {
    const list = [
      debt({ _id: '1', person: 'Ada', amount: 100 }),
      debt({ _id: '2', person: 'Ada', amount: 40, owing: true, due: '2026-12-02' }),
      debt({ _id: '3', person: 'Bo', amount: 30, owing: true }),
    ]
    expect(side(list, false).map((d) => d._id)).toEqual(['1'])
    expect(side(list, true).map((d) => d._id)).toEqual(['2', '3'])
    expect(totals(side(list, false), '2026-12-10')).toEqual({ owed: 100, overdue: 0, people: 1 })
    expect(totals(side(list, true), '2026-12-10')).toEqual({ owed: 70, overdue: 1, people: 2 })
    // the same name on both sides is not merged: they are different debts
    expect(byPerson(side(list, true), '2026-12-10').map((p) => p.person)).toEqual(['Ada', 'Bo'])
  })
  it('creates, pays and edits a debt you owe, and keeps the direction through backup and sync', async () => {
    const d = await api.debts.create({ person: 'Landlord', amount: 500, owing: true })
    expect(d.owing).toBe(true)
    const paid = await api.debts.addPayment(d._id, 200)
    expect(owedOf(paid)).toBe(300)
    expect(paid.owing).toBe(true)
    await expect(api.debts.addPayment(d._id, 301)).rejects.toThrow(/still owed/)

    const { json } = exportData()
    await api.debts.remove(d._id)
    importData(json)
    expect((await api.debts.list())[0].owing).toBe(true)
    expect(cleanRecord({ kind: 'debts', id: d._id, updatedAt: '2026-12-02T00:00:00.000Z', data: { ...paid } })?.data).toMatchObject({ owing: true })

    expect((await api.debts.update(d._id, { owing: false })).owing).toBeUndefined() // can be switched back
    expect((await api.debts.update(d._id, { owing: true })).owing).toBe(true)
  })
})

