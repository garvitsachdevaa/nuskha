import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Runtime config for the browser, so nothing is baked into the build.
export function GET() {
  return NextResponse.json({
    realtimeUrl: process.env.PUBLIC_REALTIME_URL ?? 'http://localhost:4001',
    demoMode: process.env.DEMO_MODE !== 'false',
  });
}
