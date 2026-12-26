import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import LearnView from '@/components/LearnView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <LearnView />
    </Suspense>
  )
}
