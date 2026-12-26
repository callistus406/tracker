import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import RecurringView from '@/components/RecurringView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <RecurringView />
    </Suspense>
  )
}
