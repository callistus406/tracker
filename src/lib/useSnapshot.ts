'use client'

import { useEffect, useState } from 'react'
import { CHANGED_EVENT, snapshot } from './api'
import { SYNCED_EVENT } from './sync'

/** Everything on this device, refreshed whenever it changes locally or sync brings something in. */
export function useSnapshot() {
  const [data, setData] = useState<ReturnType<typeof snapshot> | null>(null)
  useEffect(() => {
    const read = () => setData(snapshot())
    read()
    window.addEventListener(CHANGED_EVENT, read)
    window.addEventListener(SYNCED_EVENT, read)
    return () => {
      window.removeEventListener(CHANGED_EVENT, read)
      window.removeEventListener(SYNCED_EVENT, read)
    }
  }, [])
  return data
}
