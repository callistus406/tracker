'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatShort } from '@/lib/dates'
import { useFocusTrap } from '@/lib/useFocusTrap'
import type { Template } from '@/types'
import { useToast } from './Toast'

/** Saves a day's targets as a reusable template and applies templates to a day. */
export function TemplatesDialog({ date, onClose, onApplied }: { date: string; onClose: () => void; onApplied: () => void }) {
  const toast = useToast()
  const [list, setList] = useState<Template[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef)

  const load = () => api.templates.list().then(setList).catch((e: Error) => setError(e.message))
  useEffect(() => {
    load()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await api.templates.saveFrom(name, date)
      setName('')
      toast('Template saved')
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const apply = async (t: Template) => {
    setError(null)
    try {
      const n = await api.templates.apply(t._id, date)
      toast(n ? `Added ${n} ${n === 1 ? 'target' : 'targets'} to ${formatShort(date)}` : 'Everything in it is already on this day')
      if (n) onApplied()
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const remove = async (t: Template) => {
    await api.templates.remove(t._id)
    toast(`Deleted “${t.name}”`, {
      ms: 8000,
      action: {
        label: 'Undo',
        onClick: () =>
          api.templates
            .restore(t)
            .then(load)
            .catch((e: Error) => setError(e.message)),
      },
    })
    load()
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Templates" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl">
        <h2 className="mb-1 text-lg font-semibold">Templates</h2>
        <p className="mb-4 text-sm text-muted">Save a day you repeat often, like a typical Monday, and add it to any day in one tap.</p>

        {list === null ? (
          <div className="h-12 animate-pulse rounded-xl bg-line/60" />
        ) : list.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line py-6 text-center text-sm text-muted">No templates yet.</p>
        ) : (
          <ul className="space-y-2">
            {list.map((t) => (
              <li key={t._id} className="flex items-center gap-2 rounded-xl border border-line p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="text-xs text-muted">{t.items.length} {t.items.length === 1 ? 'target' : 'targets'}</p>
                </div>
                <button onClick={() => apply(t)} className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-accent-fg hover:opacity-90">
                  Add to {formatShort(date)}
                </button>
                <button onClick={() => remove(t)} aria-label={`Delete ${t.name}`} className="rounded-xl px-2.5 py-2 text-sm text-danger hover:bg-danger/10">
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={save} className="mt-5 border-t border-line pt-4">
          <label className="block text-sm font-medium">
            Save {formatShort(date)} as a template
            <div className="mt-1 flex gap-2">
              <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Typical Monday" className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30" />
              <button disabled={!name.trim()} className="rounded-xl border border-line px-4 text-sm font-normal hover:bg-line/50 disabled:opacity-40">Save</button>
            </div>
          </label>
        </form>

        {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="rounded-xl px-4 py-3 text-sm text-muted hover:bg-line/50">Close</button>
        </div>
      </div>
    </div>
  )
}
