// Manual ordering of targets. A target without `order` sorts by when it was created,
// so existing data keeps its order and only moved items carry an explicit position.

export const orderOf = (t: { order?: number; createdAt: string }) => t.order ?? Date.parse(t.createdAt)

export const byOrder = (a: { order?: number; createdAt: string }, b: { order?: number; createdAt: string }) =>
  orderOf(a) - orderOf(b) || a.createdAt.localeCompare(b.createdAt)

/** A position strictly between two neighbours, or null when there is no room left between them. */
export function orderBetween(before: number | undefined, after: number | undefined): number | null {
  if (before === undefined && after === undefined) return 0
  if (before === undefined) return after! - 1000
  if (after === undefined) return before + 1000
  const mid = (before + after) / 2
  return mid > before && mid < after ? mid : null
}

/** New `order` values (by id) that place `list[index]` where it now sits, touching as few items as possible. */
export function placeAt<T extends { _id: string; order?: number; createdAt: string }>(list: T[], index: number): Map<string, number> {
  const mid = orderBetween(list[index - 1] && orderOf(list[index - 1]), list[index + 1] && orderOf(list[index + 1]))
  if (mid !== null) return new Map([[list[index]._id, mid]])
  // Neighbours are too close (or equal): renumber the whole list from its first position.
  const base = orderOf(list[0])
  return new Map(list.map((t, k) => [t._id, base + k]))
}
