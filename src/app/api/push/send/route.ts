import { cleanRecord, recordKey, type SyncRecord } from '@/lib/records'
import { computeDue, type Data } from '@/lib/reminderRules'
import { instances } from '@/lib/recurrence'
import type { DailyTarget, Expense, Rule, WeeklyTarget } from '@/types'
import { cronError, fail } from '@/lib/server/auth'
import { localTime } from '@/lib/server/localTime'
import { pushDevices, records } from '@/lib/server/mongo'
import { publicKey, sender } from '@/lib/server/push'
import { upsert } from '@/lib/server/upsert'
import { timerDue, timerMessage } from '@/lib/timerPush'

/**
 * Sends the reminders that are due to every subscribed device. Call it every minute from a scheduler
 * with `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this header for GET requests).
 */
async function run(req: Request) {
  const denied = cronError(req)
  if (denied) return denied
  if (!publicKey()) return fail(503, 'Push notifications are not set up on the server.')

  try {
    const devices = await (await pushDevices()).find().toArray()
    if (!devices.length) return Response.json({ sent: 0 })

    const col = await records()
    const all: SyncRecord[] = await col.find({}, { projection: { _id: 0 } }).toArray()
    const have = new Set(all.map((r) => recordKey(r.kind, r.id)))
    const rules = all.flatMap((r) => (r.kind === 'rules' && r.data ? [r.data as Rule] : []))

    const now = new Date()
    const zones = [...new Set(devices.map((d) => d.tz))]
    const days = [...new Set(zones.map((tz) => localTime(now, tz).day))]

    // Make today's recurring items exist even if no device has opened the app yet. Ids are fixed
    // (`ruleId:date`), so this agrees with what the devices create themselves.
    const created: SyncRecord[] = []
    for (const day of days) {
      for (const rule of rules) {
        const kind = rule.what === 'target' ? 'daily' : 'expenses'
        for (const item of instances(rule, day, day, (k, id) => have.has(recordKey(k, id)))) {
          const rec = cleanRecord({ kind, id: item._id, updatedAt: item.updatedAt, data: item })
          if (!rec) continue
          created.push(rec)
          have.add(recordKey(kind, item._id))
        }
      }
    }
    if (created.length) {
      await col.bulkWrite(created.map(upsert), { ordered: false })
      all.push(...created)
    }

    const live = all.filter((r) => r.data)
    const data: Data = {
      daily: live.filter((r) => r.kind === 'daily').map((r) => r.data as DailyTarget),
      weekly: live.filter((r) => r.kind === 'weekly').map((r) => r.data as WeeklyTarget),
      expenses: live.filter((r) => r.kind === 'expenses').map((r) => r.data as Expense),
    }

    const push = sender()
    const devicesCol = await pushDevices()
    let sent = 0
    for (const d of devices) {
      // A timer that has run out is announced first, and cleared so it is sent only once.
      if (timerDue(d.timer, now.getTime())) {
        try {
          await push.sendNotification(d.subscription, JSON.stringify({ ...timerMessage(d.timer!), url: '/', tag: 'focus' }), { TTL: 600 })
          sent++
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode
          if (status !== 404 && status !== 410) console.error('Push failed', status ?? e)
        }
        await devicesCol.updateOne({ _id: d._id }, { $unset: { timer: '' } })
      }
      const at = localTime(now, d.tz)
      const already = new Set(d.sent.day === at.day ? d.sent.ids : [])
      const fresh = computeDue(d.settings, data, at).filter((x) => !already.has(x.id))
      if (!fresh.length) continue
      let gone = false
      for (const due of fresh) {
        try {
          await push.sendNotification(d.subscription, JSON.stringify({ title: due.title, body: due.body, url: due.url, tag: due.id }), { TTL: 3600 })
          already.add(due.id)
          sent++
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) gone = true // the device unsubscribed
          else console.error('Push failed', status ?? e)
          break
        }
      }
      if (gone) await devicesCol.deleteOne({ _id: d._id })
      else await devicesCol.updateOne({ _id: d._id }, { $set: { sent: { day: at.day, ids: [...already] } } })
    }
    return Response.json({ sent })
  } catch (e) {
    console.error('Push send failed', e)
    return fail(503, 'Could not send notifications.')
  }
}

export const GET = run
export const POST = run
