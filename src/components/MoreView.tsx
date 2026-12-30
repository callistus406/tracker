'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { IconCheck, IconShare, IconSparkle, IconHeart, IconBook, IconRepeat, IconSearch, IconSliders, IconTrophy, IconWeek, IconHistory } from './Icons'

const ITEMS: { href: string; label: string; hint: string; icon: ReactNode }[] = [
  { href: '/search', label: 'Search', hint: 'Find any target or expense', icon: <IconSearch /> },
  { href: '/assistant', label: 'Assistant', hint: 'Ask about your plan (needs a server key)', icon: <IconSparkle /> },
  { href: '/sharing', label: 'Share', hint: 'Send someone a link to your itinerary', icon: <IconShare /> },
  { href: '/lists', label: 'Shared lists', hint: 'A list others can tick off and add to by link', icon: <IconCheck /> },
  { href: '/life', label: 'Life', hint: 'Inbox, birthdays and bills, habits, and money owed to you or by you', icon: <IconHeart /> },
  { href: '/learn', label: 'Learn', hint: 'Workplace phrases and vocabulary for your role', icon: <IconBook /> },
  { href: '/progress', label: 'Progress', hint: 'Level, streaks, badges and insights', icon: <IconTrophy /> },
  { href: '/review', label: 'Weekly review', hint: 'How the week went, and plan the next one', icon: <IconWeek /> },
  { href: '/recurring', label: 'Recurring', hint: 'Targets and expenses that repeat on their own', icon: <IconRepeat /> },
  { href: '/year', label: 'Year in review', hint: 'Your year in numbers', icon: <IconHistory /> },
  { href: '/settings', label: 'Settings', hint: 'Reminders, backup, sync and appearance', icon: <IconSliders /> },
]

const TIPS = [
  'Quick add understands “gym tomorrow 6pm #health”.',
  'Swipe left or right on Daily and Weekly to change the day or week.',
  'Tap ⋯ on a target to copy it, move it, start a focus timer or reorder it.',
  'One rest day per week keeps your streak alive.',
]

export default function MoreView() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">More</h1>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {ITEMS.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="flex min-h-14 items-center gap-3 px-4 py-3">
              <span className="text-accent">{i.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.label}</span>
                <span className="block text-xs text-muted">{i.hint}</span>
              </span>
              <span className="text-muted" aria-hidden>→</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className="rounded-2xl border border-line bg-surface p-4" aria-labelledby="tips">
        <h2 id="tips" className="font-semibold">Tips</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </section>
    </div>
  )
}
