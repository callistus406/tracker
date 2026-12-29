import Link from 'next/link'
import { IconShare } from './Icons'

/** Opens the share page with this range already chosen. */
export function ShareLink({ from, to }: { from: string; to: string }) {
  return (
    <Link
      href={`/sharing/?from=${from}&to=${to}`}
      className="inline-flex items-center gap-1.5 rounded-full border border-accent px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent-soft"
    >
      <IconShare size={14} />
      Share this week
    </Link>
  )
}
