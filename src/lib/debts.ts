// Money between the user and other people, both ways: what is left on each debt, whether it is late, and totals per person.
import type { Debt } from '@/types'
import { parseISO } from './dates'
import { round2 } from './records'

/** Paid so far (received, or paid out when the user is the one who owes). */
export const paidOf = (d: Debt) => round2((d.payments ?? []).reduce((n, p) => n + p.amount, 0))
/** Still to be paid, never below zero. */
export const owedOf = (d: Debt) => Math.max(0, round2(d.amount - paidOf(d)))

/** True when the user owes the other person. */
export const isOwing = (d: Debt) => d.owing === true
/** The debts on one side: what people owe the user, or what the user owes. */
export const side = (debts: Debt[], owing: boolean) => debts.filter((d) => isOwing(d) === owing)

export type DebtState = { state: 'settled'; on: string } | { state: 'overdue'; daysLate: number } | { state: 'open' }

const dayDiff = (from: string, to: string) => Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86_400_000)

/** Settled once nothing is left; overdue once the due date has passed with something still owed. */
export function debtState(d: Debt, today: string): DebtState {
  if (owedOf(d) === 0) return { state: 'settled', on: [...(d.payments ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? d.date }
  if (d.due && d.due < today) return { state: 'overdue', daysLate: dayDiff(d.due, today) }
  return { state: 'open' }
}

export interface PersonDebts {
  person: string
  owed: number
  /** Open debts, oldest first. */
  open: Debt[]
  overdue: number
}

/** Open debts grouped by person (compared ignoring case and extra spaces), the person owing most first. */
export function byPerson(debts: Debt[], today: string): PersonDebts[] {
  const groups = new Map<string, PersonDebts>()
  for (const d of debts) {
    if (owedOf(d) === 0) continue
    const key = d.person.trim().toLowerCase().replace(/\s+/g, ' ')
    const g = groups.get(key) ?? { person: d.person.trim().replace(/\s+/g, ' '), owed: 0, open: [], overdue: 0 }
    g.owed = round2(g.owed + owedOf(d))
    g.open.push(d)
    if (debtState(d, today).state === 'overdue') g.overdue++
    groups.set(key, g)
  }
  for (const g of groups.values()) g.open.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
  return [...groups.values()].sort((a, b) => b.owed - a.owed || a.person.localeCompare(b.person))
}

/** Everything still to be paid, and how many debts are late. Pass the debts of one side. */
export const totals = (debts: Debt[], today: string) => ({
  owed: round2(debts.reduce((n, d) => n + owedOf(d), 0)),
  overdue: debts.filter((d) => debtState(d, today).state === 'overdue').length,
  people: byPerson(debts, today).length,
})
