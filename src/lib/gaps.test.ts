import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, exportData, importData, localRecords } from './api'
import { today } from './dates'
import { linesToLinks, linksToLines } from './links'
import { grade, LEARN_KEY } from './learn'
import { loadLearn, loadProgress, loadRole, saveProgress, saveRole } from './learnStore'
import { payRuleId } from './life'
import { cleanRecord } from './records'

let store: Map<string, string>
beforeEach(() => {
  store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
  vi.stubGlobal('window', { dispatchEvent: () => true })
})

describe('links on recurring rules and templates', () => {
  it('a rule gives every target it creates its links, and cleans bad ones', async () => {
    const r = await api.rules.create({ what: 'target', title: 'Read', repeat: { freq: 'daily' }, startDate: today(), links: [{ url: 'https://a.dev/x', title: 'A' }, { url: 'javascript:x' }] })
    expect(r.links).toEqual([{ url: 'https://a.dev/x', title: 'A' }])
    const t = (await api.daily.list(today())).find((x) => x.ruleId === r._id)
    expect(t?.links).toEqual([{ url: 'https://a.dev/x', title: 'A' }])
  })
  it('a template keeps links when saved from a day and restores them when applied', async () => {
    const d = today()
    await api.daily.create(d, { title: 'Survey', description: '', links: [{ url: 'https://b.dev/' }] })
    const tpl = await api.templates.saveFrom('Reading day', d)
    expect(tpl.items[0].links).toEqual([{ url: 'https://b.dev/' }])
    await api.daily.remove((await api.daily.list(d))[0]._id)
    await api.templates.apply(tpl._id, d)
    expect((await api.daily.list(d))[0].links).toEqual([{ url: 'https://b.dev/' }])
  })
  it('turns link lines into links and back, and reports a line that is not an address', () => {
    expect(linesToLinks('https://a.dev/x | Paper\n\nb.dev')).toEqual({ links: [{ url: 'https://a.dev/x', title: 'Paper' }, { url: 'https://b.dev/' }] })
    expect(linesToLinks('https://a.dev\nnot a link').bad).toBe('not a link')
    expect(linksToLines([{ url: 'https://a.dev/x', title: 'Paper' }, { url: 'https://b.dev/' }])).toBe('https://a.dev/x | Paper\nhttps://b.dev/')
  })
})

describe('a bill and its payment', () => {
  it('pairs two rules by id, and the payment becomes an expense on the due day', async () => {
    const d = today()
    const repeat = { freq: 'daily' as const }
    await api.rules.create({ what: 'target', title: 'Rent', repeat, startDate: d, tags: ['date', 'bill'] }, 'bill-1')
    await api.rules.create({ what: 'expense', title: 'Rent', amount: 150000, category: 'bills', repeat, startDate: d }, payRuleId('bill-1'))
    expect((await api.rules.list()).map((r) => r._id).sort()).toEqual(['bill-1', 'bill-1-pay'])
    expect((await api.expenses.list(d, d)).map((e) => [e.note, e.amount, e.category])).toEqual([['Rent', 150000, 'bills']])
    await expect(api.rules.create({ what: 'target', title: 'Again', repeat, startDate: d }, 'bill-1')).rejects.toThrow(/already exists/)
  })
})

describe('Learn progress is synced and backed up', () => {
  it('saves the role and cards as one record that sync and backup carry', async () => {
    saveRole('engineer')
    saveProgress(grade({}, 'engineer-idempotent', true, '2026-12-28'))
    expect(loadRole()).toBe('engineer')
    expect(Object.keys(loadProgress())).toEqual(['engineer-idempotent'])
    const rec = localRecords().find((r) => r.id === `learn:${LEARN_KEY}`)
    expect(rec?.kind).toBe('marks')
    // The record passes the same check the server applies.
    expect(cleanRecord(rec)).not.toBeNull()
    // A backup round trip into an empty device brings it back.
    const { json } = exportData()
    store.clear()
    importData(json)
    expect(loadLearn()).toMatchObject({ role: 'engineer' })
    expect(Object.keys(loadProgress())).toEqual(['engineer-idempotent'])
  })
  it('moves what older versions kept in localStorage into the synced record on first save', () => {
    store.set('tt-learn-role', 'marketer')
    store.set('tt-learn-progress', JSON.stringify({ 'marketer-roi': { box: 2, due: '2027-01-02' } }))
    expect(loadRole()).toBe('marketer')
    expect(loadProgress()).toEqual({ 'marketer-roi': { box: 2, due: '2027-01-02' } })
    saveRole('marketer')
    return Promise.resolve().then(() => {
      expect(store.has('tt-learn-role')).toBe(false)
      expect(loadProgress()).toEqual({ 'marketer-roi': { box: 2, due: '2027-01-02' } })
    })
  })
  it('refuses a learn record that is not the one fixed id, or is too large', () => {
    const mk = (key: string, text: string) => ({ kind: 'marks', id: `learn:${key}`, updatedAt: '2026-12-28T00:00:00.000Z', data: { _id: `learn:${key}`, type: 'learn', key, text, createdAt: '2026-12-28T00:00:00.000Z', updatedAt: '2026-12-28T00:00:00.000Z' } })
    expect(cleanRecord(mk('2026-12-28', '{}'))).toBeNull()
    expect(cleanRecord(mk(LEARN_KEY, 'x'.repeat(20_001)))).toBeNull()
    const ok = cleanRecord(mk(LEARN_KEY, JSON.stringify({ role: 'nope', progress: { a: { box: 99, due: 'x' }, b: { box: 1, due: '2027-01-02' } } })))
    expect(JSON.parse((ok!.data as { text: string }).text)).toEqual({ progress: { b: { box: 1, due: '2027-01-02' } } })
  })
})
