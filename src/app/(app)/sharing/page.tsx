import { Suspense } from 'react'
import ShareView from '@/components/ShareView'

export default function Page() {
  return (
    <Suspense>
      <ShareView />
    </Suspense>
  )
}
