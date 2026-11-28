'use client'

import { useEffect, useState } from 'react'
import { SYNCED_EVENT } from './sync'

/** Changes whenever sync brings in new data; use it as an effect dependency to reload. */
export function useSyncVersion() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    window.addEventListener(SYNCED_EVENT, bump)
    return () => window.removeEventListener(SYNCED_EVENT, bump)
  }, [])
  return version
}
