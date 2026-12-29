import { cleanOp, TOKEN_RE } from '@/lib/lists'
import { fail } from '@/lib/server/auth'
import { dbFailure } from '@/lib/server/dbFailure'
import { alive, applyOp } from '@/lib/server/listStore'
import { lists, type ListDoc } from '@/lib/server/mongo'
import { allow } from '@/lib/server/rateLimit'
import { hashToken } from '@/lib/server/shareStore'

const MAX_BODY = 2_000
const MINUTE = 60_000
// Anyone holding the link can write, so writes are limited: per list, and across all lists (which also bounds guessing).
const PER_LIST = 240
const ALL_LISTS = 1_200

const NO_STORE = { 'Cache-Control': 'no-store' }
const view = (d: ListDoc) => ({ title: d.title, items: d.items, updatedAt: d.updatedAt, expiresAt: d.expiresAt })
const gone = () => Response.json({ error: 'This list is no longer shared.' }, { status: 404, headers: NO_STORE })

/**
 * Public, by link: the token is the only credential, so nothing here can reach anything but this one list.
 * Unknown, malformed and expired tokens all answer the same 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!TOKEN_RE.test(token)) return gone()
  if (!allow('lists-public', ALL_LISTS, MINUTE) || !allow(`list:${hashToken(token)}`, PER_LIST, MINUTE)) return fail(429, 'Too many requests. Try again in a moment.')
  try {
    const doc = await (await lists()).findOne(alive(hashToken(token), new Date()))
    return doc ? Response.json(view(doc), { headers: NO_STORE }) : gone()
  } catch (e) {
    console.error('List read failed', e)
    return fail(503, dbFailure(e))
  }
}

/** `{op: 'add'|'toggle'|'rename'|'remove', …}` → the list as it is after the change. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!TOKEN_RE.test(token)) return gone()
  const text = await req.text()
  if (text.length > MAX_BODY) return fail(413, 'That is too much to send at once.')
  let op
  try {
    op = cleanOp(JSON.parse(text))
  } catch {
    op = null
  }
  if (!op) return fail(400, 'Invalid request.')
  const hash = hashToken(token)
  if (!allow('lists-public', ALL_LISTS, MINUTE) || !allow(`list:${hash}`, PER_LIST, MINUTE)) return fail(429, 'Too many changes. Try again in a moment.')
  try {
    const result = await applyOp(await lists(), hash, op)
    if (result.ok) return Response.json(view(result.doc), { headers: NO_STORE })
    return result.reason === 'full' ? fail(409, 'This list is full. Remove something first.') : gone()
  } catch (e) {
    console.error('List change failed', e)
    return fail(503, dbFailure(e))
  }
}
