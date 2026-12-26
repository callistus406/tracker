'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { today } from '@/lib/dates'
import { insights, monthName, yearReview } from '@/lib/insights'
import { DEFAULT_SPEND, loadSpend, money, type SpendSettings } from '@/lib/spend'
import { useSnapshot } from '@/lib/useSnapshot'
import { useToast } from './Toast'

const hm = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-semibold wrap-anywhere">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  )
}

/** A summary of one year that can be shared as text. */
export default function YearView() {
  const pathname = usePathname()
  const asked = Number(useSearchParams().get('year'))
  const thisYear = Number(today().slice(0, 4))
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear ? asked : thisYear
  const snap = useSnapshot()
  const toast = useToast()
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  useEffect(() => setCfg(loadSpend()), [])
  if (!snap) return <div className="h-40 animate-pulse rounded-2xl bg-line/60" />

  const go = (y: number) => window.history.pushState(null, '', y === thisYear ? pathname : `${pathname}?year=${y}`)
  const r = yearReview(snap, year, today())
  const fmt = (n: number) => money(n, cfg.currency)
  const rate = r.totalTargets ? Math.round((r.doneTargets / r.totalTargets) * 100) : 0
  const empty = r.totalTargets === 0 && r.spent === 0

  const lines = [
    `My ${year} in Target Tracker`,
    `✅ ${r.doneTargets} of ${r.totalTargets} daily targets done (${rate}%), ${r.doneWeekly} weekly`,
    `🔥 Best streak: ${r.bestStreak} days`,
    r.busiestWeekday && `📅 Busiest day: ${r.busiestWeekday}`,
    r.bestMonth && `🏆 Best month: ${monthName(r.bestMonth.month)} (${r.bestMonth.done} done)`,
    r.focusMin > 0 && `🎯 Focused for ${hm(r.focusMin)}`,
    r.spent > 0 && `💰 Spent ${fmt(r.spent)}${r.topCategory ? `, mostly on ${r.topCategory.label}` : ''}`,
  ].filter(Boolean) as string[]

  const share = async () => {
    const text = lines.join('\n')
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast('Summary copied')
      }
    } catch {
      // Closing the share sheet counts as an error; nothing to do.
    }
  }

  return (
    <div data-wide className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Year in review</p>
          <h1 className="text-2xl font-semibold">{year}</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => go(year - 1)} aria-label="Previous year" className="min-h-11 rounded-xl border border-line bg-surface px-3.5 text-sm hover:bg-line/50">←</button>
          <button onClick={() => go(year + 1)} disabled={year >= thisYear} aria-label="Next year" className="min-h-11 rounded-xl border border-line bg-surface px-3.5 text-sm hover:bg-line/50 disabled:opacity-40">→</button>
        </div>
      </div>

      {empty ? (
        <p className="rounded-2xl border border-dashed border-line py-10 text-center text-muted">Nothing recorded in {year}.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Daily targets done" value={String(r.doneTargets)} sub={`of ${r.totalTargets} · ${rate}%`} />
            <Stat label="Weekly targets done" value={String(r.doneWeekly)} />
            <Stat label="Best streak" value={`${r.bestStreak} days`} />
            <Stat label="Days with targets" value={String(r.daysTracked)} />
            {r.busiestWeekday && <Stat label="Busiest weekday" value={r.busiestWeekday} />}
            {r.bestMonth && <Stat label="Best month" value={monthName(r.bestMonth.month)} sub={`${r.bestMonth.done} done`} />}
            {r.topTag && <Stat label="Top tag" value={`#${r.topTag.tag}`} sub={`${r.topTag.done} done`} />}
            {r.focusMin > 0 && <Stat label="Focus time" value={hm(r.focusMin)} />}
            {r.moodAverage !== null && <Stat label="Average mood" value={`${r.moodAverage} / 5`} />}
            {r.spent > 0 && <Stat label="Spent" value={fmt(r.spent)} sub={r.topCategory ? `Most on ${r.topCategory.label} (${fmt(r.topCategory.amount)})` : undefined} />}
          </div>
          {year === thisYear && insights(snap, today(), fmt).length > 0 && (
            <ul className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
              {insights(snap, today(), fmt).map((t) => (
                <li key={t} className="flex gap-2"><span aria-hidden>💡</span><span>{t}</span></li>
              ))}
            </ul>
          )}
          <button onClick={share} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg hover:opacity-90">
            Share summary
          </button>
        </>
      )}
    </div>
  )
}
