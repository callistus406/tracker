import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import WeeklyView from '@/components/WeeklyView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <WeeklyView />
    </Suspense>
  )
}
