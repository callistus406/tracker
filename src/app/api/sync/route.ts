import { cleanRecord } from '@/lib/records'
import { fail, passcodeError } from '@/lib/server/auth'
import { dbFailure } from '@/lib/server/dbFailure'
import { records } from '@/lib/server/mongo'
import { upsert } from '@/lib/server/upsert'

const MAX_BODY = 4_000_000
const MAX_RECORDS = 500

/** Takes the device's changes and returns everything stored. */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied

  const body = await req.text()
  if (body.length > MAX_BODY) return fail(413, 'Too much data in one request.')
  let sent: unknown
  try {
    sent = JSON.parse(body)?.records
  } catch {
    return fail(400, 'Invalid request.')
  }
  if (!Array.isArray(sent) || sent.length > MAX_RECORDS) return fail(400, 'Invalid request.')
  const changes = sent.map(cleanRecord)
  if (!changes.every((r) => r !== null)) return fail(400, 'Some items could not be read.')

  try {
    const col = await records()
    if (changes.length) await col.bulkWrite(changes.map(upsert), { ordered: false })
    const all = await col.find({}, { projection: { _id: 0 } }).toArray()
    return Response.json({ records: all })
  } catch (e) {
    console.error('Sync failed', e)
    return fail(503, dbFailure(e))
  }
}
