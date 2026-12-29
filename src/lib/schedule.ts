// Time blocks for a day: a target with a start time (its reminder) and a planned duration occupies a slot.
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
const toHM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** The time `minutes` after `hm`, capped at 23:59 (blocks do not run past midnight). */
export const addMinutes = (hm: string, minutes: number) => toHM(Math.min(23 * 60 + 59, toMin(hm) + minutes))

export interface Block {
  id: string
  title: string
  start: string
  /** Present when the target has a planned duration. */
  end?: string
  done: boolean
  /** Starts before an earlier block has ended. */
  overlap: boolean
}

interface Schedulable {
  _id: string
  title: string
  status: string
  remindAt?: string
  durationMin?: number
}

/** Targets that have a start time, in time order, with overlaps flagged. */
export function buildSchedule(items: Schedulable[]): Block[] {
  const timed = items.filter((t): t is Schedulable & { remindAt: string } => !!t.remindAt)
  timed.sort((a, b) => a.remindAt.localeCompare(b.remindAt) || a.title.localeCompare(b.title))
  let busyUntil = -1
  return timed.map((t) => {
    const start = toMin(t.remindAt)
    const end = t.durationMin ? addMinutes(t.remindAt, t.durationMin) : undefined
    const overlap = start < busyUntil
    busyUntil = Math.max(busyUntil, end ? toMin(end) : start + 1)
    return { id: t._id, title: t.title, start: t.remindAt, ...(end && { end }), done: t.status === 'completed', overlap }
  })
}
