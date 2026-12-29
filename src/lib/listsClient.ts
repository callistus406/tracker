// Talks to /api/lists (the owner's side of shared lists) and remembers the links made on this device.
import { authHeaders } from './sync'

export interface ListInfo {
  id: string
  title: string
  items: number
  open: number
  createdAt: string
  updatedAt: string
  expiresAt: string | null
}

const LINKS_KEY = 'tt-list-links'

async function call<T>(body: object): Promise<T> {
  const headers = authHeaders()
  if (!headers) throw new Error('Connect sync first in Settings: the passcode keeps other people from creating lists.')
  const res = await fetch('/api/lists/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('Can’t reach the server.')
  })
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? 'Something went wrong. Try again.')
  return data as T
}

/** Links made on this device, by list id, so they can be copied again. The server keeps only a hash of each. */
export function savedListLinks(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LINKS_KEY) ?? '{}')
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
const write = (all: Record<string, string>) => {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(all))
  } catch {}
}

export async function createList(title: string, items: string[], expiryDays: number | null): Promise<{ id: string; url: string }> {
  const r = await call<{ id: string; token: string }>({ action: 'create', title, items, expiryDays })
  const url = `${location.origin}/l/${r.token}/`
  write({ ...savedListLinks(), [r.id]: url })
  return { id: r.id, url }
}

export const listLists = async (): Promise<ListInfo[]> => (await call<{ lists: ListInfo[] }>({ action: 'list' })).lists

export async function stopList(id: string): Promise<void> {
  await call({ action: 'revoke', id })
  const all = savedListLinks()
  delete all[id]
  write(all)
}
