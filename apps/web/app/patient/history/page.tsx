// OWNER: Garvit. Prescriptions (spec §6.7). R4: only SIGNED prescriptions show medical content; an unsigned
// visit shows only where/when and "waiting for the doctor" (no AI summary). R3: nothing doctor-only.
// Danger signs come right after the medicines, with a call button, and are read aloud (R7).
import QRCode from 'qrcode';
import { BadgeCheck, CalendarCheck, FileText, Hourglass, Phone } from 'lucide-react';
import { patientHistory } from '@nuskha/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PharmacistQr } from '@/components/patient/PharmacistQr';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { MedicineCard } from '@/components/shared/MedicineCard';
import type { DoseLabels, Timing } from '@/components/shared/dose';
import { EmptyState } from '@/components/shared/states';
import { StatusPill } from '@/components/shared/status';
import { TranslatedByAi, isUntranslated, stripLegacyTag } from '@/components/shared/translation';
import { audit } from '@/lib/audit';
import { fmtDate, patientPage } from '@/lib/patient';
import { historySpeech } from '@/lib/patient-speech';

export const dynamic = 'force-dynamic';

export default async function PatientHistoryPage() {
  const { patientId, lang, t } = await patientPage();
  const { visits, reports } = await patientHistory(patientId);
  await audit({ kind: 'patient', patientId }, 'READ', 'PatientHistory', patientId);
  const base = process.env.APP_BASE_URL?.trim().replace(/\/+$/, '') || 'http://localhost:3000';
  const english = lang.startsWith('en');

  // R4/R7: reads the latest signed visit, danger signs included.
  const spoken = historySpeech(
    visits.map((v) => ({
      date: v.date,
      prescription: v.prescription && {
        ...v.prescription,
        dangerSigns: v.prescription.dangerSigns.map(stripLegacyTag),
        advice: v.prescription.advice ? stripLegacyTag(v.prescription.advice) : null,
        items: v.prescription.items.map((i) => ({ ...i, instructions: i.instructions ? stripLegacyTag(i.instructions) : null })),
      },
    })),
    t as Parameters<typeof historySpeech>[1],
    (d) => fmtDate(d, lang),
  );

  const doseLabels: DoseLabels = {
    morning: t('patient.today.morning'),
    afternoon: t('patient.today.afternoon'),
    night: t('patient.today.night'),
    beforeFood: t('patient.history.beforeFood'),
    afterFood: t('patient.history.afterFood'),
    anyTime: '',
    days: t('patient.history.days'),
  };

  const qrs = new Map<string, string>();
  for (const v of visits) {
    if (v.prescription?.qrToken) qrs.set(v.prescription.id, await QRCode.toDataURL(`${base}/verify/${v.prescription.qrToken}`, { margin: 1, width: 320 }));
  }

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.history.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {visits.length === 0 && <EmptyState icon={FileText} title={t('patient.history.none')} />}

      {visits.map((v) => {
        const rx = v.prescription;
        if (!rx) {
          return (
            <Card key={v.id}>
              <CardContent className="flex items-start gap-3 pt-5">
                <Hourglass aria-hidden className="mt-1 size-5 shrink-0 text-priority" />
                <div>
                  <p className="font-semibold">{t('patient.history.waitingTitle', { place: v.booth })}</p>
                  <p className="text-small text-secondary-foreground">{fmtDate(v.date, lang)}</p>
                  <p className="mt-1">{t('patient.history.waiting')}</p>
                </div>
              </CardContent>
            </Card>
          );
        }
        const translatedAny = !english && rx.items.some((i) => i.instructions && !isUntranslated(i.instructions));
        return (
          <Card key={v.id}>
            <CardHeader className="gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-title font-semibold">{fmtDate(v.date, lang)}</p>
                <StatusPill tone="success" icon={BadgeCheck}>
                  {t('patient.history.signedBy', { doctor: v.doctor?.name ?? '' })}
                </StatusPill>
              </div>
              <p className="text-small text-secondary-foreground">
                {rx.qualification} · Reg. <bdi dir="ltr">{rx.registrationNumber}</bdi> · {v.booth}
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <section className="flex flex-col gap-3">
                <h2 className="text-h3 font-semibold">{t('patient.history.medicines')}</h2>
                {rx.items.map((i) => (
                  <MedicineCard
                    key={i.id}
                    name={i.medicineGeneric}
                    strength={i.strength}
                    form={i.form}
                    dose={i.dose}
                    frequency={i.frequency}
                    timing={i.timing as Timing}
                    durationDays={i.durationDays}
                    instructions={i.instructions ? stripLegacyTag(i.instructions) : undefined}
                    translatedByAi={translatedAny}
                    alternatives={i.allowedAlternatives}
                    alternativesLabel={t('patient.history.alternatives')}
                    labels={doseLabels}
                  />
                ))}
              </section>

              {rx.dangerSigns.length > 0 && (
                <section className="flex flex-col gap-2 rounded-lg border-2 border-emergency bg-emergency-bg p-4">
                  <h2 className="font-semibold text-emergency">{t('patient.history.dangerSigns')}</h2>
                  <ul className="list-disc ps-5">
                    {rx.dangerSigns.map((d) => (
                      <li key={d}>{stripLegacyTag(d)}</li>
                    ))}
                  </ul>
                  <Button asChild variant="danger" className="self-start">
                    <a href="tel:108">
                      <Phone aria-hidden /> {t('patient.call108')}
                    </a>
                  </Button>
                </section>
              )}

              {rx.advice && (
                <section className="flex flex-col gap-1">
                  <h2 className="text-title font-semibold">{t('patient.history.advice')}</h2>
                  <p>{stripLegacyTag(rx.advice)}</p>
                  {translatedAny && <TranslatedByAi label={t('patient.history.translatedByAi')} />}
                </section>
              )}

              {rx.followUpDays && (
                <p className="flex items-center gap-2 font-semibold">
                  <CalendarCheck aria-hidden className="size-5 text-link" />
                  {t('patient.history.followUp', { n: rx.followUpDays })}
                </p>
              )}

              {qrs.get(rx.id) && (
                <PharmacistQr
                  qr={qrs.get(rx.id)!}
                  rxNo={`RX-${rx.id.slice(-8).toUpperCase()}`}
                  labels={{ open: t('patient.history.showPharmacist'), hint: t('patient.history.pharmacistHint'), close: t('patient.history.close') }}
                />
              )}
            </CardContent>
          </Card>
        );
      })}

      <section className="flex flex-col gap-2">
        <h2 className="text-h3 font-semibold">{t('patient.history.reports')}</h2>
        {reports.length === 0 ? (
          <p className="text-secondary-foreground">{t('patient.history.noReports')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {reports.map((r) => (
              <li key={r.id}>
                <a href={r.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-ink-400">
                  <FileText aria-hidden className="size-5 text-secondary-foreground" />
                  <span className="flex-1">
                    <span lang="en">{r.docType}</span> · {fmtDate(r.date, lang)}
                  </span>
                  <span className="font-semibold text-link">{t('patient.history.open')}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
