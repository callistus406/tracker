import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Target Tracker',
    short_name: 'Targets',
    description: 'Plan and track your daily and weekly targets.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f7f9',
    theme_color: '#047857',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Sharing a page or text to the installed app lands in the inbox, ready to save.
    share_target: { action: '/life/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
    shortcuts: [
      { name: 'Today', url: '/daily', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Inbox', url: '/life?tab=inbox', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'This week', url: '/weekly', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  }
}
