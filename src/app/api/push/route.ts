import { createHash } from 'node:crypto'
import type { Collection } from 'mongodb'
import { normalizeSettings } from '@/lib/reminderRules'
import { fail, passcodeError } from '@/lib/server/auth'
import { dbFailure } from '@/lib/server/dbFailure'
import { validZone } from '@/lib/server/localTime'
import { pushDevices, type PushDoc } from '@/lib/server/mongo'
import { publicKey } from '@/lib/server/push'
import { parseTimer } from '@/lib/timerPush'

const MAX_BODY = 20_000

const text = (x: unknown, max: number) => (typeof x === 'string' && x.length > 0 && x.length <= max ? x : null)
const idOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex')

/** The public key the browser needs to subscribe; 503 when push is not set up. */
export async function GET() {
  const key = publicKey()
  return key ? Response.json({ publicKey: key }) : fail(503, 'Push notifications are not set up on the server.')
}

/**
 * `{action:'subscribe', subscription, settings, tz}` stores or refreshes a device; `{action:'unsubscribe', endpoint}` removes it;
 * `{action:'timer', endpoint, timer}` and `{action:'timer-cancel', endpoint}` set or clear the timer to announce.
 */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied
  if (!publicKey()) return fail(503, 'Push notifications are not set up on the server.')

  const raw = await req.text()
  if (raw.length > MAX_BODY) return fail(413, 'Too much data in one request.')
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
    if (typeof body !== 'object' || body === null) throw new Error()
  } catch {
    return fail(400, 'Invalid request.')
  }

  if (body.action === 'unsubscribe') {
    const endpoint = text(body.endpoint, 1000)
    if (!endpoint) return fail(400, 'Invalid request.')
    return write((col) => col.deleteOne({ _id: idOf(endpoint) }))
  }
  if (body.action === 'timer' || body.action === 'timer-cancel') {
    const endpoint = text(body.endpoint, 1000)
    if (!endpoint) return fail(400, 'Invalid request.')
    if (body.action === 'timer-cancel') return write((col) => col.updateOne({ _id: idOf(endpoint) }, { $unset: { timer: '' } }))
    const timer = parseTimer(body.timer, Date.now())
    if (!timer) return fail(400, 'Invalid request.')
    // Only a device that already subscribed is updated; nothing is created here.
    return write((col) => col.updateOne({ _id: idOf(endpoint) }, { $set: { timer } }))
  }
  if (body.action !== 'subscribe') return fail(400, 'Invalid request.')

  const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined
  const endpoint = text(sub?.endpoint, 1000)
  const p256dh = text(sub?.keys?.p256dh, 300)
  const auth = text(sub?.keys?.auth, 300)
  if (!endpoint || !p256dh || !auth || !endpoint.startsWith('https://') || !validZone(body.tz)) return fail(400, 'Invalid request.')

  const settings = normalizeSettings(body.settings)
  const tz = body.tz
  // Settings and time zone are refreshed; what was already sent today is kept so nothing repeats.
  return write((col) =>
    col.updateOne(
      { _id: idOf(endpoint) },
      {
        $set: { subscription: { endpoint, keys: { p256dh, auth } }, settings, tz, updatedAt: new Date().toISOString() } satisfies Partial<PushDoc>,
        $setOnInsert: { sent: { day: '', ids: [] } },
      },
      { upsert: true },
    ),
  )
}

async function write(op: (col: Collection<PushDoc>) => Promise<unknown>) {
  try {
    await op(await pushDevices())
    return Response.json({ ok: true })
  } catch (e) {
    console.error('Push update failed', e)
    return fail(503, dbFailure(e))
  }
}
