import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Who am I? Used by client screens (header, logout button). Never returns the token.
export async function GET() {
  return NextResponse.json({ session: await getSession() });
}
