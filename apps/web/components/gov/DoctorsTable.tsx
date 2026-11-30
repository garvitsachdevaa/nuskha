'use client';
import { BadgeCheck } from 'lucide-react';
import { DataTable } from '@/components/shared/DataTable';
import { StatusPill } from '@/components/shared/status';
import { cn } from '@/lib/cn';

export type DoctorRowView = {
  id: string;
  name: string;
  qualification: string;
  registrationNumber: string;
  council: string;
  specialties: string[];
  languageNames: string[];
  available: boolean;
  onCall: boolean;
  queueSize: number;
  maxQueue: number;
  casesToday: number;
  medianResponseMinutes: number | null;
  slaBreaches: number;
};

export function DoctorsTable({ rows }: { rows: DoctorRowView[] }) {
  return (
    <DataTable<DoctorRowView>
      rows={rows}
      getKey={(d) => d.id}
      caption="Verified doctors"
      groupHeaders={[
        { label: '', span: 6 },
        { label: 'Last 7 days', span: 2 },
      ]}
      columns={[
        {
          key: 'doctor',
          header: 'Doctor',
          primary: true,
          cell: (d) => (
            <span className="flex flex-col">
              <span className="inline-flex items-center gap-1.5 font-medium">
                {d.name} <BadgeCheck aria-label="Verified" className="size-4 text-success" />
              </span>
              <span className="text-small text-muted-foreground">
                {d.qualification} · <bdi dir="ltr">{d.registrationNumber}</bdi>
              </span>
            </span>
          ),
        },
        { key: 'spec', header: 'Specialty', cell: (d) => d.specialties.join(', ') },
        { key: 'lang', header: 'Languages', cell: (d) => <span className="text-small">{d.languageNames.join(', ')}</span> },
        {
          key: 'status',
          header: 'Status',
          cell: (d) => (
            <span className="inline-flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-small">
                <span aria-hidden className={cn('size-2 rounded-full', d.available ? 'bg-success' : 'bg-ink-400')} />
                {d.available ? 'Available' : 'Off'}
              </span>
              {d.onCall && <StatusPill tone="info">On call</StatusPill>}
            </span>
          ),
        },
        {
          key: 'queue',
          header: 'Queue',
          cell: (d) => (
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-200" aria-hidden>
                <span className={cn('block h-full', d.queueSize >= d.maxQueue ? 'bg-priority' : 'bg-primary')} style={{ width: `${Math.min(100, (d.queueSize / Math.max(1, d.maxQueue)) * 100)}%` }} />
              </span>
              <span className="text-small tabular-nums">
                {d.queueSize}/{d.maxQueue}
              </span>
            </span>
          ),
        },
        { key: 'today', header: 'Cases today', align: 'end', cell: (d) => <span className="tabular-nums">{d.casesToday}</span> },
        { key: 'median', header: 'Median response', align: 'end', cell: (d) => <span className="tabular-nums">{d.medianResponseMinutes === null ? '—' : `${d.medianResponseMinutes} min`}</span> },
        {
          key: 'sla',
          header: 'Missed deadlines',
          align: 'end',
          cell: (d) => <span className={cn('tabular-nums', d.slaBreaches > 0 && 'font-semibold text-priority')}>{d.slaBreaches}</span>,
        },
      ]}
    />
  );
}
