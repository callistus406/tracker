'use client'

import { useState, type ReactNode } from 'react'
import { parseISO } from '@/lib/dates'

export interface Bar {
  label: string
  value: number
  /** Text for the tooltip, the tap readout and screen readers. */
  title: string
  over?: boolean
}

/** Plain CSS bars (no chart library). `max` fixes the scale, for example 100 for percentages. */
export function BarChart({ bars, max, caption }: { bars: Bar[]; max?: number; caption: string }) {
  const top = max ?? Math.max(...bars.map((b) => b.value), 1)
  // Hover tooltips don't exist on touch, so tapping a bar prints its value underneath.
  const [picked, setPicked] = useState<number | null>(null)
  const pick = picked === null ? null : bars[picked]
  return (
    <figure className="rounded-2xl border border-line bg-surface p-4">
      <figcaption className="mb-3 text-sm font-medium text-muted">{caption}</figcaption>
      <div className="flex h-28 items-end gap-1.5" role="group" aria-label={`${caption}: ${bars.map((b) => `${b.label} ${b.title}`).join(', ')}`}>
        {bars.map((b, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={picked === i}
            aria-label={`${b.label}: ${b.title}`}
            title={`${b.label}: ${b.title}`}
            onClick={() => setPicked(picked === i ? null : i)}
            className="flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-md outline-offset-2"
          >
            <div
              className={`w-full rounded-t-md ${b.over ? 'bg-danger' : 'bg-accent'} ${b.value <= 0 ? 'opacity-25' : ''} ${picked !== null && picked !== i ? 'opacity-50' : ''}`}
              style={{ height: `${b.value > 0 ? Math.max(4, (b.value / top) * 100) : 3}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 text-[10px] text-muted" aria-hidden>
        {bars.map((b, i) => (
          <span key={i} className="min-w-0 flex-1 truncate text-center">{b.label}</span>
        ))}
      </div>
      <p className="mt-2 min-h-5 text-xs text-muted" aria-live="polite">
        {pick ? <><span className="font-medium text-fg">{pick.label}</span> · {pick.title}</> : 'Tap a bar for its value'}
      </p>
    </figure>
  )
}

export interface Cell {
  date: string
  /** 0–100, or null when nothing was planned. */
  percent: number | null
}

const WEEKDAY_ROWS: Record<number, string> = { 0: 'M', 2: 'W', 4: 'F' }

const describe = (c: Cell) =>
  `${parseISO(c.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${
    c.percent === null ? 'nothing planned' : `${Math.round(c.percent)}% done`
  }`

/** Weeks as columns, Monday at the top; darker means more of that day was finished. */
export function Heatmap({ weeks, caption, legend }: { weeks: Cell[][]; caption: string; legend?: ReactNode }) {
  const [picked, setPicked] = useState<Cell | null>(null)
  // A month name goes above the first week that starts in it.
  const monthAt = weeks.map((w, i) => {
    const m = w[0] ? parseISO(w[0].date).getMonth() : -1
    const prev = i > 0 && weeks[i - 1][0] ? parseISO(weeks[i - 1][0].date).getMonth() : -1
    return m !== prev && w[0] ? parseISO(w[0].date).toLocaleDateString(undefined, { month: 'short' }) : ''
  })
  return (
    <figure className="rounded-2xl border border-line bg-surface p-4">
      <figcaption className="mb-3 text-sm font-medium text-muted">{caption}</figcaption>
      <div className="flex gap-1">
        <div className="flex w-3 shrink-0 flex-col gap-1 pt-4 text-[9px] leading-none text-muted" aria-hidden>
          {Array.from({ length: 7 }, (_, r) => (
            <span key={r} className="flex aspect-square items-center">{WEEKDAY_ROWS[r] ?? ''}</span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 gap-1" role="group" aria-label={caption}>
          {weeks.map((w, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="h-3 overflow-visible whitespace-nowrap text-[9px] leading-3 text-muted" aria-hidden>{monthAt[i]}</span>
              {w.map((c) => (
                <button
                  key={c.date}
                  type="button"
                  aria-label={describe(c)}
                  title={describe(c)}
                  onClick={() => setPicked(picked?.date === c.date ? null : c)}
                  className={`aspect-square w-full rounded-[4px] ${picked?.date === c.date ? 'outline-2 outline-offset-1 outline-fg' : ''}`}
                  style={{ background: c.percent === null ? 'var(--line)' : `color-mix(in srgb, var(--accent) ${20 + Math.round(c.percent * 0.8)}%, var(--line))`, opacity: c.percent === null ? 0.45 : 1 }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 min-h-5 text-xs text-muted" aria-live="polite">{picked ? describe(picked) : 'Tap a square for that day'}</p>
      {legend && <div className="mt-1 text-xs text-muted">{legend}</div>}
    </figure>
  )
}
