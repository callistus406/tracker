import { randomBytes } from 'node:crypto'
import type { Collection } from 'mongodb'
import { MAX_LIST_ITEMS, type ListItem, type ListOp } from '../lists'
import type { ListDoc } from './mongo'

export const newItemId = () => randomBytes(6).toString('base64url')

/** A list that has not expired. Expiry times are ISO strings, which compare correctly as text. */
export const alive = (hash: string, now: Date) => ({ _id: hash, $or: [{ expiresAt: null }, { expiresAt: { $gt: now.toISOString() } }] })

export type OpResult = { ok: true; doc: ListDoc } | { ok: false; reason: 'missing' | 'full' }

/**
 * Applies one change with a single atomic update, so two people editing at once cannot overwrite each other.
 * A change to an item that is already gone is not an error: the caller gets the list as it is now.
 */
export async function applyOp(col: Collection<ListDoc>, hash: string, op: ListOp, now = new Date()): Promise<OpResult> {
  const at = now.toISOString()
  const base = alive(hash, now)
  const touch = { updatedAt: at }
  let doc: ListDoc | null
  if (op.op === 'add') {
    const item: ListItem = { id: newItemId(), title: op.title, done: false, ...(op.name && { by: op.name }), at }
    // The index check refuses the add atomically once the list is full.
    doc = await col.findOneAndUpdate({ ...base, [`items.${MAX_LIST_ITEMS - 1}`]: { $exists: false } }, { $push: { items: item }, $set: touch }, { returnDocument: 'after' })
  } else if (op.op === 'remove') {
    doc = await col.findOneAndUpdate(base, { $pull: { items: { id: op.id } }, $set: touch }, { returnDocument: 'after' })
  } else {
    const set =
      op.op === 'toggle'
        ? { 'items.$.done': op.done, 'items.$.at': at, ...(op.name && { 'items.$.by': op.name }), ...touch }
        : { 'items.$.title': op.title, 'items.$.at': at, ...(op.name && { 'items.$.by': op.name }), ...touch }
    doc = await col.findOneAndUpdate({ ...base, 'items.id': op.id }, { $set: set }, { returnDocument: 'after' })
  }
  if (doc) return { ok: true, doc }
  // Nothing matched: the list is gone or expired, it is full, or the item no longer exists.
  const current = await col.findOne(base)
  if (!current) return { ok: false, reason: 'missing' }
  return op.op === 'add' ? { ok: false, reason: 'full' } : { ok: true, doc: current }
}
