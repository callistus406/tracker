'use client'

import { useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatShort, parseISO, today } from '@/lib/dates'
import { money, loadSpend } from '@/lib/spend'
import { parseAmount } from './ExpenseForm'
import { billState, DATE_KINDS, DATE_TAG, HABIT_TAG, habitStats, isBillRule, isDateRule, isHabitRule, kindOf, payRuleId, upcomingDates, type DateKind, type DayState } from '@/lib/life'
import { describeRepeat } from '@/lib/recurrence'
import { cleanDuration, MAX_DURATION } from '@/lib/records'
import { useSnapshot } from '@/lib/useSnapshot'
import { useToast } from './Toast'
import type { Rule } from '@/types'

export const lifeField =
  'mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function DatesTab() {
  const toast = useToast()
  const snap = useSnapshot()
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<DateKind>('birthday')
  const [month, setMonth] = useState(parseISO(today()).getMonth() + 1)
  const [day, setDay] = useState(parseISO(today()).getDate())
  const [monthly, setMonthly] = useState(false)
  const [amountText, setAmountText] = useState('')
  // When the expense for a bill with an amount is logged: when marked paid (the default), on the due day, or never.
  const [payMode, setPayMode] = useState<'paid' | 'auto' | 'none'>('paid')
  const [error, setError] = useState<string | null>(null)

  const rules = snap?.rules.filter(isDateRule) ?? []
  // Every one, with the next time it falls (within a year), soonest first.
  const next = new Map(upcomingDates(rules, today(), 366).map((u) => [u.rule._id, u]))
  const sorted = [...rules].sort((a, b) => (next.get(a._id)?.inDays ?? 9999) - (next.get(b._id)?.inDays ?? 9999))

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      const amount = kind === 'bill' && amountText.trim() ? parseAmount(amountText) : undefined
      if (kind === 'bill' && amountText.trim() && !amount) throw new Error('Enter an amount greater than 0')
      const repeat = monthly && kind === 'bill' ? ({ freq: 'monthly', day } as const) : ({ freq: 'yearly', month, day } as const)
      const id = crypto.randomUUID()
      await api.rules.create(
        {
          what: 'target',
          title: title.trim(),
          // The amount is kept in the note, so it shows on the reminder itself.
          description: amount ? `Amount: ${money(amount, loadSpend().currency)}` : '',
          tags: [DATE_TAG, kind],
          // A morning nudge on the day itself.
          remindAt: '09:00',
          ...(amount && { amount }),
          repeat,
          startDate: today(),
        },
        id,
      )
      // Logged on the due day whether or not it was paid, only when asked; otherwise marking it paid logs it.
      if (amount && payMode === 'auto') await api.rules.create({ what: 'expense', title: title.trim(), amount, category: 'bills', repeat, startDate: today() }, payRuleId(id))
      setTitle('')
      setAmountText('')
      toast('Added. You will get a reminder that morning.')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const pay = async (target: { _id: string; title: string }, amount?: number) => {
    try {
      await api.daily.update(target._id, { status: 'completed' })
      toast(amount ? `Paid “${target.title}” · ${money(amount, loadSpend().currency)} logged as an expense` : `Paid “${target.title}”`, {
        ms: 8000,
        action: { label: 'Undo', onClick: () => void api.daily.update(target._id, { status: 'not_started' }) },
      })
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const remove = async (r: Rule) => {
    // A bill's payment rule goes with it, and comes back with it on undo.
    const pay = snap?.rules.find((x) => x._id === payRuleId(r._id))
    await api.rules.remove(r._id)
    if (pay) await api.rules.remove(pay._id)
    toast(`Removed “${r.title}”`, { ms: 8000, action: { label: 'Undo', onClick: () => Promise.all([api.rules.restore(r), pay && api.rules.restore(pay)]) } })
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Birthdays, anniversaries and bills. Each one appears on its day as a target with a 9:00 reminder, and in your morning briefing the week before.</p>
      <form onSubmit={add} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <label className="block text-sm font-medium">
          What
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Ada’s birthday, car insurance…" className={lifeField} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Kind
            <select value={kind} onChange={(e) => setKind(e.target.value as DateKind)} className={lifeField}>
              {DATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.emoji} {k.label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Month
            <select value={month} disabled={monthly && kind === 'bill'} onChange={(e) => setMonth(Number(e.target.value))} className={lifeField}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Day
            <input type="number" min={1} max={31} value={day} onChange={(e) => setDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} className={lifeField} />
          </label>
        </div>
        {kind === 'bill' && (
          <>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} className="size-5 accent-[var(--accent)]" />
              Every month, not every year
            </label>
            <label className="block text-sm font-medium">
              Amount <span className="font-normal text-muted">(optional)</span>
              <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="15000" className={lifeField} />
            </label>
            {amountText.trim() && (
              <label className="block text-sm font-medium">
                Log it as an expense
                <select value={payMode} onChange={(e) => setPayMode(e.target.value as 'paid' | 'auto' | 'none')} className={lifeField}>
                  <option value="paid">When I mark it paid</option>
                  <option value="auto">Automatically on the due day</option>
                  <option value="none">Don’t log it</option>
                </select>
              </label>
            )}
          </>
        )}
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <button disabled={!title.trim()} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">Add</button>
      </form>

      {snap && sorted.length === 0 && <p className="rounded-2xl border border-dashed border-line py-10 text-center text-sm text-muted">Nothing here yet.</p>}
      <ul className="space-y-2">
        {sorted.map((r) => {
          const n = next.get(r._id)
          const bill = isBillRule(r) && snap ? billState(r, snap.daily, today()) : null
          return (
            <li key={r._id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
              <span className="text-xl" aria-hidden>{kindOf(r).emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere font-medium">{r.title}</span>
                <span className="block text-xs text-muted">
                  {describeRepeat(r.repeat)}
                  {r.description.startsWith('Amount:') ? ` · ${r.description.slice(8)}` : ''} · {n ? (n.inDays === 0 ? 'today' : n.inDays === 1 ? 'tomorrow' : `in ${n.inDays} days (${formatShort(n.date)})`) : 'not in the next year'}
                </span>
                {bill?.state === 'paid' && <span className="block text-xs text-accent">Paid · {formatShort(bill.on)}</span>}
                {bill?.state === 'due' && <span className="block text-xs font-medium">Due today</span>}
                {bill?.state === 'overdue' && <span className="block text-xs font-medium text-danger">Overdue · {bill.daysLate} {bill.daysLate === 1 ? 'day' : 'days'} late</span>}
              </span>
              {(bill?.state === 'due' || bill?.state === 'overdue') && (
                <button onClick={() => pay(bill.target, r.amount)} className="min-h-11 shrink-0 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">
                  Mark paid
                </button>
              )}
              <button onClick={() => remove(r)} aria-label={`Remove ${r.title}`} className="min-h-11 rounded-lg px-3 text-muted hover:bg-line/50">✕</button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const DOT: Record<DayState, string> = { done: 'bg-accent', missed: 'bg-danger/70', pending: 'border-2 border-accent', off: 'bg-line' }
const DOT_LABEL: Record<DayState, string> = { done: 'done', missed: 'missed', pending: 'today, not done yet', off: 'not scheduled' }

export function HabitsTab() {
  const toast = useToast()
  const snap = useSnapshot()
  const [title, setTitle] = useState('')
  const [weekdays, setWeekdays] = useState(false)
  const [remindAt, setRemindAt] = useState('')
  const [minutes, setMinutes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const day = today()
  const habits = snap?.rules.filter(isHabitRule) ?? []

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const duration = minutes.trim() ? Number(minutes) : undefined
    if (duration !== undefined && !cleanDuration(duration)) return setError(`Minutes must be a whole number, 1–${MAX_DURATION}`)
    try {
      await api.rules.create({
        what: 'target',
        title: title.trim(),
        tags: [HABIT_TAG],
        repeat: { freq: weekdays ? 'weekdays' : 'daily' },
        startDate: day,
        ...(remindAt && { remindAt }),
        ...(duration && { durationMin: duration }),
      })
      setTitle('')
      setMinutes('')
      toast('Habit added. It shows on your Daily page each day.')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const toggle = async (r: Rule, done: boolean) => {
    try {
      // Listing today makes sure the rule's target for today exists.
      const mine = (await api.daily.list(day)).find((t) => t.ruleId === r._id)
      if (mine) await api.daily.update(mine._id, { status: done ? 'not_started' : 'completed' })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const remove = async (r: Rule) => {
    await api.rules.remove(r._id)
    toast(`Stopped “${r.title}”`, { ms: 8000, action: { label: 'Undo', onClick: () => api.rules.restore(r) } })
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">A habit is a target that comes back every day. Finish it to keep the streak; a day you skip ends the streak.</p>
      <form onSubmit={add} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <label className="block text-sm font-medium">
          Habit
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Read for 20 minutes" className={lifeField} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Time <span className="font-normal text-muted">(optional)</span>
            <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} className={lifeField} />
          </label>
          <label className="block text-sm font-medium">
            Minutes <span className="font-normal text-muted">(optional)</span>
            <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} placeholder="20" className={lifeField} />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={weekdays} onChange={(e) => setWeekdays(e.target.checked)} className="size-5 accent-[var(--accent)]" />
          Weekdays only
        </label>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <button disabled={!title.trim()} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">Add habit</button>
      </form>

      {snap && habits.length === 0 && <p className="rounded-2xl border border-dashed border-line py-10 text-center text-sm text-muted">No habits yet.</p>}
      <ul className="space-y-2">
        {habits.map((r) => {
          const s = habitStats(r, snap?.daily ?? [], day)
          return (
            <li key={r._id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start gap-3">
                <button
                  onClick={() => toggle(r, s.doneToday === true)}
                  disabled={s.doneToday === null}
                  aria-pressed={s.doneToday === true}
                  aria-label={s.doneToday === null ? `${r.title} is not scheduled today` : `${r.title}: ${s.doneToday ? 'done today, tap to undo' : 'mark done today'}`}
                  className={`flex size-11 shrink-0 items-center justify-center rounded-full border-2 ${s.doneToday ? 'border-accent bg-accent text-accent-fg' : 'border-line'} disabled:opacity-40`}
                >
                  {s.doneToday ? '✓' : ''}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="wrap-anywhere font-medium">{r.title}</p>
                  <p className="text-xs text-muted">🔥 {s.streak} day streak · best {s.best}</p>
                  <ul className="mt-2 flex gap-1.5" aria-label="Last 7 days">
                    {s.last7.map((st, i) => (
                      <li key={i} className={`size-3.5 rounded-full ${DOT[st]}`} title={DOT_LABEL[st]}><span className="sr-only">{DOT_LABEL[st]}</span></li>
                    ))}
                  </ul>
                </div>
                <button onClick={() => remove(r)} aria-label={`Stop ${r.title}`} className="min-h-11 rounded-lg px-3 text-muted hover:bg-line/50">✕</button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
