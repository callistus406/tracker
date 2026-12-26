// A focus session on one target. It is stored on the device, so it survives a reload, and the time
// is added to the target when it ends.

export interface Session {
  id: string
  kind: 'daily' | 'weekly'
  title: string
  /** Epoch ms. */
  start: number
  minutes: number
  /** Started from the target's planned duration, so the end says "time's up" and offers to mark it done. */
  planned?: boolean
}

const KEY = 'tt-focus'
/** Fired when a session starts or ends. */
export const FOCUS_EVENT = 'tt-focus-changed'
export const FOCUS_CHOICES = [15, 25, 45, 60] as const

export function activeSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '')
    return typeof s?.id === 'string' && Number.isFinite(s.start) && s.minutes > 0 ? s : null
  } catch {
    return null
  }
}

/** False if another session is already running. */
export function startSession(s: Omit<Session, 'start'>): boolean {
  if (activeSession()) return false
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, start: Date.now() }))
  } catch {
    return false
  }
  window.dispatchEvent(new Event(FOCUS_EVENT))
  return true
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY)
  } catch {}
  window.dispatchEvent(new Event(FOCUS_EVENT))
}

export const endsAt = (s: Session) => s.start + s.minutes * 60_000
