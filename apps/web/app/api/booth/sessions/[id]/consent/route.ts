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

/**
 * Consent flow (R12):
 * - At the START of a session (state=CONSENT), we collect ONLY `DATA` so the
 *   patient can get into the voice loop quickly. Refusing DATA ends the session.
 *   Granting DATA moves the patient to IDENTIFY immediately.
 * - All other consents (SHARE_DOCTOR, CALLS, RADAR, VIDEO) are collected at the
 *   end of the flow — just before case submit — so a sick patient isn't tapping
 *   through four screens before they can describe their problem.
 * - `/submit` still gates on DATA + SHARE_DOCTOR before routing to a doctor (R12),
 *   so the second consent collection cannot be skipped.
 */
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

    // DATA granted at start → straight to IDENTIFY (reorder: no SHARE_DOCTOR gate here).
    if (type === 'DATA' && granted && g.session.state === 'CONSENT') {
      const updated = await transition(id, g.session.state, 'IDENTIFY');
      return NextResponse.json({
        ok: true,
        state: updated.state,
        granted: { DATA: true },
      });
    }

    // Remaining consents (collected pre-submit): no state change — the submit route
    // checks `hasConsent(DATA)` and `hasConsent(SHARE_DOCTOR)` before routing.
    const [dataOk, shareOk, callsOk, radarOk] = await Promise.all([
      hasConsent({ sessionId: id }, 'DATA'),
      hasConsent({ sessionId: id }, 'SHARE_DOCTOR'),
      hasConsent({ sessionId: id }, 'CALLS'),
      hasConsent({ sessionId: id }, 'RADAR'),
    ]);
    return NextResponse.json({
      ok: true,
      state: g.session.state,
      granted: { DATA: dataOk, SHARE_DOCTOR: shareOk, CALLS: callsOk, RADAR: radarOk },
    });
  },
);
