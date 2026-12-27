'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { api, type RuleInput } from '@/lib/api'
import { formatShort, parseISO, today } from '@/lib/dates'
import { linesToLinks, linksToLines } from '@/lib/links'
import { MAX_DURATION, cleanDuration, cleanTags } from '@/lib/records'
import { describeRepeat, weekdayName } from '@/lib/recurrence'
import { DEFAULT_SPEND, loadSpend, money, type SpendSettings } from '@/lib/spend'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { CATEGORY_LABEL, type Category, type RepeatFreq, type Rule } from '@/types'
import { CategoryChips, parseAmount } from './ExpenseForm'
import { useToast } from './Toast'

const field =
  'mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'

interface Draft {
  id?: string
  what: Rule['what']
  title: string
  description: string
  tags: string
  remindAt: string
  duration: string
  links: string
  amount: string
  category: Category
  freq: RepeatFreq
  weekday: number
  monthDay: number
  yearMonth: number
  start: string
  end: string
}

const blank = (): Draft => ({
  what: 'target',
  title: '',
  description: '',
  tags: '',
  remindAt: '',
  duration: '',
  links: '',
  amount: '',
  category: 'bills',
  freq: 'daily',
  weekday: parseISO(today()).getDay(),
  monthDay: parseISO(today()).getDate(),
  yearMonth: parseISO(today()).getMonth() + 1,
  start: today(),
  end: '',
})

const draftOf = (r: Rule): Draft => ({
  id: r._id,
  what: r.what,
  title: r.title,
  description: r.description,
  tags: (r.tags ?? []).join(', '),
  remindAt: r.remindAt ?? '',
  duration: r.durationMin ? String(r.durationMin) : '',
  links: linksToLines(r.links),
  amount: r.amount ? String(r.amount) : '',
  category: r.category ?? 'other',
  freq: r.repeat.freq,
  weekday: r.repeat.freq === 'weekly' ? (r.repeat.day ?? 0) : parseISO(r.startDate).getDay(),
  monthDay: r.repeat.freq === 'monthly' || r.repeat.freq === 'yearly' ? (r.repeat.day ?? 1) : parseISO(r.startDate).getDate(),
  yearMonth: r.repeat.freq === 'yearly' ? (r.repeat.month ?? 1) : parseISO(r.startDate).getMonth() + 1,
  start: r.startDate,
  end: r.endDate ?? '',
})

/** Manage recurring targets and expenses. New items appear on their day; existing ones are never changed. */
export default function RecurringView() {
  const toast = useToast()
  const version = useSyncVersion()
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = () => api.rules.list().then(setRules).catch((e: Error) => setError(e.message))
  useEffect(() => {
    setCfg(loadSpend())
    load()
  }, [version])

  const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch })

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft) return
    setError(null)
    const amount = draft.what === 'expense' ? parseAmount(draft.amount) : undefined
    const duration = draft.what === 'target' && draft.duration.trim() ? Number(draft.duration) : null
    if (duration !== null && !cleanDuration(duration)) return setError(`Duration must be a whole number of minutes, 1–${MAX_DURATION}`)
    const parsed = draft.what === 'target' ? linesToLinks(draft.links) : { links: [] }
    if (parsed.bad) return setError(`“${parsed.bad}” is not a web address. Use https://… on each line.`)
    const input: RuleInput = {
      what: draft.what,
      title: draft.title,
      description: draft.description,
      tags: cleanTags(draft.tags.split(/[\s,]+/)),
      repeat: { freq: draft.freq, ...(draft.freq === 'weekly' && { day: draft.weekday }), ...((draft.freq === 'monthly' || draft.freq === 'yearly') && { day: draft.monthDay }), ...(draft.freq === 'yearly' && { month: draft.yearMonth }) },
      startDate: draft.start,
      ...(draft.end && { endDate: draft.end }),
      ...(draft.what === 'target' ? { remindAt: draft.remindAt || undefined, durationMin: duration ?? undefined, links: parsed.links } : { amount, category: draft.category }),
    }
    try {
      if (draft.id) await api.rules.update(draft.id, input)
      else await api.rules.create(input)
      setDraft(null)
      toast('Saved')
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const remove = async (r: Rule) => {
    await api.rules.remove(r._id)
    toast('Stopped. Items already created stay.', {
      ms: 8000,
      action: {
        label: 'Undo',
        onClick: () =>
          api.rules
            .restore(r)
            .then(load)
            .catch((e: Error) => setError(e.message)),
      },
    })
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Recurring</h1>
          <p className="mt-1 text-sm text-muted">Targets and expenses that appear on their own, like a daily habit or monthly rent.</p>
        </div>
        {!draft && (
          <button onClick={() => setDraft(blank())} className="shrink-0 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90">
            New
          </button>
        )}
      </div>

      {error && !draft && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>}

      {draft && (
        <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={draft.id ? 'Edit recurring item' : 'New recurring item'}>
          {!draft.id && (
            <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1 text-sm">
              {(['target', 'expense'] as const).map((w) => (
                <button key={w} type="button" role="radio" aria-checked={draft.what === w} onClick={() => set({ what: w })} className={`rounded-lg px-2 py-2 ${draft.what === w ? 'bg-accent font-medium text-accent-fg' : 'text-muted hover:bg-line/50'}`}>
                  {w === 'target' ? 'Daily target' : 'Expense'}
                </button>
              ))}
            </div>
          )}

          <label className="block text-sm font-medium">
            {draft.what === 'target' ? 'Title' : 'Note'}
            <input value={draft.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder={draft.what === 'target' ? 'Read 20 pages' : 'Rent'} className={field} autoFocus />
          </label>

          {draft.what === 'target' ? (
            <>
              <label className="block text-sm font-medium">
                Note <span className="font-normal text-muted">(optional)</span>
                <textarea value={draft.description} maxLength={1000} rows={2} onChange={(e) => set({ description: e.target.value })} className={field} />
              </label>
              <label className="block text-sm font-medium">
                Tags <span className="font-normal text-muted">(optional)</span>
                <input value={draft.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="health, home" className={field} />
              </label>
              <label className="block text-sm font-medium">
                Remind me at <span className="font-normal text-muted">(optional)</span>
                <input type="time" value={draft.remindAt} onChange={(e) => set({ remindAt: e.target.value })} className={field} />
              </label>
              <label className="block text-sm font-medium">
                Duration in minutes <span className="font-normal text-muted">(optional; each target gets a timer)</span>
                <input type="number" inputMode="numeric" min={1} max={MAX_DURATION} value={draft.duration} onChange={(e) => set({ duration: e.target.value })} placeholder="e.g. 30" className={field} />
              </label>
              <label className="block text-sm font-medium sm:col-span-2">
                Links <span className="font-normal text-muted">(optional; one per line, add a label after a |)</span>
                <textarea value={draft.links} rows={3} onChange={(e) => set({ links: e.target.value })} placeholder={'https://example.com/paper | Paper title'} spellCheck={false} className={`${field} font-mono text-sm`} />
              </label>
            </>
          ) : (
            <>
              <label className="block text-sm font-medium">
                Amount
                <input inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} className={field} />
              </label>
              <div className="text-sm font-medium">
                Category
                <div className="mt-1.5"><CategoryChips value={draft.category} onChange={(category) => set({ category })} /></div>
              </div>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Repeats
              <select value={draft.freq} onChange={(e) => set({ freq: e.target.value as RepeatFreq })} className={field}>
                <option value="daily">Every day</option>
                <option value="weekdays">Every weekday (Mon–Fri)</option>
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
                <option value="yearly">Every year (birthdays, renewals)</option>
              </select>
            </label>
            {draft.freq === 'weekly' && (
              <label className="block text-sm font-medium">
                On
                <select value={draft.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })} className={field}>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <option key={d} value={d}>{weekdayName(d)}</option>
                  ))}
                </select>
              </label>
            )}
            {draft.freq === 'yearly' && (
              <label className="block text-sm font-medium">
                Month
                <select value={draft.yearMonth} onChange={(e) => set({ yearMonth: Number(e.target.value) })} className={field}>
                  {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => (
                    <option key={m} value={i + 1}>{m}</option>
                  ))}
                </select>
              </label>
            )}
            {(draft.freq === 'monthly' || draft.freq === 'yearly') && (
              <label className="block text-sm font-medium">
                On day
                <input type="number" min={1} max={31} value={draft.monthDay} onChange={(e) => set({ monthDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} className={field} />
                <span className="mt-1 block text-xs font-normal text-muted">Short months use their last day.</span>
              </label>
            )}
            <label className="block text-sm font-medium">
              Starts
              <input type="date" value={draft.start} onChange={(e) => e.target.value && set({ start: e.target.value })} className={field} />
            </label>
            <label className="block text-sm font-medium">
              Ends <span className="font-normal text-muted">(optional)</span>
              <input type="date" value={draft.end} onChange={(e) => set({ end: e.target.value })} className={field} />
            </label>
          </div>

          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setDraft(null); setError(null) }} className="rounded-xl px-4 py-3 text-sm text-muted hover:bg-line/50">Cancel</button>
            <button className="rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-fg hover:opacity-90">Save</button>
          </div>
        </form>
      )}

      {rules === null ? (
        <div className="h-16 animate-pulse rounded-2xl bg-line/60" />
      ) : rules.length === 0 && !draft ? (
        <div className="rounded-2xl border border-dashed border-line py-10 text-center">
          <p className="font-medium">Nothing repeats yet</p>
          <p className="mt-1 text-sm text-muted">Tap New, or choose “Repeat” when adding a target or expense.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rules.map((r) => (
            <li key={r._id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {r.what === 'expense' && `${money(r.amount ?? 0, cfg.currency)} · `}
                  {r.title}
                </p>
                <p className="text-xs text-muted">
                  {r.what === 'expense' ? `${CATEGORY_LABEL[r.category ?? 'other']} · ` : 'Target · '}
                  {describeRepeat(r.repeat)} · from {formatShort(r.startDate)}
                  {r.endDate && ` to ${formatShort(r.endDate)}`}
                </p>
              </div>
              <button onClick={() => { setDraft(draftOf(r)); setError(null) }} className="rounded-xl px-3 py-2 text-sm text-accent hover:bg-accent-soft">Edit</button>
              <button onClick={() => remove(r)} aria-label={`Stop ${r.title}`} className="rounded-xl px-3 py-2 text-sm text-danger hover:bg-danger/10">Stop</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
