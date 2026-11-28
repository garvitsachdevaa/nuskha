// PWA manifest for the patient app (installable on a phone's home screen). Served at /manifest.webmanifest.
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Nuskha: my medicines',
    short_name: 'Nuskha',
    description: 'Your medicines, visits, reminders and booking, in your language.',
    id: '/patient',
    start_url: '/patient',
    scope: '/patient',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f5f5f5',
    theme_color: '#115e59',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
