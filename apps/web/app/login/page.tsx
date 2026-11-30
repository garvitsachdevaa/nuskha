// apps/web/app/login/page.tsx: OWNER Garvit. One sign-in page for patients and staff.
import Link from 'next/link';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { SkeletonRows } from '@/components/shared/states';
import { Wordmark } from '@/components/shared/Wordmark';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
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
        <h1 className="text-h1 font-semibold">Log in</h1>
        <Card>
          <CardContent className="pt-5">
            <Suspense fallback={<SkeletonRows rows={3} />}>
              <LoginForm />
            </Suspense>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
