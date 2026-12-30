'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode, type TouchEvent } from 'react'
import { api, plannedOnDays } from '@/lib/api'
import { celebrate } from '@/lib/feel'
import { startSession } from '@/lib/focus'
import { addDays, formatRange, formatShort, now, today, weekEndOf, weekStartOf } from '@/lib/dates'
import { parseQuick } from '@/lib/quick'
import { repeatFor } from '@/lib/recurrence'
import type { Adapter, TargetsApi } from '@/lib/useTargets'
import type { Target } from '@/types'
import { IconPlus, IconSliders } from './Icons'
import { ImportPlanDialog } from './ImportPlanDialog'
import { MicButton } from './MicButton'
import { useSnapshot } from '@/lib/useSnapshot'
import { ProgressCard } from './Progress'
import { TargetForm, type FormValues } from './TargetForm'
import { TargetItem } from './TargetItem'
import { TemplatesDialog } from './TemplatesDialog'
import { useToast } from './Toast'

type Filter = 'all' | 'todo' | 'done'

interface Props<T extends Target> {
  t: TargetsApi<T>
  adapter: Adapter<T>
  periodKey: string
  noun: 'day' | 'week'
  heading: ReactNode
  nav: ReactNode
  strip?: ReactNode
  /** Small extra labels for an item (e.g. its weekly goal). */
  meta?: (item: T) => string[]
  /** Called on a horizontal swipe: -1 = previous, 1 = next. */
  onStep: (dir: -1 | 1) => void
}

/** Shared list + progress UI. Daily and weekly pages each feed it their own data source. */
export function TargetsPage<T extends Target>({ t, adapter, periodKey, noun, heading, nav, strip, meta, onStep }: Props<T>) {
  const toast = useToast()
  const [form, setForm] = useState<{ target?: T; title?: string } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [quick, setQuick] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [templates, setTemplates] = useState(false)
  const [importing, setImporting] = useState(false)
  const snap = useSnapshot()
  const planned = noun === 'week' && snap ? plannedOnDays(snap.weekly).length : 0
  const touch = useRef<{ x: number; y: number } | null>(null)

  // Re-render each minute so "overdue" reminder chips stay accurate while the page is open.
  const [, setMinute] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setMinute((m) => m + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  const nowHM = now().toTimeString().slice(0, 5)
  const isToday = noun === 'day' && periodKey === today()

  const step = noun === 'day' ? 1 : 7
  const nextKey = addDays(periodKey, step)
  const label = (k: string) => (noun === 'day' ? formatShort(k) : formatRange(k, weekEndOf(k)))
  const moveLabel = noun === 'day' ? 'Move to tomorrow' : 'Move to next week'
  const moveBackLabel = noun === 'day' ? 'Move to yesterday' : 'Move to last week'

  // Unfinished targets from the previous day/week can be copied over on request (never automatically).
  const prevKey = addDays(periodKey, -step)
  const [prev, setPrev] = useState<T[]>([])
  useEffect(() => {
    let stale = false
    setPrev([])
    adapter.list(prevKey).then((r) => !stale && setPrev(r)).catch(() => {})
    return () => {
      stale = true
    }
  }, [adapter, prevKey])
  const have = new Set(t.items.map((i) => i.title.trim().toLowerCase()))
  const carry = prev.filter((i) => i.status !== 'completed' && !have.has(i.title.trim().toLowerCase()))
  const bringOver = async () => {
    const batch = carry
    try {
      for (const i of batch) await t.add({ title: i.title, description: i.description, tags: i.tags, durationMin: i.durationMin, links: i.links })
      toast(`Copied ${batch.length} unfinished ${batch.length === 1 ? 'target' : 'targets'}`)
    } catch (e) {
      t.setError((e as Error).message)
    }
  }

  const todo = t.items.filter((i) => i.status !== 'completed')
  const done = t.items.length - todo.length
  const allTags = [...new Set(t.items.flatMap((i) => i.tags ?? []))].sort()
  const activeTag = tag && allTags.includes(tag) ? tag : null
  const pool = (list: T[]) => (activeTag ? list.filter((i) => i.tags?.includes(activeTag)) : list)
  // Moving within a filtered list would be ambiguous, so reordering needs the full list.
  const canReorder = filter === 'all' && !activeTag
  const shown = pool(filter === 'all' ? t.items : filter === 'todo' ? todo : t.items.filter((i) => i.status === 'completed'))

  const quickAdd = async (e: FormEvent) => {
    e.preventDefault()
    const typed = quick.trim()
    if (!typed) return
    setQuick('')
    // "gym tomorrow 6pm #health" becomes a target on tomorrow with a reminder and a tag.
    // On the Weekly page a day name is part of the title ("Tuesday — read the filing"), not a date to file it under.
    const q = parseQuick(typed, today(), { days: noun === 'day' })
    const period = q.date ? (noun === 'day' ? q.date : weekStartOf(q.date)) : periodKey
    try {
      await t.add(
        { title: q.title, description: '', ...(q.tags.length && { tags: q.tags }), ...(noun === 'day' && q.remindAt && { remindAt: q.remindAt }), ...(q.durationMin && { durationMin: q.durationMin }), ...(q.links && { links: q.links }) },
        period,
      )
      if (period !== periodKey) toast(`Added to ${label(period)}`)
    } catch (err) {
      setQuick(typed)
      t.setError((err as Error).message)
    }
  }

  // Planned items name their day in the title; this puts them on those days (every week), with Undo.
  const placeOnDays = async () => {
    try {
      const r = await api.placeOnDays()
      t.reload()
      toast(`Moved ${r.moved} to their days${r.skipped ? ` (${r.skipped} already there)` : ''}`, {
        action: { label: 'Undo', onClick: () => void r.undo().then(() => { t.reload(); toast('Put back') }) },
        ms: 10000,
      })
    } catch (e) {
      t.setError((e as Error).message)
    }
  }

  const save = async (v: FormValues) => {
    const { period, repeat, ...rest } = v
    if (form?.target) {
      await t.edit(form.target._id, { ...rest, ...(period !== periodKey && { period }) })
      if (period !== periodKey) toast(`Moved to ${label(period)}`)
    } else {
      await t.add(rest, period)
      if (period !== periodKey) toast(`Added to ${label(period)}`)
      // The target above is the first one; the rule takes over from the next day.
      if (repeat) {
        await api.rules.create({
          what: 'target',
          title: rest.title,
          description: rest.description,
          tags: rest.tags,
          remindAt: rest.remindAt || undefined,
          durationMin: rest.durationMin ?? undefined,
          ...(rest.links.length && { links: rest.links }),
          repeat: repeatFor(repeat, period),
          startDate: addDays(period, 1),
        })
        toast('Repeating from the next day. Manage it under Recurring in Settings.')
      }
    }
  }

  // An open target moved into the past would be carried straight back to today, so it stops carrying over.
  const move = async (id: string, to: string, stopCarry = false) => {
    const past = to < (noun === 'day' ? today() : weekStartOf(today()))
    try {
      await t.edit(id, { period: to, ...(stopCarry && past && { carry: false }) })
      toast(stopCarry && past ? `Moved to ${label(to)}. It won’t carry over again.` : `Moved to ${label(to)}`)
    } catch (e) {
      t.setError((e as Error).message)
    }
  }

  const remove = (id: string) => {
    const undo = t.softDelete(id)
    toast('Target deleted', { action: { label: 'Undo', onClick: undo } })
  }

  // Swipe sideways to step to the previous/next day or week.
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0]
    touch.current = { x: p.clientX, y: p.clientY }
  }
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current
    touch.current = null
    if (!s || form) return
    const p = e.changedTouches[0]
    const dx = p.clientX - s.x
    if (Math.abs(dx) > 90 && Math.abs(p.clientY - s.y) < 50) onStep(dx > 0 ? -1 : 1)
  }

  const tab = (f: Filter, text: string, n: number) => (
    <button
      key={f}
      onClick={() => setFilter(f)}
      aria-pressed={filter === f}
      className={`rounded-full px-4 py-2 text-sm ${filter === f ? 'bg-fg font-medium text-page' : 'text-muted hover:bg-line/50'}`}
    >
      {text} <span className="opacity-70">{n}</span>
    </button>
  )

  return (
    <div className="space-y-4" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {heading}
      {nav}
      {strip}

      {t.error && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
          <span>{t.error}</span>
          <button onClick={t.reload} className="shrink-0 font-semibold underline">Retry</button>
        </div>
      )}

      <ProgressCard items={t.items} />

      {!t.loading && carry.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          <span>
            {carry.length} unfinished from {noun === 'day' ? 'the day before' : 'last week'}
          </span>
          <button onClick={bringOver} className="shrink-0 font-semibold text-accent hover:underline">
            Copy over
          </button>
        </div>
      )}

      <form onSubmit={quickAdd} className="flex gap-2">
        <input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          maxLength={200}
          placeholder={noun === 'day' ? 'Add a target… (try “gym tomorrow 6pm #health”)' : 'Add a target…'}
          aria-label="New target title"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-3.5 text-base outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
        <MicButton onText={(text) => setQuick((q) => (q ? `${q} ${text}` : text).slice(0, 200))} label="Speak a target" multiline={false} />
        <button
          type="button"
          onClick={() => setForm({ title: quick.trim() })}
          className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm text-muted hover:bg-line/50"
          aria-label="Add with details"
          title="Add with a note, status, reminder or different date"
        >
          <IconSliders />
          <span className="hidden sm:inline">Details</span>
        </button>
        <button
          aria-label="Add target"
          disabled={!quick.trim()}
          className="flex items-center rounded-xl bg-accent px-4 text-accent-fg hover:opacity-90 disabled:opacity-40"
        >
          <IconPlus />
        </button>
      </form>

      {(t.items.length > 0 || noun === 'day' || noun === 'week') && (
        <div className="flex flex-wrap items-center gap-1">
          {t.items.length > 0 && (
            <>
              {tab('all', 'All', t.items.length)}
              {tab('todo', 'To do', todo.length)}
              {tab('done', 'Done', done)}
            </>
          )}
          {noun === 'day' && (
            <div className="ml-auto flex flex-wrap justify-end">
              <button onClick={() => setImporting(true)} className="rounded-full px-4 py-2 text-sm text-accent hover:bg-accent-soft">
                Import JSON
              </button>
              <button onClick={() => setTemplates(true)} className="rounded-full px-4 py-2 text-sm text-accent hover:bg-accent-soft">
                Templates
              </button>
            </div>
          )}
          {noun === 'week' && (
            <div className="ml-auto flex flex-wrap justify-end">
              {planned > 0 && (
                <button onClick={placeOnDays} className="rounded-full px-4 py-2 text-sm font-medium text-accent hover:bg-accent-soft">
                  Show {planned} on their days
                </button>
              )}
              <button onClick={() => setImporting(true)} className="rounded-full px-4 py-2 text-sm text-accent hover:bg-accent-soft">
                Import JSON
              </button>
            </div>
          )}
        </div>
      )}

      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by tag">
          {allTags.map((x) => (
            <button
              key={x}
              aria-pressed={activeTag === x}
              onClick={() => setTag(activeTag === x ? null : x)}
              className={`rounded-full px-3 py-1.5 text-xs ${activeTag === x ? 'bg-accent font-medium text-accent-fg' : 'bg-accent-soft text-accent'}`}
            >
              #{x}
            </button>
          ))}
        </div>
      )}

      {t.loading ? (
        <ul className="space-y-2" aria-busy aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-16 animate-pulse rounded-2xl bg-line/60" />
          ))}
        </ul>
      ) : t.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line py-12 text-center">
          <p className="font-medium">Nothing planned for this {noun}</p>
          <p className="mt-1 text-sm text-muted">Type a target above and press Enter.</p>
          <button onClick={() => setForm({})} className="mt-1 inline-block py-2 text-sm font-medium text-accent hover:underline">
            Or add one with details
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          {filter === 'todo' ? 'Everything is done.' : 'Nothing completed yet.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {shown.map((item, index) => (
            <TargetItem
              key={item._id}
              item={item}
              moveLabel={moveLabel}
              moveBackLabel={moveBackLabel}
              meta={meta?.(item)}
              onSubtasks={(subtasks) =>
                t
                  .edit(item._id, { subtasks })
                  .then(() => item.status !== 'completed' && subtasks.length > 0 && subtasks.every((s) => s.done) && celebrate('tick'))
                  .catch((e: Error) => t.setError(e.message))
              }
              onFocus={(minutes, planned) => {
                const started = startSession({ id: item._id, kind: noun === 'day' ? 'daily' : 'weekly', title: item.title, minutes, ...(planned && { planned }) })
                toast(started ? `Focus for ${minutes} minutes. Good luck!` : 'A focus session is already running.')
              }}
              overdue={isToday && item.status !== 'completed' && !!(item as { remindAt?: string }).remindAt && (item as { remindAt?: string }).remindAt! < nowHM}
              onToggle={() => {
                if (item.status !== 'completed') {
                  // The last open target of a list (with at least two) finishes the whole day or week.
                  celebrate(todo.length === 1 && t.items.length >= 2 ? 'day' : 'tick')
                }
                t.setStatus(item._id, item.status === 'completed' ? 'not_started' : 'completed')
              }}
              onStart={() => t.setStatus(item._id, 'in_progress')}
              onEdit={() => setForm({ target: item })}
              onMove={() => move(item._id, nextKey)}
              onMoveBack={() => move(item._id, prevKey, item.status !== 'completed')}
              onDelete={() => remove(item._id)}
              onMoveUp={canReorder && index > 0 ? () => t.reorder(item._id, -1) : undefined}
              onMoveDown={canReorder && index < shown.length - 1 ? () => t.reorder(item._id, 1) : undefined}
            />
          ))}
        </ul>
      )}

      {importing && <ImportPlanDialog week={noun === 'day' ? weekStartOf(periodKey) : periodKey} date={noun === 'day' ? periodKey : undefined} onClose={() => setImporting(false)} onImported={t.reload} />}
      {templates && <TemplatesDialog date={periodKey} onClose={() => setTemplates(false)} onApplied={t.reload} />}

      {form && (
        <TargetForm
          noun={noun}
          periodKey={periodKey}
          initial={form.target}
          initialTitle={form.title}
          onSubmit={async (v) => {
            await save(v)
            if (!form.target) setQuick('')
          }}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  )
}
