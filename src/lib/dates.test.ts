import { beforeEach, describe, expect, it, vi } from 'vitest'

// The clock keeps its offset in module state, so each test loads a fresh copy of the module.
async function load(storage: Record<string, string>) {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage[k] ?? null, setItem: (k: string, v: string) => void (storage[k] = String(v)), removeItem: (k: string) => void delete storage[k] })
  return import('./dates')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 26, 10, 30)) // Saturday 26 Dec 2026, 10:30 local
})

describe('developer clock', () => {
  it('is the real clock by default', async () => {
    const d = await load({})
    expect(d.today()).toBe('2026-12-26')
    expect(d.clockOffset()).toBe(0)
  })
  it('shifts today, the week and the time of day when developer tools are on', async () => {
    const d = await load({ 'tt-dev': '1' })
    d.setClockOffset(2 * 86_400_000)
    expect(d.today()).toBe('2026-12-28')
    expect(d.currentWeekStart()).toBe('2026-12-28')
    expect(d.now().getHours()).toBe(10)
    vi.setSystemTime(new Date(2026, 11, 26, 11, 0))
    expect(d.now().toTimeString().slice(0, 5)).toBe('11:00') // the clock keeps running from the new date
  })
  it('remembers the shift across a reload, but only with developer tools on', async () => {
    const stored = { 'tt-dev': '1', 'tt-dev-offset': String(86_400_000) }
    expect((await load({ ...stored })).today()).toBe('2026-12-27')
    expect((await load({ 'tt-dev-offset': String(86_400_000) })).today()).toBe('2026-12-26') // tools off: ignored
  })
  it('clears the stored shift when set back to zero', async () => {
    const storage: Record<string, string> = { 'tt-dev': '1', 'tt-dev-offset': '5000' }
    const d = await load(storage)
    d.setClockOffset(0)
    expect(storage['tt-dev-offset']).toBeUndefined()
  })
})
