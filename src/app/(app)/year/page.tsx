import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import YearView from '@/components/YearView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <YearView />
    </Suspense>
  )
}
