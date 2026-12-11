import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Windscreen',
    short_name: 'Windscreen',
    description: "Grenada's zone buses and zero-commission taxis in one search.",
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f4ee',
    theme_color: '#0b3d2e',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
