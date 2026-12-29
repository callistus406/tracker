// A small limit on how often an expensive action can run. The counts live in this server process,
// so on a host that runs several copies each has its own count: it caps accidents and runaway
// scripts, not a determined attacker. Anything stricter needs shared storage.
const hits = new Map<string, number[]>()

const MAX_KEYS = 5_000
const LONGEST_WINDOW = 3_600_000

/** Drops keys with nothing recent, so a stream of one-off keys (like guessed tokens) cannot grow the map without end. */
function prune(now: number) {
  for (const [key, times] of hits) if (!times.some((t) => now - t < LONGEST_WINDOW)) hits.delete(key)
}

/** True (and counted) if `key` has done fewer than `max` things in the last `windowMs`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (hits.size > MAX_KEYS) prune(now)
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)
  return true
}

export const resetLimits = () => hits.clear()
