'use client'

import { useEffect, useRef, useState } from 'react'
import { formatShort } from '@/lib/dates'
import { addMinutes } from '@/lib/schedule'
import { STATUS_LABEL, type Subtask, type Target } from '@/types'
import { IconBell, IconMore } from './Icons'
import { TargetCheck } from './TargetCheck'

/** 45 → "45m", 90 → "1h 30m". */
/** Site name plus path for a link without a label, e.g. "arxiv.org/abs/1706.03762". */
const linkLabel = (url: string) => {
  const u = new URL(url)
  const path = u.pathname === '/' ? '' : u.pathname
  return `${u.hostname.replace(/^www\./, '')}${path}`
}
const minutesLabel = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`)

interface Props {
  item: Target & { remindAt?: string }
  /** Reminder time has passed and the target is still open. */
  overdue?: boolean
  moveLabel: string
  moveBackLabel: string
  /** Small extra labels, e.g. the weekly target it counts toward. */
  meta?: string[]
  /** Called with the new checklist when a step is ticked. */
  onSubtasks?: (subtasks: Subtask[]) => void
  /** Starts a focus session of this many minutes. */
  onFocus?: (minutes: number, planned?: boolean) => void
  onToggle: () => void
  onStart: () => void
  onEdit: () => void
  onMove: () => void
  onMoveBack: () => void
  onDelete: () => void
  /** Reorder actions; left out when the list is filtered, where "up" would be ambiguous. */
  onMoveUp?: () => void
  onMoveDown?: () => void
}

export function TargetItem({ item, overdue, moveLabel, moveBackLabel, meta = [], onSubtasks, onFocus, onToggle, onStart, onEdit, onMove, onMoveBack, onDelete, onMoveUp, onMoveDown }: Props) {
  const [menu, setMenu] = useState(false)
  const [up, setUp] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const done = item.status === 'completed'

  // Pulse once when it flips to completed (by the circle, the checklist, or a sync from elsewhere).
  const [pop, setPop] = useState(false)
  const wasDone = useRef(done)
  useEffect(() => {
    if (done && !wasDone.current) {
      setPop(true)
      const id = setTimeout(() => setPop(false), 700)
      wasDone.current = true
      return () => clearTimeout(id)
    }
    wasDone.current = done
  }, [done])

  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menu])

  const entry = 'block w-full px-4 py-3 text-left text-sm hover:bg-line/50'
  const run = (fn: () => void) => () => {
    setMenu(false)
    fn()
  }

  return (
    <li className={`flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 sm:p-4 ${pop ? 'tt-pop' : ''}`}>
      <div className="pt-0.5">
        <TargetCheck status={item.status} title={item.title} onToggle={onToggle} />
      </div>

      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="block w-full text-left">
          <span className={`block wrap-anywhere ${done ? 'text-muted line-through' : 'font-medium'}`}>{item.title}</span>
          {item.description && (
            <span className="mt-0.5 block text-sm wrap-anywhere whitespace-pre-line text-muted">{item.description}</span>
          )}
        </button>

        {item.subtasks && item.subtasks.length > 0 && (
          <ul className="mt-2 space-y-1">
            {item.subtasks.map((s) => (
              <li key={s.id}>
                <label className="-mx-2 flex min-h-11 items-center gap-3 px-2 text-sm">
                  <input
                    type="checkbox"
                    checked={s.done}
                    onChange={() => onSubtasks?.(item.subtasks!.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))}
                    className="size-5 shrink-0 accent-[var(--accent)]"
                  />
                  <span className={`min-w-0 wrap-anywhere ${s.done ? 'text-muted line-through' : ''}`}>{s.title}</span>
                </label>
              </li>
            ))}
          </ul>
        )}

        {item.links && item.links.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-x-3 text-sm" aria-label="Links">
            {item.links.map((l) => (
              <li key={l.url} className="min-w-0">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-1 text-accent hover:underline">
                  <span className="truncate">{l.title ?? linkLabel(l.url)}</span>
                  <span aria-hidden>↗</span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        {(item.tags?.length || meta.length || item.movedFrom || item.subtasks?.length || item.focusMin || item.durationMin) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {item.subtasks && item.subtasks.length > 0 && (
              <span className="rounded-full bg-line/60 px-2.5 py-1">
                {item.subtasks.filter((s) => s.done).length}/{item.subtasks.length} steps
              </span>
            )}
            {item.tags?.map((t) => (
              <span key={t} className="rounded-full bg-accent-soft px-2.5 py-1 text-accent">#{t}</span>
            ))}
            {meta.map((m) => (
              <span key={m} className="rounded-full bg-line/60 px-2.5 py-1">{m}</span>
            ))}
            {item.focusMin ? (
              <span className="rounded-full bg-line/60 px-2.5 py-1">
                ⏱ {item.focusMin >= 60 ? `${Math.floor(item.focusMin / 60)}h ` : ''}{item.focusMin % 60 ? `${item.focusMin % 60}m` : ''}
              </span>
            ) : null}
            {item.durationMin ? (
              <span className="rounded-full bg-line/60 px-2.5 py-1">{minutesLabel(item.durationMin)} planned</span>
            ) : null}
            {item.movedFrom && <span>moved from {formatShort(item.movedFrom)}</span>}
          </div>
        )}

        {(!done || item.remindAt) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {item.status === 'in_progress' && (
              <button
                type="button"
                onClick={onToggle}
                title="Tap the circle to complete"
                className="rounded-full bg-warn-soft px-3 py-1.5 text-xs font-medium text-warn"
              >
                {STATUS_LABEL.in_progress}
              </button>
            )}
            {onFocus && item.durationMin && !done && (
              <button
                type="button"
                onClick={() => onFocus(item.durationMin!, true)}
                className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg hover:opacity-90"
              >
                ▶ Start timer · {minutesLabel(item.durationMin)}
              </button>
            )}
            {item.status === 'not_started' && (
              <button
                type="button"
                onClick={onStart}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-muted hover:border-warn hover:text-warn"
              >
                Start
              </button>
            )}
            {item.remindAt && (
              <button
                type="button"
                onClick={onEdit}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs ${
                  overdue ? 'bg-warn-soft font-medium text-warn' : 'bg-line/60 text-muted'
                }`}
              >
                <IconBell size={13} /> {item.durationMin ? `${item.remindAt}–${addMinutes(item.remindAt, item.durationMin)}` : item.remindAt}
                {overdue && ' · overdue'}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="relative -my-1 -mr-2 shrink-0" ref={ref}>
        <button
          type="button"
          onClick={(e) => {
            // Open upward when there is no room below (the bottom tab bar would cover the menu).
            setUp(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 380)
            setMenu((m) => !m)
          }}
          aria-label={`Actions for ${item.title}`}
          aria-expanded={menu}
          className="rounded-lg p-2.5 text-muted hover:bg-line/50"
        >
          <IconMore />
        </button>
        {menu && (
          <div role="menu" className={`absolute right-0 z-20 w-48 ${up ? 'bottom-full mb-1' : 'top-full mt-1'} overflow-hidden rounded-xl border border-line bg-surface shadow-lg`}>
            <button role="menuitem" className={entry} onClick={run(onEdit)}>Edit</button>
            <button role="menuitem" className={entry} onClick={run(onMove)}>{moveLabel}</button>
            <button role="menuitem" className={entry} onClick={run(onMoveBack)}>{moveBackLabel}</button>
            {onFocus && !done && (
              <>
                {item.durationMin && <button role="menuitem" className={entry} onClick={run(() => onFocus(item.durationMin!, true))}>Start timer · {minutesLabel(item.durationMin)}</button>}
                <button role="menuitem" className={entry} onClick={run(() => onFocus(25))}>Focus for 25 min</button>
                <button role="menuitem" className={entry} onClick={run(() => onFocus(50))}>Focus for 50 min</button>
              </>
            )}
            {onMoveUp && <button role="menuitem" className={entry} onClick={run(onMoveUp)}>Move up</button>}
            {onMoveDown && <button role="menuitem" className={entry} onClick={run(onMoveDown)}>Move down</button>}
            <button role="menuitem" className={entry + ' text-danger'} onClick={run(onDelete)}>Delete</button>
          </div>
        )}
      </div>
    </li>
  )
}
