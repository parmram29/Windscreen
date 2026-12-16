import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Windscreen',
    short_name: 'Windscreen',
    description: 'Request a taxi, find a zone bus, or drive with Windscreen. Grenada.',
    lang: 'en-GD',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f7f5',
    theme_color: '#0d2538',
    categories: ['travel', 'navigation'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [
      { name: 'Taxi', url: '/taxi' },
      { name: 'Bus', url: '/bus' },
      { name: 'Drive', url: '/drive' },
    ],
  };
}
