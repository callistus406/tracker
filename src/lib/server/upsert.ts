import { recordKey, type SyncRecord } from '../records'
import type { RecordDoc } from './mongo'

/** Keeps whichever copy is newer. One atomic operation, so two writers at once cannot clobber each other. */
export function upsert(r: SyncRecord) {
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
