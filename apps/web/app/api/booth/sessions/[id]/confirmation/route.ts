import { NextResponse } from 'next/server';
import { cToF } from '@nuskha/clinical';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { providers, translateForPatient } from '@nuskha/providers';
import type { LangCode } from '@nuskha/contracts';
import { readContext } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

export type ConfirmationLine = {
  id: string;
  field: 'name' | 'age' | 'complaint' | 'symptom' | 'vitals' | 'reports' | 'history' | 'other';
  textEn: string;
  textPatient: string;
  audioUrl: string | null;
};

async function buildLines(sessionId: string): Promise<{ lines: ConfirmationLine[]; lang: LangCode }> {
  const session = await prisma.boothSession.findUnique({
    where: { id: sessionId },
    include: {
      patient: true,
      vitals: { orderBy: { capturedAt: 'desc' }, take: 1 },
      reports: true,
    },
  });
  if (!session) throw new Error('session gone');
  const ctx = readContext(session.context);
  const lang = (session.language ?? 'en-IN') as LangCode;

  const linesEn: Array<Omit<ConfirmationLine, 'textPatient' | 'audioUrl'>> = [];

  const name = ctx.identify?.name ?? session.patient?.name;
  const age = ctx.identify?.age ?? session.patient?.age;
  if (name) linesEn.push({ id: 'identify-name', field: 'name', textEn: `You said your name is ${name}.` });
  if (age !== undefined) linesEn.push({ id: 'identify-age', field: 'age', textEn: `You said you are ${age} years old.` });

  // Structured intake: the patient already confirmed their own points right after telling their
  // story, so don't ask them to confirm the same symptoms again here.
  const symptoms = ctx.intake?.confirmed ? [] : ctx.symptomJson?.symptoms ?? [];
  if (symptoms[0]) {
    const s = symptoms[0];
    const parts = [s.name, s.duration ? `for ${s.duration}` : null].filter(Boolean);
    linesEn.push({
      id: 'complaint-main',
      field: 'complaint',
      textEn: `Your main problem is ${parts.join(' ')}.`,
    });
  }
  for (let i = 1; i < symptoms.length; i++) {
    const s = symptoms[i]!;
    linesEn.push({
      id: `symptom-${i}`,
      field: 'symptom',
      textEn: `You also mentioned ${s.name}.`,
    });
  }
  for (const assoc of ctx.intake?.confirmed ? [] : ctx.symptomJson?.associated ?? []) {
    linesEn.push({ id: `assoc-${assoc}`, field: 'symptom', textEn: `Yes: ${assoc}.` });
  }

  const v = session.vitals[0];
  if (v) {
    const bits = [
      v.bpSys && v.bpDia ? `BP ${v.bpSys}/${v.bpDia}` : null,
      v.pulse ? `pulse ${v.pulse}` : null,
      v.spo2 ? `oxygen ${v.spo2}%` : null,
      v.tempC ? `temperature ${cToF(v.tempC)} °F` : null,
    ].filter(Boolean);
    if (bits.length) {
      linesEn.push({
        id: 'vitals',
        field: 'vitals',
        textEn: `Your readings: ${bits.join(', ')}.`,
      });
    }
  }
  if (session.reports.length) {
    linesEn.push({
      id: 'reports',
      field: 'reports',
      textEn: `You shared ${session.reports.length} report${session.reports.length === 1 ? '' : 's'}.`,
    });
  }

  // Translate + TTS each line. Any provider failure yields a line with audioUrl=null so the
  // UI can still display the text; the operator can read it aloud as a last resort.
  const tts = providers.tts();
  const who = session.patient ? { sex: session.patient.sex as 'MALE' | 'FEMALE' | 'OTHER', age: session.patient.age } : undefined;
  const lines: ConfirmationLine[] = [];
  for (const ln of linesEn) {
    let textPatient = ln.textEn;
    if (lang !== 'en-IN') {
      try {
        textPatient = await translateForPatient(ln.textEn, { to: lang, context: { kind: 'points', ...(who ? { addressee: who } : {}) } });
      } catch {
        textPatient = ln.textEn;
      }
    }
    let audioUrl: string | null = null;
    try {
      const out = await tts.tts(textPatient, { language: lang });
      const ext = out.mimeType.includes('mpeg') ? 'mp3' : out.mimeType.includes('ogg') ? 'ogg' : 'wav';
      audioUrl = await saveFile(out.audio, ext, 'audio');
    } catch {
      // keep the line but without audio
    }
    lines.push({ ...ln, textPatient, audioUrl });
  }
  return { lines, lang };
}

export const GET = withKeyHandling(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ('response' in g) return g.response;
  const { lines } = await buildLines(id);
  return NextResponse.json({ lines });
});

const PostBody = z.union([
  z.object({ confirmed: z.literal(true) }),
  z.object({
    patch: z.object({
      id: z.string(),
      field: z.enum(['name', 'age', 'complaint', 'symptom', 'vitals', 'reports', 'history', 'other']),
      valueAfter: z.union([z.string(), z.number()]),
    }),
  }),
]);

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    const parsed = PostBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

    if ('confirmed' in parsed.data) {
      const updated = await transition(id, g.session.state, 'CASE_SUBMITTED');
      return NextResponse.json({ ok: true, state: updated.state });
    }

    // Apply the patch to context.
    const next = { ...g.ctx };
    const p = parsed.data.patch;
    if (p.id === 'identify-name') next.identify = { ...(next.identify ?? {}), name: String(p.valueAfter) };
    else if (p.id === 'identify-age') next.identify = { ...(next.identify ?? {}), age: Number(p.valueAfter) };
    else if (p.id === 'complaint-main') {
      const s = next.symptomJson?.symptoms?.[0];
      if (s) {
        next.symptomJson = {
          ...next.symptomJson!,
          symptoms: [{ ...s, name: String(p.valueAfter) }, ...next.symptomJson!.symptoms.slice(1)],
        };
      }
    } else if (p.id.startsWith('symptom-')) {
      const i = Number(p.id.slice('symptom-'.length));
      if (next.symptomJson?.symptoms[i]) {
        const copy = [...next.symptomJson.symptoms];
        copy[i] = { ...copy[i]!, name: String(p.valueAfter) };
        next.symptomJson = { ...next.symptomJson, symptoms: copy };
      }
    } else if (p.id.startsWith('assoc-')) {
      // dropping an associated symptom = NO after all
      const key = p.id.slice('assoc-'.length);
      if (next.symptomJson) {
        next.symptomJson = {
          ...next.symptomJson,
          associated: next.symptomJson.associated.filter((x) => x !== key),
          negatives: Array.from(new Set([...(next.symptomJson.negatives ?? []), key])),
        };
      }
    }
    await prisma.boothSession.update({
      where: { id },
      data: { context: next as unknown as object },
    });
    return NextResponse.json({ ok: true, patched: p.id });
  },
);
