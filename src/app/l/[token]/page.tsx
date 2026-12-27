import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SharedListView } from '@/components/SharedListView'
import { TOKEN_RE } from '@/lib/lists'
import { alive } from '@/lib/server/listStore'
import { lists } from '@/lib/server/mongo'
import { hashToken } from '@/lib/server/shareStore'

// A link is only a lookup key: this page shows the one list stored for it and nothing else.
export const metadata: Metadata = {
  title: 'Shared list',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

export default async function SharedList({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!TOKEN_RE.test(token)) notFound() // cannot be a real link: skip the database
  let doc
  try {
    doc = await (await lists()).findOne(alive(hashToken(token), new Date()))
  } catch (e) {
    console.error('List lookup failed', e)
  }
  if (!doc) notFound()
  return <SharedListView token={token} initial={{ title: doc.title, items: doc.items, updatedAt: doc.updatedAt, expiresAt: doc.expiresAt }} />
}
