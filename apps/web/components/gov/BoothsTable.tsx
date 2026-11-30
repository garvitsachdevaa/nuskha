'use client';
import { CircleCheck, CircleX, Wrench } from 'lucide-react';
import { DataTable } from '@/components/shared/DataTable';
import { StatusPill } from '@/components/shared/status';
import { cn } from '@/lib/cn';

type Row = {
  id: string;
  name: string;
  siteType: string;
  block: string | null;
  district: string;
  state: string;
  status: string;
  sessionsToday: number;
  emergenciesToday: number;
  avgWaitMinutes: number | null;
};

const SITE: Record<string, string> = { AAM: 'Ayushman Arogya Mandir', JAN_AUSHADHI: 'Jan Aushadhi Kendra', ANGANWADI: 'Anganwadi', OTHER: 'Other' };

export function BoothsTable({ rows }: { rows: Row[] }) {
  return (
    <DataTable<Row>
      rows={rows}
      getKey={(b) => b.id}
      caption="Booths"
      columns={[
        {
          key: 'booth',
          header: 'Booth',
          primary: true,
          cell: (b) => (
            <span className="flex flex-col">
              <span className="font-medium">{b.name}</span>
              <span className="text-small text-muted-foreground">{SITE[b.siteType] ?? b.siteType}</span>
            </span>
          ),
        },
        { key: 'loc', header: 'Location', cell: (b) => [b.block, b.district, b.state].filter(Boolean).join(', ') },
        {
          key: 'status',
          header: 'Status',
          cell: (b) =>
            b.status === 'ONLINE' ? (
              <StatusPill tone="success" icon={CircleCheck}>
                Online
              </StatusPill>
            ) : b.status === 'MAINTENANCE' ? (
              <StatusPill tone="priority" icon={Wrench}>
                Maintenance
              </StatusPill>
            ) : (
              <StatusPill tone="emergency" icon={CircleX}>
                Offline
              </StatusPill>
            ),
        },
        { key: 'sessions', header: 'Sessions today', align: 'end', cell: (b) => <span className="tabular-nums">{b.sessionsToday}</span> },
        { key: 'emerg', header: 'Emergencies today', align: 'end', cell: (b) => <span className={cn('tabular-nums', b.emergenciesToday > 0 && 'font-semibold text-emergency')}>{b.emergenciesToday}</span> },
        { key: 'wait', header: 'Avg wait for doctor', align: 'end', cell: (b) => <span className="tabular-nums">{b.avgWaitMinutes === null ? '—' : `${b.avgWaitMinutes} min`}</span> },
      ]}
    />
  );
}
