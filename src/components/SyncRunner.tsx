'use client'

import { useEffect } from 'react'
import { CHANGED_EVENT } from '@/lib/api'
import { syncNow } from '@/lib/sync'

const EVERY_MS = 60_000
const AFTER_EDIT_MS = 1000

/** Syncs on open, after edits, when the connection or app comes back, and periodically while visible. */
export function SyncRunner() {
  useEffect(() => {
    let soon: ReturnType<typeof setTimeout>
    const now = () => void syncNow()
    const ifVisible = () => document.visibilityState === 'visible' && now()
    const afterEdit = () => {
      clearTimeout(soon)
      soon = setTimeout(now, AFTER_EDIT_MS)
    }
    now()
    const timer = setInterval(ifVisible, EVERY_MS)
    window.addEventListener(CHANGED_EVENT, afterEdit)
    window.addEventListener('online', now)
    document.addEventListener('visibilitychange', ifVisible)
    return () => {
      clearTimeout(soon)
      clearInterval(timer)
      window.removeEventListener(CHANGED_EVENT, afterEdit)
      window.removeEventListener('online', now)
      document.removeEventListener('visibilitychange', ifVisible)
    }
  }, [])
  return null
}
