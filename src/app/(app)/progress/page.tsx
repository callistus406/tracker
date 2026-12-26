import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import ProgressView from '@/components/ProgressView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ProgressView />
    </Suspense>
  )
}
