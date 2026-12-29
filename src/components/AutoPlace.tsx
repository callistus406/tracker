'use client'

import { useEffect } from 'react'
import { api, CHANGED_EVENT, plannedOnDays, snapshot } from '@/lib/api'
import { addDeclined, loadAutoPlace, loadDeclined } from '@/lib/autoPlace'
import { SYNCED_EVENT } from '@/lib/sync'
import { useToast } from './Toast'

const WAIT_MS = 400

/**
 * Keeps planned weekly targets ("Monday, Dec 28, 2026 — …") on the days they name: when one appears
 * (typed, imported, or synced from another device) it is moved to that day, and a toast offers Undo.
 * Renders nothing. Off in Settings → Planning.
 */
export function AutoPlace() {
  const toast = useToast()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy = false
    const run = async () => {
      if (busy || !loadAutoPlace()) return
      const declined = loadDeclined()
      if (!plannedOnDays(snapshot().weekly).some((p) => !declined.has(p.target._id))) return
      busy = true
      try {
        const r = await api.placeOnDays(declined)
        if (!r.moved) return
        window.dispatchEvent(new Event(SYNCED_EVENT)) // the open list reloads
        toast(`Moved ${r.moved} planned ${r.moved === 1 ? 'item' : 'items'} to ${r.moved === 1 ? 'its day' : 'their days'}`, {
          action: {
            label: 'Undo',
            onClick: () => {
              addDeclined(r.ids)
              void r.undo().then(() => {
                window.dispatchEvent(new Event(SYNCED_EVENT))
                toast('Put back in the week')
              })
            },
          },
          ms: 10000,
        })
      } catch {
        // Not worth interrupting the user; the Weekly page button still works and shows the error.
      } finally {
        busy = false
      }
    }
    // Wait a moment so the screen that just saved the target finishes updating first.
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void run(), WAIT_MS)
    }
    soon()
    window.addEventListener(CHANGED_EVENT, soon)
    window.addEventListener(SYNCED_EVENT, soon)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(CHANGED_EVENT, soon)
      window.removeEventListener(SYNCED_EVENT, soon)
    }
  }, [toast])
  return null
}
