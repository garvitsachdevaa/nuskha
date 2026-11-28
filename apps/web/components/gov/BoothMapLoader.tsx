'use client';
import dynamic from 'next/dynamic';
import type { BoothPin } from './BoothMap';

const BoothMap = dynamic(() => import('./BoothMap'), {
  ssr: false,
  loading: () => <div className="flex h-80 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">Loading map…</div>,
});

export function BoothMapLoader({ booths }: { booths: BoothPin[] }) {
  return <BoothMap booths={booths} />;
}
