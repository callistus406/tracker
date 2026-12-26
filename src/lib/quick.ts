// Reads a typed line such as "call mum tomorrow at 5pm #family" into a title, day, time and tags.
import { addDays, parseISO } from './dates'

export interface Quick {
  title: string
  /** YYYY-MM-DD when the text named a day. */
  date?: string
  /** "HH:MM" when the text named a time. */
  remindAt?: string
  tags: string[]
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const day = (i: number) => new RegExp(`\\b(?:next\\s+)?(?:${DAYS[i]}|${DAYS[i].slice(0, 3)})\\b`, 'i')

const pad = (n: number) => String(n).padStart(2, '0')

/** Only matches times that are unmistakable: "at 5", "5pm", "5:30", "17:30". */
function readTime(text: string): { time: string; rest: string } | null {
  const patterns: [RegExp, (m: RegExpMatchArray) => [number, number] | null][] = [
    [/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i, (m) => {
      let h = Number(m[1])
      if (h < 1 || h > 12) return null
      if (m[3].toLowerCase() === 'pm' && h < 12) h += 12
      if (m[3].toLowerCase() === 'am' && h === 12) h = 0
      return [h, Number(m[2] ?? 0)]
    }],
    [/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/, (m) => [Number(m[1]), Number(m[2])]],
    [/\bat\s+(\d{1,2})\b/i, (m) => (Number(m[1]) >= 1 && Number(m[1]) <= 23 ? [Number(m[1]), 0] : null)],
  ]
  for (const [re, read] of patterns) {
    const m = text.match(re)
    const hm = m && read(m)
    if (m && hm && hm[1] <= 59) return { time: `${pad(hm[0])}:${pad(hm[1])}`, rest: text.replace(m[0], ' ') }
  }
  return null
}

function readDay(text: string, today: string): { date: string; rest: string } | null {
  const rules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/\b(today|tonight)\b/i, () => today],
    [/\b(tomorrow|tmrw|tmr)\b/i, () => addDays(today, 1)],
    [/\bnext\s+week\b/i, () => addDays(today, 7)],
    [/\bin\s+(\d{1,3})\s+days?\b/i, (m) => addDays(today, Number(m[1]))],
  ]
  for (const [re, at] of rules) {
    const m = text.match(re)
    if (m) return { date: at(m), rest: text.replace(m[0], ' ') }
  }
  const dow = parseISO(today).getDay()
  for (let i = 0; i < 7; i++) {
    const m = text.match(day(i))
    if (!m) continue
    // The next such day after today (a week ahead if it is that day today).
    return { date: addDays(today, (i - dow + 7) % 7 || 7), rest: text.replace(m[0], ' ') }
  }
  return null
}

export function parseQuick(input: string, today: string): Quick {
  let rest = input
  const tags: string[] = []
  rest = rest.replace(/(^|\s)#([\p{L}\p{N}_-]{1,24})/gu, (_, sp: string, tag: string) => {
    if (!tags.includes(tag.toLowerCase())) tags.push(tag.toLowerCase())
    return sp
  })
  const time = readTime(rest)
  if (time) rest = time.rest
  const when = readDay(rest, today)
  if (when) rest = when.rest
  const title = rest.replace(/\s+/g, ' ').replace(/\b(on|at|by|for)\s*$/i, '').trim()
  // Never turn the whole text into a date or time: keep it as the title instead.
  if (!title) return { title: input.trim(), tags: [] }
  return { title, ...(when && { date: when.date }), ...(time && { remindAt: time.time }), tags }
}
