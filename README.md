# Target Tracker

Personal daily & weekly target tracker with an expense log. A Next.js (React, TypeScript, Tailwind) installable PWA that works offline from **on-device** storage and can optionally sync to **MongoDB**, protected by a single passcode.

## Features
- **Daily targets** — one list per calendar day, with an optional reminder time.
- **Weekly targets** — one list per Monday–Sunday week.
- **Plan on real days** — the plan import can put each target on the day its title names (“Monday, Dec 28, 2026 — …”) or its `date`, optionally with `remindAt` (start time). Targets with a start time and a duration form a **Schedule** card on the Daily page, with overlaps flagged.
- **Journal** — a longer note for each day on the Daily page (saved when you leave the box; searchable data stays on device and syncs).
- **Life** (`/life`) — an **Inbox** (paste a link or note, plan it for a day later; sharing a page to the installed app lands here), **Dates & bills** (birthdays, anniversaries, renewals as yearly or monthly reminders at 9:00) and **Habits** (daily or weekday targets with streaks).
- **Briefing** — a dashboard card: what is left today, the first scheduled block, what slipped yesterday, dates coming up, habits to do and the inbox.
- **Calendar import** — Settings → *Import a calendar*: an `.ics` file becomes targets on their days (start time = reminder, length = planned time); repeating events are expanded for the next 400 days (daily, weekly with days, monthly, yearly, with count, until and excluded dates); unusual patterns keep only their first date and say so).
- **Quick add reads more** — `read paper for 45 min https://arxiv.org/abs/1 #research` sets the duration, attaches the link and the tag. Durations only count after "for" ("for 45 min", "for 2h", "for an hour").
- **Bills with amounts** — a bill on the Life page can have an amount and a choice of how to log it: **when I mark it paid** (default: a *Mark paid* button on the bill logs one expense, and *Undo* or un-completing the target takes it back), **automatically on the due day**, or not at all. Rows say *Paid · date*, *Due today* or *Overdue · N days late*, and an unpaid bill carries over until it is paid. Removing the bill removes its automatic expense.
- **Links on recurring targets and templates** — one link per line in the Recurring form (`url | label`); every target a rule or template makes carries them.
- **Learn progress is synced** — your role and cards are one synced record, so they follow you between devices and are in backups (the last device to save wins; old on-device progress is moved over on the first save).
- **Voice** — a microphone button on quick add, the inbox and the assistant (browser speech recognition; hidden where unsupported). It keeps listening through pauses, shows what it hears as you speak, understands "comma", "question mark", "new line" and "hashtag health", and has a language picker plus a try-it box in Settings → Voice input.
- **Planned items on their own days** — weekly targets whose title names a day ("Monday, Dec 28, 2026 — …") can be moved onto that day with **Show N on their days** on the Weekly page (every week at once, Undo included), so they appear on the Daily page with their reminders and timer. Importing with "Put N on their own days" ticked does the same up front. This also happens **automatically**: whenever such a target appears (typed, imported or synced from another device) it moves to its day with an Undo toast; a target you undo stays in the week. Turn it off in Settings → Planning.
- **Share an itinerary** (More → Share, or the **Share this week** button under the title on the Daily and Weekly pages, which opens it with that week chosen) — pick a date range, leave out any target, optionally include notes and links, choose how long the link lives (1, 7, 30, 90 days or until you stop), and get a link to a read-only page. The page is a copy made at that moment: only titles, times and the notes/links you ticked are in it; status, tags, subtasks, expenses, journal, mood and everything else never leave the app. Needs sync connected (links live on your server). Stop sharing from the same page and the link stops working at once.
- **Get started checklist** — on the home screen for new users: add a target, finish one, plan the week, turn on reminders, keep your data safe (sync or backup), pick a Learn role. Each step ticks itself; *Hide* closes it for good, and it disappears once you have more than 20 targets or finish every step.
- **Sync status** — silent while all is well; a small pill at the top right says **Sync problem** (with *Retry* and *Details*) or **Offline · N changes saved on this device**.
- **Debts, both ways** (Life → *Debts*) — track money people owe you and money you owe. Each side has its own list, totals and late count, with a net figure when both have something. For each debt: who, how much, what for, the day it was lent or borrowed and an optional due date. People with several debts are grouped with a total, partial payments are recorded (it won't take more than what's left), *Paid in full* settles one, and a debt past its due date shows how many days late. Everything has Undo; settled debts move into a *Settled* list, and removing a payment reopens a debt. Amounts use the currency from Settings (one currency for everything). Debts are synced, backed up and restored like targets.
- **Sync conflicts** — if another device's newer edit replaces one you made here, a toast says so (*Review*), and Settings → Sync lists the **Replaced edits** (up to 20) with *Restore* (puts your version back and syncs it) and *Dismiss*. Deletions made here are not listed, since there is nothing to restore.
- **Move back** — a target's ⋯ menu has *Move to yesterday* (Daily) or *Move to last week* (Weekly) beside *Move to tomorrow / next week*. An unfinished target moved into the past stops carrying over, or it would jump straight back to today; the toast says so.
- **Weekly carry-over** — an unfinished weekly target moves to the current week by default, like daily ones; untick *Carry over if unfinished* on the target to keep it where it is. It shows "moved from …".
- **Daily JSON import** — *Import JSON* on the Daily page takes `{"date": "...", "targets": [...]}`, `{"days": [{"date", "targets"}]}` (up to 120 days), or a plain list that goes on the day you are viewing. The same file is safe to import twice.
- **More accurate voice (optional)** — Settings → Voice input → *Use more accurate transcription* records up to a minute and sends it to your server, which forwards it to OpenAI for transcription (needs `OPENAI_API_KEY`, sync connected, and your say-so on each device). Off by default; nothing is stored. Spoken punctuation and voice commands work the same.
- **Shared lists** (More → Shared lists) — a list anyone with the link can tick off, add to, rename and remove from, like a packing or shopping list, with no account. People can type a name that is shown next to what they changed (not verified). Changes are applied one at a time on the server, so two people editing at once never overwrite each other, and the page refreshes itself every 10 seconds. Up to 200 items; links can expire (1–90 days or never) or be stopped. Needs sync connected, and the link is the only credential: this is capability-link sharing, not per-user accounts.
- **Voice commands** — the round microphone at the bottom right of every page. Tap, say one command, and it is done, with an Undo toast: "add task call mum tomorrow at 5pm for 30 minutes", "remind me to pay rent on Friday", "spent 20 on lunch", "note that the demo went well", "save idea for a podcast", "mark gym as done". A sentence with no command word becomes a task. Because speech recognition mishears, it first shows the words (editable) and what they will do; fix a word, then tap *Do it*, *Speak again* or *Cancel*. Turn that check off in Settings → Voice input → *Run voice commands without checking*.
- **Assistant** (`/assistant`, optional) — ask about your plan. Needs `ANTHROPIC_API_KEY` on the server and sync connected. Only a summary of titles, dates, times and statuses is sent, only when you press Send. It can suggest new targets, moving a target to another day, and marking one done; nothing changes until you tap Apply, and it cannot delete or rename. Without the key it just says it is not set up.
- **Import a weekly plan** — on the Weekly page, **Import JSON** fills a week from pasted JSON or a file: `{ "week": "2026-12-28", "targets": [{ "title", "description", "tags", "durationMin", "status", "subtasks" }] }` (a target can be just a title string; a bare list also works). For several weeks at once use `{ "weeks": [{ "week": "2026-12-28", "targets": [...] }, ...] }` (other fields such as plan name or phase are ignored). Titles already in that week are skipped, so importing twice is safe. See [src/lib/planImport.ts](src/lib/planImport.ts).
- **Status** — each target is *Not started*, *In progress* or *Completed*; progress and percentages roll up per day/week.
- **Quick add** — type `gym tomorrow 6pm #health` and the day, reminder time and tag are filled in.
- **Tags and subtasks** — tags with a filter; subtasks inside a target drive its status (all done = completed).
- **Reference links** — attach up to 10 links (paper, article, doc) to any daily or weekly target, with an optional label. They show as tap-to-open links on the target, are searchable, travel with *Copy over*, and can be set in the weekly JSON import (`"links": ["https://…", { "url", "title" }]`). Only `http(s)` addresses are accepted.
- **Durations and timers** — give a target a planned duration (15m, 30m, 45m, 1h, 1.5h or any number of minutes). *Start timer* counts it down; when time is up you get a notification, a sound and a *Mark done* button, and the time is added to the target's focus total. Copy over, templates and recurring targets keep the duration.
- **Recurring** — daily/weekday/weekly/monthly targets and expenses that appear on their own (**Settings → Recurring**, or choose *Repeat* when adding).
- **Carry over** — on by default: a new daily target that is still open after its day moves itself to today (shown as "moved from …"). Untick *Carry over if unfinished* under More options to keep one on its day. Not applied to the inbox, repeating targets or imported calendar events, and targets made before this default keep what they had. *Copy over* stays manual.
- **Templates** — save a day as a template and add it to any day.
- **Weekly goals** — a daily target can count toward a weekly target, which shows "3/5 daily done".
- **Expenses** — amount, category, note and date; monthly totals, category breakdown, monthly and per-category budgets, 6-month chart, monthly repeating expenses, CSV export.
- **History** — browse past days and weeks, with streaks (current and best), a 14-day chart and a 12-week heat-map.
- **XP, levels and badges** — finishing things earns XP; 18 badges (streaks, perfect days, focus time, budget months…); worked out from your data, so every device agrees. See **Progress**.
- **Streaks with a rest day** — one rest day a week keeps a streak alive without counting toward it.
- **Focus timer** — start 25 or 50 minutes on a target; the time is logged on it and charted in the weekly review.
- **Dashboard** — level and streak, "your focus for today" (3 picks), a one-tap mood check-in, a weekly intention, and "on this day" a month and a year ago.
- **Learn** — workplace phrases and vocabulary for an executive, marketer, product manager or engineer (8 phrases and 8 words each, in [src/lib/vocab.ts](src/lib/vocab.ts)): a phrase and word of the day, flashcard practice with spaced repetition, and a searchable list. A phrase of the day can show on the dashboard.
- **Insights and year in review** — plain statistics (best weekday, checklist effect, mood vs completion…) and a shareable yearly summary.
- **Feel** — confetti, a short sound and a vibration when you finish things; accent colours. All optional, per device.
- **Weekly review** — what got done, what slipped (move it to next week in one tap), spending vs the week before, and a place to plan next week.
- **Search** — across every day, week and expense; `#tag` searches tags.
- **Reminders** — morning, evening, weekly and expense nudges as notifications, plus an `.ics` calendar export for alerts that always fire. With push set up they also arrive while the app is closed.
- **Backup & restore** — JSON export/import.
- **Offline-first PWA** — installable, works with no connection.

## Develop

```bash
npm install
cp .env.example .env.local   # then fill in the values (optional: the app runs without sync)
npm run dev                  # http://localhost:3000
npm run build && npm start   # production build
```

`npm test` runs the unit tests (Vitest); `npm run build` also type-checks. `npm run test:e2e` runs browser tests ([e2e](e2e), Playwright) against the production build at phone and desktop widths: quick add, carry over, plan import and the automatic move onto days, voice commands (with a stand-in for speech recognition), and an accessibility scan (axe) of every screen in light and dark. Run `npm run build` first, and `npx playwright install chromium` once. [CI](.github/workflows/ci.yml) runs type-check, unit tests, build and the browser tests on every push and pull request. There is no linter.

Background: server errors say what to fix (missing `MONGODB_URI`, refused login, blocked network access) without revealing hosts or addresses; the assistant is limited to `ASSISTANT_HOURLY_LIMIT` answers an hour (default 30), transcription to `TRANSCRIBE_HOURLY_LIMIT` clips an hour (default 60), link and list creation to 30 an hour, and one shared list to 240 changes a minute. These limits are counted per server process, so on a host that runs several copies they are a safety net, not a hard cap.

> This repo uses a Next.js version with breaking changes. See [AGENTS.md](AGENTS.md) and read `node_modules/next/dist/docs/` before changing framework-level code.

## Developer tools
Hidden by default. Open **Settings** and tap the title seven times within three seconds; tap seven times again to hide them. They only affect the device you are on.
- **Time travel** — pretend it is another date and time (set it, or step ±1 day / +1 week). It changes "today" for targets, streaks, recurring items, reminders and the greeting; saved edits are still stamped with the real time. An orange pill on every screen shows it is on and resets it.
- **Test data** — fills up to a year before today with targets, checklists, expenses, moods, rest days, weekly targets, recurring rules and a template. It is the same every time, tells a story (Tuesdays go well, Fridays do not), and **Remove test data** deletes exactly what it added. Loading is disabled while sync is connected, so test data cannot reach your real database.
- **Inspect** — items per kind, deletion records, data size and browser storage, sync state, how many changes are not uploaded yet, and "Upload everything again".
- **Erase all data on this device** — two taps.

## Sync setup
| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Atlas connection string with your database user and password (URL-encode special characters in the password) |
| `MONGODB_DB` | Optional database name, default `target_tracker` |
| `APP_PASSCODE` | A long random passcode, at least 12 characters. There is no rate limiting, so do not use a guessable one |
| `OPENAI_API_KEY` | Optional. Turns on *more accurate transcription* for voice input. `TRANSCRIBE_MODEL` (default `gpt-transcribe`) and `TRANSCRIBE_HOURLY_LIMIT` (default 60) are optional |

### Notifications while the app is closed (optional)
Needs sync (above) plus these variables. Without them the Settings toggle reports that push is not set up.

| Variable | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | A key pair from `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | A contact for the push services: `mailto:you@example.com` or an `https://` URL |
| `CRON_SECRET` | A random secret of at least 12 characters |

Something must call `GET` or `POST /api/push/send/` **every minute** with `Authorization: Bearer <CRON_SECRET>`: Vercel Cron (plan limits apply), GitHub Actions, cron-job.org or similar. Then turn on **Settings → Reminders → When the app is closed** on each device. The server reads reminder settings and the time zone from the device, decides what is due from the synced data, and sends each reminder once.

**Timers too.** When you start a timer on a target, the app tells the server when it ends; the same every-minute job then sends "Time’s up" even if the app is closed, so the alert can be up to a minute late. Stopping or finishing the timer cancels it. With push off, the alert only appears while the app is open.

In Atlas, add the server's IP address under **Network Access**. Then open the app, go to **Settings → Sync** and enter the passcode once on each device. Without these variables the app still runs, on-device only.

## Build & host
`npm run build`, then `npm start`. Host it somewhere that runs Node (for example Vercel) with the variables above, over HTTPS. Open it in Chrome on Android, then **⋮ → Install app**. After installing it works offline and syncs when back online. Open the app twice after an update.

## Your data
- Saved on the device first. With sync connected it is also stored in your MongoDB; otherwise it never leaves the phone.
- When two devices change the same item, the newer edit wins.
- Reminder, currency, budget (including per-category) and theme settings are per device and are not synced.
- Targets, expenses, recurring rules and templates are synced and included in backups.
- Use **Settings → Backup & restore** to save or restore a JSON backup.
- Daily and weekly targets are kept separately; nothing carries over between days/weeks unless you tap *Copy over* or *Move to…*.

## Architecture

### Pages
All pages are static client-rendered screens under [src/app/(app)](src/app/(app)): `/` (dashboard), `/daily`, `/weekly`, `/expenses`, `/history`, `/search`, `/review`, `/recurring`, `/settings`. The only server code is `POST /api/sync` and the push endpoints `GET`/`POST /api/push` and `GET`/`POST /api/push/send`. [next.config.ts](next.config.ts) sets `trailingSlash: true`.

### Data model ([src/types.ts](src/types.ts))
| Type | Key fields |
| --- | --- |
| `DailyTarget` | `_id`, `title`, `description`, `status`, `date` (`YYYY-MM-DD`), `remindAt?` (`HH:MM`), `tags?`, `subtasks?`, `movedFrom?`, `carry?`, `goalId?` (a weekly target), `ruleId?`, `createdAt`, `updatedAt` |
| `WeeklyTarget` | same shared fields, with `weekStartDate` / `weekEndDate` (Monday–Sunday) instead of `date` |
| `Expense` | `_id`, `amount` (major units, ≤ 2 decimals), `category`, `note`, `date`, `ruleId?`, timestamps |
| `Rule` | A recurring target or expense: `what`, `title`, `repeat` (`daily`/`weekdays`/`weekly`+weekday/`monthly`+day), `startDate`, `endDate?`, plus `remindAt`/`tags` or `amount`/`category` |
| `Template` | `name` and `items[]` (title, description, tags, remindAt) |
| `Mark` | One small note per day or week with the id `type:key`: `rest:<date>`, `mood:<date>` (1–5) or `intention:<Monday>` (text). Targets also carry `focusMin` (minutes of focus time). |
| `Debt` | Money between you and one person: `person`, `amount` (≤ 2 decimals), `note`, `owing?` (true when *you* owe them; absent = they owe you), `date` (lent or borrowed), `due?`, `payments?[{id, amount, date}]`, timestamps. What is left is `amount` minus the payments |

Recurring items get the fixed id `ruleId:date` and a fixed `updatedAt` at that day's start. Two devices (or the push server) that both create one therefore produce the identical record, and deleting one leaves a deletion record that stops it coming back.

Dates are local-time calendar-day strings ([src/lib/dates.ts](src/lib/dates.ts)); weeks start on Monday; months are `YYYY-MM` keys ([src/lib/spend.ts](src/lib/spend.ts)).

### On-device storage
[src/lib/api.ts](src/lib/api.ts) is the data layer: every read and write goes to `localStorage`, then fires a change event so views re-render (hooks in `useTargets.ts`, `useExpenses.ts`, `useSyncVersion.ts`). Deleted items are kept as tombstones so deletions sync.

| localStorage key | Contents | Synced |
| --- | --- | --- |
| `tt-data-v1` | targets, expenses, rules, templates, marks, debts | yes |
| `tt-passcode`, `tt-synced`, `tt-last-sync` | sync credentials and bookkeeping | no |
| `tt-reminders-v1`, `tt-fired-v1` | reminder settings and today's fired reminders | no |
| `tt-spend-v1` | currency, monthly and per-category budgets | no |
| `tt-last-backup` | time of the last JSON backup | no |
| `tt-feel`, `tt-accent` | sound/vibration/confetti choices and accent colour | no |
| `tt-focus` | the running focus session | no |
| `tt-game` | the highest level and badges already announced | no |
| `tt-learn-role`, `tt-learn-progress` | chosen role and each card's box and due date | no |

### Sync ([src/lib/sync.ts](src/lib/sync.ts), [src/app/api/sync/route.ts](src/app/api/sync/route.ts))
1. The client collects local records whose `updatedAt` differs from the version the server is known to have (`tt-synced`) and POSTs them in batches of 500 to `/api/sync/` with `Authorization: Bearer <passcode>`.
2. The server checks the passcode in constant time, validates and cleans every record ([src/lib/records.ts](src/lib/records.ts)), upserts each into the MongoDB `records` collection and returns **all** stored records.
3. Conflict rule: per item, the record with the later `updatedAt` wins. The upsert is a single atomic pipeline update, so concurrent devices cannot clobber each other. On edit, `updatedAt` is forced to be later than the item's previous value, so an edit still wins when another device's clock runs ahead.
4. The client applies newer remote records and fires an event so open views reload.

Server limits: 4 MB body, 500 records per request. Responses: `401` wrong passcode, `503` sync not configured or database unreachable, `400`/`413` bad input.

Sync runs from [SyncRunner](src/components/SyncRunner.tsx) and can be controlled in [SyncCard](src/components/SyncCard.tsx) under Settings.

### Reminders ([src/lib/reminders.ts](src/lib/reminders.ts))
Computed on-device by [ReminderRunner](src/components/ReminderRunner.tsx). Browsers only show notifications while the app is open or alive in the background; an `.ics` export covers alerts that must always fire. Reminders more than a short time overdue are skipped and the target simply shows as overdue.

### Offline / PWA
[public/sw.js](public/sw.js) pre-caches every page and the `/_next/static` assets they reference, so every screen works offline after the first load. **Bump `VERSION` in `sw.js` when shipping an update** so old caches are dropped. [PwaSupport](src/components/PwaSupport.tsx) registers it (production only); [src/app/manifest.ts](src/app/manifest.ts) defines the install manifest.

## Rebuilding this app
[docs/REPLICATION.md](docs/REPLICATION.md) is a spec for an AI agent or developer to recreate the app: build order, data-layer and sync rules, screen behaviour, reminder logic, design tokens, service worker and a verification checklist.

## Layout
- `src/app` — pages, manifest, `api/sync` and `api/push` routes
- `src/components` — UI (`*View` per screen, plus forms, nav, toast, runners for sync and reminders)
- `src/lib` — data layer, dates, record validation, reminders, spend helpers, hooks
- `src/lib/server/mongo.ts` — pooled MongoDB client (server only)
- `public/sw.js` — offline-first service worker
