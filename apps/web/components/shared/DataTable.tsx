'use client';
// Dense staff table: sticky header, numeric alignment, empty/loading rows; becomes cards under 640px.
import type { ReactNode } from 'react';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { EmptyState, SkeletonRows } from './states';

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'start' | 'end' | 'center';
  className?: string;
  /** Hide the label in card mode (e.g. the title column). */
  primary?: boolean;
};

export function DataTable<T>({
  columns,
  rows,
  getKey,
  empty,
  loading,
  onRowClick,
  rowClassName,
  caption,
  groupHeaders,
}: {
  columns: Column<T>[];
  rows: T[];
  getKey: (row: T) => string;
  empty?: ReactNode;
  loading?: boolean;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
  caption?: ReactNode;
  /** Optional grouped header row: [{ label, span }]. */
  groupHeaders?: { label: ReactNode; span: number }[];
}) {
  if (loading) return <SkeletonRows rows={5} />;
  if (rows.length === 0) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;
  const align = (a?: string) => (a === 'end' ? 'text-end' : a === 'center' ? 'text-center' : 'text-start');

  return (
    <>
      {/* Table: ≥ sm */}
      <div className="hidden rounded-lg border border-border bg-card sm:block">
        <Table>
          {caption && <caption className="sr-only">{caption}</caption>}
          <THead>
            {groupHeaders && (
              <TR className="border-b-0">
                {groupHeaders.map((g, i) => (
                  <TH key={i} colSpan={g.span} className="h-7 text-center text-caption uppercase tracking-wide text-muted-foreground">
                    {g.label}
                  </TH>
                ))}
              </TR>
            )}
            <TR>
              {columns.map((c) => (
                <TH key={c.key} className={cn(align(c.align), c.className)}>
                  {c.header}
                </TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR
                key={getKey(r)}
                data-clickable={onRowClick ? 'true' : undefined}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={rowClassName?.(r)}
              >
                {columns.map((c) => (
                  <TD key={c.key} className={cn(align(c.align), c.className)}>
                    {c.cell(r)}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {/* Cards: < sm */}
      <ul className="flex flex-col gap-2 sm:hidden">
        {rows.map((r) => (
          <li key={getKey(r)}>
            <div
              role={onRowClick ? 'button' : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && onRowClick(r) : undefined}
              className={cn('flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3', rowClassName?.(r))}
            >
              {columns.map((c) =>
                c.primary ? (
                  <div key={c.key} className="font-semibold">
                    {c.cell(r)}
                  </div>
                ) : (
                  <div key={c.key} className="flex items-baseline justify-between gap-3 text-small">
                    <span className="text-muted-foreground">{c.header}</span>
                    <span className="text-end">{c.cell(r)}</span>
                  </div>
                ),
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
