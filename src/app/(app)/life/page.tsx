import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import LifeView from '@/components/LifeView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <LifeView />
    </Suspense>
  )
}
