import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import DailyView from '@/components/DailyView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <DailyView />
    </Suspense>
  )
}
