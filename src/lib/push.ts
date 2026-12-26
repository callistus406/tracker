// Notifications while the app is closed. The server sends them (see app/api/push), so this needs
// sync to be connected (the passcode is what authorises the device) and push to be set up there.
import { askPermission, loadSettings } from './reminders'
import type { Session } from './focus'
import { authHeaders } from './sync'

export const pushSupported = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined'

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

async function subscription() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function pushEnabled(): Promise<boolean> {
  try {
    return pushSupported() && !!(await subscription())
  } catch {
    return false
  }
}

async function post(body: object) {
  const headers = authHeaders()
  if (!headers) throw new Error('Connect sync first: your passcode identifies this device.')
  const res = await fetch('/api/push/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('Can’t reach the server.')
  })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not update notifications.')
}

const keyBytes = (b64: string) => {
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Subscribes this device and tells the server which reminders to send and in which time zone. */
export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser can’t receive push notifications.')
  if (!authHeaders()) throw new Error('Connect sync first: your passcode identifies this device.')
  if ((await askPermission()) !== 'granted') throw new Error('Notifications are not allowed for this app.')
  const res = await fetch('/api/push/').catch(() => null)
  const key = res?.ok ? (await res.json()).publicKey : null
  if (!key) throw new Error('Push notifications are not set up on the server.')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }))
  await post({ action: 'subscribe', subscription: sub.toJSON(), settings: loadSettings(), tz: zone() })
}

export async function disablePush() {
  const sub = await subscription()
  if (!sub) return
  await post({ action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {}) // the server drops dead endpoints itself
  await sub.unsubscribe()
}

/** Re-sends settings and time zone (after a change, or when travelling). Quiet if push is off. */
export async function refreshPush() {
  try {
    const sub = await subscription()
    if (sub && authHeaders()) await post({ action: 'subscribe', subscription: sub.toJSON(), settings: loadSettings(), tz: zone() })
  } catch {}
}

const TIMER_KEY = 'tt-timer-pushed'

/**
 * Keeps the server's copy of the running timer in step with this device, so "time's up" can arrive
 * while the app is closed. Passing null cancels it. Quiet when push is off; it only talks to the server
 * when the timer started or stopped since the last successful call.
 */
export async function syncTimer(session: Session | null) {
  try {
    const marker = session ? `${session.id}:${session.start}:${session.minutes}` : ''
    const last = localStorage.getItem(TIMER_KEY) ?? ''
    if (marker === last) return
    const sub = await subscription()
    if (!sub || !authHeaders()) return
    if (session) {
      await post({
        action: 'timer',
        endpoint: sub.endpoint,
        timer: { endsAt: session.start + session.minutes * 60_000, title: session.title, minutes: session.minutes, planned: session.planned === true },
      })
      localStorage.setItem(TIMER_KEY, marker)
    } else {
      await post({ action: 'timer-cancel', endpoint: sub.endpoint })
      localStorage.removeItem(TIMER_KEY)
    }
  } catch {}
}
