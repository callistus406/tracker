import { cleanNewList, MAX_LISTS, MAX_LIST_ITEMS } from '@/lib/lists'
import { EXPIRY_CHOICES } from '@/lib/share'
import { fail, passcodeError } from '@/lib/server/auth'
import { dbFailure } from '@/lib/server/dbFailure'
import { newItemId } from '@/lib/server/listStore'
import { lists } from '@/lib/server/mongo'
import { allow } from '@/lib/server/rateLimit'
import { hashToken, newShareId, newToken } from '@/lib/server/shareStore'

const MAX_BODY = 100_000
const DAY_MS = 86_400_000

/** Owner actions on shared lists: create, list, stop. People with the link use /api/lists/[token] instead. */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied

  const text = await req.text()
  if (text.length > MAX_BODY) return fail(413, 'That is too much to send at once.')
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error()
  } catch {
    return fail(400, 'Invalid request.')
  }

  // Check the request before touching the database, so bad input never costs a connection.
  const action = body.action
  if (action !== 'create' && action !== 'list' && action !== 'revoke') return fail(400, 'Invalid request.')
  const input = action === 'create' ? cleanNewList(body) : null
  if (action === 'create' && !input) return fail(400, `Give the list a title, and at most ${MAX_LIST_ITEMS} items of up to 200 characters.`)
  const days = body.expiryDays === null ? null : body.expiryDays
  if (action === 'create' && days !== null && !(typeof days === 'number' && EXPIRY_CHOICES.includes(days))) return fail(400, 'Invalid expiry.')
  if (action === 'revoke' && (typeof body.id !== 'string' || body.id.length > 40)) return fail(400, 'Invalid request.')

  try {
    const col = await lists()

    if (action === 'list') {
      const docs = await col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
      return Response.json({
        lists: docs.map((d) => ({ id: d.id, title: d.title, items: d.items.length, open: d.items.filter((i) => !i.done).length, createdAt: d.createdAt, updatedAt: d.updatedAt, expiresAt: d.expiresAt })),
      })
    }

    if (action === 'revoke') {
      await col.deleteOne({ id: body.id as string })
      return Response.json({ ok: true })
    }

    if (!allow('list-create', 30, 3_600_000)) return fail(429, 'You have made a lot of lists in an hour. Try again a little later.')
    if ((await col.countDocuments()) >= MAX_LISTS) return fail(409, `You can have ${MAX_LISTS} shared lists at once. Stop sharing one first.`)
    const token = newToken()
    const now = new Date()
    const at = now.toISOString()
    const expiresAt = days === null ? null : new Date(now.getTime() + (days as number) * DAY_MS).toISOString()
    const id = newShareId()
    await col.insertOne({
      _id: hashToken(token),
      id,
      title: input!.title,
      items: input!.items.map((title) => ({ id: newItemId(), title, done: false, at })),
      createdAt: at,
      updatedAt: at,
      expiresAt,
    })
    return Response.json({ id, token, expiresAt })
  } catch (e) {
    console.error('Lists failed', e)
    return fail(503, dbFailure(e))
  }
}
