'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, snapshot } from '@/lib/api'
import { buildContext, MAX_MESSAGE, MAX_MESSAGES, parseReply, toInput, type Change, type Proposal } from '@/lib/assistant'
import { formatShort, today } from '@/lib/dates'
import { authHeaders } from '@/lib/sync'
import { MicButton } from './MicButton'
import { useToast } from './Toast'

const CONSENT_KEY = 'tt-assistant-ok'

interface Turn {
  role: 'user' | 'assistant'
  content: string
  proposals?: Proposal[]
  changes?: Change[]
  applied?: boolean
}

const SUGGESTIONS = ['What should I focus on today?', 'Plan my afternoon around what is open.', 'What slipped this week?']

/**
 * Ask questions about your plan. Nothing leaves the device until you press Send, and then only the summary shown
 * under "What is shared". Suggested targets are added only when you confirm them.
 */
export default function AssistantView() {
  const toast = useToast()
  const [state, setState] = useState<'checking' | 'offline' | 'off' | 'ready'>('checking')
  const [consent, setConsent] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [context, setContext] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setConsent(localStorage.getItem(CONSENT_KEY) === '1')
    const headers = authHeaders()
    if (!headers) return setState('offline')
    fetch('/api/assistant/', { headers })
      .then(async (r) => setState(r.ok && (await r.json()).enabled ? 'ready' : 'off'))
      .catch(() => setState('off'))
  }, [])
  useEffect(() => {
    setContext(buildContext(snapshot(), today()).text)
  }, [turns.length])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [turns, busy])

  const send = async (q: string) => {
    const content = q.trim()
    const headers = authHeaders()
    if (!content || busy || !headers) return
    const next: Turn[] = [...turns, { role: 'user', content }]
    setTurns(next)
    setText('')
    setBusy(true)
    setError(null)
    try {
      const { text: shared, refs } = buildContext(snapshot(), today())
      const res = await fetch('/api/assistant/', {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ context: shared, messages: next.map(({ role, content }) => ({ role, content })) }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? 'The assistant could not answer right now.')
      const { text: reply, proposals, changes } = parseReply(body.reply, today(), refs)
      setTurns([...next, { role: 'assistant', content: reply || 'Here are some suggestions.', ...(proposals.length && { proposals }), ...(changes.length && { changes }) }])
    } catch (e) {
      setError((e as Error).message)
      setTurns(turns) // let them edit and resend
      setText(content)
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }

  /** Applies one reply's suggestions. Each change is tried on its own, so one that no longer fits does not block the rest. */
  const apply = async (i: number) => {
    const { proposals = [], changes = [] } = turns[i]
    let ok = 0
    let failed = 0
    for (const x of proposals) {
      try {
        const { date, ...input } = toInput(x)
        await api.daily.create(date, input)
        ok++
      } catch {
        failed++
      }
    }
    for (const c of changes) {
      try {
        await api.daily.update(c.id, c.kind === 'move' ? { period: c.date } : { status: 'completed' })
        ok++
      } catch {
        // The target was deleted or changed since the summary was sent.
        failed++
      }
    }
    setTurns((ts) => ts.map((t, k) => (k === i ? { ...t, applied: true } : t)))
    toast(failed ? `Applied ${ok}, ${failed} could not be applied` : `Applied ${ok} ${ok === 1 ? 'change' : 'changes'}`)
  }

  const accept = () => {
    localStorage.setItem(CONSENT_KEY, '1')
    setConsent(true)
  }

  if (state === 'checking') return <div className="h-24 animate-pulse rounded-2xl bg-line/60" />
  const full = turns.length >= MAX_MESSAGES - 1

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Assistant</h1>

      {state === 'offline' && <Notice>Connect sync first (Settings → Sync). Your passcode is what lets this device use the assistant.</Notice>}
      {state === 'off' && (
        <Notice>
          The assistant is not set up on your server. Add <code>ANTHROPIC_API_KEY</code> to its environment (see <code>.env.example</code>) and redeploy. Until then nothing is sent anywhere.
        </Notice>
      )}

      {state === 'ready' && !consent && (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
          <p className="font-medium">Before you start</p>
          <p className="text-muted">
            When you press Send, a short summary of your plan (titles, dates, times and done or open for about the next week, your habits and upcoming dates) is sent through your server to Anthropic, which writes the reply. Notes, links and your journal are never included. Nothing is stored by this app, and nothing is sent until you press Send.
          </p>
          <button onClick={accept} className="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-fg hover:opacity-90">I understand, continue</button>
        </section>
      )}

      {state === 'ready' && consent && (
        <>
          <ul className="space-y-3" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className={t.role === 'user' ? 'ml-8' : 'mr-8'}>
                <div className={`rounded-2xl p-3 text-sm whitespace-pre-wrap wrap-anywhere ${t.role === 'user' ? 'bg-accent text-accent-fg' : 'border border-line bg-surface'}`}>{t.content}</div>
                {(t.proposals || t.changes) && (
                  <div className="mt-2 rounded-2xl border border-line bg-surface p-3 text-sm">
                    <p className="font-medium">Suggested changes</p>
                    <ul className="mt-1 list-inside list-disc text-muted">
                      {t.proposals?.map((p, k) => (
                        <li key={`a${k}`}>Add {formatShort(p.date)}{p.remindAt ? ` ${p.remindAt}` : ''}: {p.title}{p.durationMin ? ` (${p.durationMin} min)` : ''}</li>
                      ))}
                      {t.changes?.map((c, k) => (
                        <li key={`c${k}`}>{c.kind === 'move' ? `Move “${c.title}” to ${formatShort(c.date)}` : `Mark “${c.title}” done`}</li>
                      ))}
                    </ul>
                    <button onClick={() => apply(i)} disabled={t.applied} className="mt-2 min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">
                      {t.applied ? 'Applied' : `Apply ${(t.proposals?.length ?? 0) + (t.changes?.length ?? 0)}`}
                    </button>
                  </div>
                )}
              </li>
            ))}
            {busy && <li className="mr-8 rounded-2xl border border-line bg-surface p-3 text-sm text-muted">Thinking…</li>}
          </ul>
          <div ref={end} />

          {turns.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="min-h-11 rounded-full bg-accent-soft px-4 text-sm text-accent">{s}</button>
              ))}
            </div>
          )}
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          {full && <p className="text-sm text-muted">This conversation is long enough. Reload the page to start a new one.</p>}

          <form onSubmit={submit} className="flex gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_MESSAGE} disabled={full} placeholder="Ask about your plan…" aria-label="Message" className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-3.5 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/30" />
            <MicButton onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} label="Speak your question" />
            <button disabled={!text.trim() || busy || full} className="rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50">Send</button>
          </form>

          <details className="rounded-2xl border border-line bg-surface p-4 text-sm">
            <summary className="cursor-pointer font-medium">What is shared</summary>
            <p className="mt-2 text-muted">This summary goes with each question. Nothing else from the app does.</p>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-line/40 p-3 text-xs whitespace-pre-wrap">{context}</pre>
          </details>
        </>
      )}
    </div>
  )
}

const Notice = ({ children }: { children: React.ReactNode }) => <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">{children}</p>
