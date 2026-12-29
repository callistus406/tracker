import { MongoClient, type Collection, type Db } from 'mongodb'
import type { ReminderSettings } from '../reminderRules'
import type { ListItem } from '../lists'
import type { SyncRecord } from '../records'
import type { SharePayload } from '../share'
import type { PushTimer } from '../timerPush'

export type RecordDoc = SyncRecord & { _id: string }

/** One device that gets push notifications while its app is closed. */
export interface PushDoc {
  /** SHA-256 of the endpoint. */
  _id: string
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
  settings: ReminderSettings
  /** IANA time zone of the device, so "8:00" means 8:00 there. */
  tz: string
  /** Reminder ids already sent on `day`. */
  sent: { day: string; ids: string[] }
  /** The timer running on this device, so the server can announce its end. */
  timer?: PushTimer
  updatedAt: string
}

/** A shared itinerary. The link's token is never stored, only its hash. */
export interface ShareDoc {
  /** SHA-256 of the token. */
  _id: string
  /** For the owner's list; separate from the token. */
  id: string
  payload: SharePayload
  createdAt: string
  /** ISO time, or null for no expiry. */
  expiresAt: string | null
  views: number
}

/** A list shared with other people. Like a share, the link's token is never stored, only its hash. */
export interface ListDoc {
  /** SHA-256 of the token. */
  _id: string
  /** For the owner's management list; separate from the token. */
  id: string
  title: string
  items: ListItem[]
  createdAt: string
  updatedAt: string
  /** ISO time, or null for no expiry. */
  expiresAt: string | null
}

// Kept on globalThis so dev hot reloads reuse one connection pool.
const store = globalThis as unknown as { mongo?: Promise<MongoClient> }

async function database(): Promise<Db> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set')
  store.mongo ??= new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect().catch((e) => {
    delete store.mongo // retry on the next request
    throw e
  })
  const client = await store.mongo
  return client.db(process.env.MONGODB_DB || 'target_tracker')
}

export async function records(): Promise<Collection<RecordDoc>> {
  return (await database()).collection<RecordDoc>('records')
}

export async function pushDevices(): Promise<Collection<PushDoc>> {
  return (await database()).collection<PushDoc>('push')
}

export async function lists(): Promise<Collection<ListDoc>> {
  return (await database()).collection<ListDoc>('lists')
}

export async function shares(): Promise<Collection<ShareDoc>> {
  return (await database()).collection<ShareDoc>('shares')
}

