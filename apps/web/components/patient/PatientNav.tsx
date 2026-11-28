'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function PatientNav({ items }: { items: { href: string; label: string; icon: string }[] }) {
  const path = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[1000] border-t border-neutral-200 bg-white"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map((i) => {
          const active = i.href === '/patient' ? path === '/patient' : path.startsWith(i.href);
          return (
            <li key={i.href} className="flex-1">
              <Link
                href={i.href}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-xs font-medium ${
                  active ? 'text-teal-800' : 'text-neutral-500'
                }`}
              >
                <span aria-hidden className="text-2xl leading-none">
                  {i.icon}
                </span>
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
