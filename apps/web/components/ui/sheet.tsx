'use client';
import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

const sheetVariants = cva('fixed z-overlay flex flex-col gap-4 overflow-y-auto bg-popover text-popover-foreground shadow-e3', {
  variants: {
    side: {
      end: 'inset-y-0 end-0 h-full w-[min(100vw,28rem)] border-s border-border',
      start: 'inset-y-0 start-0 h-full w-[min(100vw,20rem)] border-e border-border',
      bottom: 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-xl border-t border-border pb-[env(safe-area-inset-bottom)]',
      full: 'inset-0',
    },
  },
  defaultVariants: { side: 'end' },
});

export function SheetContent({
  side,
  className,
  children,
  hideClose,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & VariantProps<typeof sheetVariants> & { hideClose?: boolean }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-overlay bg-ink-900/40" />
      <SheetPrimitive.Content className={cn(sheetVariants({ side }), className)} {...props}>
        {children}
        {!hideClose && (
          <SheetPrimitive.Close className="absolute end-3 top-3 rounded-sm p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-5" aria-hidden />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-0 pe-12', className)} {...props} />;
}
export function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn('text-h3 font-semibold', className)} {...props} />;
}
export function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn('text-small text-muted-foreground', className)} {...props} />;
}
