'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { formatRange, formatShort, weekEndOf } from '@/lib/dates'
import { parsePlan, planTargetCount, plannedDayCount } from '@/lib/planImport'
import { useFocusTrap } from '@/lib/useFocusTrap'
import { useToast } from './Toast'

const EXAMPLE = `{
  "week": "2026-12-28",
  "targets": [
    {
      "title": "Read three papers on retrieval",
      "description": "Focus on evaluation methods",
      "tags": ["research"],
      "durationMin": 180,
      "subtasks": ["Paper A", "Paper B", { "title": "Paper C", "done": true }],
      "links": ["https://arxiv.org/abs/1706.03762", { "url": "https://example.com/survey", "title": "Survey" }]
    },
    "Write up the literature notes"
  ]
}`

/** Fills a week with targets from a JSON plan, typed in or loaded from a file. */
export function ImportPlanDialog({ week, date, onClose, onImported }: { week: string; /** Set on the Daily page: a plain list goes on this day. */ date?: string; onClose: () => void; onImported: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // null = follow the default (on when the plan names days).
  const [asDailyChoice, setAsDailyChoice] = useState<boolean | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Re-checked on every change, so the preview always matches what Import will do.
  const plan = useMemo(() => {
    if (!text.trim()) return null
    try {
      return { ok: parsePlan(text, week, date) }
    } catch (e) {
      return { err: (e as Error).message }
    }
  }, [text, week, date])

  const load = async (f: File | undefined) => {
    if (!f) return
    setError(null)
    setText(await f.text())
    if (file.current) file.current.value = ''
  }

  const run = async () => {
    if (!plan?.ok) return
    setBusy(true)
    setError(null)
    try {
      let added = 0
      let skipped = 0
      for (const w of plan.ok.weeks) {
        const r = await api.importPlan(w.week, w.targets, { asDaily })
        added += r.added
        skipped += r.skipped
      }
      toast(
        added
          ? `Added ${added} ${added === 1 ? 'target' : 'targets'}${skipped ? `, skipped ${skipped} already there` : ''}`
          : 'Everything in the plan is already there',
      )
      if (added) onImported()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const ok = plan?.ok
  const count = ok ? planTargetCount(ok) : 0
  const named = ok ? plannedDayCount(ok) : 0
  // On the Daily page every target lands on a day, so say which days rather than which weeks.
  const days = new Set(ok?.weeks.flatMap((w) => w.targets.map((t) => t.date)).filter((d): d is string => !!d))
  const dayCount = date && ok ? days.size : null
  const asDaily = !!date || (named > 0 && (asDailyChoice ?? true))
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={date ? 'Import targets' : 'Import a weekly plan'} className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl">
        <h2 className="mb-1 text-lg font-semibold">{date ? 'Import targets' : 'Import a weekly plan'}</h2>
        <p className="mb-3 text-sm text-muted">
          Paste JSON or load a file. Targets already in that week (same title) are skipped, so importing twice is safe.
        </p>

        <details className="mb-3 rounded-xl border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer py-1 font-medium">Format</summary>
          <p className="mt-2 text-muted">
            {date && (
              <>
                A plain list goes on the day you are viewing. Or name days: <code>{'{ "date": "2026-12-28", "targets": [...] }'}</code>, or{' '}
                <code>{'{ "days": [{ "date", "targets" }] }'}</code> for several. Everything lands on the Daily page.{' '}
              </>
            )}
            <code>week</code> is optional (any date in the week; default: the week you are viewing). For several weeks, use{' '}
            <code>{'{ "weeks": [{ "week", "targets" }] }'}</code>. Each target needs a{' '}
            <code>title</code>. Optional: <code>description</code>, <code>tags</code>, <code>durationMin</code> (1–1440),{' '}
            <code>status</code> (not_started, in_progress, completed), <code>subtasks</code> and <code>links</code> (addresses, or <code>{'{ url, title }'}</code>). A target can be just a title.
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-line/40 p-3 text-xs">{EXAMPLE}</pre>
          <button type="button" onClick={() => setText(EXAMPLE)} className="mt-2 py-1 text-sm font-medium text-accent hover:underline">
            Use this example
          </button>
        </details>

        <label className="block text-sm">
          <span className="mb-1 block font-medium">Plan (JSON)</span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setError(null)
            }}
            rows={8}
            spellCheck={false}
            placeholder='{ "targets": [ { "title": "…" } ] }'
            className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-xs"
          />
        </label>
        <button type="button" onClick={() => file.current?.click()} className="mt-1 py-2 text-sm text-accent hover:underline">
          Load from a file
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => load(e.target.files?.[0])} />

        <div aria-live="polite" className="mt-2 text-sm">
          {plan && 'err' in plan && <p className="text-danger" role="alert">{plan.err}</p>}
          {ok && (
            <div className="rounded-xl bg-accent-soft p-3">
              <p className="font-medium">
                {count} {count === 1 ? 'target' : 'targets'}
                {dayCount !== null
                  ? dayCount === 1 ? ` on ${formatShort([...days][0])}` : ` across ${dayCount} days`
                  : ok.weeks.length === 1 ? ` for ${formatRange(ok.weeks[0].week, weekEndOf(ok.weeks[0].week))}` : ` across ${ok.weeks.length} weeks`}
              </p>
              <ul className="mt-1 list-inside list-disc text-muted">
                {ok.weeks.length === 1
                  ? ok.weeks[0].targets.slice(0, 5).map((t, i) => <li key={i}>{t.title}</li>)
                  : ok.weeks.slice(0, 6).map((w) => (
                      <li key={w.week}>
                        {formatRange(w.week, weekEndOf(w.week))}: {w.targets.length}
                      </li>
                    ))}
                {ok.weeks.length === 1 && ok.weeks[0].targets.length > 5 && <li>and {ok.weeks[0].targets.length - 5} more</li>}
                {ok.weeks.length > 6 && <li>and {ok.weeks.length - 6} more weeks</li>}
              </ul>
              {ok.problems.length > 0 && (
                <ul className="mt-2 list-inside list-disc text-danger">
                  {ok.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {named > 0 && !date && (
            <label className="mt-2 flex min-h-11 items-start gap-3 rounded-xl border border-line p-3">
              <input type="checkbox" checked={asDaily} onChange={(e) => setAsDailyChoice(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
              <span>
                <span className="block font-medium">Put {named} on their own days</span>
                <span className="block text-muted">They go to the Daily page on the day the plan names. Without this, every target is a weekly target.</span>
              </span>
            </label>
          )}
          {error && <p className="text-danger" role="alert">{error}</p>}
        </div>

        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl border border-line py-3 text-sm hover:bg-line/50">
            Cancel
          </button>
          <button onClick={run} disabled={!ok || busy} className="flex-1 rounded-xl bg-accent py-3 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">
            {busy ? 'Importing…' : ok ? `Import ${count}` : 'Import'}
          </button>
        </div>
      </div>
    </div>
  )
}
