import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDeclined, loadAutoPlace, loadDeclined, saveAutoPlace } from './autoPlace'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) })
})

describe('automatic placing settings', () => {
  it('is on until switched off, and back on again', () => {
    expect(loadAutoPlace()).toBe(true)
    saveAutoPlace(false)
    expect(loadAutoPlace()).toBe(false)
    saveAutoPlace(true)
    expect(loadAutoPlace()).toBe(true)
  })
  it('remembers targets that were put back, without duplicates, and ignores junk', () => {
    addDeclined(['a', 'b'])
    addDeclined(['b', 'c'])
    expect([...loadDeclined()].sort()).toEqual(['a', 'b', 'c'])
    localStorage.setItem('tt-auto-place-declined', '{"not":"a list"}')
    expect(loadDeclined().size).toBe(0)
    localStorage.setItem('tt-auto-place-declined', '[1,"x",null]')
    expect([...loadDeclined()]).toEqual(['x'])
  })
})
