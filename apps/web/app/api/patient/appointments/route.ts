// OWNER: Garvit. Booking: GET → free slots + upcoming bookings; POST { specialty, mode, slotStart }.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { bookingSlots, createAppointment, upcomingAppointments } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  return NextResponse.json({ slots: bookingSlots(), upcoming: await upcomingAppointments(auth.patientId) });
}

const Body = z.object({
  specialty: z.string().min(1).max(60),
  mode: z.enum(['BOOTH', 'HOME_VIDEO']),
  slotStart: z.string().datetime(),
});

export async function POST(req: Request) {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const appt = await createAppointment(auth.patientId, { ...parsed.data, slotStart: new Date(parsed.data.slotStart) });
  if (!appt) return NextResponse.json({ error: 'INVALID_SLOT_OR_SPECIALTY' }, { status: 400 });
  return NextResponse.json({ appointment: appt }, { status: 201 });
}
