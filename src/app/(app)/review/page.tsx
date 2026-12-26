import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import ReviewView from '@/components/ReviewView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ReviewView />
    </Suspense>
  )
}
