import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nuskha',
  description: 'Voice-first, multilingual teleconsultation for rural India',
};

// System fonts only: no build-time font download, so `docker compose up --build` works offline.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
