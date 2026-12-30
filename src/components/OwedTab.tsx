'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { byPerson, debtState, isOwing, owedOf, paidOf, side, totals } from '@/lib/debts'
import { formatShort, today } from '@/lib/dates'
import { loadSpend, money } from '@/lib/spend'
import { useSnapshot } from '@/lib/useSnapshot'
import type { Debt } from '@/types'
import { parseAmount } from './ExpenseForm'
import { lifeField } from './LifeTabs'
import { useToast } from './Toast'

const btn = 'min-h-11 rounded-xl border border-line px-4 text-sm hover:bg-line/50'

/** The words for each direction, so one screen serves both "they owe me" and "I owe them". */
const WORDS = {
  mine: {
    tab: 'Owed to me',
    form: 'Someone owes me',
    lent: 'Lent on',
    pay: 'Record payment',
    payAria: (p: string) => ` from ${p}`,
    full: 'Paid in full',
    fullAria: (p: string) => ` by ${p}`,
    amountLabel: (p: string) => `Amount received from ${p}`,
    amountShort: 'Received',
    made: 'received',
    summary: (n: number) => `owed by ${n} ${n === 1 ? 'person' : 'people'}`,
    nobody: 'Nobody owes you anything right now.',
    added: (p: string, amt: string) => `${p} owes you ${amt}`,
    settled: (p: string) => `${p} has paid in full`,
    partial: (amt: string, left: string) => `${amt} received. ${left} left`,
    empty: 'Nothing here yet.',
  },
  owing: {
    tab: 'I owe',
    form: 'I owe someone',
    lent: 'Borrowed on',
    pay: 'I paid some',
    payAria: (p: string) => ` to ${p}`,
    full: 'I’ve paid it all',
    fullAria: (p: string) => ` to ${p}`,
    amountLabel: (p: string) => `Amount paid to ${p}`,
    amountShort: 'Paid',
    made: 'paid',
    summary: (n: number) => `owed to ${n} ${n === 1 ? 'person' : 'people'}`,
    nobody: 'You don’t owe anyone anything right now.',
    added: (p: string, amt: string) => `You owe ${p} ${amt}`,
    settled: (p: string) => `You’ve paid ${p} in full`,
    partial: (amt: string, left: string) => `${amt} paid. ${left} left`,
    empty: 'Nothing here yet.',
  },
} as const

/** Money between you and other people, both ways: who owes you, who you owe, what has been paid, and what is late. */
export function OwedTab() {
  const toast = useToast()
  const snap = useSnapshot()
  const [which, setWhich] = useState<'mine' | 'owing'>('mine')
  const [person, setPerson] = useState('')
  const [amountText, setAmountText] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(today())
  const [due, setDue] = useState('')
  const [editing, setEditing] = useState<Debt | null>(null)
  const [paying, setPaying] = useState<{ id: string; amount: string; date: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const day = today()
  const cur = loadSpend().currency
  const fmt = (n: number) => money(n, cur)
  const w = WORDS[which]
  const owing = which === 'owing'

  const all = snap?.debts ?? []
  const mine = useMemo(() => side(all, false), [all])
  const theirs = useMemo(() => side(all, true), [all])
  const debts = owing ? theirs : mine
  const people = useMemo(() => byPerson(debts, day), [debts, day])
  const sumMine = totals(mine, day)
  const sumOwing = totals(theirs, day)
  const net = Math.round((sumMine.owed - sumOwing.owed) * 100) / 100
  const settled = debts.filter((d) => owedOf(d) === 0)
  const names = [...new Set(debts.map((d) => d.person.trim()))].sort()

  /** Runs a change; shows the error and gives back undefined if it is refused. */
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError((e as Error).message)
      return undefined
    }
  }
  const lastPayment = (d: Debt) => d.payments![d.payments!.length - 1]

  const reset = () => {
    setEditing(null)
    setPerson('')
    setAmountText('')
    setNote('')
    setDate(today())
    setDue('')
  }
  const choose = (next: 'mine' | 'owing') => {
    setWhich(next)
    setPaying(null)
    setError(null)
    reset()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = parseAmount(amountText)
    if (!amount) return setError('Enter an amount greater than 0')
    const ok = await run(() =>
      editing
        ? api.debts.update(editing._id, { person, amount, note, due: due || null })
        : api.debts.create({ person, amount, note, date, ...(due && { due }), ...(owing && { owing: true }) }),
    )
    if (ok) {
      toast(editing ? 'Saved' : w.added(person.trim(), fmt(amount)))
      reset()
    }
  }

  const edit = (d: Debt) => {
    setEditing(d)
    setPerson(d.person)
    setAmountText(String(d.amount))
    setNote(d.note)
    setDate(d.date)
    setDue(d.due ?? '')
    setError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const startPay = (d: Debt) => setPaying({ id: d._id, amount: String(owedOf(d)), date: today() })
  const savePay = async (d: Debt) => {
    if (!paying) return
    const amount = parseAmount(paying.amount)
    if (!amount) return setError('Enter an amount greater than 0')
    const after = await run(() => api.debts.addPayment(d._id, amount, paying.date))
    if (after) {
      setPaying(null)
      const left = owedOf(after)
      toast(left <= 0 ? w.settled(d.person) : w.partial(fmt(amount), fmt(left)), { action: { label: 'Undo', onClick: () => void api.debts.removePayment(d._id, lastPayment(after).id) } })
    }
  }
  const payInFull = async (d: Debt) => {
    const after = await run(() => api.debts.addPayment(d._id, owedOf(d)))
    if (after) toast(w.settled(d.person), { action: { label: 'Undo', onClick: () => void api.debts.removePayment(d._id, lastPayment(after).id) } })
  }
  const remove = async (d: Debt) => {
    await api.debts.remove(d._id)
    toast(isOwing(d) ? `Deleted what you owed ${d.person}` : `Deleted ${d.person}’s debt`, { action: { label: 'Undo', onClick: () => void api.debts.restore(d) } })
  }
  const removePayment = async (d: Debt, id: string) => {
    const gone = d.payments?.find((p) => p.id === id)
    if (!gone) return
    if (await run(() => api.debts.removePayment(d._id, id))) toast('Payment removed', { action: { label: 'Undo', onClick: () => void api.debts.addPayment(d._id, gone.amount, gone.date) } })
  }

  const dueText = (d: Debt) => {
    const s = debtState(d, day)
    if (s.state === 'overdue') return <span className="font-medium text-danger">{s.daysLate} {s.daysLate === 1 ? 'day' : 'days'} late · was due {formatShort(d.due!)}</span>
    return d.due ? <>due {formatShort(d.due)}</> : <>no due date</>
  }
  const lentWord = owing ? 'borrowed' : 'lent'
  const aboutDebt = (d: Debt) => (isOwing(d) ? `what you owe ${d.person}` : `${d.person}’s debt`)

  const row = (d: Debt) => (
    <li key={d._id} className="space-y-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 wrap-anywhere font-medium">{d.note || `${owing ? 'Borrowed' : 'Lent'} ${formatShort(d.date)}`}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{fmt(owedOf(d))}</span>
          {paidOf(d) > 0 && <span className="text-xs text-muted"> left of {fmt(d.amount)}</span>}
        </span>
      </div>
      <p className="text-xs text-muted">
        {d.note && <>{lentWord} {formatShort(d.date)} · </>}
        {dueText(d)}
      </p>
      {paying?.id === d._id ? (
        <form onSubmit={(e) => { e.preventDefault(); void savePay(d) }} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-28 text-xs font-medium">
            {w.amountShort}
            <input inputMode="decimal" value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} aria-label={w.amountLabel(d.person)} className={lifeField} />
          </label>
          <label className="min-w-0 flex-1 basis-36 text-xs font-medium">
            On
            <input type="date" max={today()} value={paying.date} onChange={(e) => setPaying({ ...paying, date: e.target.value })} className={lifeField} />
          </label>
          <button className="min-h-12 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">Save</button>
          <button type="button" onClick={() => setPaying(null)} className={`${btn} min-h-12`}>Cancel</button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {owedOf(d) > 0 && (
            <>
              <button onClick={() => startPay(d)} className={btn}>{w.pay}<span className="sr-only">{w.payAria(d.person)}</span></button>
              <button onClick={() => payInFull(d)} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90">{w.full}<span className="sr-only">{w.fullAria(d.person)}</span></button>
            </>
          )}
          <button onClick={() => edit(d)} className={btn}>Edit<span className="sr-only"> {aboutDebt(d)}</span></button>
          <button onClick={() => remove(d)} className={`${btn} text-danger`}>Delete<span className="sr-only"> {aboutDebt(d)}</span></button>
        </div>
      )}
      {d.payments && d.payments.length > 0 && (
        <details className="text-xs text-muted">
          <summary className="min-h-8 cursor-pointer">{d.payments.length} {d.payments.length === 1 ? 'payment' : 'payments'} {w.made}</summary>
          <ul className="mt-1 space-y-1">
            {d.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <span>{fmt(p.amount)} on {formatShort(p.date)}</span>
                <button onClick={() => removePayment(d, p.id)} aria-label={`Remove the ${fmt(p.amount)} payment from ${formatShort(p.date)}`} className="min-h-8 rounded-lg px-2 hover:bg-line/50">✕</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )

  const summaryLine = (label: string, sum: ReturnType<typeof totals>, text: (n: number) => string) =>
    sum.owed === 0 ? null : (
      <div>
        <p className="text-sm text-muted">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{fmt(sum.owed)}</p>
        <p className="text-sm text-muted">
          {text(sum.people)}
          {sum.overdue > 0 && <> · <span className="font-medium text-danger">{sum.overdue} late</span></>}
        </p>
      </div>
    )

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Keep track of money people owe you and money you owe, record what is paid, and see what is late. Amounts are shown in your currency from Settings.</p>

      {snap && (
        <section aria-labelledby="owed-sum" className="rounded-2xl border border-line bg-surface p-4">
          <h2 id="owed-sum" className="sr-only">Summary</h2>
          {sumMine.owed === 0 && sumOwing.owed === 0 ? (
            <p className="text-sm text-muted">No money is owed either way right now.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {summaryLine('Owed to you', sumMine, WORDS.mine.summary) ?? <p className="text-sm text-muted">{WORDS.mine.nobody}</p>}
              {summaryLine('You owe', sumOwing, WORDS.owing.summary) ?? <p className="text-sm text-muted">{WORDS.owing.nobody}</p>}
            </div>
          )}
          {sumMine.owed > 0 && sumOwing.owed > 0 && (
            <p className="mt-3 border-t border-line pt-3 text-sm" data-testid="net">
              {net === 0 ? 'You are even.' : net > 0 ? <>Net: you are owed <span className="font-semibold">{fmt(net)}</span>.</> : <>Net: you owe <span className="font-semibold">{fmt(-net)}</span>.</>}
            </p>
          )}
        </section>
      )}

      <div role="group" aria-label="Which debts" className="flex gap-1">
        {(['mine', 'owing'] as const).map((k) => (
          <button
            key={k}
            aria-pressed={which === k}
            onClick={() => choose(k)}
            className={`min-h-11 flex-1 rounded-full px-4 text-sm sm:flex-none ${which === k ? 'bg-accent font-medium text-accent-fg' : 'bg-accent-soft text-accent'}`}
          >
            {WORDS[k].tab}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-label={editing ? 'Edit debt' : 'Add a debt'}>
        <h2 className="text-sm font-semibold">{editing ? `Editing ${isOwing(editing) ? `what you owe ${editing.person}` : `${editing.person}’s debt`}` : w.form}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Who
            <input value={person} maxLength={80} list="owed-people" onChange={(e) => setPerson(e.target.value)} placeholder="Ada" className={lifeField} />
            <datalist id="owed-people">{names.map((n) => <option key={n} value={n} />)}</datalist>
          </label>
          <label className="block text-sm font-medium">
            Amount
            <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="2500" className={lifeField} />
          </label>
        </div>
        <label className="block text-sm font-medium">
          What for <span className="font-normal text-muted">(optional)</span>
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Dinner, rent share…" className={lifeField} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            {w.lent}
            <input type="date" max={today()} value={date} disabled={!!editing} onChange={(e) => setDate(e.target.value)} className={`${lifeField} disabled:opacity-60`} />
          </label>
          <label className="block text-sm font-medium">
            Due <span className="font-normal text-muted">(optional)</span>
            <input type="date" min={date} value={due} onChange={(e) => setDue(e.target.value)} className={lifeField} />
          </label>
        </div>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button disabled={!person.trim() || !amountText.trim()} className="min-h-12 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">{editing ? 'Save changes' : 'Add'}</button>
          {editing && <button type="button" onClick={reset} className={`${btn} min-h-12`}>Cancel</button>}
        </div>
      </form>

      {snap && people.length === 0 && settled.length === 0 && <p className="rounded-2xl border border-dashed border-line py-10 text-center text-sm text-muted">{w.empty}</p>}

      <ul className="space-y-3">
        {people.map((p) => (
          <li key={p.person.toLowerCase()} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="min-w-0 wrap-anywhere font-semibold">{p.person}</h3>
              <span className="tabular-nums font-semibold">{fmt(p.owed)}</span>
            </div>
            {p.overdue > 0 && <p className="text-xs font-medium text-danger">{p.overdue} late</p>}
            <ul className="mt-1 divide-y divide-line">{p.open.map(row)}</ul>
          </li>
        ))}
      </ul>

      {settled.length > 0 && (
        <details className="rounded-2xl border border-line bg-surface p-4">
          <summary className="min-h-8 cursor-pointer text-sm font-medium">Settled ({settled.length})</summary>
          <ul className="mt-2 divide-y divide-line">
            {settled.map((d) => (
              <li key={d._id} className="space-y-1 py-3">
                <p className="wrap-anywhere text-sm"><span className="font-medium">{d.person}</span> · {fmt(d.amount)}{d.note ? ` · ${d.note}` : ''}</p>
                <p className="text-xs text-muted">paid {(() => { const s = debtState(d, day); return s.state === 'settled' ? formatShort(s.on) : '' })()}</p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => remove(d)} className={`${btn} text-danger`}>Delete<span className="sr-only"> {aboutDebt(d)} (settled)</span></button>
                </div>
                {d.payments && d.payments.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted">
                    {d.payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span>{fmt(p.amount)} on {formatShort(p.date)}</span>
                        <button onClick={() => removePayment(d, p.id)} aria-label={`Remove the ${fmt(p.amount)} payment from ${formatShort(p.date)} so it is owed again`} className="min-h-8 rounded-lg px-2 hover:bg-line/50">✕</button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
