import { NextResponse } from 'next/server';
import { keyStatus } from '@nuskha/providers';
import { prisma } from '@nuskha/db';

export const dynamic = 'force-dynamic';

async function databaseState(): Promise<'connected' | 'not connected'> {
  try {
    // Never let a dead DB hang the status call.
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    return 'connected';
  } catch {
    return 'not connected';
  }
}

// Booleans only: never return key values. Never throws.
export async function GET() {
  return NextResponse.json({
    keys: keyStatus(),
    database: await databaseState(),
    demoMode: process.env.DEMO_MODE !== 'false',
  });
}
