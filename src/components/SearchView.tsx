'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api, type SearchResults } from '@/lib/api'
import { formatRange, formatShort, weekEndOf } from '@/lib/dates'
import { money, loadSpend, DEFAULT_SPEND, type SpendSettings } from '@/lib/spend'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { CATEGORY_LABEL, STATUS_LABEL, type Target } from '@/types'

const DEBOUNCE_MS = 150

function Row({ href, title, sub, tags, status }: { href: string; title: string; sub: string; tags?: string[]; status?: Target['status'] }) {
  return (
    <li>
      <Link href={href} className="block rounded-2xl border border-line bg-surface p-3.5 hover:border-accent">
        <div className="flex items-start justify-between gap-3">
          <p className={`min-w-0 wrap-anywhere font-medium ${status === 'completed' ? 'text-muted line-through' : ''}`}>{title}</p>
          {status && <span className="shrink-0 text-xs text-muted">{STATUS_LABEL[status]}</span>}
        </div>
        <p className="mt-0.5 text-xs text-muted">
          {sub}
          {tags?.map((t) => ` · #${t}`)}
        </p>
      </Link>
    </li>
  )
}

/** Finds targets and expenses on any day. Start with # to search tags only. */
export default function SearchView() {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [res, setRes] = useState<SearchResults | null>(null)
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  const version = useSyncVersion()

  useEffect(() => setCfg(loadSpend()), [])
  useEffect(() => {
    const id = setTimeout(() => setQuery(text), DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [text])
  useEffect(() => {
    let stale = false
    api.search(query).then((r) => !stale && setRes(r))
    return () => {
      stale = true
    }
  }, [query, version])

  const count = res ? res.daily.length + res.weekly.length + res.expenses.length : 0

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Search</h1>
      <input
        autoFocus
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search targets, notes, expenses, #tags"
        aria-label="Search"
        className="w-full rounded-xl border border-line bg-surface px-4 py-3.5 text-base outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
      />

      {!query.trim() ? (
        <p className="py-8 text-center text-sm text-muted">Type to search every day, week and expense. Start with # to find a tag.</p>
      ) : count === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Nothing matches “{query.trim()}”.</p>
      ) : (
        <>
          {res!.daily.length > 0 && (
            <section aria-label="Daily targets">
              <h2 className="mb-1.5 px-1 text-sm font-medium text-muted">Daily targets</h2>
              <ul className="space-y-2">
                {res!.daily.map((t) => (
                  <Row key={t._id} href={`/daily?date=${t.date}`} title={t.title} sub={formatShort(t.date)} tags={t.tags} status={t.status} />
                ))}
              </ul>
            </section>
          )}
          {res!.weekly.length > 0 && (
            <section aria-label="Weekly targets">
              <h2 className="mb-1.5 px-1 text-sm font-medium text-muted">Weekly targets</h2>
              <ul className="space-y-2">
                {res!.weekly.map((t) => (
                  <Row key={t._id} href={`/weekly?week=${t.weekStartDate}`} title={t.title} sub={formatRange(t.weekStartDate, weekEndOf(t.weekStartDate))} tags={t.tags} status={t.status} />
                ))}
              </ul>
            </section>
          )}
          {res!.expenses.length > 0 && (
            <section aria-label="Expenses">
              <h2 className="mb-1.5 px-1 text-sm font-medium text-muted">Expenses</h2>
              <ul className="space-y-2">
                {res!.expenses.map((e) => (
                  <Row key={e._id} href={`/expenses?month=${e.date.slice(0, 7)}`} title={`${money(e.amount, cfg.currency)} · ${e.note || CATEGORY_LABEL[e.category]}`} sub={`${CATEGORY_LABEL[e.category]} · ${formatShort(e.date)}`} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
