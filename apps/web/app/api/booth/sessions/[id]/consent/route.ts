import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CONSENT_TYPES } from '@nuskha/i18n';
import { hasConsent, recordConsent } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { consentTextVersion } from '@/lib/consent-version';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z.object({
  type: z.enum(CONSENT_TYPES),
  granted: z.boolean(),
  capturedVia: z.enum(['VOICE', 'BUTTON', 'THUMB', 'OPERATOR_ASSISTED']),
});

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    const { type, granted, capturedVia } = parsed.data;

    await recordConsent({
      sessionId: id,
      type,
      granted,
      language: g.session.language ?? 'en-IN',
      textVersion: consentTextVersion(g.session.language ?? 'en-IN'),
      capturedVia,
    });

    // DATA refused: patient does not want to be processed → END.
    if (type === 'DATA' && !granted) {
      const updated = await transition(id, g.session.state, 'END', { endedAt: new Date() });
      return NextResponse.json({ ok: true, state: updated.state, ended: true });
    }

    // Move on to IDENTIFY only once BOTH mandatory consents (DATA + SHARE_DOCTOR) are granted.
    const [dataOk, shareOk] = await Promise.all([
      hasConsent({ sessionId: id }, 'DATA'),
      hasConsent({ sessionId: id }, 'SHARE_DOCTOR'),
    ]);
    if (dataOk && shareOk && g.session.state === 'CONSENT') {
      const updated = await transition(id, g.session.state, 'IDENTIFY');
      return NextResponse.json({
        ok: true,
        state: updated.state,
        granted: { DATA: dataOk, SHARE_DOCTOR: shareOk },
      });
    }

    return NextResponse.json({
      ok: true,
      state: g.session.state,
      granted: { DATA: dataOk, SHARE_DOCTOR: shareOk },
    });
  },
);
