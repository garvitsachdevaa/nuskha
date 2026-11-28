import { NextResponse } from 'next/server';
import { keyStatus } from '@nuskha/providers';

export const dynamic = 'force-dynamic';

// Booleans only: never return key values.
export function GET() {
  return NextResponse.json({
    keys: keyStatus(),
    database: 'not configured' as const, // real DB check arrives in G3
    demoMode: process.env.DEMO_MODE !== 'false',
  });
}
