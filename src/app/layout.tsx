import type { Metadata, Viewport } from 'next'
import { Confetti } from '@/components/Confetti'
import { DevBanner } from '@/components/DevPanel'
import { FocusRunner } from '@/components/FocusRunner'
import { GameRunner } from '@/components/GameRunner'
import { ReminderRunner } from '@/components/ReminderRunner'
import { ServiceWorker } from '@/components/PwaSupport'
import { SyncRunner } from '@/components/SyncRunner'
import { ToastProvider } from '@/components/Toast'
import { BOOT_SCRIPT } from '@/lib/accents'
import './globals.css'

export const metadata: Metadata = {
  title: 'Target Tracker',
  description: 'Plan and track your daily and weekly targets.',
  applicationName: 'Target Tracker',
  appleWebApp: { capable: true, title: 'Targets', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#047857' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0f14' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme and accent before first paint to avoid a flash. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body>
        <ToastProvider>
          {children}
          <ServiceWorker />
          <ReminderRunner />
          <SyncRunner />
          <GameRunner />
          {/* One column for every floating status pill, so they stack instead of overlapping. */}
          <div className="pointer-events-none fixed top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2">
            <FocusRunner />
            <DevBanner />
          </div>
          <Confetti />
        </ToastProvider>
      </body>
    </html>
  )
}
