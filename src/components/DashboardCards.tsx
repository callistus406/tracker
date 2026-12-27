'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { currentWeekStart, formatShort, now, today } from '@/lib/dates'
import { celebrate } from '@/lib/feel'
import { computeGame } from '@/lib/game'
import { buildBriefing } from '@/lib/briefing'
import { onThisDay, pickFocus } from '@/lib/insights'
import { dailyPick } from '@/lib/learn'
import { loadRole } from '@/lib/learnStore'
import { useSyncVersion } from '@/lib/useSyncVersion'
import { DEFAULT_SPEND, loadSpend, money, type SpendSettings } from '@/lib/spend'
import { useSnapshot } from '@/lib/useSnapshot'
import { ENTRIES, type Role } from '@/lib/vocab'
import { MOODS } from '@/types'
import { ProgressBar } from './Progress'
import { TargetCheck } from './TargetCheck'
import { useToast } from './Toast'

const card = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'

function useSpend() {
  const [cfg, setCfg] = useState<SpendSettings>(DEFAULT_SPEND)
  useEffect(() => setCfg(loadSpend()), [])
  return cfg
}

/** What matters today: plan, schedule, slipped items, upcoming dates, habits and the inbox. */
export function BriefingCard() {
  const snap = useSnapshot()
  if (!snap) return <div className={`${card} h-28 animate-pulse`} />
  const hour = now().getHours()
  const lines = buildBriefing(snap, today(), hour)
  return (
    <section className={card} aria-label="Briefing">
      <h2 className="font-semibold">Your day at a glance</h2>
      <ul className="mt-2 space-y-0.5 text-sm">
        {lines.map((l) => (
          <li key={l.key}>
            <Link href={l.href} className="-mx-2 flex min-h-11 items-center rounded-lg px-2 hover:bg-line/50">{l.text}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Level, XP towards the next level, and the current streak. */
export function LevelCard() {
  const snap = useSnapshot()
  const cfg = useSpend()
  if (!snap) return null
  const { level, stats } = computeGame(snap, today(), cfg.budget)
  return (
    <Link href="/progress" className={`${card} block hover:border-accent`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">Level {level.level}</p>
          <p className="truncate text-lg font-semibold">{level.title}</p>
        </div>
        <p className="shrink-0 text-sm font-medium">{stats.currentStreak > 0 ? `🔥 ${stats.currentStreak}-day streak` : 'No streak yet'}</p>
      </div>
      <div className="mt-3">
        <ProgressBar percent={(level.into / level.span) * 100} label="Progress to the next level" />
        <p className="mt-2 text-xs text-muted">{level.span - level.into} XP to level {level.level + 1}</p>
      </div>
    </Link>
  )
}

/** A phrase to learn today, for the role chosen in Learn; asks for a role until one is picked. */
export function LearnCard() {
  const [role, setRole] = useState<Role | null | undefined>(undefined)
  const version = useSyncVersion()
  useEffect(() => setRole(loadRole()), [version])
  if (role === undefined) return null
  const e = role ? dailyPick(ENTRIES, role, 'phrase', today()) : undefined
  return (
    <Link href="/learn" className={`${card} block hover:border-accent`}>
      <p className="text-xs font-medium tracking-wide text-accent uppercase">Phrase of the day</p>
      {e ? (
        <>
          <p className="mt-1 text-lg font-semibold">{e.term}</p>
          <p className="mt-1 text-sm text-muted">{e.meaning}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">Pick your role to learn workplace phrases and vocabulary →</p>
      )}
    </Link>
  )
}

/** The few open targets that matter most today. */
export function FocusPick() {
  const snap = useSnapshot()
  const toast = useToast()
  if (!snap) return null
  const picks = pickFocus(snap.daily, today(), now().toTimeString().slice(0, 5))
  if (!picks.length) return null
  return (
    <section className={card} aria-label="Your focus for today">
      <h2 className="font-semibold">Your focus for today</h2>
      <p className="text-sm text-muted">Start with these. Reminders due, started and carried-over targets come first.</p>
      <ul className="mt-3 space-y-2.5">
        {picks.map((t) => (
          <li key={t._id} className="flex items-center gap-3">
            <TargetCheck
              status={t.status}
              title={t.title}
              onToggle={() => {
                celebrate('tick')
                api.daily.update(t._id, { status: 'completed' }).catch((e: Error) => toast(e.message))
              }}
            />
            <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
            {t.remindAt && <span className="shrink-0 text-xs text-muted">{t.remindAt}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One tap to record how the day felt. */
export function MoodCard() {
  const snap = useSnapshot()
  const toast = useToast()
  if (!snap) return null
  const day = today()
  const current = snap.marks.find((m) => m.type === 'mood' && m.key === day)?.value
  return (
    <section className={card} aria-label="Mood check-in">
      <h2 className="font-semibold">How is today?</h2>
      <div className="mt-3 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Mood">
        {MOODS.map((m) => (
          <button
            key={m.value}
            role="radio"
            aria-checked={current === m.value}
            aria-label={m.label}
            title={m.label}
            onClick={() => api.marks.setMood(day, m.value).catch((e: Error) => toast(e.message))}
            className={`rounded-xl border py-2.5 text-2xl ${current === m.value ? 'border-accent bg-accent-soft' : 'border-line hover:bg-line/50'}`}
          >
            {m.emoji}
          </button>
        ))}
      </div>
    </section>
  )
}

/** A line to steer the week by, written on the dashboard. */
export function IntentionCard() {
  const snap = useSnapshot()
  const toast = useToast()
  const week = currentWeekStart()
  const saved = snap?.marks.find((m) => m.type === 'intention' && m.key === week)?.text ?? ''
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  if (!snap) return null

  const save = async () => {
    try {
      await api.marks.setIntention(week, text)
      setEditing(false)
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <section className={card} aria-label="Intention for the week">
      <h2 className="font-semibold">This week’s intention</h2>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          className="mt-2 flex gap-2"
        >
          <input
            autoFocus
            value={text}
            maxLength={280}
            onChange={(e) => setText(e.target.value)}
            placeholder="What matters most this week?"
            aria-label="Intention for the week"
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
          <button className="rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">Save</button>
        </form>
      ) : (
        <button
          onClick={() => {
            setText(saved)
            setEditing(true)
          }}
          className="mt-1 block w-full py-1 text-left"
        >
          {saved ? <span className="wrap-anywhere text-lg">“{saved}”</span> : <span className="text-sm text-accent">Set an intention for the week →</span>}
        </button>
      )}
    </section>
  )
}

/** What you did on this date a month and a year ago. */
export function OnThisDay() {
  const snap = useSnapshot()
  const cfg = useSpend()
  if (!snap) return null
  const memories = onThisDay(snap, today())
  if (!memories.length) return null
  return (
    <section className={card} aria-label="On this day">
      <h2 className="font-semibold">On this day</h2>
      <ul className="mt-2 space-y-3">
        {memories.map((m) => (
          <li key={m.date}>
            <Link href={`/daily?date=${m.date}`} className="block hover:underline">
              <p className="text-sm font-medium">
                {m.label} <span className="font-normal text-muted">· {formatShort(m.date)}</span>
              </p>
              <p className="text-sm text-muted">
                {m.total > 0 && `${m.done} of ${m.total} done`}
                {m.titles.length > 0 && ` · ${m.titles.join(', ')}`}
                {m.spent > 0 && `${m.total > 0 ? ' · ' : ''}spent ${money(m.spent, cfg.currency)}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
