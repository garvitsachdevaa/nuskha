'use client';
// Numbered citation chip [n] that opens the cited record (R8). Icon by source kind, never emoji.
import { ClipboardList, FileText, HeartPulse, MessageSquareQuote } from 'lucide-react';
import type { Citation } from './types';

const ICON = { patient_statement: MessageSquareQuote, report: FileText, vitals: HeartPulse, history: ClipboardList } as const;

export function CitationChip({ citation, n, onOpen }: { citation: Citation; n?: number; onOpen: (c: Citation) => void }) {
  const Icon = ICON[citation.kind as keyof typeof ICON] ?? ClipboardList;
  return (
    <button
      type="button"
      onClick={() => onOpen(citation)}
      title={`Show source: ${citation.label}`}
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-card px-1.5 py-0.5 align-middle text-caption text-link hover:border-ink-400 hover:bg-muted"
    >
      {n !== undefined && <span className="font-semibold tabular-nums">[{n}]</span>}
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{citation.label}</span>
    </button>
  );
}
