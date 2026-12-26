import { Suspense } from 'react'
import { PageLoading } from '@/components/PageLoading'
import ExpensesView from '@/components/ExpensesView'

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ExpensesView />
    </Suspense>
  )
}
