'use client';
// Government console frame: identity top bar (department line, demo badge, live freshness, user menu),
// grouped role-filtered nav (drawer on mobile), and a global "Signal for review" banner fed by realtime
// so a new radar signal is visible on every gov page, not only on the radar.
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BarChart3, Bell, Building2, ChevronDown, LayoutDashboard, LogOut, Menu, Radar, Stethoscope, X } from 'lucide-react';
import { RADAR_CLUSTER_LABELS, ROOMS, type RadarCluster, type SocketEvents } from '@nuskha/contracts';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, TooltipProvider } from '@/components/ui/overlays';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/toaster';
import { EnvironmentBadge, FreshnessChip } from '@/components/shared/metrics';
import { Monogram, DEPARTMENT_LINE } from '@/components/shared/Wordmark';
import { useRealtime } from '@/components/useRealtime';
import { cn } from '@/lib/cn';

type Icon = 'overview' | 'doctors' | 'booths' | 'radar' | 'alerts' | 'metrics';
type Group = { title: string; items: { href: string; label: string; icon: Icon }[] };
const ICONS = { overview: LayoutDashboard, doctors: Stethoscope, booths: Building2, radar: Radar, alerts: Bell, metrics: BarChart3 };

export function GovShell({
  groups,
  userName,
  roleLabel,
  openSignals,
  demo,
  children,
}: {
  groups: Group[];
  userName: string;
  roleLabel: string;
  openSignals: number;
  demo: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [fresh, setFresh] = useState<Date | null>(null);
  const [banner, setBanner] = useState<SocketEvents['radar:alert'] | null>(null);

  useEffect(() => {
    setFresh(new Date()); // eslint-disable-line react-hooks/set-state-in-effect -- data rendered on the server just now
  }, [path]);

  const onAlert = useCallback(
    (p: SocketEvents['radar:alert']) => {
      setBanner(p);
      setFresh(new Date());
      router.refresh();
      try {
        const ac = new AudioContext();
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.frequency.value = 660;
        g.gain.value = 0.06;
        o.connect(g).connect(ac.destination);
        o.start();
        o.stop(ac.currentTime + 0.25);
        setTimeout(() => void ac.close(), 600);
      } catch {
        // chime is best-effort
      }
    },
    [router],
  );
  useRealtime(ROOMS.gov, { 'radar:alert': onAlert });

  const nav = (
    <nav className="flex flex-col gap-5" aria-label="Government console">
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <p className="px-3 text-caption font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
          {g.items.map((i) => {
            const Icon = ICONS[i.icon];
            const active = path === i.href || path.startsWith(`${i.href}/`);
            return (
              <Link
                key={i.href}
                href={i.href}
                onClick={() => setDrawer(false)}
                aria-current={active ? 'page' : undefined}
                className={cn('flex items-center gap-3 rounded-md px-3 py-2 text-body', active ? 'bg-primary-subtle font-semibold text-link' : 'text-secondary-foreground hover:bg-muted')}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="flex-1">{i.label}</span>
                {i.icon === 'alerts' && openSignals > 0 && (
                  <span className="rounded-full bg-emergency px-1.5 text-caption font-semibold tabular-nums text-white" aria-label={`${openSignals} open signals`}>
                    {openSignals}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <TooltipProvider>
      <div data-density="comfortable" className="flex min-h-dvh flex-col bg-background">
        <header className="sticky top-0 z-nav flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setDrawer(true)} aria-label="Open navigation">
            <Menu />
          </Button>
          <Link href="/" aria-label="Nuskha home" className="flex min-w-0 items-center gap-2.5">
            <Monogram size={28} />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-title font-semibold">
                Nuskha<span className="hidden sm:inline"> · Public health</span>
              </span>
              <span className="hidden truncate text-caption text-muted-foreground sm:block">{DEPARTMENT_LINE}</span>
            </span>
          </Link>
          <div className="ms-auto flex items-center gap-3">
            <span className="hidden sm:inline-flex">
              <EnvironmentBadge demo={demo} />
            </span>
            <span className="hidden lg:inline-flex">
              <FreshnessChip at={fresh} staleAfterMs={10 * 60_000} />
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary-subtle text-small font-semibold text-link">
                  {userName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')}
                </span>
                <span className="hidden flex-col items-start leading-tight sm:flex">
                  <span className="text-small font-medium">{userName}</span>
                  <span className="text-caption text-muted-foreground">{roleLabel}</span>
                </span>
                <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>{roleLabel}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={async () => {
                    await fetch('/api/auth/logout?area=gov', { method: 'POST' });
                    router.push('/login');
                    router.refresh();
                  }}
                >
                  <LogOut aria-hidden /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {banner && (
          <div role="alert" aria-live="assertive" className="sticky top-14 z-nav flex flex-wrap items-center gap-3 border-b-2 border-emergency bg-emergency-bg px-4 py-2.5 text-body">
            <Bell aria-hidden className="size-5 text-emergency" />
            <span className="font-semibold text-emergency">Signal for review:</span>
            <span>
              {RADAR_CLUSTER_LABELS[banner.cluster as RadarCluster] ?? banner.cluster} · {banner.district}
            </span>
            <span className="ms-auto flex items-center gap-2">
              <Button size="sm" asChild>
                <Link href="/gov/alerts" onClick={() => setBanner(null)}>
                  Review
                </Link>
              </Button>
              <Button size="icon-sm" variant="ghost" onClick={() => setBanner(null)} aria-label="Dismiss banner">
                <X />
              </Button>
            </span>
          </div>
        )}

        <div className="flex flex-1">
          <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-60 shrink-0 overflow-y-auto border-e border-border bg-card p-3 md:block">{nav}</aside>
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-8">{children}</main>
        </div>

        <Sheet open={drawer} onOpenChange={setDrawer}>
          <SheetContent side="start" className="p-4">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Government console sections</SheetDescription>
            <div className="mt-8">{nav}</div>
          </SheetContent>
        </Sheet>
        <Toaster />
      </div>
    </TooltipProvider>
  );
}

/** Page header used by every gov page: title, one-line context, optional actions. */
export function GovPageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-h2 font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-body text-secondary-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
