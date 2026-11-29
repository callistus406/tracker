import { createHash, timingSafeEqual } from 'node:crypto'
import { cleanRecord, recordKey, type SyncRecord } from '@/lib/records'
import { records, type RecordDoc } from '@/lib/server/mongo'

const MIN_PASSCODE = 12
const MAX_BODY = 4_000_000
const MAX_RECORDS = 500

const fail = (status: number, error: string) => Response.json({ error }, { status })

const digest = (s: string) => createHash('sha256').update(s).digest()

function authorized(req: Request, passcode: string) {
  const sent = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
  return timingSafeEqual(digest(sent), digest(encodeURIComponent(passcode)))
}

/** Keeps whichever copy is newer. One atomic operation, so two devices syncing at once cannot clobber each other. */
function upsert(r: SyncRecord) {
  const _id = recordKey(r.kind, r.id)
  const doc: RecordDoc = { _id, ...r }
  return {
    updateOne: {
      filter: { _id },
      update: [
        {
          $replaceWith: {
            $cond: [{ $gt: [{ $literal: r.updatedAt }, { $ifNull: ['$updatedAt', ''] }] }, { $literal: doc }, '$$ROOT'],
          },
        },
      ],
      upsert: true,
    },
  }
}

/** Takes the device's changes and returns everything stored. */
export async function POST(req: Request) {
  const passcode = process.env.APP_PASSCODE
  if (!passcode || passcode.length < MIN_PASSCODE) {
    console.error(`APP_PASSCODE must be set to at least ${MIN_PASSCODE} characters`)
    return fail(503, 'Sync is not set up on the server.')
  }
  if (!authorized(req, passcode)) return fail(401, 'Wrong passcode.')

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
    return fail(503, 'Could not reach the database.')
  }
}
