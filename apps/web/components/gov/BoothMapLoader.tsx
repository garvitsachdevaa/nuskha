'use client';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/controls';
import type { BoothPin } from './BoothMap';

const BoothMap = dynamic(() => import('./BoothMap'), { ssr: false, loading: () => <Skeleton className="h-96 w-full" /> });

export function BoothMapLoader({ booths }: { booths: BoothPin[] }) {
  return <BoothMap booths={booths} />;
}
