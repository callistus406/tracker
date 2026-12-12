'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatRange, formatShort, parseISO, weekEndOf, weekNumber, weekStartOf } from '@/lib/dates'
import { askPermission } from '@/lib/reminders'
import { useFocusTrap } from '@/lib/useFocusTrap'
import { MAX_DURATION, MAX_LINKS, MAX_SUBTASKS, cleanTags, cleanUrl } from '@/lib/records'
import { weekdayName } from '@/lib/recurrence'
import type { Link, RepeatFreq, Status, Subtask, Target, WeeklyTarget } from '@/types'
import { StatusControl } from './StatusControl'

export interface FormValues {
  title: string
  description: string
  status: Status
  /** Day (YYYY-MM-DD) or week start the target belongs to. */
  period: string
  /** Daily only: "HH:MM", or empty for no reminder. */
  remindAt?: string
  /** Planned minutes, or null for none. */
  durationMin: number | null
  tags: string[]
  subtasks: Subtask[]
  links: Link[]
  /** Daily only. */
  carry?: boolean
  /** Daily only: weekly target id, or empty for none. */
  goalId?: string
  /** Daily, new targets only: also repeat it from the next day on. */
  repeat?: RepeatFreq
}

interface Props {
  noun: 'day' | 'week'
  periodKey: string
  initial?: Target & { remindAt?: string; carry?: boolean; goalId?: string }
  initialTitle?: string
  onSubmit: (v: FormValues) => Promise<void>
  onClose: () => void
}

const DURATIONS = [15, 30, 45, 60, 90] as const
const DURATION_LABEL: Record<(typeof DURATIONS)[number], string> = { 15: '15m', 30: '30m', 45: '45m', 60: '1h', 90: '1.5h' }

const field =
  'mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'

export function TargetForm({ noun, periodKey, initial, initialTitle, onSubmit, onClose }: Props) {
  const [title, setTitle] = useState(initial?.title ?? initialTitle ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [status, setStatus] = useState<Status>(initial?.status ?? 'not_started')
  const [date, setDate] = useState(periodKey)
  const [remindAt, setRemindAt] = useState(initial?.remindAt ?? '')
  const [durationText, setDurationText] = useState(initial?.durationMin ? String(initial.durationMin) : '')
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '))
  const [subtasks, setSubtasks] = useState<Subtask[]>(initial?.subtasks ?? [])
  const [newSub, setNewSub] = useState('')
  const [links, setLinks] = useState<Link[]>(initial?.links ?? [])
  const [newUrl, setNewUrl] = useState('')
  const [newLinkTitle, setNewLinkTitle] = useState('')
  // New targets carry over unless this is unticked; an existing target shows what it has.
  const [carry, setCarry] = useState(initial?._id ? !!initial.carry : true)
  const [goalId, setGoalId] = useState(initial?.goalId ?? '')
  const [repeat, setRepeat] = useState<RepeatFreq | ''>('')
  const [goals, setGoals] = useState<WeeklyTarget[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The optional fields stay folded away unless editing a target that already uses one of them.
  const [more, setMore] = useState(
    Boolean(initial && (initial.description || initial.tags?.length || initial.subtasks?.length || initial.links?.length || initial.goalId)),
  )
  const titleRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLFormElement>(null)
  useFocusTrap(dialogRef)

  useEffect(() => {
    titleRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const period = noun === 'week' ? weekStartOf(date) : date

  // The weekly targets of the chosen day's week, so a daily target can count toward one.
  const goalWeek = noun === 'day' && date ? weekStartOf(date) : ''
  useEffect(() => {
    if (!goalWeek) return
    let stale = false
    api.weekly.list(goalWeek).then((r) => !stale && setGoals(r)).catch(() => {})
    return () => {
      stale = true
    }
  }, [goalWeek])

  const addSub = () => {
    const title = newSub.trim()
    if (!title || subtasks.length >= MAX_SUBTASKS) return
    setSubtasks([...subtasks, { id: crypto.randomUUID(), title, done: false }])
    setNewSub('')
  }

  // Returns the links including a half-typed one, or null (with the error shown) when its address is bad.
  const withPendingLink = (): Link[] | null => {
    const raw = newUrl.trim()
    if (!raw) return links
    const url = cleanUrl(raw)
    if (!url) {
      setError('That link is not a web address. Use something like https://example.com')
      return null
    }
    if (links.some((l) => l.url === url)) return links
    const title = newLinkTitle.trim()
    return [...links, { url, ...(title && { title }) }]
  }

  const addLink = () => {
    setError(null)
    const next = withPendingLink()
    if (!next) return
    if (next.length > MAX_LINKS) return setError(`Use at most ${MAX_LINKS} links`)
    setLinks(next)
    setNewUrl('')
    setNewLinkTitle('')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError('Give the target a title')
    if (!date) return setError(`Pick a ${noun}`)
    const duration = durationText.trim() ? Number(durationText) : null
    if (duration !== null && !(Number.isInteger(duration) && duration >= 1 && duration <= MAX_DURATION)) {
      return setError(`Duration must be a whole number of minutes, 1–${MAX_DURATION}`)
    }
    // A half-typed checklist item still counts when Save is pressed.
    const pending = newSub.trim()
    const subs = pending ? [...subtasks, { id: crypto.randomUUID(), title: pending, done: false }] : subtasks
    const allLinks = withPendingLink()
    if (!allLinks) return
    setSaving(true)
    setError(null)
    // Ask for notification permission while we still have the tap that submitted the form.
    if (noun === 'day' && remindAt) askPermission()
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        status,
        period,
        durationMin: duration,
        tags: cleanTags(tagsText.split(/[\s,]+/)),
        subtasks: subs,
        links: allLinks,
        carry,
        ...(noun === 'day' && { remindAt, goalId, ...(repeat && !initial && { repeat }) }),
      })
      onClose()
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        ref={dialogRef}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={initial ? 'Edit target' : 'New target'}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <h2 className="mb-4 text-lg font-semibold">{initial ? 'Edit target' : 'New target'}</h2>

        <label className="mb-4 block text-sm font-medium">
          Title
          <input ref={titleRef} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={field} />
        </label>

        <div className="mb-4 text-sm font-medium">
          Status
          <div className="mt-1"><StatusControl value={status} onChange={setStatus} /></div>
        </div>

        <label className="mb-5 block text-sm font-medium">
          {noun === 'day' ? 'Day' : 'Week (pick any date in it)'}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          <span className="mt-1 block text-xs font-normal text-muted">
            {date &&
              (noun === 'day'
                ? formatShort(date)
                : `Week ${weekNumber(period)} · ${formatRange(period, weekEndOf(period))}`)}
            {date && period !== periodKey && ' · will move out of this ' + noun}
          </span>
        </label>

        <div className="mb-5 text-sm font-medium">
          <label htmlFor="duration">
            Duration <span className="font-normal text-muted">(optional; a timer tells you when it is up)</span>
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {DURATIONS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={durationText === String(m)}
                onClick={() => setDurationText(durationText === String(m) ? '' : String(m))}
                className={`min-h-11 rounded-xl border px-3.5 text-sm font-normal ${durationText === String(m) ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:bg-line/50'}`}
              >
                {DURATION_LABEL[m]}
              </button>
            ))}
            <input
              id="duration"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_DURATION}
              value={durationText}
              onChange={(e) => setDurationText(e.target.value)}
              placeholder="min"
              aria-label="Duration in minutes"
              className={`${field} mt-0 w-24! flex-none`}
            />
          </div>
        </div>

        {noun === 'day' && (
          <div className="mb-5 text-sm font-medium">
            <label htmlFor="remind">
              Start time / reminder <span className="font-normal text-muted">(optional)</span>
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input id="remind" type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} className={`${field} mt-0 flex-1`} />
              {remindAt && (
                <button type="button" onClick={() => setRemindAt('')} className="rounded-xl px-3 py-2.5 text-sm font-normal text-muted hover:bg-line/50">
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          aria-expanded={more}
          aria-controls="target-more"
          onClick={() => setMore(!more)}
          className="mb-4 flex min-h-11 w-full items-center justify-between rounded-xl border border-line px-4 text-sm font-medium hover:bg-line/50"
        >
          More options
          <span className="text-xs font-normal text-muted">
            {more ? 'Hide' : 'Note, tags, subtasks, links' + (noun === 'day' ? ', repeat' : '')}
          </span>
        </button>

        <div id="target-more" hidden={!more}>
        <label className="mb-4 block text-sm font-medium">
          Note <span className="font-normal text-muted">(optional)</span>
          <textarea value={description} maxLength={1000} rows={3} onChange={(e) => setDescription(e.target.value)} className={field} />
        </label>

        <label className="mb-4 block text-sm font-medium">
          Tags <span className="font-normal text-muted">(optional, separated by commas)</span>
          <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="work, health" className={field} />
        </label>

        <div className="mb-5 text-sm font-medium">
          Subtasks <span className="font-normal text-muted">(optional; finishing all of them completes the target)</span>
          <ul className="mt-1 space-y-1.5">
            {subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={s.done}
                  aria-label={`Done: ${s.title}`}
                  onChange={() => setSubtasks(subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}
                  className="size-5 shrink-0 accent-[var(--accent)]"
                />
                <span className={`min-w-0 flex-1 wrap-anywhere font-normal ${s.done ? 'text-muted line-through' : ''}`}>{s.title}</span>
                <button type="button" aria-label={`Remove ${s.title}`} onClick={() => setSubtasks(subtasks.filter((x) => x.id !== s.id))} className="rounded-lg px-2 py-1 text-muted hover:bg-line/50">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <input
              value={newSub}
              maxLength={200}
              placeholder="Add a subtask"
              onChange={(e) => setNewSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addSub()
                }
              }}
              className={`${field} mt-0 flex-1`}
            />
            <button type="button" onClick={addSub} disabled={!newSub.trim()} className="rounded-xl border border-line px-4 text-sm font-normal hover:bg-line/50 disabled:opacity-40">
              Add
            </button>
          </div>
        </div>

        <div className="mb-5 text-sm font-medium">
          Links <span className="font-normal text-muted">(optional references, like papers or articles)</span>
          <ul className="mt-1 space-y-1.5">
            {links.map((l) => (
              <li key={l.url} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 font-normal wrap-anywhere">
                  {l.title && <span className="block font-medium">{l.title}</span>}
                  <span className="block text-xs text-muted">{l.url}</span>
                </span>
                <button type="button" aria-label={`Remove link ${l.title ?? l.url}`} onClick={() => setLinks(links.filter((x) => x.url !== l.url))} className="rounded-lg px-2 py-1 text-muted hover:bg-line/50">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 space-y-2">
            <input
              value={newUrl}
              type="url"
              inputMode="url"
              maxLength={2000}
              placeholder="https://example.com/paper"
              aria-label="Link address"
              onChange={(e) => setNewUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addLink()
                }
              }}
              className={`${field} mt-0`}
            />
            <div className="flex gap-2">
              <input
                value={newLinkTitle}
                maxLength={100}
                placeholder="Label (optional)"
                aria-label="Link label"
                onChange={(e) => setNewLinkTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addLink()
                  }
                }}
                className={`${field} mt-0 flex-1`}
              />
              <button type="button" onClick={addLink} disabled={!newUrl.trim()} className="rounded-xl border border-line px-4 text-sm font-normal hover:bg-line/50 disabled:opacity-40">
                Add
              </button>
            </div>
          </div>
        </div>

        {noun === 'week' && (
          <label className="mb-4 flex items-center gap-3 text-sm font-medium">
            <input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} className="size-5 accent-[var(--accent)]" />
            <span>
              Carry over if unfinished
              <span className="block text-xs font-normal text-muted">On by default: moves to the current week on its own once its week has passed</span>
            </span>
          </label>
        )}
        {noun === 'day' && (
          <>
            {goals.length > 0 && (
              <label className="mb-4 block text-sm font-medium">
                Counts toward <span className="font-normal text-muted">(weekly target)</span>
                <select value={goalId} onChange={(e) => setGoalId(e.target.value)} className={field}>
                  <option value="">None</option>
                  {goals.map((g) => (
                    <option key={g._id} value={g._id}>{g.title}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="mb-4 flex items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} className="size-5 accent-[var(--accent)]" />
              <span>
                Carry over if unfinished
                <span className="block text-xs font-normal text-muted">On by default: moves to today on its own once the day has passed</span>
              </span>
            </label>
            {!initial && date && (
              <label className="mb-5 block text-sm font-medium">
                Repeat
                <select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatFreq | '')} className={field}>
                  <option value="">Does not repeat</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Every weekday</option>
                  <option value="weekly">Every {weekdayName(parseISO(date).getDay())}</option>
                  <option value="monthly">Every month on day {parseISO(date).getDate()}</option>
                </select>
              </label>
            )}
          </>
        )}
        </div>

        {error && <p className="mb-3 text-sm text-danger" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-3 text-sm text-muted hover:bg-line/50">
            Cancel
          </button>
          <button
            disabled={saving}
            className="rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}
