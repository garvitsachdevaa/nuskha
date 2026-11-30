'use client';
import { Toaster as Sonner, toast } from 'sonner';

/** Mount once per shell. Use `toast(...)` / `toast.success` / `toast('Removed', { action: { label: 'Undo', onClick } })`. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      style={{ zIndex: 1300 }}
      toastOptions={{
        classNames: {
          toast: 'rounded-md border border-border bg-popover text-popover-foreground shadow-e2 font-sans text-body',
          actionButton: '!bg-primary !text-primary-foreground',
        },
      }}
    />
  );
}
export { toast };
