# Target Tracker

Personal daily & weekly target tracker. A Next.js (React, TypeScript, Tailwind) app that works offline from **on-device** storage and can optionally sync to **MongoDB**, protected by a single passcode.

## Develop

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

## Sync setup
| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Atlas connection string with your database user and password (URL-encode special characters in the password) |
| `MONGODB_DB` | Optional database name, default `target_tracker` |
| `APP_PASSCODE` | A long random passcode, at least 12 characters. There is no rate limiting, so do not use a guessable one |

In Atlas, add the server's IP address under **Network Access**. Then open the app, go to **Settings → Sync** and enter the passcode once on each device. Without these variables the app still runs, on-device only.

## Build & host
`npm run build`, then `npm start`. Host it somewhere that runs Node (for example Vercel) with the variables above, over HTTPS. Open it in Chrome on Android, then **⋮ → Install app**. After installing it works offline and syncs when back online. Open the app twice after an update.

## Your data
- Saved on the device first. With sync connected it is also stored in your MongoDB; otherwise it never leaves the phone.
- When two devices change the same item, the newer edit wins.
- Reminder, currency, budget and theme settings are per device and are not synced.
- Use **Settings → Backup & restore** to save or restore a JSON backup.
- Daily and weekly targets are kept separately; nothing carries over between days/weeks unless you tap *Copy over* or *Move to…*.

## Layout
- `src/app` — pages (`/`, `/daily`, `/weekly`, `/history`) and the manifest
- `src/lib/api.ts` — the on-device data layer (targets, summaries, backup)
- `src/lib/sync.ts`, `src/app/api/sync` — device ⇄ MongoDB sync
- `src/components`, `src/lib` — UI and helpers
- `public/sw.js` — offline-first service worker
