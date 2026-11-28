// apps/web/app/dev/phone/[patientId]/page.tsx — OWNER: Abhinav (phone simulator, A6).
// Public in demo mode only (proxy.ts returns 404 for /dev/* when DEMO_MODE=false). "demo" = seeded patient.
import { PhoneSimulator } from './PhoneSimulator';

export const metadata = { title: 'Phone · Nuskha simulator' };

export default async function PhoneSimulatorPage({ params }: PageProps<'/dev/phone/[patientId]'>) {
  const { patientId } = await params;
  return <PhoneSimulator patientParam={patientId} />;
}
