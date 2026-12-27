// A list shared with other people by link: anyone holding the link can tick items off, add and remove them.
// Shared by the pages and the server, which re-checks everything it is sent since a request can say anything.
import { TOKEN_RE } from './share'

export { TOKEN_RE }
export const MAX_LIST_ITEMS = 200
export const MAX_LIST_TITLE = 100
export const MAX_ITEM_TITLE = 200
export const MAX_NAME = 40
export const MAX_LISTS = 50

export interface ListItem {
  id: string
  title: string
  done: boolean
  /** Who last changed it, as typed by whoever did. Not verified: the link is the only credential. */
  by?: string
  /** ISO time of the last change. */
  at: string
}

const ITEM_ID_RE = /^[A-Za-z0-9_-]{4,24}$/

/** A trimmed, single-line string of 1..max characters, or null. */
export function cleanLine(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim()
  return s && s.length <= max ? s : null
}

/** An optional name; an invalid one is dropped rather than failing the whole change. */
export const cleanName = (v: unknown): string | undefined => cleanLine(v, MAX_NAME) ?? undefined

/** `{title, items?}` for a new list. Items are plain titles, one per entry. */
export function cleanNewList(raw: unknown): { title: string; items: string[] } | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { title, items } = raw as { title?: unknown; items?: unknown }
  const t = cleanLine(title, MAX_LIST_TITLE)
  if (!t) return null
  if (items === undefined) return { title: t, items: [] }
  if (!Array.isArray(items) || items.length > MAX_LIST_ITEMS) return null
  const clean = items.map((i) => cleanLine(i, MAX_ITEM_TITLE))
  return clean.every((i) => i !== null) ? { title: t, items: clean as string[] } : null
}

export type ListOp =
  | { op: 'add'; title: string; name?: string }
  | { op: 'toggle'; id: string; done: boolean; name?: string }
  | { op: 'rename'; id: string; title: string; name?: string }
  | { op: 'remove'; id: string }

/** One change to a shared list, or null if the request is malformed. */
export function cleanOp(raw: unknown): ListOp | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const id = typeof r.id === 'string' && ITEM_ID_RE.test(r.id) ? r.id : null
  const title = cleanLine(r.title, MAX_ITEM_TITLE)
  const name = cleanName(r.name)
  switch (r.op) {
    case 'add':
      return title ? { op: 'add', title, name } : null
    case 'toggle':
      return id && typeof r.done === 'boolean' ? { op: 'toggle', id, done: r.done, name } : null
    case 'rename':
      return id && title ? { op: 'rename', id, title, name } : null
    case 'remove':
      return id ? { op: 'remove', id } : null
    default:
      return null
  }
}

/** Open items first, in the order they were added; finished ones after. */
export const ordered = (items: ListItem[]) => [...items.filter((i) => !i.done), ...items.filter((i) => i.done)]
