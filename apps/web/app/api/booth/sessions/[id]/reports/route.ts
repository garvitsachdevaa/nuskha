import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { providers, KeyNotSetError } from '@nuskha/providers';
import { summariseReport, type ReportSummary } from '@nuskha/agents';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

function extFromMime(m: string): string {
  if (m === 'application/pdf') return 'pdf';
  if (m === 'image/jpeg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  return 'bin';
}

/**
 * Upload a report file. The file is always saved (so the doctor can view the original even if
 * OCR / AI aren't available). OCR + summary run best-effort; a missing OPENAI_API_KEY surfaces
 * as `summary: null` with a `keyNotSet` hint, not a 503 — the upload itself must succeed.
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    if (!g.session.patientId) {
      return NextResponse.json({ error: 'PATIENT_NOT_LINKED' }, { status: 400 });
    }

    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file required' }, { status: 400 });
    }
    const mimeType = file.type || 'application/octet-stream';
    if (!ALLOWED.has(mimeType)) {
      return NextResponse.json(
        { error: 'UNSUPPORTED_TYPE', mimeType, allowed: [...ALLOWED] },
        { status: 400 },
      );
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const fileUrl = await saveFile(buf, extFromMime(mimeType), 'reports');

    // Try OCR + summarise. Any failure → still save the ReportDoc, just without text/summary.
    let ocrText: string | null = null;
    let summary: ReportSummary | null = null;
    let keyNotSet: { key: string; feature: string } | null = null;
    try {
      const r = await providers.ocr().ocr(buf, mimeType);
      ocrText = r.text;
    } catch (e) {
      if (e instanceof KeyNotSetError) keyNotSet = { key: e.keyName, feature: e.feature };
      else console.warn('[reports] OCR failed:', (e as Error).message);
    }
    if (ocrText) {
      try {
        summary = await summariseReport(ocrText);
      } catch (e) {
        if (e instanceof KeyNotSetError) keyNotSet = { key: e.keyName, feature: e.feature };
        else console.warn('[reports] summary failed:', (e as Error).message);
      }
    }

    const reportDate = summary?.date ? new Date(summary.date) : null;
    const report = await prisma.reportDoc.create({
      data: {
        sessionId: id,
        patientId: g.session.patientId,
        fileUrl,
        docType: (summary?.docType ?? 'OTHER') as 'LAB' | 'PRESCRIPTION' | 'IMAGING' | 'DISCHARGE' | 'OTHER',
        ocrText,
        ...(summary ? { aiSummary: summary as unknown as object } : {}),
        reportDate,
      },
      select: { id: true, fileUrl: true, docType: true },
    });

    // Chronic conditions and medicines found in reports become proposed history items
    // (source REPORT, not confirmed). The doctor confirms them later.
    const proposed: { type: 'CONDITION' | 'MEDICATION'; value: string }[] = [];
    if (summary) {
      for (const med of summary.medicines ?? []) {
        proposed.push({ type: 'MEDICATION', value: med });
      }
      // Abnormal findings are not conditions in themselves — but if the finding names a chronic
      // condition in plain language (diabetes, hypertension) we add it proposed, else we skip.
      for (const abn of summary.abnormal ?? []) {
        const lower = abn.toLowerCase();
        for (const [needle, cond] of [
          ['diabet', 'diabetes'],
          ['hypertens', 'hypertension'],
          ['hbs', 'high blood sugar'],
          ['cholesterol', 'high cholesterol'],
        ] as const) {
          if (lower.includes(needle)) proposed.push({ type: 'CONDITION', value: cond });
        }
      }
    }
    if (proposed.length) {
      await prisma.medicalHistoryItem.createMany({
        data: proposed.map((p) => ({
          patientId: g.session.patientId!,
          type: p.type,
          value: p.value,
          status: 'UNKNOWN',
          source: 'REPORT',
          sourceRef: report.id,
          confirmedByPatient: false,
        })),
      });
    }

    return NextResponse.json({
      ok: true,
      report,
      summary,
      proposedHistory: proposed,
      ...(keyNotSet ? { keyNotSet } : {}),
    });
  },
);
