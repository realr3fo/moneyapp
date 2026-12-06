import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Moneyapp',
    short_name: 'Moneyapp',
    description: 'A daily spending tracker.',
    start_url: '/',
    display: 'standalone',
    background_color: '#14131c',
    theme_color: '#14131c',
    orientation: 'portrait',
    icons: [
      { src: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png?v=2', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-512-maskable.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
