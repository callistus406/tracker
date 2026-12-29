import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { TOKEN_RE, type SharePayload } from '@/lib/share'
import { shares } from '@/lib/server/mongo'
import { hashToken } from '@/lib/server/shareStore'

// A link is only a lookup key: this page shows the one snapshot stored for it and nothing else.
export const metadata: Metadata = {
  title: 'Shared itinerary',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

interface Found {
  payload: SharePayload
  createdAt: string
  expiresAt: string | null
}

const find = cache(async (token: string): Promise<Found | null> => {
  if (!TOKEN_RE.test(token)) return null // cannot be a real link: skip the database
  try {
    const doc = await (await shares()).findOneAndUpdate({ _id: hashToken(token) }, { $inc: { views: 1 } })
    if (!doc || (doc.expiresAt && Date.parse(doc.expiresAt) < Date.now())) return null
    return { payload: doc.payload, createdAt: doc.createdAt, expiresAt: doc.expiresAt }
  } catch (e) {
    console.error('Share lookup failed', e)
    return null
  }
})

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const stamp = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function SharedItinerary({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const found = await find(token)
  if (!found) notFound()
  const { payload, createdAt, expiresAt } = found

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="text-2xl font-semibold">{payload.title}</h1>
      <p className="mt-1 text-sm text-muted">
        {day(payload.from)} to {day(payload.to)}
      </p>
      <div className="mt-6 space-y-6">
        {payload.days.map((d) => (
          <section key={d.date} aria-labelledby={`d-${d.date}`}>
            <h2 id={`d-${d.date}`} className="border-b border-line pb-1.5 text-sm font-semibold tracking-wide text-accent">
              {day(d.date)}
            </h2>
            <ul className="mt-2 divide-y divide-line">
              {d.items.map((i, n) => (
                <li key={n} className="flex gap-4 py-3">
                  <span className="w-24 shrink-0 text-sm tabular-nums text-muted">
                    {i.time ? (i.endTime ? `${i.time}–${i.endTime}` : i.time) : ''}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium wrap-anywhere">{i.title}</span>
                    {i.note && <span className="mt-1 block text-sm whitespace-pre-wrap text-muted wrap-anywhere">{i.note}</span>}
                    {i.links?.map((l) => (
                      <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block text-sm text-accent underline wrap-anywhere">
                        {l.title || l.url}
                      </a>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-10 border-t border-line pt-4 text-xs text-muted">
        A read-only copy made on {stamp(createdAt)}
        {expiresAt ? `. This link works until ${stamp(expiresAt)}.` : '.'} Changes made afterwards are not shown here.
      </p>
    </main>
  )
}
