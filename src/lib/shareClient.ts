// Talks to /api/share (the owner's side of sharing) and remembers the links made on this device.
import type { SharePayload } from './share'
import { authHeaders } from './sync'

export interface ShareInfo {
  id: string
  title: string
  from: string
  to: string
  items: number
  createdAt: string
  expiresAt: string | null
  views: number
}

const LINKS_KEY = 'tt-share-links'

async function call<T>(body: object): Promise<T> {
  const headers = authHeaders()
  if (!headers) throw new Error('Connect sync first in Settings: the passcode keeps other people from creating links.')
  const res = await fetch('/api/share/', {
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

/** Links made on this device, by share id, so they can be copied again. The server keeps only a hash of each. */
export function savedLinks(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LINKS_KEY) ?? '{}')
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
const remember = (id: string, url: string) => {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify({ ...savedLinks(), [id]: url }))
  } catch {}
}
const forget = (id: string) => {
  try {
    const all = savedLinks()
    delete all[id]
    localStorage.setItem(LINKS_KEY, JSON.stringify(all))
  } catch {}
}

export async function createShare(payload: SharePayload, expiryDays: number | null): Promise<{ id: string; url: string; expiresAt: string | null }> {
  const r = await call<{ id: string; token: string; expiresAt: string | null }>({ action: 'create', payload, expiryDays })
  const url = `${location.origin}/share/${r.token}/`
  remember(r.id, url)
  return { id: r.id, url, expiresAt: r.expiresAt }
}

export const listShares = async (): Promise<ShareInfo[]> => (await call<{ shares: ShareInfo[] }>({ action: 'list' })).shares

export async function stopSharing(id: string): Promise<void> {
  await call({ action: 'revoke', id })
  forget(id)
}
