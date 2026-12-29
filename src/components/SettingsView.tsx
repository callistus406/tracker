'use client'

import { useEffect, useRef, useState } from 'react'
import {
  askPermission,
  buildCalendar,
  loadSettings,
  notify,
  permission,
  saveSettings,
  type Permission,
  type ReminderSettings,
} from '@/lib/reminders'
import { CURRENCIES, DEFAULT_SPEND, loadSpend, saveSpend, type SpendSettings } from '@/lib/spend'
import { CATEGORIES } from '@/types'
import Link from 'next/link'
import { disablePush, enablePush, pushEnabled, pushSupported, refreshPush } from '@/lib/push'
import { syncStatus } from '@/lib/sync'
import { DEFAULT_FEEL, loadFeel, previewFeel, saveFeel, SOUNDS, type Feel } from '@/lib/feel'
import { clockOffset, DEV_KEY, devEnabled, setClockOffset } from '@/lib/dates'
import { BackupCard } from './BackupCard'
import { CalendarImportCard } from './CalendarImportCard'
import { ACCENTS, applyAccent } from '@/lib/accents'
import { DASH_CARDS, loadHidden, saveHidden, type DashCard } from '@/lib/dashboard'
import { DevPanel } from './DevPanel'
import { SyncCard } from './SyncCard'
import { PlanningCard } from './PlanningCard'
import { VoiceCard } from './VoiceCard'
import { useToast } from './Toast'

type Theme = 'system' | 'light' | 'dark'

type SlotKey = keyof ReminderSettings

const SLOTS: { key: SlotKey; label: string; hint: string }[] = [
  { key: 'morning', label: 'Morning plan', hint: 'Your targets for the day' },
  { key: 'evening', label: 'Evening check-in', hint: 'Only if something is still open' },
  { key: 'weekly', label: 'Weekly review', hint: 'Sundays: how the week went' },
  { key: 'expenses', label: 'Log expenses', hint: 'Only if nothing is logged today' },
]

const card = 'rounded-2xl border border-line bg-surface p-5'

function applyTheme(t: Theme) {
  try {
    if (t === 'system') {
      document.documentElement.removeAttribute('data-theme')
      localStorage.removeItem('tt-theme')
    } else {
      document.documentElement.dataset.theme = t
      localStorage.setItem('tt-theme', t)
    }
  } catch {}
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 before:absolute before:-inset-2 before:content-[''] rounded-full transition-colors ${on ? 'bg-accent' : 'bg-line'}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  )
}

export default function SettingsView() {
  const toast = useToast()
  const [s, setS] = useState<ReminderSettings | null>(null)
  const [perm, setPerm] = useState<Permission>('default')
  const [theme, setTheme] = useState<Theme>('system')
  const [spend, setSpend] = useState<SpendSettings>(DEFAULT_SPEND)
  const [budgetText, setBudgetText] = useState('')
  const [accent, setAccent] = useState('')
  const [hidden, setHidden] = useState<DashCard[]>([])
  const [feel, setFeel] = useState<Feel>(DEFAULT_FEEL)
  const [dev, setDev] = useState(false)
  const taps = useRef<number[]>([])
  const [push, setPush] = useState<boolean | null>(null)
  const [pushBusy, setPushBusy] = useState(false)

  useEffect(() => {
    setS(loadSettings())
    setPerm(permission())
    pushEnabled().then(setPush)
    setDev(devEnabled())
    const sp = loadSpend()
    setSpend(sp)
    setBudgetText(sp.budget ? String(sp.budget) : '')
    try {
      setTheme((localStorage.getItem('tt-theme') as Theme) || 'system')
      setAccent(localStorage.getItem('tt-accent') ?? '')
      setFeel(loadFeel())
      setHidden(loadHidden())
    } catch {}
  }, [])

  const update = async (next: ReminderSettings, turnedOn = false) => {
    setS(next)
    saveSettings(next)
    refreshPush()
    if (turnedOn && permission() === 'default') setPerm(await askPermission())
  }

  const setSlot = (key: SlotKey, patch: Partial<ReminderSettings[SlotKey]>) =>
    s && update({ ...s, [key]: { ...s[key], ...patch } }, patch.on === true)

  const togglePush = async (on: boolean) => {
    setPushBusy(true)
    try {
      if (on) await enablePush()
      else await disablePush()
      setPush(on)
      setPerm(permission())
    } catch (e) {
      toast((e as Error).message, { ms: 8000 })
    } finally {
      setPushBusy(false)
    }
  }

  const test = async () => {
    const p = await askPermission()
    setPerm(p)
    const shown = await notify('Target Tracker', 'Reminders are working.', '/settings/', 'test')
    if (!shown) toast(p === 'granted' ? 'Could not show a notification on this device.' : 'Notifications are not allowed yet.')
  }

  const addToCalendar = () => {
    const { ics, count } = buildCalendar()
    if (!count) return toast('Turn on a reminder or give a target a time first.')
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'target-tracker-reminders.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast(`Calendar file saved (${count} ${count === 1 ? 'reminder' : 'reminders'}). Open it to add to your calendar.`, { ms: 8000 })
  }

  return (
    <div className="space-y-4">
      {/* Tap the title 7 times within 3 seconds to show or hide the developer tools. */}
      <h1
        className="text-2xl font-semibold select-none"
        onClick={() => {
          const t = Date.now()
          taps.current = [...taps.current.filter((x) => t - x < 3000), t]
          if (taps.current.length < 7) return
          taps.current = []
          const on = !devEnabled()
          try {
            if (on) localStorage.setItem(DEV_KEY, '1')
            else localStorage.removeItem(DEV_KEY)
          } catch {}
          // Turning the tools off also ends time travel, which would otherwise be impossible to undo.
          if (!on && clockOffset()) {
            setClockOffset(0)
            location.reload()
          }
          setDev(on)
          toast(on ? 'Developer tools on' : 'Developer tools off')
        }}
      >
        Settings
      </h1>

      <nav aria-label="Jump to a section" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {[
          ['reminders', 'Reminders'],
          ['spending', 'Spending'],
          ['appearance', 'Appearance'],
          ['dashboard', 'Dashboard'],
          ['sync', 'Sync'],
          ['backup', 'Backup'],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted hover:bg-line/50">
            {label}
          </a>
        ))}
      </nav>

      <section className={card} aria-label="More">
        <ul className="divide-y divide-line">
          {[
            ['/recurring', 'Recurring', 'Targets and expenses that repeat on their own'],
            ['/progress', 'Progress', 'Level, streaks, badges and insights'],
            ['/year', 'Year in review', 'Your year in numbers'],
            ['/review', 'Weekly review', 'How the week went, and plan the next one'],
            ['/search', 'Search', 'Find any target or expense'],
          ].map(([href, label, hint]) => (
            <li key={href}>
              <Link href={href} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
                <span className="text-muted" aria-hidden>→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="reminders" className={card} aria-labelledby="rem">
        <h2 id="rem" className="font-semibold">Reminders</h2>
        <p className="mt-1 text-sm text-muted">
          To remind yourself about one target, open it and set “Remind me at”. These are for the daily and weekly rhythm.
        </p>

        {perm === 'unsupported' && <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">This browser can’t show notifications. Use the calendar option below.</p>}
        {perm === 'denied' && (
          <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
            Notifications are blocked. In Chrome, open the ⋮ menu → Settings → Site settings → Notifications, and allow this app.
          </p>
        )}
        {perm === 'default' && (
          <button onClick={async () => setPerm(await askPermission())} className="mt-3 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90">
            Allow notifications
          </button>
        )}

        <ul className="mt-2 divide-y divide-line">
          {s &&
            SLOTS.map(({ key, label, hint }) => (
              <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <div className="order-1 min-w-0 flex-1 basis-40">
                  <p className="font-medium">{label}</p>
                  <p className="text-xs text-muted">{hint}</p>
                </div>
                <input
                  type="time"
                  value={s[key].time}
                  disabled={!s[key].on}
                  onChange={(e) => e.target.value && setSlot(key, { time: e.target.value })}
                  aria-label={`${label} time`}
                  className="order-3 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent disabled:opacity-40 sm:order-2 sm:w-auto sm:text-sm"
                />
                <span className="order-2 sm:order-3">
                  <Switch on={s[key].on} onChange={(on) => setSlot(key, { on })} label={`${label} on or off`} />
                </span>
              </li>
            ))}
        </ul>

        {pushSupported() && push !== null && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-line p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">When the app is closed</p>
              <p className="text-xs text-muted">
                {syncStatus().connected
                  ? 'The server sends your reminders and timer alerts to this device. It must have push set up.'
                  : 'Connect sync below first: your passcode identifies this device.'}
              </p>
            </div>
            <span className={pushBusy ? 'opacity-50' : ''}>
              <Switch on={push} onChange={(on) => !pushBusy && togglePush(on)} label="Notifications when the app is closed" />
            </span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={test} className="rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50">
            Send a test
          </button>
          <button onClick={addToCalendar} className="rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-line/50">
            Add to Google Calendar
          </button>
        </div>
        <p className="mt-3 text-xs text-muted">
          Notifications appear while the app is open or running in the background. Phones can pause a closed app, so for
          alerts that never miss, use “Add to Google Calendar”: it saves a file you open once, and your calendar does the
          rest (including your timed targets).
        </p>
      </section>

      <section id="spending" className={card} aria-labelledby="spend">
        <h2 id="spend" className="font-semibold">Spending</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Currency
            <select
              value={spend.currency}
              onChange={(e) => {
                const next = { ...spend, currency: e.target.value }
                setSpend(next)
                saveSpend(next)
              }}
              className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent"
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Monthly budget <span className="font-normal text-muted">(optional)</span>
            <input
              inputMode="decimal"
              value={budgetText}
              placeholder="No budget"
              onChange={(e) => {
                const text = e.target.value
                if (!/^\d*[.,]?\d{0,2}$/.test(text)) return
                setBudgetText(text)
                const n = Number(text.replace(',', '.'))
                const next = { ...spend, budget: Number.isFinite(n) && n > 0 ? n : 0 }
                setSpend(next)
                saveSpend(next)
              }}
              className="mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent"
            />
          </label>
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer py-1 text-sm font-medium text-accent">Budget per category</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map((c) => (
              <label key={c.id} className="block text-sm font-medium">
                {c.label}
                <input
                  key={s ? 'loaded' : 'loading'}
                  inputMode="decimal"
                  defaultValue={spend.categories[c.id] ?? ''}
                  placeholder="No limit"
                  onChange={(e) => {
                    const text = e.target.value.replace(',', '.')
                    if (!/^\d*\.?\d{0,2}$/.test(text)) return
                    const n = Number(text)
                    const categories = { ...spend.categories }
                    if (n > 0) categories[c.id] = n
                    else delete categories[c.id]
                    const next = { ...spend, categories }
                    setSpend(next)
                    saveSpend(next)
                  }}
                  className="mt-1 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-3 text-base font-normal outline-none focus:border-accent"
                />
              </label>
            ))}
          </div>
        </details>
      </section>

      <section id="dashboard" className={card} aria-labelledby="dash">
        <h2 id="dash" className="font-semibold">Dashboard</h2>
        <p className="mt-1 text-sm text-muted">Choose which cards show on the home screen. Today and This week always do.</p>
        <ul className="mt-3 space-y-1">
          {DASH_CARDS.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={!hidden.includes(c.id)}
                  onChange={(e) => {
                    const next = e.target.checked ? hidden.filter((h) => h !== c.id) : [...hidden, c.id]
                    setHidden(next)
                    saveHidden(next)
                  }}
                  className="size-5 accent-[var(--accent)]"
                />
                {c.label}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <PlanningCard />

      <VoiceCard />

      <section id="appearance" className={card} aria-labelledby="look">
        <h2 id="look" className="font-semibold">Appearance</h2>
        <div className="mt-3 flex rounded-xl border border-line p-0.5 text-sm sm:inline-flex">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button
              key={t}
              aria-pressed={theme === t}
              onClick={() => {
                setTheme(t)
                applyTheme(t)
              }}
              className={`min-w-0 flex-1 rounded-lg px-3 py-2.5 capitalize sm:flex-none sm:px-4 ${theme === t ? 'bg-accent font-medium text-accent-fg' : 'text-muted hover:bg-line/50'}`}
            >
              {t}
            </button>
          ))}
        </div>

        <p className="mt-4 text-sm font-medium">Accent colour</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={accent === a.id}
              aria-label={a.label}
              title={a.label}
              onClick={() => {
                setAccent(a.id)
                applyAccent(a.id)
              }}
              className={`size-10 rounded-full border-2 ${accent === a.id ? 'border-fg' : 'border-transparent'}`}
              style={{ background: a.swatch }}
            />
          ))}
        </div>

        <p className="mt-4 text-sm font-medium">When you finish something</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
          <label className="flex items-center gap-2">
            Sound
            <select
              value={feel.sound}
              onChange={(e) => {
                const next = { ...feel, sound: e.target.value as Feel['sound'] }
                setFeel(next)
                saveFeel(next)
                previewFeel(next)
              }}
              className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent sm:text-sm"
            >
              {SOUNDS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={feel.haptics} onChange={(e) => { const next = { ...feel, haptics: e.target.checked }; setFeel(next); saveFeel(next); previewFeel(next) }} className="size-5 accent-[var(--accent)]" />
            Vibrate
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={feel.confetti} onChange={(e) => { const next = { ...feel, confetti: e.target.checked }; setFeel(next); saveFeel(next) }} className="size-5 accent-[var(--accent)]" />
            Confetti
          </label>
        </div>
      </section>

      <SyncCard />

      <BackupCard />
      <CalendarImportCard />

      {dev && <DevPanel onClose={() => setDev(false)} />}
    </div>
  )
}
