import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nuskha',
  description: 'Free government teleconsultation, in your language',
};

// Fonts are self-hosted in public/fonts (see scripts/fetch-fonts.mjs), so builds need no network.
// Only Latin is preloaded; each script's face downloads when its characters appear (unicode-range).
// Pages that render another language set lang/dir on their own container (spec §4.4).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link rel="preload" href="/fonts/noto-sans-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
