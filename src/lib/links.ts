// Links as lines of text, for forms with a plain text box: "https://example.com/paper | Paper title".
import type { Link } from '@/types'
import { cleanLinks, cleanUrl } from './records'

export const linksToLines = (links: Link[] | undefined) => (links ?? []).map((l) => (l.title ? `${l.url} | ${l.title}` : l.url)).join('\n')

/** One link per line, label after a "|". A line that is not a web address is an error, so it is never dropped silently. */
export function linesToLinks(text: string): { links: Link[]; bad?: string } {
  const out: { url: string; title?: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const [address, ...label] = line.split('|')
    if (!cleanUrl(address)) return { links: [], bad: address.trim().slice(0, 60) }
    out.push({ url: address.trim(), ...(label.join('|').trim() && { title: label.join('|').trim() }) })
  }
  return { links: cleanLinks(out) }
}
