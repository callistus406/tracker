/** Placeholder shown while a page's client code loads, so the layout doesn't jump. */
export function PageLoading() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-line/60" />
      <div className="h-24 animate-pulse rounded-2xl bg-line/60" />
      <div className="h-24 animate-pulse rounded-2xl bg-line/60" />
    </div>
  )
}
