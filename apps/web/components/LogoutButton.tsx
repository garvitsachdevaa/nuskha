'use client';
import { useRouter } from 'next/navigation';

export function LogoutButton({ className = '' }: { className?: string }) {
  const router = useRouter();
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }
  return (
    <button type="button" onClick={logout} className={`text-sm text-neutral-500 underline ${className}`}>
      Log out
    </button>
  );
}
