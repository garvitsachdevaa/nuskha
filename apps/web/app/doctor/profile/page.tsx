// Doctor profile: signature + consented voice clone (A8). Protected by proxy.ts (/doctor → DOCTOR).
import { ProfileView } from '@/components/doctor/ProfileView';

export const metadata = { title: 'Profile · Nuskha doctor' };

export default function DoctorProfilePage() {
  return <ProfileView />;
}
