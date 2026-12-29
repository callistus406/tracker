import { beforeEach, describe, expect, it } from 'vitest'
import { dbFailure } from './dbFailure'
import { allow, resetLimits } from './rateLimit'

describe('dbFailure', () => {
  const say = (e: unknown) => dbFailure(e)
  it('names the cause in plain words for the owner', () => {
    expect(say(new Error('MONGODB_URI is not set'))).toMatch(/MONGODB_URI/)
    expect(say(Object.assign(new Error('bad auth : Authentication failed.'), { code: 8000 }))).toMatch(/login/)
    expect(say(Object.assign(new Error('Server selection timed out after 8000 ms'), { name: 'MongoServerSelectionError' }))).toMatch(/network access/i)
    expect(say(new Error('getaddrinfo ENOTFOUND cluster0.abcde.mongodb.net'))).toMatch(/connect/)
    expect(say(new Error('something odd'))).toMatch(/server logs/)
    expect(say(null)).toMatch(/server logs/)
  })
  it('never repeats host names, addresses or driver text', () => {
    const leaky = new Error('Server selection timed out: cluster0-shard-00-01.abcde.mongodb.net:27017 mongodb+srv://user:secret@host')
    leaky.name = 'MongoServerSelectionError'
    const out = say(leaky)
    for (const s of ['cluster0', 'abcde', '27017', 'secret', 'user:']) expect(out).not.toContain(s)
  })
})

describe('allow', () => {
  beforeEach(resetLimits)
  it('lets through up to the limit, then refuses, then recovers as the window passes', () => {
    expect([1, 2, 3].map(() => allow('k', 3, 1000, 0))).toEqual([true, true, true])
    expect(allow('k', 3, 1000, 500)).toBe(false)
    expect(allow('k', 3, 1000, 1001)).toBe(true)
  })
  it('counts each key on its own', () => {
    expect(allow('a', 1, 1000, 0)).toBe(true)
    expect(allow('a', 1, 1000, 1)).toBe(false)
    expect(allow('b', 1, 1000, 1)).toBe(true)
  })
})
