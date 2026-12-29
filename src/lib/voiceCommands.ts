// Understands a spoken sentence such as "add task call mum tomorrow at 5pm" or "spent 20 on lunch".
// Pure: it only decides what was meant. voiceActions.ts does it.
import { CATEGORY_LABEL, type Category } from '@/types'
import { parseQuick, type Quick } from './quick'

export type Command =
  | { kind: 'task'; quick: Quick }
  | { kind: 'note'; text: string }
  | { kind: 'inbox'; text: string }
  | { kind: 'expense'; amount: number; note: string; category: Category }
  | { kind: 'done'; query: string }
  | { kind: 'empty' }

const FILLER = /^(?:hey|ok|okay|so|please|can you|could you|would you|i want to|i need to|i'd like to|i would like to)\s+/i
const clean = (s: string) => s.replace(/[\s.,!?;:]+$/g, '').trim()

const CATEGORY_WORDS: [Category, RegExp][] = [
  ['food', /\b(lunch|dinner|breakfast|coffee|groceries|grocery|food|snacks?|restaurant|pizza|takeaway|meal)\b/i],
  ['transport', /\b(uber|taxi|bus|fuel|petrol|gas|train|flight|ride|transport|fare|bolt)\b/i],
  ['bills', /\b(bills?|rent|electricity|water|internet|airtime|data|subscription|insurance)\b/i],
  ['health', /\b(pharmacy|doctor|medicine|medication|hospital|health|dentist|clinic)\b/i],
  ['fun', /\b(movie|movies|cinema|game|games|party|drinks|concert|fun)\b/i],
  ['shopping', /\b(shirt|shoes|clothes|shopping|amazon|bought|gift)\b/i],
]
export const guessCategory = (note: string): Category => CATEGORY_WORDS.find(([, re]) => re.test(note))?.[0] ?? 'other'

const MONEY =
  /^(?:log\s+)?(?:an?\s+)?(?:i\s+)?(?:expense|spent|spend|paid|pay)\s*(?:of\s+)?[$£€₦]?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:dollars?|bucks|naira|euros?|pounds?|usd|ngn)?\s*(?:on|for)?\s*(.*)$/i

function readAmount(raw: string): number | null {
  const n = Number(raw.replace(/,/g, ''))
  return Number.isFinite(n) && n > 0 && n <= 1e9 ? n : null
}

const task = (text: string, today: string): Command => {
  const t = clean(text)
  return t ? { kind: 'task', quick: parseQuick(t, today) } : { kind: 'empty' }
}
const words = (kind: 'note' | 'inbox', text: string): Command => (clean(text) ? { kind, text: clean(text) } : { kind: 'empty' })

export function parseCommand(spoken: string, today: string): Command {
  let s = spoken.trim()
  if (!s) return { kind: 'empty' }
  while (FILLER.test(s)) s = s.replace(FILLER, '')
  s = s.replace(/\s+please[.!]?$/i, '').trim()
  let m: RegExpMatchArray | null

  if ((m = s.match(/^(?:mark|set|tick(?: off)?|check off|complete|finish)\s+(.+?)(?:\s+(?:as\s+)?(?:done|complete|completed|finished))?[.!]?$/i)))
    return clean(m[1]) ? { kind: 'done', query: clean(m[1]) } : { kind: 'empty' }
  if ((m = s.match(/^(?:i(?:'ve| have)?\s+)?(?:done|finished|completed)\s+(?:with\s+)?(.+)$/i)))
    return { kind: 'done', query: clean(m[1]) }

  if ((m = s.match(MONEY))) {
    const amount = readAmount(m[1])
    if (amount) {
      const note = clean(m[2])
      return { kind: 'expense', amount, note, category: guessCategory(note) }
    }
  }

  if ((m = s.match(/^(?:add\s+(?:a\s+)?note|journal entry|journal|diary|dear diary|note)\b[:,]?\s*(?:that\s+|to self\s+)?(.*)$/i)))
    return words('note', m[1])

  if ((m = s.match(/^(?:remind me|remember)\s+to\s+(.+)$/i))) return task(m[1], today)
  if ((m = s.match(/^(?:add|create|new|make|put)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|target|todo|to-do|to do|reminder)\b\s*(?:to|:|called|titled|for|that says)?\s*(.*)$/i)))
    return task(m[1], today)
  if ((m = s.match(/^(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:my\s+)?(?:list|tasks|todo|to-do|targets)$/i))) return task(m[1], today)
  if ((m = s.match(/^(?:task|target|todo)\b[:,]?\s*(.*)$/i))) return task(m[1], today)

  if ((m = s.match(/^(?:add to (?:my )?inbox|save to (?:my )?inbox|inbox|save|capture|idea)\b[:,]?\s*(?:that\s+|this\s+)?(.*)$/i)))
    return words('inbox', m[1])

  return task(s, today)
}

const STOP = new Set(['the', 'my', 'a', 'an', 'task', 'target', 'todo', 'to', 'of', 'for', 'on', 'it'])
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))

/** Finds which open target "done" refers to: every spoken word must start a word of the title. */
export function matchTarget(query: string, targets: { id: string; title: string }[]): { id: string } | { ambiguous: string[] } | null {
  const q = tokens(query)
  if (!q.length) return null
  const hits = targets.filter((t) => {
    const title = tokens(t.title)
    return q.every((w) => title.some((x) => x.startsWith(w) || (w.length > 3 && w.startsWith(x))))
  })
  if (hits.length === 1) return { id: hits[0].id }
  if (hits.length > 1) {
    // An exact title wins over a longer one that merely contains the words.
    const exact = hits.filter((t) => tokens(t.title).join(' ') === q.join(' '))
    return exact.length === 1 ? { id: exact[0].id } : { ambiguous: hits.slice(0, 3).map((t) => t.title) }
  }
  return null
}

/** One line saying what a command will do, shown before it runs so a misheard word is caught first. */
export function describeCommand(cmd: Command, today: string, money: (n: number) => string = String): string {
  switch (cmd.kind) {
    case 'empty':
      return 'Nothing to do yet.'
    case 'task': {
      const q = cmd.quick
      const bits = [q.date && q.date !== today ? q.date : 'today', q.remindAt, q.durationMin && `${q.durationMin} min`, q.tags.length && q.tags.map((t) => `#${t}`).join(' ')]
      return `Add target “${q.title}” · ${bits.filter(Boolean).join(' · ')}`
    }
    case 'note':
      return `Add to today’s journal: “${cmd.text}”`
    case 'inbox':
      return `Save to your inbox: “${cmd.text}”`
    case 'expense':
      return `Log ${money(cmd.amount)}${cmd.note ? ` on ${cmd.note}` : ''} · ${CATEGORY_LABEL[cmd.category]}`
    case 'done':
      return `Mark “${cmd.query}” done`
  }
}

