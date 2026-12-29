'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { CONFLICT_EVENT, loadConflicts } from '@/lib/conflicts'
import { useToast } from './Toast'

/** Says so when sync replaced an edit made on this device. Renders nothing. */
export function ConflictNotice() {
  const toast = useToast()
  const router = useRouter()
  const seen = useRef<Set<string> | null>(null)

  useEffect(() => {
    const key = (c: { key: string; at: number }) => `${c.key}@${c.at}`
    const check = () => {
      const list = loadConflicts()
      if (seen.current === null) {
        seen.current = new Set(list.map(key)) // what was already there before this page opened is not news
        return
      }
      const fresh = list.filter((c) => !seen.current!.has(key(c)))
      for (const c of list) seen.current.add(key(c))
      if (!fresh.length) return
      const what = fresh.length === 1 ? `“${fresh[0].title}”` : `${fresh.length} items`
      toast(`Another device changed ${what}, so your edit was replaced.`, { ms: 12000, action: { label: 'Review', onClick: () => router.push('/settings/#sync') } })
    }
    check()
    window.addEventListener(CONFLICT_EVENT, check)
    return () => window.removeEventListener(CONFLICT_EVENT, check)
  }, [toast, router])

  return null
}
