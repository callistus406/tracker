import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as ownerPost } from '@/app/api/lists/route'
import { GET as publicGet, POST as publicPost } from '@/app/api/lists/[token]/route'
import { cleanLine, cleanNewList, cleanOp, MAX_ITEM_TITLE, MAX_LIST_ITEMS, ordered, type ListItem } from './lists'
import { resetLimits } from './server/rateLimit'

// The database must never be reached by a request that is wrong before it gets there.
vi.mock('@/lib/server/mongo', () => ({
  lists: () => {
    throw new Error('database was reached')
  },
}))

describe('cleaning', () => {
  it('trims and collapses whitespace, and refuses empty or long text', () => {
    expect(cleanLine('  milk \n  and eggs ', 50)).toBe('milk and eggs')
    expect(cleanLine('   ', 50)).toBeNull()
    expect(cleanLine('x'.repeat(51), 50)).toBeNull()
    expect(cleanLine(5, 50)).toBeNull()
  })
  it('accepts a new list with or without items, and refuses bad ones', () => {
    expect(cleanNewList({ title: ' Trip ' })).toEqual({ title: 'Trip', items: [] })
    expect(cleanNewList({ title: 'Trip', items: ['a', ' b '] })).toEqual({ title: 'Trip', items: ['a', 'b'] })
    expect(cleanNewList({ title: '' })).toBeNull()
    expect(cleanNewList({ title: 'Trip', items: ['ok', ''] })).toBeNull()
    expect(cleanNewList({ title: 'Trip', items: ['x'.repeat(MAX_ITEM_TITLE + 1)] })).toBeNull()
    expect(cleanNewList({ title: 'Trip', items: Array(MAX_LIST_ITEMS + 1).fill('a') })).toBeNull()
    expect(cleanNewList({ title: 'Trip', items: 'a' })).toBeNull()
    expect(cleanNewList(null)).toBeNull()
  })
  it('accepts each kind of change, and drops a bad name instead of failing', () => {
    expect(cleanOp({ op: 'add', title: ' Milk ', name: 'Ada' })).toEqual({ op: 'add', title: 'Milk', name: 'Ada' })
    expect(cleanOp({ op: 'add', title: 'Milk', name: 'x'.repeat(99) })).toEqual({ op: 'add', title: 'Milk', name: undefined })
    expect(cleanOp({ op: 'toggle', id: 'abcd1234', done: true })).toMatchObject({ op: 'toggle', id: 'abcd1234', done: true })
    expect(cleanOp({ op: 'rename', id: 'abcd1234', title: 'Oat milk' })).toMatchObject({ op: 'rename' })
    expect(cleanOp({ op: 'remove', id: 'abcd1234' })).toEqual({ op: 'remove', id: 'abcd1234' })
  })
  it('refuses anything else, including ids that could address something unintended', () => {
    expect(cleanOp({ op: 'drop' })).toBeNull()
    expect(cleanOp({ op: 'add' })).toBeNull()
    expect(cleanOp({ op: 'toggle', id: 'abcd1234' })).toBeNull() // no done
    expect(cleanOp({ op: 'toggle', id: 'abcd1234', done: 'yes' })).toBeNull()
    expect(cleanOp({ op: 'remove', id: '$ne' })).toBeNull()
    expect(cleanOp({ op: 'remove', id: { $ne: 'x' } })).toBeNull()
    expect(cleanOp([])).toBeNull()
  })
  it('puts open items first and keeps the order within each group', () => {
    const i = (id: string, done: boolean): ListItem => ({ id, title: id, done, at: '' })
    expect(ordered([i('a', true), i('b', false), i('c', true), i('d', false)]).map((x) => x.id)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('routes refuse bad requests before the database', () => {
  const token = 'A'.repeat(32)
  const ctx = (t: string) => ({ params: Promise.resolve({ token: t }) })
  const json = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', body: JSON.stringify(body), headers })
  beforeEach(() => {
    vi.stubEnv('APP_PASSCODE', 'a-long-test-passcode')
    resetLimits()
  })

  it('answers a malformed or unknown-shaped token as simply not there', async () => {
    expect((await publicGet(new Request('http://x'), ctx('short'))).status).toBe(404)
    expect((await publicGet(new Request('http://x'), ctx('../../etc/passwd'.padEnd(32, 'x')))).status).toBe(404)
    expect((await publicPost(new Request('http://x', json({ op: 'add', title: 'a' })), ctx('short'))).status).toBe(404)
  })
  it('refuses a change that is malformed or too big', async () => {
    expect((await publicPost(new Request('http://x', json({ op: 'nope' })), ctx(token))).status).toBe(400)
    expect((await publicPost(new Request('http://x', { method: 'POST', body: '{not json' }), ctx(token))).status).toBe(400)
    expect((await publicPost(new Request('http://x', { method: 'POST', body: 'x'.repeat(3000) }), ctx(token))).status).toBe(413)
  })
  it('limits how fast one list can be changed', async () => {
    let last = 0
    for (let n = 0; n < 250; n++) {
      // Each valid request reaches the (unavailable) database and answers 503; the 241st is stopped first.
      last = (await publicPost(new Request('http://x', json({ op: 'add', title: 'a' })), ctx(token))).status
    }
    expect(last).toBe(429)
  })
  it('keeps the owner actions behind the passcode, and checks them before the database', async () => {
    const wrong = { Authorization: 'Bearer nope' }
    expect((await ownerPost(new Request('http://x', json({ action: 'list' }, wrong)))).status).toBe(401)
    const auth = { Authorization: `Bearer ${encodeURIComponent('a-long-test-passcode')}` }
    expect((await ownerPost(new Request('http://x', json({ action: 'create', title: '' }, auth)))).status).toBe(400)
    expect((await ownerPost(new Request('http://x', json({ action: 'create', title: 'T', expiryDays: 3 }, auth)))).status).toBe(400)
    expect((await ownerPost(new Request('http://x', json({ action: 'burn' }, auth)))).status).toBe(400)
  })
})
