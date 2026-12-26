'use client'

import { useEffect } from 'react'
import { CHANGED_EVENT, snapshot } from '@/lib/api'
import { celebrate } from '@/lib/feel'
import { computeGame } from '@/lib/game'
import { today } from '@/lib/dates'
import { loadSpend } from '@/lib/spend'
import { SYNCED_EVENT } from '@/lib/sync'
import { useToast } from './Toast'

const KEY = 'tt-game'
const DEBOUNCE_MS = 600

interface Seen {
  level: number
  badges: string[]
}

/**
 * Announces new badges and level-ups. The first run only records where you are, so an existing
 * history does not fire a pile of toasts at once.
 */
export function GameRunner() {
  const toast = useToast()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      try {
        const game = computeGame(snapshot(), today(), loadSpend().budget)
        const unlocked = game.achievements.filter((a) => a.unlocked)
        let seen: Seen | null = null
        try {
          seen = JSON.parse(localStorage.getItem(KEY) ?? 'null')
        } catch {}
        if (seen) {
          const lines: string[] = []
          const fresh = unlocked.filter((a) => !seen!.badges.includes(a.id))
          if (game.level.level > seen.level) lines.push(`⬆️ Level ${game.level.level}: ${game.level.title}`)
          for (const a of fresh) lines.push(`${a.emoji} Unlocked: ${a.name}`)
          if (lines.length) {
            toast(lines.join('\n'), { ms: 7000 })
            celebrate('unlock')
          }
        }
        // Badges and level only ever go up here, so deleting data never makes one fire a second time.
        localStorage.setItem(
          KEY,
          JSON.stringify({
            level: Math.max(seen?.level ?? 1, game.level.level),
            badges: [...new Set([...(seen?.badges ?? []), ...unlocked.map((a) => a.id)])],
          } satisfies Seen),
        )
      } catch {}
    }
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(check, DEBOUNCE_MS)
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
