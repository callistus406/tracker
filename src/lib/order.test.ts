import { describe, expect, it } from 'vitest'
import { byOrder, orderBetween, orderOf, placeAt } from './order'

const t = (id: string, createdAt: string, order?: number) => ({ _id: id, createdAt, ...(order !== undefined && { order }) })

describe('order', () => {
  it('falls back to creation time', () => {
    expect(orderOf(t('a', '2026-01-01T00:00:00.000Z'))).toBe(Date.parse('2026-01-01T00:00:00.000Z'))
    expect(orderOf(t('a', '2026-01-01T00:00:00.000Z', 5))).toBe(5)
  })

  it('sorts explicit positions among unordered items', () => {
    const a = t('a', '2026-01-01T00:00:00.000Z')
    const b = t('b', '2026-01-02T00:00:00.000Z')
    const c = t('c', '2026-01-03T00:00:00.000Z', Date.parse('2026-01-01T12:00:00.000Z'))
    expect([b, c, a].sort(byOrder).map((x) => x._id)).toEqual(['a', 'c', 'b'])
  })

  it('finds a slot between neighbours, or null when none is left', () => {
    expect(orderBetween(1, 3)).toBe(2)
    expect(orderBetween(undefined, 3)).toBe(-997)
    expect(orderBetween(3, undefined)).toBe(1003)
    expect(orderBetween(undefined, undefined)).toBe(0)
    expect(orderBetween(1, 1)).toBeNull()
  })

  it('moves one item when there is room', () => {
    const list = [t('a', '2026-01-01T00:00:00.000Z', 10), t('b', '2026-01-02T00:00:00.000Z', 20), t('c', '2026-01-03T00:00:00.000Z', 30)]
    const swapped = [list[1], list[0], list[2]]
    expect([...placeAt(swapped, 1)]).toEqual([['a', 25]])
  })

  it('renumbers when neighbours are tied', () => {
    const same = '2026-01-01T00:00:00.000Z'
    const list = [t('a', same), t('b', same), t('c', same)]
    const placed = placeAt([list[1], list[0], list[2]], 1)
    expect(placed.size).toBe(3)
    expect(new Set(placed.values()).size).toBe(3)
  })
})
