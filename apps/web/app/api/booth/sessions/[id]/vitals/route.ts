import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { providers } from '@nuskha/providers';
import { evaluateRedFlags, type VitalsInput } from '@nuskha/clinical';
import { enterEmergency } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

// Range checks per guide D6 — out-of-range values ask for a re-measure.
const Ranges = {
  bpSys: { min: 60, max: 260 },
  bpDia: { min: 30, max: 160 },
  pulse: { min: 30, max: 220 },
  spo2: { min: 50, max: 100 },
  tempC: { min: 32, max: 43 },
  weightKg: { min: 1, max: 300 },
} as const;

const Body = z.object({
  bpSys: z.number().int().optional(),
  bpDia: z.number().int().optional(),
  pulse: z.number().int().optional(),
  spo2: z.number().int().optional(),
  tempC: z.number().optional(),
  weightKg: z.number().optional(),
  source: z.enum(['MANUAL', 'DEVICE']).default('MANUAL'),
});

function validateRanges(v: VitalsInput): string[] {
  const reasons: string[] = [];
  for (const [field, range] of Object.entries(Ranges)) {
    const key = field as keyof VitalsInput;
    const val = v[key];
    if (val === undefined) continue;
    if (val < range.min || val > range.max) {
      reasons.push(`${field} out of range (${range.min}-${range.max})`);
    }
  }
  return reasons;
}

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    const input: VitalsInput = {
      ...(parsed.data.bpSys !== undefined ? { bpSys: parsed.data.bpSys } : {}),
      ...(parsed.data.bpDia !== undefined ? { bpDia: parsed.data.bpDia } : {}),
      ...(parsed.data.pulse !== undefined ? { pulse: parsed.data.pulse } : {}),
      ...(parsed.data.spo2 !== undefined ? { spo2: parsed.data.spo2 } : {}),
      ...(parsed.data.tempC !== undefined ? { tempC: parsed.data.tempC } : {}),
      ...(parsed.data.weightKg !== undefined ? { weightKg: parsed.data.weightKg } : {}),
    };

    const rangeIssues = validateRanges(input);
    if (rangeIssues.length) {
      return NextResponse.json({ error: 'OUT_OF_RANGE', reasons: rangeIssues }, { status: 400 });
    }

    // Save the vitals row so the Case can cite it later.
    const vitals = await prisma.vitals.create({
      data: {
        sessionId: id,
        ...input,
        source: parsed.data.source,
      },
      select: { id: true, capturedAt: true },
    });

    // Red-flag sweep on accumulated patient text + the vitals we just captured (R2).
    const patientTurns = await prisma.utterance.findMany({
      where: { sessionId: id, speaker: 'PATIENT' },
      orderBy: { createdAt: 'asc' },
      select: { textEn: true, textOriginal: true },
    });
    const allText = patientTurns.map((t) => t.textEn ?? t.textOriginal).join(' | ');
    const flags = evaluateRedFlags(allText, input);
    if (flags.length) {
      const lang = (g.session.language ?? 'en-IN') as 'hi-IN' | 'te-IN' | 'en-IN';
      const emergency = await enterEmergency({
        sessionId: id,
        ctx: g.ctx,
        flags,
        cite: {
          kind: 'vitals',
          ref: vitals.id,
          label: `Vitals: ${Object.entries(input)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ')}`,
        },
        chiefComplaintEn: allText || 'Vitals-triggered emergency',
        reply: {
          textEn: 'Please stay seated. Help is being called now. The helper will call 108.',
          lang,
          saveFile,
        },
        currentState: g.session.state,
      });
      return NextResponse.json({
        ok: true,
        state: 'EMERGENCY',
        emergency: true,
        caseId: emergency.caseId,
        replyAudioUrl: emergency.replyAudioUrl,
      });
    }

    // No red flag → advance to REPORT_UPLOAD. Patient will hear the follow-up on the next AI turn.
    const updated = await transition(id, g.session.state, 'REPORT_UPLOAD');
    // Play "Your readings are saved." via TTS so the patient hears acknowledgment.
    let audioUrl: string | null = null;
    try {
      const tts = await providers.tts().tts('Your readings are saved.', {
        language: (g.session.language ?? 'en-IN') as 'en-IN',
      });
      const ext = tts.mimeType.includes('mpeg') ? 'mp3' : tts.mimeType.includes('ogg') ? 'ogg' : 'wav';
      audioUrl = await saveFile(tts.audio, ext, 'audio');
    } catch {
      // No key or TTS failure — operator panel still shows acknowledgement visually.
    }

    return NextResponse.json({
      ok: true,
      state: updated.state,
      vitalsId: vitals.id,
      ...(audioUrl ? { replyAudioUrl: audioUrl } : {}),
    });
  },
);

/** Read vitals from a connected device (DEVICE_PROVIDER=mock for the demo). */
export const GET = withKeyHandling(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ('response' in g) return g.response;
  const reading = await providers.device().readVitals();
  return NextResponse.json({ ok: true, reading });
});
