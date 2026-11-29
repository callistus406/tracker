import { MongoClient, type Collection } from 'mongodb'
import type { SyncRecord } from '../records'

export type RecordDoc = SyncRecord & { _id: string }

// Kept on globalThis so dev hot reloads reuse one connection pool.
const store = globalThis as unknown as { mongo?: Promise<MongoClient> }

export async function records(): Promise<Collection<RecordDoc>> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set')
  store.mongo ??= new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect().catch((e) => {
    delete store.mongo // retry on the next request
    throw e
  })
  const client = await store.mongo
  return client.db(process.env.MONGODB_DB || 'target_tracker').collection<RecordDoc>('records')
}
