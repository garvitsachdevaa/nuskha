import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Runtime config for the browser, so nothing is baked into the build.
export function GET() {
  return NextResponse.json({
    // Trimmed: a stray space pasted into a host's env settings would break the browser socket URL.
    realtimeUrl: process.env.PUBLIC_REALTIME_URL?.trim().replace(/\/+$/, '') || 'http://localhost:4001',
    demoMode: process.env.DEMO_MODE !== 'false',
  });
}
