// OWNER: Garvit. File serving arrives in G5 (storage + access checks).
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ error: 'Not implemented yet (G5)' }, { status: 501 });
}
