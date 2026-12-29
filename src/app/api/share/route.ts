import { EXPIRY_CHOICES, cleanShare } from '@/lib/share'
import { fail, passcodeError } from '@/lib/server/auth'
import { dbFailure } from '@/lib/server/dbFailure'
import { shares } from '@/lib/server/mongo'
import { allow } from '@/lib/server/rateLimit'
import { hashToken, newShareId, newToken } from '@/lib/server/shareStore'

const MAX_BODY = 200_000
const MAX_SHARES = 50
const DAY_MS = 86_400_000

/** Owner actions on shared itineraries: create, list, stop. The public page reads them without this route. */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied

  const text = await req.text()
  if (text.length > MAX_BODY) return fail(413, 'That itinerary is too large to share.')
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error()
  } catch {
    return fail(400, 'Invalid request.')
  }

  // Check the request before touching the database, so bad input never costs a connection.
  const action = body.action
  const payload = action === 'create' ? cleanShare(body.payload) : null
  if (action === 'create' && !payload) return fail(400, 'Pick at least one day with something in it, up to two months.')
  const days = body.expiryDays === null ? null : body.expiryDays
  if (action === 'create' && days !== null && !(typeof days === 'number' && EXPIRY_CHOICES.includes(days))) return fail(400, 'Invalid expiry.')
  if (action === 'revoke' && (typeof body.id !== 'string' || body.id.length > 40)) return fail(400, 'Invalid request.')
  if (action !== 'create' && action !== 'list' && action !== 'revoke') return fail(400, 'Invalid request.')

  try {
    const col = await shares()

    if (action === 'list') {
      const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
      return Response.json({
        shares: docs.map((d) => ({
          id: d.id,
          title: d.payload.title,
          from: d.payload.from,
          to: d.payload.to,
          items: d.payload.days.reduce((n, day) => n + day.items.length, 0),
          createdAt: d.createdAt,
          expiresAt: d.expiresAt,
          views: d.views,
        })),
      })
    }

    if (action === 'revoke') {
      await col.deleteOne({ id: body.id as string })
      return Response.json({ ok: true })
    }

    if (!allow('share-create', 30, 3_600_000)) return fail(429, 'You have made a lot of links in an hour. Try again a little later.')
    if ((await col.countDocuments()) >= MAX_SHARES) return fail(409, `You can have ${MAX_SHARES} shared links at once. Stop sharing one first.`)
    const token = newToken()
    const now = Date.now()
    const expiresAt = days === null ? null : new Date(now + (days as number) * DAY_MS).toISOString()
    const id = newShareId()
    await col.insertOne({ _id: hashToken(token), id, payload: payload!, createdAt: new Date(now).toISOString(), expiresAt, views: 0 })
    return Response.json({ id, token, expiresAt })
  } catch (e) {
    console.error('Share failed', e)
    return fail(503, dbFailure(e))
  }
}
