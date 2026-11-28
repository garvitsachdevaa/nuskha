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
    // The cache check runs under STORAGE_DIR; this route is already server-side.
    return NextResponse.json(tree, {
      headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' },
    });
  },
);
