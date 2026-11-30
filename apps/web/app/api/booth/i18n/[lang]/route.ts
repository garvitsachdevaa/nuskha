import { NextResponse } from 'next/server';
import { LANGS } from '@nuskha/contracts';
import { resolveBoothStrings } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';

export const dynamic = 'force-dynamic';

export const GET = withKeyHandling(
  async (_req: Request, ctx: { params: Promise<{ lang: string }> }) => {
    const { lang } = await ctx.params;
    if (!(LANGS as readonly string[]).includes(lang)) {
      return NextResponse.json({ error: 'UNKNOWN_LANGUAGE', lang }, { status: 400 });
    }
    const tree = await resolveBoothStrings(lang);
    // No browser caching: a kiosk must never show stale strings after an update (consent wording is R12).
    // The translated-tree cache for draft languages lives server-side under STORAGE_DIR.
    return NextResponse.json(tree, { headers: { 'Cache-Control': 'no-store' } });
  },
);
