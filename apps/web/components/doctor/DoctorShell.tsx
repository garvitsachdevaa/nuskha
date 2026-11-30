'use client';
// Doctor console frame (spec §6.3): wordmark, Queue / Profile, availability switch, user menu, toasts.
// Owns the signed-in doctor (`me`) and the demo flag for every doctor page.
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { Switch } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, TooltipProvider } from '@/components/ui/overlays';
import { Toaster } from '@/components/ui/toaster';
import { StatusPill } from '@/components/shared/status';
import { Monogram, Wordmark } from '@/components/shared/Wordmark';
import { cn } from '@/lib/cn';
import { getJson, logout, sendJson } from './api';
import type { DoctorMe } from './types';

type Ctx = { me: DoctorMe | null; demo: boolean; setMe: (m: DoctorMe) => void };
const DoctorCtx = createContext<Ctx>({ me: null, demo: false, setMe: () => {} });
export const useDoctor = () => useContext(DoctorCtx);

export function DoctorShell({ children, wide = true }: { children: ReactNode; wide?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<DoctorMe | null>(null);
  const [demo, setDemo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getJson<DoctorMe>('/api/doctor/me').then((r) => {
      if (r.ok) setMe(r.data);
      else if ('status' in r && r.status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`);
    });
    void getJson<{ demoMode: boolean }>('/api/config').then((r) => r.ok && setDemo(!!r.data.demoMode));
  }, [router, path]);

  async function toggleAvailable(next: boolean) {
    if (!me) return;
    setSaving(true);
    const r = await sendJson<{ available: boolean; maxQueue: number }>('/api/doctor/me/availability', 'PATCH', { available: next });
    if (r.ok) setMe({ ...me, ...r.data });
    setSaving(false);
  }

  const nav = [
    { href: '/doctor', label: 'Queue', active: path === '/doctor' || path.startsWith('/doctor/case') },
    { href: '/doctor/profile', label: 'Profile', active: path.startsWith('/doctor/profile') },
  ];

  return (
    <DoctorCtx.Provider value={{ me, demo, setMe }}>
      <TooltipProvider>
        <div data-density="compact" className="min-h-dvh bg-background text-body">
          <header className="sticky top-0 z-nav border-b border-border bg-card">
            <div className={cn('mx-auto flex h-14 items-center gap-2 px-3 sm:gap-6 sm:px-6', wide ? 'max-w-[1600px]' : 'max-w-5xl')}>
              <Link href="/" aria-label="Nuskha home" className="shrink-0">
                <Monogram size={28} className="sm:hidden" />
                <Wordmark size="sm" className="hidden sm:flex" />
              </Link>
              <nav className="flex items-center gap-1">
                {nav.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={n.active ? 'page' : undefined}
                    className={cn('rounded-md px-2 py-1.5 text-body sm:px-3', n.active ? 'bg-primary-subtle font-semibold text-link' : 'text-secondary-foreground hover:bg-muted')}
                  >
                    {n.label}
                  </Link>
                ))}
              </nav>
              <div className="ms-auto flex items-center gap-2 sm:gap-4">
                {me && (
                  <label className="flex items-center gap-2 text-small" title="Going unavailable stops new cases; your current cases stay with you.">
                    <Switch checked={me.available} onCheckedChange={(v) => void toggleAvailable(v)} disabled={saving} aria-label="Available for new cases" />
                    <span className={cn('hidden sm:inline', me.available ? 'font-medium text-success' : 'text-muted-foreground')}>{me.available ? 'Available' : 'Unavailable'}</span>
                  </label>
                )}
                {me?.onCall && (
                  <span className="hidden sm:inline-flex">
                    <StatusPill tone="info">On call</StatusPill>
                  </span>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex items-center gap-1 rounded-md px-1 py-1 hover:bg-muted sm:gap-2 sm:px-2">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary-subtle text-small font-semibold text-link">
                      {me ? initials(me.name) : <UserRound className="size-4" aria-hidden />}
                    </span>
                    <span className="hidden text-small font-medium sm:inline">{me?.name ?? ''}</span>
                    <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {me && (
                      <DropdownMenuLabel>
                        {me.qualification} · Reg. <bdi dir="ltr">{me.registrationNumber}</bdi>
                      </DropdownMenuLabel>
                    )}
                    <DropdownMenuItem onSelect={() => router.push('/doctor/profile')}>
                      <UserRound aria-hidden /> Profile and signature
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void logout().then(() => router.replace('/login'))}>
                      <LogOut aria-hidden /> Log out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </header>
          {children}
          <Toaster />
        </div>
      </TooltipProvider>
    </DoctorCtx.Provider>
  );
}

const initials = (name: string) =>
  name
    .replace(/^Dr\.?\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
