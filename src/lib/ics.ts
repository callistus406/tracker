// Reads events from an .ics calendar file (what Google, Apple and Outlook calendars export).
// Pure. Each event becomes a daily target: its start time is the reminder, its length the planned duration.
import { isValidISO, toISO } from './dates'
import { cleanUrl, MAX_DURATION } from './records'

export const MAX_ICS_BYTES = 2_000_000
export const MAX_ICS_EVENTS = 300
/** Only events up to this many days ahead are imported, so a calendar with years of repeats stays usable. */
export const ICS_HORIZON_DAYS = 400

export interface CalendarEvent {
  title: string
  date: string
  /** "HH:MM"; absent for all-day events. */
  time?: string
  durationMin?: number
  description: string
  url?: string
}

export interface IcsResult {
  events: CalendarEvent[]
  /** Things the user should know, e.g. repeating events that were reduced to their first date. */
  notes: string[]
}

/** Lines may be folded: a line starting with a space or tab continues the one before. */
const unfold = (text: string) => text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)

const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1')

interface Prop {
  name: string
  params: Record<string, string>
  value: string
}

function parseLine(line: string): Prop | null {
  // The first ":" outside quotes ends the name and parameters.
  let q = false
  let at = -1
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') q = !q
    else if (line[i] === ':' && !q) {
      at = i
      break
    }
  }
  if (at < 1) return null
  const [name, ...rest] = line.slice(0, at).split(';')
  const params: Record<string, string> = {}
  for (const p of rest) {
    const eq = p.indexOf('=')
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/"/g, '')
  }
  return { name: name.toUpperCase(), params, value: line.slice(at + 1) }
}

interface Moment {
  date: string
  time?: string
  ms?: number
  /** The components as written in the file (UTC when `z`), which is what a repeat steps through. */
  raw: { y: number; mo: number; d: number; hh?: number; mm?: number; z: boolean }
}

/** 20261228, 20261228T090000 (local) or 20261228T090000Z (UTC, shown in this device's time zone). */
function parseMoment(p: Prop): Moment | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim())
  if (!m) return null
  const [, y, mo, d, hh, mm, , z] = m
  if (hh === undefined || p.params.VALUE === 'DATE') {
    const date = `${y}-${mo}-${d}`
    return isValidISO(date) ? { date, raw: { y: +y, mo: +mo, d: +d, z: false } } : null
  }
  const local = z ? new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm)) : new Date(+y, +mo - 1, +d, +hh, +mm)
  if (Number.isNaN(local.getTime())) return null
  return {
    date: toISO(local),
    time: `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`,
    ms: local.getTime(),
    raw: { y: +y, mo: +mo, d: +d, hh: +hh, mm: +mm, z: !!z },
  }
}

/** An ISO 8601 duration like PT1H30M or P1D, in minutes. */
function parseDuration(v: string): number | undefined {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(v.trim())
  if (!m) return undefined
  return (+(m[1] ?? 0)) * 10080 + (+(m[2] ?? 0)) * 1440 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0) || undefined
}

type Ymd = [number, number, number]
const iso = ([y, m, d]: Ymd) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const utc = ([y, m, d]: Ymd, add = 0) => new Date(Date.UTC(y, m - 1, d + add))
const ymd = (dt: Date): Ymd => [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
/** Parts of a repeat rule this import understands, by frequency. Anything else keeps only the first date. */
const SUPPORTED: Record<string, string[]> = {
  DAILY: ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST'],
  WEEKLY: ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST', 'BYDAY'],
  MONTHLY: ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST', 'BYMONTHDAY'],
  YEARLY: ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST', 'BYMONTH'],
}
/** Upper bound on steps, so a hostile rule cannot loop for long. */
const MAX_STEPS = 5000

function readRule(value: string): Record<string, string> {
  return Object.fromEntries(value.split(';').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]))
}

/** The dates a supported rule produces, in order, starting with `start`. Null when the rule uses parts that are not supported. */
function repeatDates(start: Ymd, rule: Record<string, string>): Generator<Ymd> | null {
  const freq = rule.FREQ
  const allowed = SUPPORTED[freq]
  if (!allowed || Object.keys(rule).some((k) => !allowed.includes(k))) return null
  const interval = Math.min(99, Math.max(1, Number(rule.INTERVAL) || 1))
  const startDay = utc(start)
  const startWd = startDay.getUTCDay()

  if (freq === 'WEEKLY' && rule.BYDAY && !rule.BYDAY.split(',').every((d) => WD.includes(d))) return null
  if (freq === 'MONTHLY' && rule.BYMONTHDAY && !rule.BYMONTHDAY.split(',').every((d) => /^\d{1,2}$/.test(d) && +d >= 1 && +d <= 31)) return null
  if (freq === 'YEARLY' && rule.BYMONTH && Number(rule.BYMONTH) !== start[1]) return null

  return (function* () {
    if (freq === 'DAILY') for (let k = 0; ; k++) yield ymd(utc(start, k * interval))
    else if (freq === 'WEEKLY') {
      const wds = (rule.BYDAY ? rule.BYDAY.split(',').map((d) => WD.indexOf(d)) : [startWd]).map((d) => (d + 6) % 7).sort((a, b) => a - b)
      const monday = -((startWd + 6) % 7)
      for (let w = 0; ; w++) for (const i of wds) if (monday + w * 7 * interval + i >= 0) yield ymd(utc(start, monday + w * 7 * interval + i))
    } else if (freq === 'MONTHLY') {
      const days = (rule.BYMONTHDAY ? rule.BYMONTHDAY.split(',').map(Number) : [start[2]]).sort((a, b) => a - b)
      for (let k = 0; ; k++) {
        const month = start[1] - 1 + k * interval
        const y = start[0] + Math.floor(month / 12)
        const m = (month % 12) + 1
        for (const d of days) if (d <= daysIn(y, m) && (k > 0 || d >= start[2])) yield [y, m, d]
      }
    } else for (let k = 0; ; k++) {
      const y = start[0] + k * interval
      if (start[2] <= daysIn(y, start[1])) yield [y, start[1], start[2]]
    }
  })()
}

/** Events on or after `from` (YYYY-MM-DD), soonest first. Throws if the text is not a calendar. */
export function parseIcs(text: string, from: string): IcsResult {
  if (text.length > MAX_ICS_BYTES) throw new Error('That calendar file is too large (max 2 MB).')
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That is not a calendar (.ics) file.')
  const until = toISO(new Date(new Date(from + 'T00:00:00').getTime() + ICS_HORIZON_DAYS * 86_400_000))
  const events: CalendarEvent[] = []
  const notes: string[] = []
  let repeating = 0
  let unsupported = 0
  let cancelled = 0
  let cur: Record<string, Prop> | null = null
  let skipped: Set<string> = new Set()

  for (const line of unfold(text)) {
    const p = parseLine(line)
    if (!p) continue
    if (p.name === 'BEGIN' && p.value.toUpperCase() === 'VEVENT') {
      cur = {}
      skipped = new Set()
    } else if (p.name === 'END' && p.value.toUpperCase() === 'VEVENT' && cur) {
      const ev = cur
      cur = null
      if (ev.STATUS?.value.toUpperCase() === 'CANCELLED') {
        cancelled++
        continue
      }
      const start = ev.DTSTART && parseMoment(ev.DTSTART)
      const title = unescape(ev.SUMMARY?.value ?? '').trim().slice(0, 200)
      if (!start || !title) continue
      const end = ev.DTEND && parseMoment(ev.DTEND)
      let durationMin = start.ms !== undefined && end?.ms !== undefined ? Math.round((end.ms - start.ms) / 60000) : ev.DURATION ? parseDuration(ev.DURATION.value) : undefined
      if (!durationMin || durationMin < 1 || durationMin > MAX_DURATION) durationMin = undefined
      const where = unescape(ev.LOCATION?.value ?? '').trim()
      const description = [unescape(ev.DESCRIPTION?.value ?? '').trim(), where && `Where: ${where}`].filter(Boolean).join('\n').slice(0, 1000)
      const url = cleanUrl(ev.URL?.value)
      const base = { title, description, ...(durationMin && { durationMin }), ...(url && { url }) }

      const add = (date: string, time?: string) => events.push({ ...base, date, ...(time && { time }) })
      const rule = ev.RRULE ? readRule(ev.RRULE.value) : null
      const gen = rule ? repeatDates([start.raw.y, start.raw.mo, start.raw.d], rule) : null
      if (rule && !gen) {
        // A pattern we cannot expand: keep the first date and say so.
        unsupported++
      }
      if (!gen) {
        if (start.date >= from && start.date <= until) add(start.date, start.time)
        continue
      }
      repeating++
      const count = rule!.COUNT ? Number(rule!.COUNT) : Infinity
      const last = rule!.UNTIL ? parseMoment({ name: 'UNTIL', params: {}, value: rule!.UNTIL })?.raw : undefined
      const lastDate = last ? iso([last.y, last.mo, last.d]) : undefined
      let n = 0
      for (const d of gen) {
        const key = iso(d)
        if (++n > count || n > MAX_STEPS || (lastDate && key > lastDate)) break
        // The repeat steps through the dates as written in the file; the local date and time of each one follow from that.
        const r = start.raw
        const at = r.hh === undefined ? undefined : r.z ? new Date(Date.UTC(d[0], d[1] - 1, d[2], r.hh, r.mm ?? 0)) : new Date(d[0], d[1] - 1, d[2], r.hh, r.mm ?? 0)
        const date = at ? toISO(at) : key
        if (date > until) break
        if (date < from || skipped.has(key)) continue
        add(date, at && `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`)
      }
    } else if (cur && p.name === 'EXDATE') {
      for (const v of p.value.split(',')) {
        const m = parseMoment({ ...p, value: v })
        if (m) skipped.add(iso([m.raw.y, m.raw.mo, m.raw.d]))
      }
    } else if (cur && !(p.name in cur)) cur[p.name] = p
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
  if (repeating) notes.push(`${repeating} repeating ${repeating === 1 ? 'event is' : 'events are'} expanded for the next ${ICS_HORIZON_DAYS} days.`)
  if (unsupported) notes.push(`${unsupported} repeating ${unsupported === 1 ? 'event uses a pattern' : 'events use patterns'} that cannot be expanded here, so only the first date ${unsupported === 1 ? 'is' : 'of each is'} imported.`)
  if (cancelled) notes.push(`${cancelled} cancelled ${cancelled === 1 ? 'event was' : 'events were'} skipped.`)
  if (events.length > MAX_ICS_EVENTS) notes.push(`Only the first ${MAX_ICS_EVENTS} events are imported.`)
  return { events: events.slice(0, MAX_ICS_EVENTS), notes }
}
