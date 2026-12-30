import { AutoPlace } from '@/components/AutoPlace'
import { Confetti } from '@/components/Confetti'
import { DevBanner } from '@/components/DevPanel'
import { FocusRunner } from '@/components/FocusRunner'
import { GameRunner } from '@/components/GameRunner'
import { ReminderRunner } from '@/components/ReminderRunner'
import { ConflictNotice } from '@/components/ConflictNotice'
import { SyncPill } from '@/components/SyncPill'
import { SyncRunner } from '@/components/SyncRunner'
import { Nav } from '@/components/Nav'
import { InstallButton, ServiceWorker } from '@/components/PwaSupport'
import { VoiceCommand } from '@/components/VoiceCommand'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh md:flex">
      <aside className="hidden w-60 shrink-0 flex-col gap-2 border-r border-line bg-surface p-4 md:flex">
        <p className="mb-6 px-3 text-lg font-semibold">Target Tracker</p>
        <Nav variant="sidebar" />
        <InstallButton className="mt-auto" />
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-3xl flex-1 has-[[data-wide]]:max-w-5xl px-4 pt-6 pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:px-8 md:pb-10">
        {children}
        <InstallButton className="mt-8 md:hidden" />
      </main>
      <Nav variant="tabs" />
      <VoiceCommand />
      <AutoPlace />
      {/* The background runners belong to the app, not to public pages such as shared itineraries. */}
      <ServiceWorker />
      <ReminderRunner />
      <SyncRunner />
      <GameRunner />
      {/* One column for every floating status pill, so they stack instead of overlapping. */}
      <div className="pointer-events-none fixed top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2">
        <FocusRunner />
        <SyncPill />
        <ConflictNotice />
        <DevBanner />
      </div>
      <Confetti />
    </div>
  )
}
