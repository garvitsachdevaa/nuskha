'use client';
// Everything demo-only (fast-forward, seeded logins, sample cases) lives here, never inside a clinical screen.
// Render only when DEMO_MODE is on (the server passes `demo`).
import type { ReactNode } from 'react';
import { FlaskConical } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

export function DemoDrawer({ demo, title = 'Demo controls', children }: { demo: boolean; title?: ReactNode; children: ReactNode }) {
  if (!demo) return null;
  return (
    <Sheet>
      <SheetTrigger className="fixed bottom-4 end-4 z-nav inline-flex items-center gap-1.5 rounded-full border border-priority-border bg-priority-bg px-3 py-1.5 text-small font-medium text-priority shadow-e2 print:hidden">
        <FlaskConical aria-hidden className="size-4" />
        Demo
      </SheetTrigger>
      <SheetContent side="end">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>Only visible in demo mode. Not part of the product.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 px-5 pb-5">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
