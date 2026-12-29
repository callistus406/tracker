import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import AssistantView from '@/components/AssistantView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <AssistantView />
    </Suspense>
  )
}
