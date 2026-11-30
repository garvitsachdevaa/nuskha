// Every doctor page shares the DoctorShell (top bar, availability, user menu, toasts).
import type { ReactNode } from 'react';
import { DoctorShell } from '@/components/doctor/DoctorShell';

export const metadata = { title: 'Nuskha · Doctor' };

export default function DoctorLayout({ children }: { children: ReactNode }) {
  return <DoctorShell>{children}</DoctorShell>;
}
