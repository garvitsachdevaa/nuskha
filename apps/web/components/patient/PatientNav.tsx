'use client';
// Four tabs with line icons (no emoji), 14px+ labels that may wrap, active = filled pill + bold label.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarPlus, ClipboardList, Pill, UserRound } from 'lucide-react';
import { cn } from '@/lib/cn';

const ICONS = { today: Pill, rx: ClipboardList, book: CalendarPlus, me: UserRound };

export function PatientNav({ items }: { items: { href: string; label: string; icon: keyof typeof ICONS }[] }) {
  const path = usePathname();
  const isActive = (href: string) =>
    href === '/patient'
      ? path === '/patient'
      : href === '/patient/me'
        ? path.startsWith('/patient/me') || path.startsWith('/patient/reminders') || path.startsWith('/patient/access')
        : path.startsWith(href);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-nav border-t border-border bg-card" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <ul className="mx-auto flex max-w-xl">
        {items.map((i) => {
          const Icon = ICONS[i.icon];
          const active = isActive(i.href);
          return (
            <li key={i.href} className="flex-1">
              <Link href={i.href} aria-current={active ? 'page' : undefined} className="flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-center">
                <span className={cn('flex h-8 w-14 items-center justify-center rounded-full', active ? 'bg-primary-subtle text-link' : 'text-secondary-foreground')}>
                  <Icon aria-hidden className="size-5" strokeWidth={active ? 2.4 : 2} />
                </span>
                <span className={cn('text-small leading-tight', active ? 'font-semibold text-link' : 'text-secondary-foreground')}>{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
