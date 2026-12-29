'use client'

import { useEffect, useState } from 'react'
import { loadAutoPlace, saveAutoPlace } from '@/lib/autoPlace'

const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'

export function PlanningCard() {
  const [auto, setAuto] = useState(true)
  useEffect(() => setAuto(loadAutoPlace()), [])
  return (
    <section id="planning" className={card} aria-labelledby="plan-h">
      <h2 id="plan-h" className="font-semibold">Planning</h2>
      <label className="mt-3 flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked)
            saveAutoPlace(e.target.checked)
          }}
          className="mt-0.5 size-5 accent-[var(--accent)]"
        />
        <span>
          Move planned items onto their days automatically
          <span className="block text-xs text-muted">
            A weekly target titled like “Monday, Dec 28, 2026 — Read the paper” moves to that day, so it shows on the Daily page. You can undo each move.
          </span>
        </span>
      </label>
    </section>
  )
}
