import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import SearchView from '@/components/SearchView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <SearchView />
    </Suspense>
  )
}
