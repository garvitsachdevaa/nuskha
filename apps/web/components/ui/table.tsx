import * as React from 'react';
import { cn } from '@/lib/cn';

export function Table({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-body tabular-nums', className)} {...props} />
    </div>
  );
}
export function THead({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead className={cn('sticky top-0 bg-card', className)} {...props} />;
}
export function TBody(props: React.ComponentProps<'tbody'>) {
  return <tbody {...props} />;
}
export function TR({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr className={cn('border-b border-border last:border-0 data-[clickable=true]:cursor-pointer data-[clickable=true]:hover:bg-ink-100', className)} {...props} />;
}
export function TH({ className, ...props }: React.ComponentProps<'th'>) {
  return <th className={cn('h-10 px-3 text-start align-bottom text-small font-semibold text-secondary-foreground', className)} {...props} />;
}
export function TD({ className, ...props }: React.ComponentProps<'td'>) {
  return <td className={cn('px-3 py-2.5 align-middle', className)} {...props} />;
}
