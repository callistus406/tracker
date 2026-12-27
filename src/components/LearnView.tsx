'use client'

import { useEffect, useMemo, useState } from 'react'
import { today } from '@/lib/dates'
import { buildQueue, counts, dailyPick, grade, type Progress } from '@/lib/learn'
import { loadProgress, loadRole, saveProgress, saveRole } from '@/lib/learnStore'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { ENTRIES, ROLES, entriesFor, type Entry, type EntryKind, type Role } from '@/lib/vocab'
import { ProgressBar } from './Progress'

const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'
const KIND_LABEL: Record<EntryKind, string> = { phrase: 'Phrase', word: 'Word' }

function EntryBody({ e }: { e: Entry }) {
  return (
    <>
      <p className="text-sm">{e.meaning}</p>
      <p className="mt-1.5 text-sm text-muted">“{e.example}”</p>
    </>
  )
}

function DailyCard({ role, kind, date }: { role: Role; kind: EntryKind; date: string }) {
  const e = dailyPick(ENTRIES, role, kind, date)
  if (!e) return null
  return (
    <section className={card} aria-label={`${KIND_LABEL[kind]} of the day`}>
      <p className="text-xs font-medium tracking-wide text-accent uppercase">{KIND_LABEL[kind]} of the day</p>
      <h2 className="mt-1 text-xl font-semibold">{e.term}</h2>
      <div className="mt-2">
        <EntryBody e={e} />
      </div>
    </section>
  )
}

/** One flashcard session: show the term, reveal the answer, then mark it remembered or not. */
function Session({ queue, onGrade, onExit }: { queue: Entry[]; onGrade: (id: string, known: boolean) => void; onExit: () => void }) {
  const [cards, setCards] = useState(queue)
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [known, setKnown] = useState(0)
  const [again, setAgain] = useState(0)
  const current = cards[index]

  const answer = (ok: boolean) => {
    onGrade(current.id, ok)
    if (ok) setKnown(known + 1)
    else {
      setAgain(again + 1)
      // A forgotten card comes back once more at the end of this session.
      setCards([...cards, current])
    }
    setShown(false)
    setIndex(index + 1)
  }

  if (!current) {
    return (
      <section className={`${card} text-center`} aria-live="polite">
        <h2 className="text-lg font-semibold">Session complete 🎉</h2>
        <p className="mt-1 text-sm text-muted">
          {known} remembered{again > 0 ? ` · ${again} to see again` : ''}. Cards you missed come back sooner.
        </p>
        <button onClick={onExit} className="mt-4 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg">Done</button>
      </section>
    )
  }
  return (
    <section className={card} aria-label="Review session">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span>{KIND_LABEL[current.kind]} · {index + 1} of {cards.length}</span>
        <button onClick={onExit} className="rounded-lg px-2 py-1 hover:bg-line/50">End session</button>
      </div>
      <ProgressBar percent={(index / cards.length) * 100} label="Cards done in this session" />
      <h2 className="mt-5 text-center text-2xl font-semibold wrap-anywhere">{current.term}</h2>
      {shown ? (
        <div className="mt-4" aria-live="polite">
          <EntryBody e={current} />
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button onClick={() => answer(false)} className="min-h-12 rounded-xl border border-line text-sm font-medium hover:bg-line/50">Again</button>
            <button onClick={() => answer(true)} className="min-h-12 rounded-xl bg-accent text-sm font-semibold text-accent-fg">Got it</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setShown(true)} className="mt-6 min-h-12 w-full rounded-xl border border-line text-sm font-medium hover:bg-line/50">
          Show answer
        </button>
      )}
    </section>
  )
}

export default function LearnView() {
  const date = today()
  const [role, setRole] = useState<Role | null>(null)
  const [progress, setProgress] = useState<Progress>({})
  const [ready, setReady] = useState(false)
  const [queue, setQueue] = useState<Entry[] | null>(null)
  const [kind, setKind] = useState<EntryKind | 'all'>('all')
  const [query, setQuery] = useState('')

  // Reloaded when sync brings in a change, so progress made on another device shows up here.
  const version = useSyncVersion()
  useEffect(() => {
    setRole(loadRole())
    setProgress(loadProgress())
    setReady(true)
  }, [version])

  const entries = useMemo(() => (role ? entriesFor(role) : []), [role])
  const stats = counts(entries, progress, date)
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.filter((e) => (kind === 'all' || e.kind === kind) && (!q || `${e.term} ${e.meaning}`.toLowerCase().includes(q)))
  }, [entries, kind, query])

  const pick = (r: Role) => {
    setRole(r)
    saveRole(r)
    setQueue(null)
  }
  const onGrade = (id: string, known: boolean) =>
    setProgress((p) => {
      const next = grade(p, id, known, date)
      saveProgress(next)
      return next
    })

  if (!ready) return null
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Learn</h1>
        <p className="text-sm text-muted">Workplace phrases and vocabulary for your role.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Your role">
        {ROLES.map((r) => (
          <button
            key={r.id}
            role="radio"
            aria-checked={role === r.id}
            onClick={() => pick(r.id)}
            className={`min-h-14 rounded-2xl border px-3 py-2 text-left ${role === r.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-line/50'}`}
          >
            <span className="block text-sm font-medium">{r.label}</span>
            <span className="block text-xs text-muted">{r.blurb}</span>
          </button>
        ))}
      </div>

      {!role ? (
        <p className="rounded-2xl border border-dashed border-line py-10 text-center text-sm text-muted">Pick your role to start learning.</p>
      ) : (
        <>
          {queue ? (
            <Session queue={queue} onGrade={onGrade} onExit={() => setQueue(null)} />
          ) : (
            <section className={card} aria-label="Practice">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Practice</h2>
                  <p className="text-sm text-muted">
                    {stats.due} due · {stats.fresh} new · {stats.learned} of {stats.total} learned
                  </p>
                </div>
                <button
                  disabled={stats.due + stats.fresh === 0}
                  onClick={() => setQueue(buildQueue(entries, progress, date))}
                  className="shrink-0 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg disabled:opacity-40"
                >
                  {stats.due + stats.fresh === 0 ? 'All caught up' : 'Start'}
                </button>
              </div>
              <div className="mt-3">
                <ProgressBar percent={stats.total ? (stats.learned / stats.total) * 100 : 0} label="Terms learned" />
              </div>
            </section>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <DailyCard role={role} kind="phrase" date={date} />
            <DailyCard role={role} kind="word" date={date} />
          </div>

          <section className={card} aria-label="All phrases and words">
            <h2 className="font-semibold">Browse</h2>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search terms and meanings"
                aria-label="Search terms and meanings"
                className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
              <div className="flex rounded-xl border border-line p-0.5 text-sm" role="group" aria-label="Show">
                {(['all', 'phrase', 'word'] as const).map((k) => (
                  <button
                    key={k}
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className={`flex-1 rounded-lg px-3 py-2.5 capitalize ${kind === k ? 'bg-accent font-medium text-accent-fg' : 'text-muted hover:bg-line/50'}`}
                  >
                    {k === 'all' ? 'All' : `${k}s`}
                  </button>
                ))}
              </div>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {visible.map((e) => (
                <li key={e.id}>
                  <details className="group py-1">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
                      <span className="min-w-0 font-medium">{e.term}</span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                        {progress[e.id] && progress[e.id].box >= 3 && <span aria-label="Learned" title="Learned">✓</span>}
                        {KIND_LABEL[e.kind]}
                      </span>
                    </summary>
                    <div className="pt-1 pb-3">
                      <EntryBody e={e} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            {visible.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing matches that search.</p>}
          </section>
          <p className="text-xs text-muted">Your progress is saved on this device only. It is not part of sync or backups.</p>
        </>
      )}
    </div>
  )
}
