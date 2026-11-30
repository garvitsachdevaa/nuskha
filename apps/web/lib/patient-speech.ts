// OWNER: Garvit. Text for the patient "Read aloud" button on the history page.
// Safety (R4/R7): only signed prescriptions are read, and danger signs are always read.
type T = (key: string, vars?: Record<string, string | number>) => string;

export type SpeechVisit = {
  date: Date;
  prescription: {
    items: { medicineGeneric: string; instructions?: string | null }[];
    advice?: string | null;
    dangerSigns: string[];
    followUpDays?: number | null;
  } | null;
};

export function historySpeech(visits: SpeechVisit[], t: T, fmtDate: (d: Date) => string): string {
  const latestSigned = visits.find((v) => v.prescription);
  const parts: string[] = [t('patient.history.summary', { n: visits.length })];
  if (!latestSigned?.prescription) {
    parts.push(t('patient.history.waiting'));
  } else {
    const rx = latestSigned.prescription;
    parts.push(t('patient.history.visit', { date: fmtDate(latestSigned.date) }));
    parts.push(...rx.items.map((i) => `${i.medicineGeneric}. ${i.instructions ?? ''}`));
    if (rx.dangerSigns.length) parts.push(`${t('patient.history.dangerSigns')}: ${rx.dangerSigns.join('. ')}.`);
    if (rx.advice) parts.push(rx.advice);
    if (rx.followUpDays) parts.push(t('patient.history.followUp', { n: rx.followUpDays }));
  }
  return parts.filter((p) => p.trim()).join(' ');
}
