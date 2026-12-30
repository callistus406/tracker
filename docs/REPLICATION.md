# Replication guide

A spec for an AI agent (or person) to rebuild Target Tracker from scratch. Read [README.md](../README.md) first for the overview, data model and sync protocol; this file adds build order, behaviour rules and design decisions. Where it says "see file X", X is the reference implementation.

## 1. Stack and scaffolding
- Next.js (App Router, `src/` dir, `@/*` → `src/*` alias), React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/postcss`), `mongodb` driver. Nothing else: no state library, no UI kit, no test runner, no ORM.
- `next.config.ts`: `trailingSlash: true`. This Next.js version has breaking changes; read `node_modules/next/dist/docs/` before writing framework code.
- Every screen is a `'use client'` component rendered from a static page. The only server code is `src/app/api/sync/route.ts`.
- Env vars: `MONGODB_URI`, `MONGODB_DB` (default `target_tracker`), `APP_PASSCODE` (≥ 12 chars). All optional; without them the app is on-device only.

## 2. Build order
1. `src/types.ts` – `Status`, `STATUS_LABEL`, `STATUSES`, `DailyTarget`, `WeeklyTarget`, `Summary`, `CATEGORIES` (food, transport, bills, shopping, health, fun, other), `Expense`.
2. `src/lib/dates.ts` – local-time `YYYY-MM-DD` helpers: `toISO`, `parseISO`, `isValidISO`, `today`, `addDays`, `weekStartOf` (Monday), `weekEndOf`, `weekNumber` (ISO), `formatLong/Short/Range`. Never use UTC for calendar days.
3. `src/lib/records.ts` – `Kind` (`daily|weekly|expenses`), `SyncRecord`, `recordKey`, and `cleanItem`/`cleanRecord`: whitelist fields, clamp lengths, normalise timestamps to ISO, reject bad dates, force `weekEndDate = weekStart + 6`. Used for backups, sync requests **and** sync responses (all untrusted).
4. `src/lib/api.ts` – the data layer (section 3).
5. Hooks: `useTargets` (load, add/edit/optimistic status/delete-with-undo), `useExpenses`, `useSyncVersion` (bumps when sync pulls changes so views reload).
6. UI: `globals.css` tokens, root layout, `(app)` layout with `Nav`, then screens (section 5).
7. `lib/sync.ts` + `SyncRunner` + `api/sync/route.ts` + `lib/server/mongo.ts`.
8. `lib/reminders.ts` + `ReminderRunner`; `lib/spend.ts`; backup card; sync card.
9. PWA: `manifest.ts`, `public/sw.js`, `PwaSupport` (register SW in production only, install button), icons.

## 3. Data layer rules ([src/lib/api.ts](../src/lib/api.ts))
- One `localStorage` key `tt-data-v1` holds `{ daily[], weekly[], expenses[], deleted{} }`. Read-modify-write the whole object each time; every public method is `async` (so a network backend could replace it) and throws `Error` with a user-facing message.
- After each write dispatch `window` event `tt-changed`; hooks, `SyncRunner` listen to it. Writes fail loudly if storage is full.
- IDs are `crypto.randomUUID()`. `createdAt`/`updatedAt` are ISO strings.
- **`stamp(prev)`** = `max(now, prev + 1ms)`. Used on every update/delete so an edit always sorts after the previous version even if another device's clock is ahead.
- **Delete** removes the item and writes a tombstone `deleted["kind:id"] = {kind,id,at}`; tombstones sync as `data: null` records so deletes don't resurrect.
- Validation: title 1–200 chars, description ≤ 1000, status ∈ enum, `remindAt` matches `HH:MM` 24h, weekly period must be a Monday, expense amount > 0 and ≤ 1e9 (rounded to 2 decimals), expense note ≤ 200, category in enum.
- Targets are updated/moved by changing `date` / `weekStartDate` (`weekEndDate` follows).
- `api.history.daily(from?, to?)` / `.weekly()` return `Summary[]` per period, newest first; `percent` = completed/total rounded to 1 decimal.
- **Backup**: `{app:'target-tracker', version:1, exportedAt, daily, weekly, expenses}`. Import validates with `cleanItem`, merges by id (backup wins), re-stamps items as new edits and clears matching tombstones, so sync keeps restored items.
- **Sync apply**: for each remote record newer than the local copy (string compare of ISO `updatedAt`), replace/remove the item and update tombstones; write with `notify:false` and let `sync.ts` fire its own event.
- Call `navigator.storage.persist()` once to avoid eviction.

## 4. Sync behaviour ([src/lib/sync.ts](../src/lib/sync.ts), [SyncRunner](../src/components/SyncRunner.tsx))
- Passcode stored in `localStorage['tt-passcode']`; sent as `Authorization: Bearer ${encodeURIComponent(code)}`. Server compares SHA-256 digests with `timingSafeEqual` against `encodeURIComponent(APP_PASSCODE)`.
- `tt-synced` is a map `recordKey → updatedAt` of what the server returned last time; only records differing from it are uploaded (batches of 500; always at least one request so remote changes arrive).
- Single-flight: calls during a run set an `again` flag and trigger one more pass. Status (`connected/busy/last/error`) is broadcast with event `tt-sync-status`; pulled changes with `tt-pulled`.
- Triggers: on app open, 1 s after any `tt-changed`, on `online`, when the tab becomes visible, and every 60 s while visible.
- Server upsert is one `bulkWrite` of `updateOne` with an aggregation-pipeline update: `$replaceWith` the new doc only if `$gt: [incoming.updatedAt, existing.updatedAt ?? '']`, else keep `$$ROOT`; `upsert: true`, `ordered: false`. `_id` = `kind:id`. Response is the entire collection (no `_id`). Mongo client is cached on `globalThis` (dev hot reload) and reset on connect failure.
- Errors: 503 when passcode unset/short or DB down, 401 wrong passcode, 413 > 4 MB, 400 malformed or any record fails `cleanRecord`. Never leak internals; log server-side.

## 5. Screens and UX behaviour
Layout: sidebar (`md:` and up, w-60, includes Settings and install button) vs. bottom tab bar on mobile; content is `max-w-3xl`, padded for `env(safe-area-inset-bottom)`. Routes: `/` Dashboard, `/daily`, `/weekly`, `/expenses`, `/history`, `/settings`.

- **Daily / Weekly** share `TargetsPage`. The period comes from `?date=` (daily) or `?week=` (weekly) and navigation uses `history.pushState` (instant, no network). Shows heading, `PeriodNav` (prev / next / "Today" or "This week" / native date picker), a `WeekStrip` of per-day completion for daily, `ProgressCard`, filter pills (All / To do / Done), a quick-add input ("Add a target…") and an add/edit form (`TargetForm`: title, note, 3-way status radio, daily-only reminder time, and a period picker to place the target on another day/week).
  - Item actions: tap checkbox to complete, start (→ in progress), edit, "Move to tomorrow / next week" and "Move to yesterday / last week" (`TargetsPage.move(id, to, stopCarry)`: an open target moved into the past also gets `carry: false`, otherwise carry-over would move it straight back to today; the toast says so), delete with a 5 s **Undo** toast (delete is hidden optimistically, committed after the timer).
  - **Copy over**: offered when the previous period has unfinished targets; copies those not already present (title match, case-insensitive). Nothing ever carries over automatically.
  - Horizontal swipe changes day/week. Overdue chip for today's targets whose `remindAt` has passed (re-render each minute).
- **Dashboard**: a card each for today and this week (percent, bar, open targets with quick check-off, link in), expenses-this-month summary vs budget, and nudges (no backup yet / sync status / reminders off).
- **History**: Daily/Weekly tabs; stats (daily: day streak where a day still in progress doesn't break it, last-7-days %, completed; weekly: weeks fully done, last-4-weeks %, completed); list of periods with progress bars linking to that period.
- **Expenses**: month navigator, inline add form (amount, category chips, note, date; the last category is remembered in `tt-last-category`), totals, budget bar, per-category breakdown that doubles as a filter, entries grouped by day with day totals, edit/delete, CSV export (`date,category,note,amount`).
- **Settings**: Reminders (4 slots with on/off + time, notification permission, calendar export), Spending (currency from a fixed list of 15, monthly budget), Appearance (System/Light/Dark stored in `tt-theme`), Backup & restore card, Sync card (passcode connect/disconnect, last sync, error).
- `Toast` provider offers `toast(msg, {ms, action})`; all errors surface as toasts or inline `text-danger`.

## 6. Reminders ([src/lib/reminders.ts](../src/lib/reminders.ts))
- Slots: morning 08:00, evening 20:00, weekly (Sunday) 18:00, expenses 21:00, all off by default. Per-target reminders use the target's `remindAt`.
- `dueReminders(now)` is a pure function over a snapshot: an item is due once `now ≥ time` and no more than 180 min late. Evening fires only if open targets remain; expenses only if none logged today; weekly only on Sunday. Each has a stable id (`morning:<day>`, `t:<id>:<time>`, …).
- `ReminderRunner` ticks every 20 s and on focus/visibility, skips ids in `tt-fired-v1` (reset daily), shows a system notification via the service worker/Notification API, falls back to a toast if visible, and un-marks the id if nobody could see it.
- Calendar export builds an `.ics` (CRLF, escaped text, 10-minute events with a `VALARM` at start; daily/weekly slots repeat via `RRULE`, plus upcoming timed targets).

## 7. Design system ([globals.css](../src/app/globals.css))
- CSS variables `--page --surface --line --fg --muted --accent --accent-fg --accent-soft --warn --warn-soft --danger`, exposed to Tailwind via `@theme inline` as `bg-page`, `bg-surface`, `border-line`, `text-fg`, `text-muted`, `text-accent`, etc.
- Light: page `#f6f7f9`, surface `#fff`, accent emerald `#047857`. Dark: page `#0b0f14`, surface `#141a21`, accent `#34d399`. Dark applies via `prefers-color-scheme` unless `data-theme="light|dark"` is set on `<html>`; an inline script in `<head>` applies the saved `tt-theme` before first paint.
- Look: rounded-2xl bordered cards (`border-line bg-surface p-4`), `text-base` inputs (avoid iOS zoom), 2 px accent focus outline, `touch-action: manipulation`, reduced-motion respected, no horizontal overflow (`overflow-x: clip`). Status colours: not started = neutral `line`, in progress = `warn`, completed = `accent`.
- Mobile first: `min-h-dvh`, `viewportFit: 'cover'`, `themeColor` per colour scheme, `appleWebApp` capable.

## 8. PWA ([public/sw.js](../public/sw.js))
- Pre-cache all page URLs (`/ /daily/ /weekly/ /history/ /settings/ /expenses/`) and the `/_next/static/...` URLs found in their HTML, plus manifest and icons. `skipWaiting` on install, `clients.claim` on activate, delete caches whose name ≠ `shell-<VERSION>`.
- Fetch: GET same-origin only; navigations stale-while-revalidate (`ignoreSearch`, so `?date=` pages reuse the cached shell, falling back to `/`); `/_next/static/` and `/icons/` cache-first; everything else stale-while-revalidate. `/api/*` POSTs are never intercepted.
- `notificationclick` focuses an open window and navigates to the notification's `data.url`, or opens one.
- **Bump `VERSION` whenever a release changes cached assets.** Manifest: standalone, portrait, start `/`, icons 192/512 + maskable 512, shortcuts "Today" and "This week". Icons live in `public/icons` (`apple-touch-icon.png` too).

## 9. localStorage keys (all prefixed `tt-`)
`data-v1`, `passcode`, `synced`, `last-sync`, `reminders-v1`, `fired-v1`, `spend-v1`, `theme`, `last-backup`, `last-category`. Only `data-v1` is synced; the rest are per device.

## 10. Verification checklist
- Create/edit/move/delete (with undo) a daily and a weekly target; progress and week strip update immediately.
- Reload offline (DevTools → Offline) on every route after one online visit.
- Two browsers with the same passcode: edit the same item on both, newer wins; delete on one disappears on the other; restore a backup after deletion and confirm it survives sync.
- Wrong passcode → 401 message; unset `APP_PASSCODE` → "Sync is not set up".
- Reminders: set a time one minute ahead and confirm notification/toast, and that it doesn't fire twice.
- Dark/light/system theme with no flash on reload; layouts at ~375 px and ≥ 1024 px with no horizontal scroll.
- `npm run build` passes type-checking.

---

# Module reference

Every source file, what it exports, and how it works. Paths are under `src/` unless noted. Sections 1–10 above explain the rules; this one is the file-by-file map.

## Dependency map
```
types.ts ─┐
dates.ts ─┼─> records.ts ─> api.ts ─┬─> sync.ts ──> SyncRunner / SyncCard / useSyncVersion
          │                         ├─> useTargets / useExpenses ─> *View components
          │                         └─> reminders.ts ─> ReminderRunner / SettingsView
records.ts + server/mongo.ts ─> app/api/sync/route.ts
```
Events on `window` are the only cross-module bus: `tt-changed` (local write, from `api.ts`), `tt-pulled` (sync brought in data, from `sync.ts`), `tt-sync-status` (sync busy/error/last changed, from `sync.ts`).

## App shell (`app/`)
| File | What it does |
| --- | --- |
| `app/layout.tsx` | Root layout. Exports `metadata` (title, Apple web-app capable, icons) and `viewport` (`viewportFit: cover`, per-scheme `themeColor`). Inline `<head>` script copies `localStorage['tt-theme']` to `<html data-theme>` before paint. Body wraps `children` in `ToastProvider` and mounts three invisible runners: `ServiceWorker`, `ReminderRunner`, `SyncRunner`. Imports `globals.css`. |
| `app/(app)/layout.tsx` | Chrome for all screens: desktop sidebar (`Nav variant="sidebar"` + `InstallButton`), `<main>` (max-w-3xl, bottom padding for the tab bar), mobile bottom tabs (`Nav variant="tabs"`). |
| `app/(app)/page.tsx`, `daily/`, `weekly/`, `expenses/`, `history/`, `settings/` | One-line pages rendering `DashboardView`, `DailyView`, `WeeklyView`, `ExpensesView`, `HistoryView`, `SettingsView`. Daily and weekly are wrapped in `<Suspense>` because they call `useSearchParams`. |
| `app/api/sync/route.ts` | The only server endpoint, `POST` (see section 4). Helpers: `authorized` (SHA-256 + `timingSafeEqual`), `upsert` (atomic keep-newer pipeline), `fail`. |
| `app/manifest.ts` | Static web manifest (`force-static`). |
| `app/globals.css` | Tailwind import, colour tokens, theme overrides, base resets (section 7). |

## Core library (`lib/`)
| File | Exports | How it works |
| --- | --- | --- |
| `types.ts` | `Status`, `STATUS_LABEL`, `STATUSES`, `Target`, `DailyTarget`, `WeeklyTarget`, `Summary`, `CATEGORIES`, `Category`, `CATEGORY_LABEL`, `Expense` | Pure types/constants. `STATUSES` is derived from `STATUS_LABEL` keys so the enum and labels cannot drift. |
| `lib/dates.ts` | `toISO`, `parseISO`, `isValidISO`, `today`, `addDays`, `weekStartOf`, `weekEndOf`, `currentWeekStart`, `weekNumber`, `formatLong/Short/Range` | Local-time calendar-day strings. `parseISO` builds a local `Date` (never `new Date('YYYY-MM-DD')`, which is UTC). `isValidISO` round-trips to reject `2026-02-31`. `weekStartOf` returns the Monday. `weekNumber` is ISO-8601 (Thursday decides the year). `formatRange` collapses shared month/year ("Dec 7 – 13, 2026"). |
| `lib/records.ts` | `KINDS`, `Kind`, `Item`, `SyncRecord`, `recordKey`, `round2`, `isMonday`, `cleanItem`, `cleanRecord` | The trust boundary shared by browser and server. `cleanItem` rebuilds an object from whitelisted fields only (ids ≤ 100 chars, title ≤ 200, note ≤ 1000/200, bad category → `other`, missing `updatedAt` → `createdAt`, weekly end recomputed). `cleanRecord` additionally requires `data._id === id` and stamps `data.updatedAt` with the record's `updatedAt`; `data: null` is a delete. Returns `null` for anything unusable. |
| `lib/api.ts` | `api` (`daily`, `weekly`, `expenses`, `history`), `CHANGED_EVENT`, `snapshot`, `exportData`, `importData`, `lastBackup`, `hasData`, `localRecords`, `applyRemote`, `requestPersistence`, types `TargetInput`, `UpdateInput`, `ExpenseInput`, `BackupInfo` | See section 3. `collection(c)` is one generic factory producing `list/create/update/remove` for both daily and weekly, parameterised by `field(c)` (`date` or `weekStartDate`). `summarize` groups by period, counts completed/in-progress, sorts keys descending. `readDB` is defensive (corrupt JSON → empty DB). |
| `lib/sync.ts` | `syncNow`, `syncStatus`, `connect`, `disconnect`, `SYNCED_EVENT`, `STATUS_EVENT`, type `SyncStatus` | Client half of sync (section 4). `connect` stores the passcode, clears `tt-synced` (forces full re-upload) and syncs. `disconnect` removes passcode/synced/last-sync but keeps all data. After a response, if the passcode was changed/removed mid-flight the result is discarded. |
| `lib/server/mongo.ts` | `records()`, type `RecordDoc` | Lazily connects (8 s server-selection timeout), caches the promise on `globalThis`, deletes the cache on failure so the next request retries. Collection `records` in `MONGODB_DB`. Server-only; never import from client code. |
| `lib/reminders.ts` | `loadSettings`, `saveSettings`, `anyEnabled`, `dueReminders`, `wasFired`, `markFired`, `unmarkFired`, `permission`, `askPermission`, `notify`, `buildCalendar`, `DEFAULT_SETTINGS` | Section 6. `notify` prefers `registration.showNotification` (works on Android when the page is backgrounded) and falls back to `new Notification`; returns `false` if permission isn't granted so the caller can show a toast. `askPermission` is called inside a user gesture (form submit, toggle, button). |
| `lib/spend.ts` | `CURRENCIES`, `DEFAULT_SPEND`, `loadSpend`, `saveSpend`, `money`, `monthKey`, `monthBounds`, `addMonths`, `formatMonth`, `formatDay`, `sumOf`, `byCategory`, `byDay`, `csvOf` | Settings in `tt-spend-v1`. `money` uses `Intl.NumberFormat` with a plain fallback for unknown currency codes. Month maths goes through local `Date`s. Sums are rounded to 2 decimals to avoid float drift. `byDay` relies on input already being newest-first. `csvOf` quotes notes and doubles embedded quotes. |
| `lib/useTargets.ts` | `useTargets(adapter, key)`, types `Adapter`, `TargetsApi` | Loads one period via `adapter.list(key)`, reloading when `key` or the sync version changes; a `stale` flag drops out-of-order responses. Returns `{items, loading, error, setError, reload, add, edit, setStatus, softDelete}`. `add(v, period?)` only appends locally if the target landed in this period; `edit` with a different `period` removes it from the list; `setStatus` is optimistic with rollback; `softDelete(id)` hides the item, schedules the real delete in 5 s, and returns an `undo` function. A `pending` map hides soft-deleted ids from reloads, and unmount/period change flushes pending deletes immediately. |
| `lib/useExpenses.ts` | `useExpenses(from, to)` | Same pattern as `useTargets` for a date range, keeping the list sorted newest-first. |
| `lib/useSyncVersion.ts` | `useSyncVersion()` | Counter incremented on each `tt-pulled`; include it in effect deps to reload after a sync. |

## Components (`components/`)
**Screens (client components, one per route)**
| File | Behaviour |
| --- | --- |
| `DashboardView` | Greeting by hour (<12 morning, <18 afternoon, else evening). Local `Card` component renders a period's percent, `ProgressBar`, up to 4 open targets with a complete-checkbox and "+ N more", empty/loading/error states, and a link in. Two cards (today from `useTargets(api.daily, today)`, this week) plus a Spending card (month total, optional budget bar, "N left/over", today's spend). Banners: back-up reminder (not connected to sync, has data, last backup > 14 days or never; links `/settings#backup`) and a dismissible "Get reminders" nudge (no reminder enabled and `tt-nudge-reminders` unset). Mobile shows a Settings icon in the header (Settings isn't a tab). |
| `DailyView` | Reads `?date=` (validated; default today). `go(d)` uses `history.pushState` (omits the param for today). Fetches per-day totals for the visible week via `api.history.daily(weekStart, weekEnd)` (re-run when the list length or sync version changes) and overlays live numbers for the open day. Passes heading, `PeriodNav`, `WeekStrip` into `TargetsPage`. |
| `WeeklyView` | Reads `?week=`; any date is snapped to its Monday. Heading shows ISO week number and range. Steps by 7 days. No strip. |
| `TargetsPage` | The shared list screen (generic over target type). State: open form, filter (`all|todo|done`), quick-add text. Features: error banner with Retry; `ProgressCard`; **Copy over** banner computed from the previous period's unfinished targets minus title matches; quick-add input (Enter adds; sliders button opens the full form prefilled with the typed title); filter pills with counts; loading skeleton / empty state / filtered-empty message; list of `TargetItem`; `TargetForm` modal. Actions: `save` (create in chosen period or edit, toast if it moved), `move` to next day/week, `remove` (soft delete + Undo toast), toggle (vibrates 12 ms when completing). Swipe: horizontal travel > 90 px with vertical < 50 px steps the period (ignored while the form is open). Re-renders every minute so overdue chips update; a reminder is overdue when `isToday`, not completed and `remindAt < now HH:MM`. |
| `HistoryView` | Tabs Daily/Weekly; loads `api.history[tab]()` (reload on sync); `stats()` computes the three summary tiles (section 5); list items link to `/daily?date=…` or `/weekly?week=…`. |
| `ExpensesView` | Month state (`YYYY-MM`) with `PeriodNav`; `useExpenses(from,to)`. Summary card (total, budget bar that turns `bg-danger` when over, average per day = total ÷ days elapsed, 0 for future months). Inline add form (amount, date, `CategoryChips`, note); the chosen category persists in `tt-last-category`; adding to another month shows a toast. Category list is sorted by total, shows % of month and bars scaled to the top category, and clicking toggles a filter. Day groups with totals; each row opens `ExpenseForm`. "Export all as CSV" downloads every expense (not just the month). |
| `SettingsView` | Reminder slots (`Switch` + time input; enabling the first one requests notification permission), permission state messages (unsupported / denied with Chrome instructions / default with an Allow button), "Send a test" and "Add to Google Calendar" (`.ics` download), currency select and budget field (digits only, ≤ 2 decimals, saved on every change), theme segmented control (`applyTheme` sets/removes `data-theme` and `tt-theme`), then `SyncCard` and `BackupCard`. Section ids `rem`, `spending`, `backup`, `sync` are deep-link targets. |

**Building blocks**
| File | Behaviour |
| --- | --- |
| `Nav` | `NAV` array of 6 entries; Settings is `sidebarOnly`. Active = exact match for `/`, prefix match otherwise. Sidebar variant: labelled rows. Tabs variant: fixed bottom bar, 5 columns, 56 px min height, hidden at `md:`. |
| `PeriodNav` | Prev / Next / "current" (disabled when already current) buttons plus a calendar button that calls `showPicker()` on a visually hidden `<input type="date">`. Reused for days, weeks and months. |
| `WeekStrip` | 7 tab buttons (weekday, day number, mini progress bar, `done/total` or –); today's weekday label is accent-coloured; selected day has accent border. |
| `TargetItem` | One row: `TargetCheck`, title/note (click to edit; completed = muted strikethrough), chips (In progress, Start, reminder time with "· overdue"), and an overflow menu (Edit, move label, Delete). The menu closes on outside pointer/Escape and opens upward when < 220 px remain below the button. |
| `TargetCheck` | 24 px circle button: empty, in-progress (warn ring + dot), or filled accent with a check; `aria-pressed`. |
| `TargetForm` | Bottom-sheet on mobile / centred dialog on `sm:`. Fields: title (≤ 200), note (≤ 1000), `StatusControl`, date (for weeks: "pick any date", shows "Week N · range", warns "will move out of this day/week" if the period differs), reminder time (daily only, with Clear). Escape or backdrop click closes; focus goes to title; submit calls `askPermission()` when a reminder is set; errors shown inline. |
| `StatusControl` | Three-option radiogroup with per-status active colours. |
| `Progress` | `summarize(items)` (total, completed, inProgress, notStarted, remaining, percent to 1 decimal), `ProgressBar` (accessible `progressbar`), `ProgressCard` (percent plus counts). |
| `ExpenseForm` | Edit-only modal for an expense (amount, `CategoryChips`, note, date, Delete). Exports `parseAmount` (accepts `12`, `12.5`, `12,50`; else `NaN`) and `CategoryChips`. |
| `Toast` | `ToastProvider` + `useToast()` → `toast(message, {ms?, action?})`. One toast at a time (a new one replaces the previous), default 5 s, `aria-live=polite`, positioned above the tab bar on mobile. Messages may contain `\n`. |
| `BackupCard` | "Save backup" (downloads `target-tracker-backup-<date>.json`, updates last-backup time) and "Restore from file" (hidden file input → `importData`; error shown inline). |
| `SyncCard` | Reads `syncStatus()` and re-reads on `tt-sync-status`. Disconnected: password field + Connect. Connected: last-synced time or "Syncing…", "Sync now", "Disconnect"; shows `error` if any. |
| `SyncRunner` | Invisible; sync triggers listed in section 4. |
| `ReminderRunner` | Invisible; polling and fired-tracking described in section 6. Multiple reminders that miss notification are merged into one 8 s toast. |
| `PwaSupport` | `ServiceWorker` (calls `requestPersistence()`, registers `/sw.js` after `load`, production only) and `InstallButton` (captures `beforeinstallprompt`, hides after `appinstalled` or choice). |
| `Icons` | Inline 24×24 stroke SVGs (`IconHome`, `IconDay`, `IconWeek`, `IconHistory`, `IconCheck`, `IconMore`, `IconLeft`, `IconRight`, `IconPlus`, `IconBell`, `IconSliders`, `IconWallet`, `IconDownload`) built on one `Icon` wrapper (`currentColor`, round caps, `aria-hidden`). No icon library. |

## Static assets
`public/sw.js` (section 8) and `public/icons/{icon-192,icon-512,maskable-512,apple-touch-icon}.png`. The app mark is not defined anywhere else; any square icon works, the maskable one needs ~10 % safe-zone padding.

---

# Later additions

These extend the sections above. Where they conflict with an earlier statement, this section is current.

## Data model changes
- **Record kinds** are now `daily`, `weekly`, `expenses`, `rules`, `templates` (`KINDS` in `lib/records.ts`). `tt-data-v1` also holds `rules[]` and `templates[]`. Backups are `version: 2` and include both; older version-1 files still import.
- **Targets** gain `tags` (lower-case, ≤ 8, ≤ 24 chars), `subtasks` (`{id,title,done}`, ≤ 30), `movedFrom` (set when `period` changes). Daily targets also gain `carry`, `goalId` (a weekly target id) and `ruleId`. Expenses gain `ruleId`.
- **Status follows the checklist** (`statusFromSubtasks` in `api.ts`) when subtasks change and no explicit status is given: all done → completed; some done → in progress; none done → not started if it had been completed.
- `cleanItem` validates every new field and drops unusable ones; a rule with a bad repeat (weekly without a 0–6 day, monthly without a 1–31 day) or an expense rule without a positive amount is rejected.

## Recurring items and carry-over (`lib/recurrence.ts`, `api.ts`)
- `occursOn(rule, date)` is pure; monthly rules fall on the last day of short months. `instances(rule, from, to, skip)` returns the items a rule produces, each with `_id = ruleId:date` and `createdAt = updatedAt = <date>T00:00:00.000Z`.
- `prepareDay(date)` runs inside `api.daily.list(date)` (and `api.expenses.list` for today) for today and later days only: `rollOver` first (open `carry` targets from earlier days move to today, setting `movedFrom`), then `materialize`, which adds missing instances and skips any id that exists or has a deletion record. It writes with `notify:false`; the sync interval uploads the result. `ensureToday()` is called every 20 s by `ReminderRunner` so reminders for recurring targets exist even if no list is open.
- Past days are never generated, so browsing history cannot invent records.
- Creating a target with *Repeat* adds the target for the chosen day and a rule starting the next day (so the first one is not duplicated). Same for *Repeat every month* on an expense.

## New pure modules (safe to import from the server)
| File | Purpose |
| --- | --- |
| `lib/recurrence.ts` | `occursOn`, `instances`, `describeRepeat`, `repeatFor`, `weekdayName`, `instanceId` |
| `lib/quick.ts` | `parseQuick(text, today)` → `{title, date?, remindAt?, tags}`. Understands `today/tonight`, `tomorrow/tmrw`, `next week`, `in N days`, weekday names (next occurrence after today), `at 5pm`, `5:30pm`, `17:30`, `at 9`, and `#tags`. If nothing is left for the title it returns the whole input unchanged. |
| `lib/reminderRules.ts` | `computeDue(settings, data, localTime)`, `normalizeSettings`, `DEFAULT_SETTINGS`, `WINDOW_MIN`. `reminders.ts` is now a thin browser wrapper (storage, fired list, notifications, `.ics`). The weekly reminder opens `/review/`. |

## New API surface (`lib/api.ts`)
`api.rules` (`list/create/update/remove`; `create` and `update` validate through `cleanItem('rules', …)` and materialize today immediately), `api.templates` (`list`, `saveFrom(name, date)`, `apply(id, date)` which skips titles already on the day, `remove`), `api.search(q)` (case-insensitive over title, note, tags, checklist steps, expense note/category/amount; `#tag` matches tags only; 100 per group, newest first), `api.goalProgress(weekStart)` (`goalId → {done,total}`), `ensureToday()`. `useTargets.edit` now replaces the item with the saved one so removed fields (like an emptied checklist) disappear.

## New screens and components
| Route / file | Behaviour |
| --- | --- |
| `/search` · `SearchView` | Debounced (150 ms) search box; results grouped as daily, weekly, expenses, each linking to its day (`/daily?date=`), week (`/weekly?week=`) or month (`/expenses?month=YYYY-MM`). |
| `/review` · `ReviewView` | `?week=` (default this week). Weekly and daily completion cards, 7-bar daily chart, *What slipped* (unfinished weekly targets with "Move N to next week", unfinished daily list), spending vs the previous week, and a one-target-per-line box that creates next week's weekly targets. |
| `/recurring` · `RecurringView` | List of rules with Edit and Stop (stopping keeps items already created) and a form: type (target/expense), title or note, tags, reminder time or amount and category, repeat (every day / weekday / week + weekday / month + day), start, optional end. |
| `TemplatesDialog` | Opened from the daily page. Applies a template to the open day or saves that day's targets under a name. |
| `Charts` | `BarChart` (CSS bars with `role=img` and a text summary, optional fixed `max`, danger colour for `over`) and `Heatmap` (weeks as columns, Monday on top, cell colour mixes `--accent` into `--line`). |
| `TargetForm` additions | Tags, checklist editor, "Counts toward" (the week's weekly targets), "Carry over if unfinished", and, for new daily targets, *Repeat*. |
| `TargetItem` additions | Inline checklist with tick boxes, step count, `#tag` chips, meta chips (goal, "↻ repeats", "carries over", weekly "n/m daily done"), "moved from <date>". |
| `TargetsPage` additions | Quick-add runs `parseQuick`; tag filter pills; *Templates* button (daily); passes `meta(item)` to each row. |
| `HistoryView` additions | Best streak tile; 14-day completion bars and 12-week heat-map (daily); 12-week bars (weekly). |
| `ExpensesView` additions | `?month=` support (wrapped in `Suspense`), per-category budget display (text and bar turn red when over), a "Repeat every month" checkbox, 6-month bar chart. |
| `SettingsView` additions | Links card (Recurring, Weekly review, Search), "Budget per category" (stored in `tt-spend-v1` as `categories`), push toggle. |
| `Nav` | Search, Weekly Review and Recurring are sidebar-only entries; on mobile reach them from Settings, the dashboard search icon, or the weekly page. |

## Push notifications (closed-app reminders)
- **Env:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` (see `.env.example`). Dependency: `web-push` (+ `@types/web-push`); import it with named imports (`import { sendNotification, setVapidDetails } from 'web-push'`), because the default import fails under Turbopack.
- **Server helpers** in `lib/server/`: `auth.ts` (`passcodeError`, `cronError`, `fail`, constant-time compare; the sync route now uses it), `upsert.ts` (the keep-newer Mongo update, shared by sync and push), `localTime.ts` (`localTime(now, tz)` and `validZone` via `Intl.DateTimeFormat`), `push.ts` (VAPID setup), `mongo.ts` (`records()` and `pushDevices()` collections; `push` documents hold subscription, settings, tz and today's already-sent ids).
- **`GET /api/push`** returns `{publicKey}` (503 if push is not configured). **`POST /api/push`** (passcode auth) takes `{action:'subscribe', subscription, settings, tz}` or `{action:'unsubscribe', endpoint}`; input is validated before the database is touched; subscribe keeps `sent` so a settings change never re-sends.
- **`GET|POST /api/push/send`** (`Authorization: Bearer $CRON_SECRET`; run it every minute): loads all records, creates today's missing recurring instances for each device's local day (same fixed ids as the browser), runs `computeDue` per device in its time zone, sends only ids not yet in `sent`, records them, and deletes subscriptions that answer 404/410.
- **Client:** `lib/push.ts` (`enablePush`, `disablePush`, `refreshPush`, `pushEnabled`, `pushSupported`; requires sync to be connected, because the passcode authorises the device) and `sw.js` handles `push`. Browser and server notifications share the `tag` (the reminder id), so a reminder that fires on both shows once. `ReminderRunner` calls `refreshPush()` on start and `SettingsView` after each settings change, keeping the time zone and settings current.
- `sw.js` is at `VERSION = 'v6'` and pre-caches `/search/`, `/review/`, `/recurring/`.

## Verification added
Checked with a Node harness using a fake `localStorage` (not committed): checklist→status, tag cleaning, `movedFrom`, rule instances created once and never resurrected after deletion, future days generated and past days not, expense rules, carry-over, templates, search, goal progress, backup round trip, sync record cleaning, `computeDue` and time-zone maths. Not checked in a browser: layouts, swipe, notification delivery, Web Push end to end (needs HTTPS, VAPID keys and a scheduler).

---

# Game layer, focus, marks and tests

## Marks (new record kind `marks`)
`KINDS` now also contains `marks`; `tt-data-v1` holds `marks[]`; backups include them. A mark's `_id` is `type:key`, so there is at most one per day or week and two devices converge on it:
- `rest:<date>`: a rest day. `api.marks.setRest(date)` allows today or earlier and **one per Monday–Sunday week** (re-marking the same day is fine).
- `mood:<date>`: `value` 1–5, `setMood(date, value)`, today or earlier.
- `intention:<Monday>`: `text` ≤ 280 chars; `setIntention(week, text)`; empty text removes it.
`cleanItem('marks', …)` rejects an `_id` that is not `type:key`, a mood outside 1–5, and an intention that is empty or not on a Monday. When a mark is set again after being cleared, `saveMark` stamps it later than the deletion record and removes that record, so sync does not delete it again. Targets also gain `focusMin` (integer minutes, ≤ 100000); `api.*.update(id, { addFocus: 1–600 })` adds to it.

## Pure modules
| File | Contents |
| --- | --- |
| `lib/game.ts` | `dayMap`, `restDays`, `streaks(days, rests, today)` (current and best; a rest day neither adds nor breaks; an unfinished today does not break), `computeStats`, `computeXp`, `levelFor/levelStart/levelInfo`, `ACHIEVEMENTS`, `computeGame(data, today, budget)`. |
| `lib/insights.ts` | `insights` (best/worst weekday from days with 2+ targets and 3+ days each, checklist effect, tag rates, mood vs completion, top spending category with 2+ categories, 7-day focus time; each needs a minimum sample and a minimum gap, so small data says nothing), `onThisDay`, `pickFocus`, `yearReview`. |

**XP rules** (constants `XP` in `game.ts`): 10 per completed daily target, 25 per weekly, 2 per checklist step done, 1 per 5 focus minutes, 20 per day with 2+ targets all done, 50 per week with all weekly targets done, 3 per day with an expense logged, 2 per mood check-in. **Level n starts at 50·n·(n−1) XP** (0, 100, 300, 600, …); titles change every two levels (Beginner, Planner, Doer, Finisher, Streaker, Achiever, Master, Legend). **Badges** are declarative (`id, name, emoji, hint, goal, value(stats)`); to add one, append to `ACHIEVEMENTS`. "Early bird" judges completion time by `updatedAt` (local hour < 9 on the target's own day), which is an approximation because any later edit moves it.

## Runtime pieces
| File | Behaviour |
| --- | --- |
| `lib/feel.ts` | `celebrate('tick'|'day'|'unlock'|'focus')`: synthesised sound (Web Audio, three packs, no audio files), `navigator.vibrate`, and a `tt-confetti` event. Settings in `tt-feel`. `TargetsPage` calls `'day'` when the last open target of a list of 2+ is finished. |
| `components/Confetti.tsx` | Full-screen canvas burst (90 pieces, 1.8 s); skipped under `prefers-reduced-motion`. |
| `components/GameRunner.tsx` | After each change or sync (600 ms debounce) recomputes the game and toasts new badges and level-ups. The first run records state silently; `tt-game` keeps the max level and union of badges, so deleting data never re-fires one. |
| `lib/focus.ts`, `components/FocusRunner.tsx` | One session at a time in `tt-focus` (`id, kind, title, start, minutes`). A corner timer counts down; at the end (or on reopening the app past the end) it adds the minutes to the target, celebrates, and sends a notification. Stopping early logs the whole minutes elapsed (under 1 minute is discarded). Started from the item menu ("Focus for 25 / 50 min"). |
| `lib/useSnapshot.ts` | Hook returning the whole local database, refreshed on `tt-changed` and `tt-pulled`. |
| `components/DashboardCards.tsx` | `LevelCard`, `FocusPick`, `MoodCard`, `IntentionCard`, `OnThisDay`. |
| `components/ProgressView.tsx` (`/progress`) | Level and an XP breakdown, streaks with the rest-day control, badge grid with progress, insights, link to the year. |
| `components/YearView.tsx` (`/year?year=`) | `yearReview` as stat tiles; "Share summary" uses `navigator.share`, else copies text. |
| Accent colours | `data-accent` on `<html>` (set before paint from `tt-accent`); one `light-dark()` block per accent in `globals.css`, so it works with light, dark and system themes. Emerald is the default. The PWA icon cannot be changed at runtime, so there is no icon choice. |
| `TargetItem` | Pulses (`.tt-pop`) when a target becomes completed, shows ⏱ focus time, and offers the focus menu items. `DailyView` has the "rest day" chip; `HistoryView` uses `streaks()` with rest days; `ReviewView` adds a focus-time chart. |
| Service worker | `VERSION = 'v7'`; pre-caches `/progress/` and `/year/`. |

## Tests (`npm test`, Vitest)
`vitest.config.mts` aliases `@` to `src`. Tests live beside the code as `src/lib/*.test.ts`: `quick` and recurrence maths; `game` (streaks, levels, XP, badges, insights thresholds, on this day, focus pick, year review); `reminderRules` (time zones, windows, weekly reminder URL); `api` (checklist→status, recurring items never resurrected, carry-over, templates, search, marks, backup round trip, sync record cleaning, applying remote records). `api.test.ts` stubs `localStorage` and `window` per test. Components are not unit-tested; they were only type-checked and built.

---

# Developer tools

## Hidden panel
`SettingsView` counts taps on its `<h1>`: 7 within 3 s toggles `localStorage['tt-dev'] = '1'` and shows `DevPanel` at the bottom of Settings (turning it off also ends time travel and reloads). Nothing in the normal UI links to it. `DevPanel` shows: counts per record kind, deletion records, seeded items and data size (`api.dev.stats()`, bytes = UTF-16 length × 2) plus `navigator.storage.estimate()`; sync state with `pendingChanges()` (local records whose `updatedAt` differs from `tt-synced`), *Sync now*, and `forceFullSync()` (clears `tt-synced` and syncs); time travel; test data; and a two-tap erase (`api.dev.wipe()`, disarms after 4 s).

## Time travel (`lib/dates.ts`)
`now()` is the app's current moment: `Date.now() + clockOffset()`. `clockOffset()` reads `tt-dev-offset` once and only when `tt-dev` is `'1'`, so with the tools off it is always 0. `setClockOffset(ms)` updates the cache and storage (0 removes the key). `today()` is `toISO(now())`, and the places that read the time of day use `now()` too: `dueReminders` (parameter `at`), the greeting in `DashboardView`, the overdue check in `TargetsPage`, and `pickFocus` input in `DashboardCards`. **Record timestamps (`createdAt`, `updatedAt`, tombstone `at`, `stamp()`) deliberately keep using the real clock**, so edits made while time-travelling still win or lose merges correctly and the keep-newer sync rule is not confused. The panel reloads the page after each change because screens read "today" when they render. `DevBanner` (mounted in the root layout) shows an orange pill while the offset is non-zero, with a Reset button. Where new code needs "now" for calendar logic, use `now()` / `today()`, not `new Date()`.

## Test data (`lib/seed.ts`)
`makeSeed(today, days)` returns daily and weekly targets, expenses, two rules (a weekday target and a monthly expense), one template, and mood and rest-day marks for the days before today. It is **deterministic** (a fixed-seed PRNG), and every id starts with `seed-` except marks, whose ids are fixed as `type:date`. Weekday completion odds are set so Tuesdays are best and Fridays worst, moods follow how the day went, some targets have checklists and focus time, and some finish before 9am, so insights, badges, the heat-map and the year review all have something to show. Weeks start on Mondays; at most one rest day per week.
`api.dev.seed(data)` adds items whose id (or deletion record) does not already exist, so loading twice adds nothing and your own moods are never overwritten; seeded mark ids are remembered in `tt-seeded-marks`. `api.dev.unseed()` removes every item whose id starts with `seed-` (including recurring items made by the seeded rules) and the remembered marks, **leaving deletion records** so a copy that reached a server cannot return. The panel disables loading while sync is connected.

Tests: `seed.test.ts` (determinism, validity through `cleanItem`, ids, Mondays and one rest per week, enough data to produce the weekday insight and many badges, seed/unseed leaves your own data alone) and `dates.test.ts` (offset applied, persisted, ignored with tools off, cleared at zero).

---

# Addendum: UX pass

- **More tab.** The mobile tab bar has six tabs; `More` (`/more`, `MoreView`) lists Search, Progress, Weekly review, Recurring, Year in review and Settings, plus tips. It is highlighted for any screen the bar hides. `/more/` is pre-cached by the service worker (now `v8`).
- **Target form.** Title, status, day and reminder are always visible. Note, tags, checklist, weekly goal, carry-over and repeat sit behind a "More options" button (`aria-expanded`), which starts open when editing a target that already uses one of them.
- **Dashboard.** Order: banners, welcome card (first run only), Today and Week, focus picks, level, then a two-column grid of spending, mood, intention and On this day. `lib/dashboard.ts` stores which optional cards are hidden (`tt-dashboard-hidden`) and whether the welcome card was closed (`tt-welcome-done`); Settings → Dashboard edits it.
- **Toasts** stack (newest three, each with its own timer), so an unlock cannot hide an "Undo".
- **Floating pills.** The focus timer and the time-travel pill share one fixed top-right column in `app/layout.tsx`; toasts stay at the bottom.
- **Charts.** Bars and heat-map cells are buttons; tapping one prints its value underneath. The heat-map has weekday (M/W/F) and month labels.
- **Settings** has jump chips (Reminders, Spending, Appearance, Dashboard, Sync, Backup).
- **Locale.** Dates use the browser locale (`undefined`), not `en-US`. Server-side time-zone parsing keeps `en-US` on purpose.
- **Wide screens.** `main` is `max-w-3xl`, widening to `max-w-5xl` when a page renders an element with `data-wide` (dashboard, History, Progress, Year, Review).
- **Manual order.** `Target.order?: number`; `lib/order.ts` has `orderOf`, `byOrder`, `orderBetween` and `placeAt`. Targets without `order` sort by creation time. The item menu has Move up / Move down, only on the unfiltered list. `api.*.update` accepts `order`.
- **Undo.** Stopping a rule and deleting a template show an Undo toast. `restoreItem` re-inserts the record stamped after its deletion record and removes that record.
- **Dialogs** (`TargetForm`, `ExpenseForm`, `TemplatesDialog`) use `lib/useFocusTrap.ts`: Tab wraps inside, and focus returns to the opener on close.
- **Accents.** `lib/accents.ts` holds the list, `applyAccent` and the head `BOOT_SCRIPT`; the browser bar colour (`theme-color`, light scheme) follows the accent. All accent pairs measure at least 4.5:1 contrast in light and dark.
- **History** shows 30 days or weeks at a time ("Show older"); its two charts sit side by side on wide screens.
- Checklist rows in a target are 44 px tall tap targets; `PageLoading` is the shared skeleton for every `Suspense` fallback.

---

# Addendum: Learn (phrases and vocabulary)

- **Content** (`lib/vocab.ts`, pure data): `Role = executive | marketer | product | engineer`; each `Entry` is `{ id, role, kind: 'phrase' | 'word', term, meaning, example }`. Ids are `<role>-<slug(term)>` and must stay stable because progress is keyed by them. Eight phrases and eight words per role, which a test enforces.
- **Logic** (`lib/learn.ts`, pure): Leitner boxes with `INTERVALS = [0, 1, 2, 4, 8, 16]` days. `grade` moves a remembered card up one box and due after that interval, and sends a forgotten one to box 0, due today. `buildQueue` returns due cards (weakest first) then up to 5 new ones, 10 in total. `dailyPick` chooses the phrase or word of the day from the calendar day number, so every device shows the same one. A card with box 3 or more counts as learned. `cleanProgress` drops malformed saved cards.
- **Storage** (superseded, see the addendum "closing the gaps"): originally `tt-learn-role` and `tt-learn-progress` in `localStorage`, per device. It is now one synced `learn` mark.
- **UI**: `/learn` (`LearnView`): role picker (radio group), Practice card, today's phrase and word, and a searchable list with Phrases/Words filter. A session shows the term, then "Show answer", then Again / Got it. Again puts the card at the end of the session once more. `LearnCard` on the dashboard shows the phrase of the day, or asks for a role; it can be hidden in Settings → Dashboard (`learn` in `lib/dashboard.ts`).
- Learn is in the sidebar and on the More page; `/learn/` is pre-cached (service worker `v9`).

---

# Addendum: durations and timers

- `Target.durationMin?: number` (integer 1–1440, `MAX_DURATION` in `lib/records.ts`) on daily and weekly targets. It is validated in `check` (`lib/api.ts`), cleaned in `cleanItem`, and synced and backed up with the target. `create` and `update` accept it; `null` clears it. Copy over, templates (`TemplateItem.durationMin`) and recurring target rules (`Rule.durationMin`, targets only) all carry it; `lib/recurrence.ts` copies it onto each generated target, and `cleanDuration` in `lib/records.ts` is the one validator for all of them. Rules and templates only affect targets created afterwards; ones already made keep their own value.
- `TargetForm`: duration presets (15m, 30m, 45m, 1h, 1.5h) plus a minutes box, always visible. `TargetItem`: a "45m planned" chip and, while the target is open, a **Start timer** button (also in the item menu).
- Starting the timer calls `startSession({ ..., minutes: durationMin, planned: true })` in `lib/focus.ts`, i.e. the existing focus timer. `FocusRunner` ends it: it logs the minutes to `focusMin`, plays the finish sound, and for a `planned` session shows a system notification titled "Time’s up" plus a toast with **Mark done**.
- Notifications need permission and a running page or installed app. A session that ends while the app is closed finishes (and notifies) the next time the app opens; there is no server-side alert for it.
- Subtasks are the existing checklist (`Target.subtasks`), now labelled "Subtasks" in the UI.

---

# Addendum: timer alerts while the app is closed

- `lib/timerPush.ts` (pure, shared): `PushTimer { endsAt, title, minutes, planned }`, `parseTimer` (validates untrusted input: end time between a minute ago and 25 hours ahead, whole minutes 1–1440, title 1–200 characters), `timerDue`, and `timerMessage` (the wording, used by both the app and the server: "Time’s up" for a planned timer, "Focus session done" otherwise).
- Client (`lib/push.ts`): `syncTimer(session | null)`, called from `FocusRunner` whenever the running session changes. It posts `{action:'timer', endpoint, timer}` when one starts and `{action:'timer-cancel', endpoint}` when it stops. `tt-timer-pushed` remembers what was last sent, so nothing is posted twice, and it is only set after a successful call. It does nothing unless push is on and sync is connected.
- Server: `app/api/push/route.ts` handles both actions behind the passcode, validating before touching the database, and only updates a device that already subscribed. The timer is stored as `PushDoc.timer`. `app/api/push/send/route.ts` checks each device's timer at the start of its per-device loop; when `timerDue`, it sends the notification (tag `focus`, TTL 10 minutes) and unsets the timer, so it is sent once. It runs from the same every-minute scheduler as reminders, so the alert can be up to a minute late.
- The browser and server notifications share the tag `focus`, so if both fire the user sees one. The minutes are still logged to the target when the app next opens.

---

# Addendum: weekly plan import

- `lib/planImport.ts` (pure): `parsePlan(text, fallbackWeek)` returns `{ week, targets: TargetInput[], problems }`. Input is `{ "week"?: "YYYY-MM-DD", "targets": [...] }` or a bare list. `week` may be any date in the week (resolved to its Monday); without it the targets use `fallbackWeek` (the week being viewed). A target is an object or just a title string. Fields: `title` (1–200), `description` (≤1000), `status`, `tags` (`cleanTags`), `durationMin` (`cleanDuration`), `subtasks` (strings or `{ title, done }`; ids are generated). A bad target is left out with a line in `problems`; it throws when the text is not JSON, is over 200 KB, has an invalid `week`, or nothing usable remains. At most 100 targets.
- Multi-week: `{ "weeks": [{ "week", "targets" }] }` is also accepted (each entry needs its own `week`; at most 60 weeks, 100 targets each; plan-level fields like `plan`, `phase`, `title` are ignored; entries for the same Monday are merged). `PlanPreview` is `{ weeks: { week, targets }[], problems }`, and a problem from a multi-week file is prefixed `Week n:`. The dialog calls `api.importPlan` once per week.
- `api.importPlan(week, targets)` (`lib/api.ts`) creates the targets through the normal `weekly.create`, in file order (it passes an increasing `order`, which `create` now honours when given), and skips a title already in that week (case-insensitive), including repeats inside the file. Returns `{ added, skipped }`. Because it uses `create`, sync, backups and validation behave as for any target.
- `components/ImportPlanDialog.tsx`: textarea plus "Load from a file", a live preview (count, first five titles, problems) re-parsed on every change, and a Format help section with an example. The **Import JSON** button is in the Weekly page's toolbar (`TargetsPage`, `noun === 'week'`). Tests are in `lib/planImport.test.ts`.

---

# Addendum: reference links

- `types.ts`: `Link { url: string; title?: string }` and `Target.links?: Link[]` (daily and weekly targets).
- `lib/records.ts`: `cleanUrl` (the single address validator: http/https only, a bare host like `example.com/x` becomes `https://`, must contain a dot, max 2000 characters, so `javascript:`, `data:` and `file:` are refused) and `cleanLinks` (valid, unique by address, title ≤100, at most `MAX_LINKS` = 10). `cleanItem` runs it, so sync, backup import and the server all drop unsafe links from untrusted input.
- `lib/api.ts`: `TargetInput.links`; `check` throws "Links must be web addresses…" for a bad one (the form shows it rather than dropping it silently), `create`/`update` store the cleaned list (empty list clears it), search matches link addresses and labels.
- `lib/planImport.ts`: `links` accepts addresses or `{ url, title }`; a bad link is dropped with a line in `problems` while the target is still imported.
- UI: `TargetForm` has a Links section (address + optional label + Add; a half-typed link is added on Save, a bad one blocks Save with a message). `TargetItem` shows each link as `<a target="_blank" rel="noopener noreferrer">` with the label, or `host/path` when there is none, 44px tall, with a screen-reader note that it opens a new tab. *Copy over* carries links.
- Not carried: recurring rules and templates do not hold links yet.

---

# Addendum: the personal-assistant layer

Design rule: no new synced record kind. Everything reuses targets, rules and marks, so sync, backup and the server needed no change.

- **Plan on days.** `lib/planImport.ts`: `PlanTarget = TargetInput & { date? }`. `date` comes from an explicit `"date"` or from `dateFromTitle` ("Monday, Dec 28, 2026 — …"; the weekday must match the date, and a title date only counts inside the week it is filed under). `remindAt` ("HH:MM") is accepted. `api.importPlan(week, targets, { asDaily })` creates a daily target on that date (dedupe `date|title`) when asDaily, else a weekly one. `ImportPlanDialog` shows a "Put N on their own days" checkbox when any target names a day (default on).
- **Time blocks.** `lib/schedule.ts` (`buildSchedule`, `addMinutes`): targets with `remindAt` form blocks, end = start + `durationMin` (capped 23:59), overlaps flagged. `DayExtras.tsx`: `ScheduleCard` and `JournalCard`, both rendered in the Daily page's `strip`. `TargetItem` shows `09:30–10:30`.
- **Journal.** Mark type `journal`, id `journal:<date>`, `text` up to `MAX_JOURNAL` (4000), today or earlier. `api.marks.setJournal`. It is not shared with the assistant.
- **Yearly repeats.** `RepeatFreq` gains `yearly`, `Repeat.month` (1–12) with `day`; `occursOn` maps 29 Feb to 28 Feb in other years; `cleanItem('rules')` rejects a yearly rule without month and day. `RecurringView` has the option.
- **Life** (`lib/life.ts`, `LifeView.tsx`, `LifeTabs.tsx`, route `/life`, tabs by `?tab=`).
  - Inbox = a daily target tagged `inbox` dated `SOMEDAY` (`lib/dates.ts`, `2099-12-31`), so it stays out of day lists. `api.history`/`summarize` and `dayMap` skip that date; planning it (`update({period, tags: []})`) does not set `movedFrom`. A pasted address becomes a link with a `host/path` title.
  - Dates and bills = target rules tagged `date` plus a kind tag (`birthday`, `anniversary`, `bill`, `other`), yearly (or monthly for bills) at `remindAt` 09:00; they appear on their day as normal targets, so reminders and push work. `upcomingDates` finds the next occurrence.
  - Habits = daily or weekday target rules tagged `habit`. `habitStats` counts finished scheduled days; an unfinished today never breaks a streak; a past scheduled day with no finished target counts as missed. Checking in finishes today's generated target.
- **Briefing.** `lib/briefing.ts` `buildBriefing(data, today, hour)` returns `{key, text, href}` lines; `BriefingCard` on the dashboard (card id `briefing`, hideable in Settings).
- **Calendar import.** `lib/ics.ts` `parseIcs(text, from)`: unfolds lines, reads `SUMMARY, DTSTART, DTEND, DURATION, DESCRIPTION, LOCATION, URL, STATUS`; all-day, local and UTC times (UTC shown in the device time zone); skips past (before `from`), cancelled and untitled events, caps at 300 events within 400 days; `RRULE` is not expanded (a note says how many repeat). `api.importEvents` makes daily targets tagged `calendar` (dedupe `date|title`). `CalendarImportCard` is in Settings.
- **Quick capture.** `app/manifest.ts` `share_target` (GET `/life/?title&text&url`) prefills the inbox box; an Inbox shortcut. `lib/voice.ts` + `MicButton.tsx` wrap the browser SpeechRecognition (hidden when absent); used in quick add, the inbox and the assistant.
- **Assistant.** `lib/assistant.ts` (pure): `buildContext` (next 8 days of titles/times/status, weekly targets, habit streaks, upcoming dates, inbox count; no notes, links or journal; max 12 000 chars) and `parseReply` (reads a ```json {"add":[…]}``` block, drops anything malformed, defaults a missing or past date to today). `app/api/assistant/route.ts`: GET `{enabled}`; POST `{context, messages}` behind the passcode; validates sizes and strict user/assistant alternation; calls the Anthropic Messages API with `ANTHROPIC_API_KEY` (model `ASSISTANT_MODEL`, default `claude-haiku-5-5`, 800 tokens, 25 s timeout); provider errors are logged on the server and the client only sees a generic message. `AssistantView` asks for consent once (`tt-assistant-ok`), shows exactly what is shared, keeps the conversation in memory only, and adds suggested targets only after a tap. There is no rate limit beyond the passcode.
- Service worker is `v10`; `/life/` and `/assistant/` are pre-cached.

---

# Addendum: closing the gaps

- **Links on rules and templates.** `Rule.links` and `TemplateItem.links` (cleaned with `cleanLinks` in `cleanItem`); `instances()` copies them onto each generated target; `templates.saveFrom/apply` carry them; choosing *Repeat* on a target with links passes them to the rule. `lib/links.ts` converts between `Link[]` and text lines (`url | label`, `linesToLinks` reports the first line that is not an address) for the Recurring form's textarea.
- **Bills with amounts.** A bill is two rules paired by id: the target rule (`id`) tagged `date`+`bill`, whose description is `Amount: …` for display, and an optional expense rule with id `payRuleId(id)` (`${id}-pay`), category `bills`, same repeat, so the existing recurring-expense machinery logs it on the due day. `api.rules.create(v, id?)` accepts an id (and refuses a duplicate). Removing a bill removes both; undo restores both.
- **Repeating calendar events.** `lib/ics.ts` `repeatDates` expands `RRULE` for DAILY, WEEKLY (plain `BYDAY`), MONTHLY (`BYMONTHDAY`) and YEARLY (`BYMONTH` equal to the start month) with `INTERVAL`, `COUNT`, `UNTIL` and `EXDATE`. It steps through the dates as written in the file (UTC for `Z` times) and converts each occurrence to the device's local date and time, so daylight-saving changes do not shift it wrongly. `COUNT` counts from the start of the series, including occurrences before today; at most 5000 steps. Any other part (`BYSETPOS`, `1MO`, negative month days, …) makes it keep only the first date, and a note says how many.
- **Quick add.** `lib/quick.ts` `readDuration` (only after "for": minutes, hours, "an hour", "half an hour", 1–1440) and `readLinks` (`http(s)://` and `www.` addresses, trailing punctuation left to the sentence, max 10; an address on its own becomes a target named after its site). `Quick` gains `durationMin` and `links`.
- **Assistant changes to existing targets.** `buildContext` now returns `{ text, refs }`: every listed daily target gets a reference (`t1`…) kept only in the browser. The reply block is `{"add":[…],"move":[{ref,date}],"done":[{ref}]}`; `parseReply(reply, today, refs)` turns a `move`/`done` into a `Change` only when `ref` is one it was given, the date is valid and not in the past, and drops duplicates. The model can neither delete nor rename. `AssistantView` lists every add and change in words and applies them on one tap, each on its own so a target that has since been deleted does not block the rest.
- **Learn progress synced.** One mark: id `learn:2000-01-01` (`LEARN_KEY`), `text` = JSON `{role?, progress}` (≤ 20 000 characters), validated by `cleanItem` (`parseLearn`/`serializeLearn` in `lib/learn.ts`, so the server cleans bad cards too). `lib/learnStore.ts` is the only place that reads or writes it (`loadRole/loadProgress/saveRole/saveProgress`, `api.marks.setLearn`); it falls back to the old `tt-learn-*` keys until the first save moves them. Last write wins for the whole record, so progress made on two devices at once keeps the newer device's. `LearnView` and the dashboard card reload when sync brings changes.
- Not built: shared lists (needs per-user accounts, a different authentication model).

## Addendum: voice input

`lib/voice.ts` wraps the browser's `SpeechRecognition` (`webkitSpeechRecognition` fallback): `continuous` and `interimResults` on, finished phrases delivered once each (tracked by result index, since some Android browsers resend them), and the session restarted when the browser ends it after a quiet spell (max 20 restarts or 2 minutes, never when sessions end at once). `no-speech` is only reported if nothing was heard yet; `aborted` is never an error. `dictate(text, multiline)` turns unambiguous spoken commands into symbols ("comma", "question mark", "exclamation mark", "full stop", "new line", "hashtag word" → `#word`); ordinary words like "period" are left alone. Language: `tt-voice-lang` in `localStorage` (empty = the browser's), chosen in `VoiceCard` (Settings), which also has a try-it box. `MicButton` shows the live guess in a caption above the button; `multiline={false}` for single-line fields. No audio is stored by the app; the browser may send it to its own speech service.

## Addendum: voice commands

- `lib/voiceCommands.ts` (pure, tested): `parseCommand(spoken, today)` strips filler ("okay please…"), then matches in order: done ("mark X as done", "I finished X"), expense (`spent|paid|expense` + a digit amount, optional currency word, `on|for` note; category from keywords via `guessCategory`, else `other`), note ("note…", "journal…", "dear diary…"), tasks ("remind me to", "add task…", "add X to my list", "task…"), inbox ("save…", "idea…", "add to my inbox…"), and finally any other sentence is a task. Task text goes through `parseQuick`, so day, time, "for 45 min", links and `#tags` work. `matchTarget(query, targets)` finds the open target for "done": every spoken word must start a word of the title; several matches report the candidates, an exact title wins.
- `lib/voiceActions.ts`: `runCommand(cmd, today)` performs it through `api` and returns `{ message, undo }`. Tasks → `daily.create` (date from the speech, else today); notes → append a line to today's journal mark; inbox → daily target tagged `inbox` on `SOMEDAY`; expense → `expenses.create`; done → `daily.update(status: 'completed')` on today's open targets only. Errors are thrown with a sentence fit to show.
- `components/VoiceCommand.tsx`, rendered in `app/(app)/layout.tsx`: fixed round button (hidden if no speech recognition), one command per tap (acts on the first finished phrase, then stops), live caption, a toast with Undo for 8 seconds. After a command or an undo it dispatches `SYNCED_EVENT` so the lists on the open page reload (they only reload on that event).
- **Review step.** By default `VoiceCommand` does not run the first phrase: it opens a sheet with the words in an editable textarea and `describeCommand(parseCommand(text))` ("Add target “call mum” · 2026-12-30 · 17:00") that updates as you edit; *Do it* (disabled while the command is empty), *Speak again*, *Cancel*/Escape. `tt-voice-auto` = `1` (set from `VoiceCard`) skips the sheet and runs at once, still with Undo.

## Addendum: placing planned weekly targets on their days

`api.ts` `plannedOnDays(weekly)` finds weekly targets whose title starts with a weekday and date that match and fall inside the target's own week (`dateFromTitle` from `planImport.ts`). `api.placeOnDays()` creates a daily target on each such date (title, description, status, tags, subtasks, links, duration, order) and removes the weekly one; a day that already has a target with the same title (case-insensitive) keeps its weekly one. It returns `{ moved, skipped, undo }`; `undo` removes the created daily targets and restores the weekly ones (`restoreItem`). `TargetsPage` shows **Show N on their days** on the Weekly page while any such target exists (count from `useSnapshot`), reloads the list, and offers Undo for 10 seconds.

**Automatic.** `components/AutoPlace.tsx` (rendered in `app/(app)/layout.tsx`, renders nothing) runs `api.placeOnDays(declined)` 400 ms after load and after every `tt-changed` / `tt-pulled` event when a planned weekly target exists that was not declined, then dispatches `tt-pulled` so open lists reload and shows a toast with Undo (10 s). The delay lets the screen that saved the target finish updating first. Undo restores the weekly targets and adds their ids to `tt-auto-place-declined` (`lib/autoPlace.ts`, max 500), which the automatic run skips from then on (the manual button does not). `tt-auto-place` = `0` turns it off (Settings → Planning, `PlanningCard`). `placeOnDays` makes no writes when nothing moves, so the event it causes does not loop. Only titles in the form "Weekday, Mon D, YYYY" (matching weekday, inside the target's week) are recognised.

## Addendum: sharing an itinerary by link

Goal: let someone read some days without seeing anything else, with no account on their side.

- **Snapshot, not live.** `lib/share.ts` (shared by app and server, tested): `buildShare(daily, {title, from, to, notes?, links?, exclude?})` copies only `{title, time, endTime (= start + duration), note?, links?}` per target, grouped by day, ordered by time then position; `note` and `links` only when asked. Status, tags, subtasks, goals, ids, expenses, journal, marks and the inbox are never read. `cleanShare(x)` rebuilds a payload from known fields only (valid ISO dates inside `from..to`, at most 62 days and 400 items, control characters stripped, `http(s)` links only, bad times dropped) and the server stores that, never the raw request. `candidates()` is what the preview lists, so the preview and the payload agree.
- **Storage.** Mongo collection `shares` (`ShareDoc` in `lib/server/mongo.ts`): `_id` = SHA-256 of the token, `id` = short handle for the owner's list, `payload`, `createdAt`, `expiresAt` (ISO or null), `views`. The token (24 random bytes, base64url, 32 characters; `lib/server/shareStore.ts`) exists only in the link and is not stored. A leaked database therefore has no working links. Max 50 shares at once.
- **Owner API** `POST /api/share/` (passcode required, like sync): `{action:'create', payload, expiryDays: 1|7|30|90|null}` → `{id, token, expiresAt}`; `{action:'list'}` → title, range, item count, created, expiry, views (never the token); `{action:'revoke', id}` deletes. Requests are validated before the database is touched. `lib/shareClient.ts` wraps it and remembers the links made on this device (`tt-share-links`) so they can be copied again.
- **Public page** `app/share/[token]/page.tsx` (outside the `(app)` group, no passcode): checks the token format first (no database call for junk), looks up the hash, treats missing, revoked and expired the same (`notFound()`, friendly `not-found.tsx`), counts a view, and renders the payload as text (React-escaped; links `rel="noopener noreferrer nofollow"`). `robots: noindex`, `referrer: no-referrer`; dynamic pages are served `Cache-Control: no-store`.
- **No app on the public page.** The background runners (`ServiceWorker`, `ReminderRunner`, `SyncRunner`, `GameRunner`, `FocusRunner`, `DevBanner`, `Confetti`) moved from `app/layout.tsx` into `app/(app)/layout.tsx`, so a recipient's browser never registers the service worker or touches app storage. `public/sw.js` also never caches `/share/` (v11).
- **UI.** `components/ShareView.tsx` at `/sharing/` (More → Share): form, live "What will be shared" list with a checkbox per target, create, copy/share sheet, and the list of active links with a two-step *Stop sharing*.
- **Entry points.** More → Share, and a `ShareLink` pill ("Share this week") in the Daily and Weekly headings that opens `/sharing/?from=<Monday>&to=<Sunday>`; `ShareView` reads those two dates (`useSearchParams`, so the page wraps it in `Suspense`) and falls back to today and the next 6 days.

## Addendum: carry over is the default

`api.daily.create` stores `carry: true` unless `TargetInput.carry === false` or the date is `SOMEDAY` (inbox); `importEvents` passes `carry: false`. Rule instances (`instances()` in `recurrence.ts`) never get it, so a repeating target does not pile up behind its own next occurrence. The default is applied when a target is created, not when it is read, so records made earlier keep their stored value and nothing old moves on upgrade. `TargetForm` starts the box ticked for a new target (`initial?._id ? !!initial.carry : true`); unchecking sends `carry: false`, which `update` stores as no `carry`. The "carries over" chip was removed from the Daily list because nearly every target now has it. Weekly targets do not carry over (only the manual *Copy over* banner).

## Addendum: tests, accessibility and server errors

- **Browser tests.** `playwright.config.ts` runs `e2e/*.spec.ts` (Playwright with `@playwright/test`, plus `@axe-core/playwright`) against `next start -p 3997` on the production build, in a `phone` (375×800, touch) and a `desktop` project; service workers are blocked so network and storage are what the page sees, and no database is used. `e2e/helpers.ts` has `stored(page)` (reads `tt-data-v1`), `quickAdd`, and `fakeSpeech`/`say` (a stand-in for `SpeechRecognition`, installed with `addInitScript`). Specs: `targets` (quick add parsing, completing, carry over on by default and opt-out), `plan` (import, automatic move with Undo, switching it off), `voice` (review sheet, correcting, empty command disabled), `a11y` (axe, WCAG 2 A/AA and best-practice, all 16 screens, light and dark). A mutation check (turning the carry default off) made the carry test fail, so the tests are not vacuous. `.github/workflows/ci.yml` runs tsc, vitest, build and the browser tests.
- **Accessibility fixes from the first audit.** `ProgressBar` takes a `label` (default "Progress") and every use names what it measures; the dashboard Level and Phrase cards no longer override their content with an `aria-label` (it hid the visible text from screen readers).
- **Server errors.** `lib/server/dbFailure.ts` maps a thrown database error to one of a few fixed sentences (missing `MONGODB_URI`, refused login, unreachable/blocked network, other) used by `/api/sync`, `/api/push` and `/api/share` for their 503s. It never repeats driver text, hosts or addresses. The raw error still goes to the server log.
- **Rate limits.** `lib/server/rateLimit.ts` `allow(key, max, windowMs)` (in-process sliding window): the assistant (`ASSISTANT_HOURLY_LIMIT`, default 30 an hour) and share creation (30 an hour) answer 429 beyond it.

## Addendum: first run and sync status

- `components/GetStartedCard.tsx` replaces the old static welcome box on the dashboard. Six steps, each derived from stored data (`useSnapshot`: any non-inbox daily target, any completed, any weekly target) or settings (`anyEnabled(loadSettings())`, `syncStatus().connected || lastBackup()`, `loadRole()`); the first undone step is the button. Shown while `!welcomeDone()` (the existing `tt-welcome-done` key, set by *Hide*), at most 20 non-inbox targets, and not all steps done. Rows are plain links named by their content (an `aria-label` that differs from the visible text fails the accessibility check); a finished row adds screen-reader-only " (done)".
- `components/SyncPill.tsx` (in the status column of `app/(app)/layout.tsx`): when sync is connected it shows nothing unless `syncStatus().error` is set (**Sync problem**, *Retry* calls `syncNow`, *Details* links to Settings → Sync) or the browser is offline with `pendingChanges() > 0` (**Offline · N changes saved on this device**). It listens to `tt-sync-status`, `tt-changed`, `online` and `offline`.
- `e2e/status.spec.ts` covers the checklist ticking and hiding, the sync-problem pill (the sync route is stubbed to fail, then to succeed) and the offline count (`context.setOffline`).

## Addendum: import, carry-over, bills, conflicts, transcription and shared lists

**Daily JSON import and quick add on the Weekly page.** `parsePlan(text, fallbackWeek, fallbackDate?)` (`lib/planImport.ts`) also accepts `{date, targets}`, `{days:[{date,targets}]}` (`MAX_PLAN_DAYS` 120; a target without its own `date` takes its day's) and, when `fallbackDate` is given, a plain list. `ImportPlanDialog` takes an optional `date` (Daily mode: forces daily, hides the "own days" box); `TargetsPage` shows *Import JSON* on Daily and calls `parseQuick(typed, today(), { days: noun === 'day' })`, where `days: false` leaves day names, "tomorrow" and times in the title of a weekly target. Duplicate checks in `importPlan`, `importEvents` and `placeOnDays` also compare `movedFrom|title`, so a carried target is not added again.

**Weekly carry-over.** `carry?` lives on the base `Target` type and is kept by the weekly branch of `cleanItem`. Weekly `create` stores `carry: true` unless `v.carry === false`; `update` handles it for both kinds. `rollOver` (run by `prepareDay`) also moves open carried weekly targets whose `weekStartDate` is before the current week into it (sets `movedFrom`, `weekEndDate`), and weekly `list` runs `prepareDay(today())` for the current or a later week. `TargetForm` shows the checkbox for weeks too.

**Paying a bill.** A target rule keeps a positive `amount` (≤ 1e9, `cleanItem`). `instances()` sets `carry: true` on instances of rules tagged `bill`. `lib/life.ts`: `isBillRule`, `paidExpenseId(targetId) = 'paid:' + id`, `billState(rule, daily, today)` → `upcoming | due | overdue {daysLate} | paid {on}` (oldest unpaid first). `billPayment(db, t)` in `api.daily.update`: completing a bill target that has a rule amount and no automatic pay rule (`payRuleId`) pushes expense `{_id: 'paid:'+targetId, category: 'bills', note: title, date: today()}` and clears its tombstone; un-completing removes it and writes a tombstone, so it is never logged twice. In `LifeTabs` `DatesTab` the old checkbox became `payMode`: `paid` (default), `auto` (the old pay rule), `none`; rows get the status line and a *Mark paid* button with an Undo toast.

**Sync conflicts.** `lib/conflicts.ts`: `findConflicts(uploaded, remote)` flags a record this device uploaded (unsynced edit) that the server answered with a newer, different version (same content with a new stamp, and local deletions, are ignored); `addConflicts` keeps them newest first in `localStorage['tt-conflicts']` (cap `MAX_CONFLICTS` 20, one entry per record) and fires `tt-conflicts`. `sync.ts` `run()` calls it before `applyRemote`, while this device's copies are still known. `api.restoreRecord(kind, item)` writes the copy back stamped after whatever is stored now (or after its tombstone), so it wins on the next sync. `ConflictNotice` (in the app layout; ignores entries that existed when the page opened) toasts with *Review*; `SyncCard` lists *Replaced edits* with *Restore* / *Dismiss*.

**Server transcription (opt-in).** `POST /api/transcribe/` (passcode): body is the audio, `Content-Type: audio/*` (`audioExt` in `lib/transcribe.ts`), `?lang=` optional, ≤ `MAX_AUDIO_BYTES` (2 MB); `TRANSCRIBE_HOURLY_LIMIT` (default 60); it forwards a multipart request to `https://api.openai.com/v1/audio/transcriptions` with `OPENAI_API_KEY`, `model` = `TRANSCRIBE_MODEL` or `gpt-transcribe`, and the language as `languages[]` for `gpt-transcribe*` models or `language` otherwise, and returns only `{text}`; provider errors stay in the server log. `GET` answers `{enabled}`. These names come from OpenAI's speech-to-text guide at the time of writing (older models such as `whisper-1` and `gpt-4o-transcribe` were announced as shutting down on 2027-02-26) and were **never called live** from this project: check them against the current guide. Client: `lib/recorder.ts` (`loadServer`/`saveServer` in `tt-voice-server`, `listenServer` with the same signature as `listen()`, 60 s cap); `listen()` in `lib/voice.ts` delegates to it when the setting is on, and `voiceSupported()` is then true wherever `MediaRecorder` exists. `VoiceCard` has the toggle; it only turns on if `GET /api/transcribe/` says a key is set.

**Shared lists.** Mongo collection `lists` (`ListDoc`: `_id` = SHA-256 of the token, `id` for the owner, `title`, `items[{id,title,done,by?,at}]`, `createdAt`, `updatedAt`, `expiresAt`). Owner API `POST /api/lists/` (passcode; `create | list | revoke`; 50 lists; 30 creations an hour). Public API `GET|POST /api/lists/[token]/` (the token is the credential; malformed, unknown and expired tokens all answer 404; no-store): ops `add | toggle | rename | remove` validated by `cleanOp` and applied by `applyOp` (`lib/server/listStore.ts`) as single `findOneAndUpdate` calls, so concurrent edits cannot lose each other; `add` refuses atomically at 200 items (`items.199` must not exist → 409); a change to an item that is already gone returns the current list. Limits: 240 changes a minute per list and 1,200 across all lists (`rateLimit.ts` now prunes idle keys past 5,000). Page `/l/[token]` (outside the `(app)` group, so no app runners; noindex, no referrer) renders `SharedListView`, which polls every 10 s while visible and updates ticks optimistically; owner page `/lists` (`ListsView`, `lib/listsClient.ts`, links remembered per device in `tt-list-links`, More → Shared lists). The service worker (now `v12`) never caches `/l/` or any `/api/` GET. Not built: per-user accounts; names beside changes are typed, not verified.

**Tests.** Unit: `conflicts`, `transcribe` (route with `fetch` stubbed, so nothing reaches a provider), `lists` (cleaning, and that bad requests never reach the database), plus bill, weekly-carry, import and quick-add cases. Browser: `e2e/bills.spec.ts`, `conflicts.spec.ts` (sync route stubbed), `transcribe.spec.ts` (fake microphone and recorder), and `/lists` in the accessibility scan. The shared-list API and public page need a database, so they are not in CI; they were exercised once against a throwaway local MongoDB (30 simultaneous adds all kept, the 200-item cap, expiry, stop-sharing, two browsers at phone and desktop widths).

- The bottom padding of the app column is `9.5rem` on phones so the last target’s ⋯ button clears the floating voice button.

## Addendum: money owed to you and by you (record kind `debts`)

`KINDS` gains `debts`; `tt-data-v1` holds `debts[]`; backups include them (`BackupInfo.debts`), `importData` merges them, sync and the dev panel's counts pick them up through `KINDS`. `cleanItem('debts', …)` (`lib/records.ts`) requires a non-empty `person` (≤ 80), an `amount` above 0 and ≤ `MAX_MONEY` (1e9, rounded to 2 decimals) and a valid lent `date`; `due` is dropped if it is before `date`; `payments` keeps only `{id, amount > 0, valid date}` entries, at most `MAX_PAYMENTS` (50). Type `Debt` / `Payment` in `types.ts`.

`lib/debts.ts` is pure: `paidOf`, `owedOf` (never below 0), `debtState(d, today)` → `settled {on}` | `overdue {daysLate}` | `open` (due today is not late), `byPerson` (open debts grouped by trimmed, case-insensitive name, biggest total first, oldest debt first within a person) and `totals`. `api.debts` (`lib/api.ts`): `list`, `create`, `update(id, {person, amount, note, due | null})`, `addPayment(id, amount, date?)` (refuses more than what is owed, a bad date, or a 51st payment), `removePayment`, `remove` and `restore` (restore is for deleted debts only; undoing a payment removes it, undoing a removed payment adds it back). `lib/conflicts.ts` labels a replaced debt as "<person>'s debt".

UI: `components/OwedTab.tsx` is the *Owed* tab of `LifeView` (`?tab=owed`): summary (total, people, late), add/edit form with a name `datalist`, per-person cards, inline *Record payment*, *Paid in full*, a payments list, and a collapsed *Settled* list. Money is formatted with `money(n, loadSpend().currency)`, so there is one currency for the whole app. Not built: reminders for a due date, per-debt currencies, sharing a statement with the person.

Tests: `lib/debts.test.ts` (cleaning, state and grouping maths, the api, backup round trip and sync), `e2e/owed.spec.ts` (add, part-pay, refuse overpaying, settle, edit, delete, undo, grouping, bad amount, accessibility scan, no overflow).

**Both directions.** `Debt.owing?: boolean` is true when the user owes the person; it is kept only when exactly `true` (`cleanItem`), so every debt made before it existed stays "owed to you" and no migration is needed. (A device on an older version drops the field and would show a debt you owe as owed to you; update all devices before using it.) `lib/debts.ts` adds `isOwing` and `side(debts, owing)`; `totals` and `byPerson` take one side's list, and the same name on both sides is two separate people-groups. `api.debts.create/update` accept `owing`. `OwedTab` (the **Debts** tab, still `?tab=owed`) has a *Owed to me / I owe* switch (`aria-pressed`), a summary with both totals and a `data-testid="net"` line when both sides have something, and a `WORDS` table so one screen reads naturally for each side ("I paid some", "I've paid it all", "Borrowed on", toasts like "You owe Landlord $300.00"). Tests: `debts.test.ts` (direction kept only when `true`, `side` and per-side totals, create/pay/edit/backup/sync for an owing debt) and the "money you owe" case in `e2e/owed.spec.ts`.

