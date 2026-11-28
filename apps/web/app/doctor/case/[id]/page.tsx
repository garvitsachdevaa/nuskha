import { CaseView } from '@/components/doctor/CaseView';

export default async function DoctorCasePage({ params }: PageProps<'/doctor/case/[id]'>) {
  const { id } = await params;
  return <CaseView caseId={id} />;
}
