// apps/web/app/login/page.tsx: OWNER Garvit. Sign-in page. Each part of the service has its own login
// (doctor, government, booth staff, patient), chosen from the page being opened (`next`). Without a
// `next` (e.g. after logout) it goes back to the home page, where the parts are listed.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { SkeletonRows } from '@/components/shared/states';
import { Wordmark } from '@/components/shared/Wordmark';
import { LoginForm } from './LoginForm';
import { loginAreaOf, type LoginArea } from './next-for';

const TITLES: Record<LoginArea, string> = {
  doctor: 'Doctor login',
  gov: 'Government login',
  booth: 'Health centre staff login',
  patient: 'Patient login',
};

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (!next) redirect('/');
  const area = loginAreaOf(next);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
          <Link href="/" aria-label="Nuskha home">
            <Wordmark subline="department" />
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
        <h1 className="text-h1 font-semibold">{area ? TITLES[area] : 'Staff login'}</h1>
        <Card>
          <CardContent className="pt-5">
            <Suspense fallback={<SkeletonRows rows={3} />}>
              <LoginForm area={area} />
            </Suspense>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
