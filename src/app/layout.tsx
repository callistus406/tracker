import type { Metadata, Viewport } from 'next'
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
        </ToastProvider>
      </body>
    </html>
  )
}
