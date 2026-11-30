// Printable bilingual prescription (A5, R4 + R9), spec §6.4. HTML (not a PDF library) so the browser
// shapes every Indic script. Patient language first, English second; medicine names, doses, dates and
// IDs in Latin digits, left-to-right. Black ink only. Needs no API keys.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { htmlLang, langMeta } from '@nuskha/i18n/lang-meta';
import { DoseSchedule } from '@/components/shared/DoseSchedule';
import type { DoseLabels, Timing } from '@/components/shared/dose';
import { Call108, FollowUp } from '@/components/shared/pictograms';
import { isUntranslated, stripLegacyTag } from '@/components/shared/translation';
import { DEPARTMENT_LINE, Monogram } from '@/components/shared/Wordmark';
import { getSession } from '@/lib/auth';
import { fmtDate, fmtTime } from '@/lib/fmt';
import { loadPrintableForAny, type PrintableItem } from '../../_lib/print-data';
import { EN, labelsFor, type RxLabels } from '../../_lib/labels';
import { AutoPrint, PrintButton } from './PrintControls';
import './print.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Prescription · Nuskha' };

/** Clean patient-language text: legacy "[te-IN] …" mock output never reaches paper. */
const clean = (s: string | null | undefined) => (s ? stripLegacyTag(s) : '');

export default async function PrintPage({ params, searchParams }: PageProps<'/rx/[id]/print'>) {
  const { id } = await params;
  const sp = await searchParams;
  const thermal = sp.format === 'thermal';
  const autoprint = sp.autoprint === '1';

  const res = await loadPrintableForAny(id, [await getSession('booth'), await getSession('doctor')]);
  // Not signed (R4), not yours, or no session: all look the same, so drafts and other cases can't be probed.
  if (!res.ok) notFound();
  const rx = res.data;
  const L = labelsFor(rx.language, rx.labels) ?? undefined; // patient-language labels (undefined for English)
  const base = process.env.APP_BASE_URL?.trim().replace(/\/+$/, '') || 'http://localhost:3000';
  const qr = await QRCode.toDataURL(`${base.replace(/\/$/, '')}/verify/${rx.qrToken}`, { margin: 1, width: 320, errorCorrectionLevel: 'M' });
  const signed = new Date(rx.signedAt);
  const anyUntranslated = rx.items.some((i) => isUntranslated(i.instructionsPatient)) || isUntranslated(rx.advicePatient);
  const translated = rx.translationAvailable && !anyUntranslated;
  const textLang = translated ? rx.language : 'en-IN';
  const meta = langMeta(textLang);
  const tl = { lang: htmlLang(textLang), dir: meta.dir } as const;
  const dangerList = (rx.dangerSignsPatient.length && translated ? rx.dangerSignsPatient : rx.dangerSigns).map(clean);
  const alternatives = rx.items.filter((i) => i.allowedAlternatives.length > 0); // only doctor-listed (R5)
  const rxNo = `RX-${rx.id.slice(-8).toUpperCase()}`;
  const doseLabels = toDoseLabels(L);

  return (
    <div className="rx-page">
      <style>{thermal ? '@page { size: 80mm auto; margin: 2mm; }' : '@page { size: A4; margin: 10mm; }'}</style>
      <AutoPrint enabled={autoprint} />

      <div className="rx-toolbar print:hidden">
        <PrintButton />
        <Link className="rx-btn" href={`/rx/${rx.id}/print`} aria-current={!thermal ? 'page' : undefined}>
          A4
        </Link>
        <Link className="rx-btn" href={`/rx/${rx.id}/print?format=thermal`} aria-current={thermal ? 'page' : undefined}>
          80 mm receipt
        </Link>
      </div>
      {!translated && rx.language !== 'en-IN' && (
        <p className="rx-note print:hidden">
          Patient-language instructions were not available when this was signed, so instructions are printed in English. The dose pictures show the timing.
        </p>
      )}

      <article className={`rx-sheet ${thermal ? 'rx-thermal' : 'rx-a4'}`}>
        {/* Issuer band */}
        <header className="rx-band">
          <div className="flex items-center gap-3">
            <Monogram size={thermal ? 22 : 34} className="rx-mono" />
            <div>
              <div className="rx-brand">Nuskha</div>
              <div className="rx-small">{DEPARTMENT_LINE}</div>
            </div>
          </div>
          <div className="rx-band-meta">
            <div className="rx-title">
              {L ? <span {...tl}>{L.teleconsultation}</span> : null}
              {L ? ' · ' : ''}
              Teleconsultation prescription
            </div>
            <div className="rx-small">
              <bdi dir="ltr">{rxNo}</bdi> · <bdi dir="ltr">{fmtDate(signed)}, {fmtTime(signed)} IST</bdi>
            </div>
          </div>
        </header>

        {/* Patient + doctor */}
        <section className="rx-two">
          <div>
            <h2 className="rx-h">
              <Bi en={EN.patient} local={L?.patient} tl={tl} />
            </h2>
            <div className="rx-strong">{rx.patient.name}</div>
            <div>
              <bdi dir="ltr">{rx.patient.age}</bdi> years · {rx.patient.sex.toLowerCase()}
            </div>
            <div className="rx-small">
              {rx.booth.name}, {rx.booth.district}, {rx.booth.state}
            </div>
          </div>
          <div>
            <h2 className="rx-h">Doctor</h2>
            <div className="rx-strong">{rx.doctor.name}</div>
            <div>{rx.doctor.qualification}</div>
            <div className="rx-small">
              Reg. <bdi dir="ltr">{rx.doctor.registrationNumber}</bdi> · {rx.doctor.council}
            </div>
          </div>
        </section>

        {(rx.provisionalDiagnosis || rx.advicePatient || rx.adviceEn) && (
          <section className="rx-section">
            <h2 className="rx-h">
              <Bi en={EN.assessment} local={L?.assessment} tl={tl} />
            </h2>
            {rx.provisionalDiagnosis && <div>{rx.provisionalDiagnosis}</div>}
            {(rx.advicePatient || rx.adviceEn) && (
              <div className="rx-mt">
                <b>
                  <Bi en={EN.advice} local={L?.advice} tl={tl} />:
                </b>{' '}
                <span {...tl}>{translated ? clean(rx.advicePatient) || rx.adviceEn : rx.adviceEn}</span>
              </div>
            )}
          </section>
        )}

        <section className="rx-section">
          <h2 className="rx-h">
            <Bi en={EN.medicines} local={L?.medicines} tl={tl} />
          </h2>
          {thermal ? (
            rx.items.map((i, n) => <ThermalMed key={i.id} n={n + 1} item={i} L={L} tl={tl} translated={translated} labels={doseLabels} />)
          ) : (
            <table className="rx-table">
              <thead>
                <tr>
                  <th style={{ width: '24%' }}>Medicine</th>
                  <th>
                    <Bi en={EN.howToTake} local={L?.howToTake} tl={tl} />
                  </th>
                  <th style={{ width: '40%' }}>
                    <Bi en="When" local={L ? `${L.morning} · ${L.afternoon} · ${L.night}` : undefined} tl={tl} />
                  </th>
                  <th style={{ width: '9%' }}>
                    <Bi en={EN.days} local={L?.days} tl={tl} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rx.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <bdi dir="ltr" className="rx-strong">
                        {i.medicineGeneric}
                      </bdi>
                      <div className="rx-small">
                        <bdi dir="ltr">{[i.strength, i.form].filter(Boolean).join(' · ')}</bdi>
                        {i.medicineBrand && (
                          <>
                            {' '}
                            (<bdi dir="ltr">{i.medicineBrand}</bdi>)
                          </>
                        )}
                      </div>
                      <div className="rx-small">
                        <bdi dir="ltr">{i.dose}</bdi>
                      </div>
                    </td>
                    <td data-label={L?.howToTake ? `${L.howToTake} / ${EN.howToTake}` : EN.howToTake} {...(translated ? tl : { lang: 'en' })}>
                      {instructionsOf(i, translated)}
                    </td>
                    <td data-label="When">
                      <DoseSchedule frequency={i.frequency} timing={i.timing as Timing} labels={doseLabels} size="print" />
                    </td>
                    <td className="rx-days" data-label={L?.days ? `${L.days} / ${EN.days}` : EN.days}>
                      <bdi dir="ltr">{i.durationDays}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {alternatives.length > 0 && (
          <section className="rx-section">
            <h2 className="rx-h">
              <Bi en={EN.alternatives} local={L?.alternatives} tl={tl} />
            </h2>
            <ul className="rx-list">
              {alternatives.map((i) => (
                <li key={i.id}>
                  <bdi dir="ltr">
                    {i.medicineBrand ?? i.medicineGeneric} → {i.allowedAlternatives.join(', ')}
                  </bdi>
                </li>
              ))}
            </ul>
          </section>
        )}

        {dangerList.length > 0 && (
          <section className="rx-danger">
            <div className="rx-danger-title">
              <Call108 title="Call 108" size={thermal ? 22 : 30} />
              <span>
                <Bi en={EN.dangerTitle} local={L?.dangerTitle} tl={tl} /> · <bdi dir="ltr">108</bdi>
              </span>
            </div>
            <ul className="rx-list" {...(rx.dangerSignsPatient.length && translated ? tl : { lang: 'en' })}>
              {dangerList.map((d, n) => (
                <li key={n}>{d}</li>
              ))}
            </ul>
          </section>
        )}

        {rx.followUpDays && (
          <section className="rx-follow">
            <FollowUp title="Follow-up" size={thermal ? 20 : 26} />
            <div>
              {L && <div {...tl}>{L.followUp(rx.followUpDays)}</div>}
              <div className={L ? 'rx-small' : 'rx-strong'}>{EN.followUp(rx.followUpDays)}</div>
            </div>
          </section>
        )}

        <footer className="rx-foot">
          <div className="rx-sign">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored signature file */}
            {rx.doctor.signatureUrl ? <img src={rx.doctor.signatureUrl} alt={`Signature of ${rx.doctor.name}`} /> : <div className="rx-sign-missing">Signature on file</div>}
            <div className="rx-strong">{rx.doctor.name}</div>
            <div className="rx-small">
              {rx.doctor.qualification} · Reg. <bdi dir="ltr">{rx.doctor.registrationNumber}</bdi>
            </div>
            <div className="rx-small">
              <Bi en={EN.signed} local={L?.signed} tl={tl} /> · <bdi dir="ltr">{fmtDate(signed)}, {fmtTime(signed)} IST</bdi>
            </div>
          </div>
          <div className="rx-qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
            <img src={qr} alt="QR code to verify this prescription" />
            <div className="rx-small">
              <Bi en={EN.scan} local={L?.scan} tl={tl} />
            </div>
          </div>
          {!thermal && (
            <div className="rx-pharm">
              <div className="rx-h">For the pharmacist</div>
              <div className="rx-line">Dispensed by</div>
              <div className="rx-line">Date</div>
              <div className="rx-line">Substitution (only from the list above)</div>
            </div>
          )}
        </footer>
      </article>
    </div>
  );
}

/** Patient-language instructions when translated; otherwise English, else the cleaned legacy text (never blank). */
function instructionsOf(i: PrintableItem, translated: boolean) {
  return translated ? clean(i.instructionsPatient) || i.instructionsEn || '' : i.instructionsEn || clean(i.instructionsPatient);
}

/** Patient language first, English second (one line when English). */
function Bi({ en, local, tl }: { en: string; local?: string; tl: { lang: string; dir: 'ltr' | 'rtl' } }) {
  if (!local || local === en) return <>{en}</>;
  return (
    <>
      <span {...tl}>{local}</span> / <span lang="en">{en}</span>
    </>
  );
}

function toDoseLabels(L: RxLabels | undefined): DoseLabels {
  const pair = (en: string, l?: string) => (l && l !== en ? `${l} / ${en}` : en);
  return {
    morning: pair(EN.morning, L?.morning),
    afternoon: pair(EN.afternoon, L?.afternoon),
    night: pair(EN.night, L?.night),
    beforeFood: pair(EN.beforeFood, L?.beforeFood),
    afterFood: pair(EN.afterFood, L?.afterFood),
    anyTime: pair(EN.anyTime, L?.anyTime),
    days: '{n}',
  };
}

function ThermalMed({
  n,
  item,
  L,
  tl,
  translated,
  labels,
}: {
  n: number;
  item: PrintableItem;
  L: RxLabels | undefined;
  tl: { lang: string; dir: 'ltr' | 'rtl' };
  translated: boolean;
  labels: DoseLabels;
}) {
  return (
    <div className="rx-med">
      <div>
        <bdi dir="ltr" className="rx-strong">
          {n}. {item.medicineGeneric} {[item.strength, item.form].filter(Boolean).join(' · ')}
        </bdi>
      </div>
      <DoseSchedule frequency={item.frequency} timing={item.timing as Timing} labels={labels} size="sm" />
      <div {...(translated ? tl : { lang: 'en' })}>{instructionsOf(item, translated)}</div>
      <div className="rx-strong">
        <Bi en={EN.days} local={L?.days} tl={tl} />: <bdi dir="ltr">{item.durationDays}</bdi>
      </div>
    </div>
  );
}
