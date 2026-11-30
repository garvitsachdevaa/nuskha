'use client';
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-normal text-center font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        secondary: 'border border-input bg-card text-foreground hover:bg-muted',
        ghost: 'text-foreground hover:bg-muted',
        danger: 'bg-emergency text-white hover:bg-[#912018]',
        'danger-outline': 'border border-emergency-border bg-card text-emergency hover:bg-emergency-bg',
        link: 'text-link underline-offset-4 hover:underline',
      },
      size: {
        sm: 'min-h-8 rounded-sm px-3 text-small [&_svg]:size-4',
        md: 'min-h-10 rounded-md px-4 text-body [&_svg]:size-4',
        lg: 'min-h-12 rounded-md px-5 text-title [&_svg]:size-5',
        kiosk: 'min-h-[72px] rounded-xl px-8 text-2xl font-semibold [&_svg]:size-7',
        icon: 'size-10 rounded-md [&_svg]:size-5',
        'icon-sm': 'size-8 rounded-sm [&_svg]:size-4',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean };

export function Button({ className, variant, size, asChild, loading, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && !asChild ? (
        <>
          <Loader2 className="motion-safe:animate-spin" aria-hidden />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  );
}
