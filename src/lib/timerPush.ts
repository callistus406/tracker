// A running timer, as the server needs to know it so a push can say "time's up" while the app is
// closed. Pure and shared: the API route validates with it, and the app and server share the wording.

export interface PushTimer {
  /** Epoch ms. */
  endsAt: number
  title: string
  minutes: number
  /** Started from a target's planned duration (says "Time's up") rather than a plain focus session. */
  planned: boolean
}

const MAX_AHEAD_MS = 25 * 3_600_000
/** A timer that ended a moment ago is still worth announcing; an old one is not. */
const MAX_PAST_MS = 60_000

/** Validates an untrusted timer, or null when it is malformed or implausible. */
export function parseTimer(x: unknown, now: number): PushTimer | null {
  if (typeof x !== 'object' || x === null) return null
  const t = x as Record<string, unknown>
  const { endsAt, minutes } = t
  if (typeof endsAt !== 'number' || !Number.isFinite(endsAt) || endsAt < now - MAX_PAST_MS || endsAt > now + MAX_AHEAD_MS) return null
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return null
  if (typeof t.title !== 'string' || !t.title.trim() || t.title.length > 200) return null
  return { endsAt: Math.round(endsAt), title: t.title.trim(), minutes, planned: t.planned === true }
}

export const timerDue = (t: PushTimer | null | undefined, now: number) => !!t && t.endsAt <= now

export function timerMessage(t: Pick<PushTimer, 'title' | 'minutes' | 'planned'>): { title: string; body: string } {
  return t.planned
    ? { title: 'Time’s up', body: `${t.title} · ${t.minutes} min` }
    : { title: 'Focus session done', body: `${t.minutes} min on ${t.title}` }
}
