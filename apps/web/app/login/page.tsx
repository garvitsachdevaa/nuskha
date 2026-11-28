// apps/web/app/login/page.tsx — OWNER: Garvit
import Link from 'next/link';
import { Suspense } from 'react';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-10">
      <header>
        <Link href="/" className="text-sm text-neutral-500 underline">
          ← Nuskha
        </Link>
        <h1 className="mt-2 text-3xl font-bold">Log in</h1>
      </header>
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
