'use client';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function LogoutButton({ label = 'Log out', className = '', area }: { label?: string; className?: string; area?: 'booth' | 'doctor' | 'gov' | 'patient' }) {
  const router = useRouter();
  async function logout() {
    await fetch(`/api/auth/logout${area ? `?area=${area}` : ''}`, { method: 'POST' });
    router.push('/login');
    router.refresh();
  }
  return (
    <Button variant="secondary" onClick={() => void logout()} className={className}>
      <LogOut aria-hidden /> {label}
    </Button>
  );
}
