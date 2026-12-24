// Reminders. Everything is on-device: a browser can only show a notification while the app is open
// or running in the background, so there is also a calendar export (.ics) for alerts that always fire.
// Closed-app notifications are optional and come from the server (see push.ts).
import { snapshot } from './api'
import { addDays, now as clock, parseISO, toISO, today, weekStartOf } from './dates'
import { computeDue, DEFAULT_SETTINGS, normalizeSettings, type Due, type ReminderSettings } from './reminderRules'

export type { Due, ReminderSettings }
export { DEFAULT_SETTINGS }

const SETTINGS_KEY = 'tt-reminders-v1'
const FIRED_KEY = 'tt-fired-v1'

export function loadSettings(): ReminderSettings {
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? ''))
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(s: ReminderSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))
  } catch {}
}

export const anyEnabled = (s: ReminderSettings) => s.morning.on || s.evening.on || s.weekly.on || s.expenses.on

/** Everything that should have fired by `now` (callers skip the ones already fired). */
export function dueReminders(at = clock()): Due[] {
  return computeDue(loadSettings(), snapshot(), { day: toISO(at), minutes: at.getHours() * 60 + at.getMinutes(), dow: at.getDay() })
}

// ---- Already-fired bookkeeping (one list per day) ----

function firedToday(): Set<string> {
  try {
    const f = JSON.parse(localStorage.getItem(FIRED_KEY) ?? '')
    if (f.day === today() && Array.isArray(f.ids)) return new Set(f.ids)
  } catch {}
  return new Set()
}

export const wasFired = (id: string) => firedToday().has(id)

function writeFired(ids: Set<string>) {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify({ day: today(), ids: [...ids] }))
  } catch {}
}
export function markFired(id: string) {
  writeFired(firedToday().add(id))
}
export function unmarkFired(id: string) {
  const ids = firedToday()
  ids.delete(id)
  writeFired(ids)
}

// ---- Notifications ----

export type Permission = NotificationPermission | 'unsupported'

export const permission = (): Permission => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

export async function askPermission(): Promise<Permission> {
  if (typeof Notification === 'undefined') return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

/** Shows a system notification. Returns false if it could not be shown (permission missing, etc.). */
export async function notify(title: string, body: string, url = '/', tag?: string): Promise<boolean> {
  if (permission() !== 'granted') return false
  const opts: NotificationOptions = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag, data: { url } }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, opts)
    else new Notification(title, opts)
    return true
  } catch {
    return false
  }
}

// ---- Calendar export ----

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n')
const stamp = (iso: string, time: string) => `${iso.replace(/-/g, '')}T${time.replace(':', '')}00`

function event(uid: string, summary: string, start: string, extra: string[] = []) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@target-tracker`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
    `DTSTART:${start}`,
    'DURATION:PT10M',
    `SUMMARY:${esc(summary)}`,
    ...extra,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(summary)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
  ]
}

/** An .ics file: the enabled daily/weekly reminders as repeating events plus upcoming timed targets. */
export function buildCalendar(): { ics: string; count: number } {
  const s = loadSettings()
  const day = today()
  const events: string[][] = []
  if (s.morning.on) events.push(event('morning', 'Plan your day', stamp(day, s.morning.time), ['RRULE:FREQ=DAILY']))
  if (s.evening.on) events.push(event('evening', 'Evening check-in: finish today’s targets', stamp(day, s.evening.time), ['RRULE:FREQ=DAILY']))
  if (s.expenses.on) events.push(event('expenses', 'Log today’s expenses', stamp(day, s.expenses.time), ['RRULE:FREQ=DAILY']))
  if (s.weekly.on) {
    const sunday = addDays(weekStartOf(day), 6)
    const start = parseISO(day) > parseISO(sunday) ? addDays(sunday, 7) : sunday
    events.push(event('weekly', 'Weekly review: plan next week', stamp(start, s.weekly.time), ['RRULE:FREQ=WEEKLY;BYDAY=SU']))
  }
  for (const t of snapshot().daily) {
    if (t.remindAt && t.date >= day && t.status !== 'completed') events.push(event(`target-${t._id}`, t.title, stamp(t.date, t.remindAt)))
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Target Tracker//EN', 'CALSCALE:GREGORIAN', ...events.flat(), 'END:VCALENDAR']
  return { ics: lines.join('\r\n') + '\r\n', count: events.length }
}
