// Printable bilingual prescription (A5, R4 + R9). OWNER: Abhinav.
// HTML (not a PDF library) so the browser shapes Indic scripts correctly. Needs no API keys.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { getSession } from '@/lib/auth';
import { loadPrintable, type PrintableItem } from '../../_lib/print-data';
import { EN, doseCount, labelsFor, slotsOf, type RxLabels } from '../../_lib/labels';
import { AutoPrint, PrintButton } from './PrintControls';
import './print.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Prescription · Nuskha' };

const both = (en: string, local: string | undefined) => (local && local !== en ? `${en} / ${local}` : en);

export default async function PrintPage({ params, searchParams }: PageProps<'/rx/[id]/print'>) {
  const { id } = await params;
  const sp = await searchParams;
  const thermal = sp.format === 'thermal';
  const autoprint = sp.autoprint === '1';

  const res = await loadPrintable(id, await getSession());
  // Not signed (R4), not yours, or no session: all look the same, so drafts and other cases can't be probed.
  if (!res.ok) notFound();
  const rx = res.data;
  const L = labelsFor(rx.language, rx.labels) ?? undefined; // patient-language labels (null for English)
  const base = process.env.APP_BASE_URL || 'http://localhost:3000';
  const qr = await QRCode.toDataURL(`${base.replace(/\/$/, '')}/verify/${rx.qrToken}`, { margin: 1, width: 240, errorCorrectionLevel: 'M' });
  const signed = new Date(rx.signedAt);
  const dangerList = rx.dangerSignsPatient.length ? rx.dangerSignsPatient : rx.dangerSigns;
  const alternatives = rx.items.filter((i) => i.allowedAlternatives.length > 0); // only doctor-listed (R5)
  const textLang = rx.translationAvailable ? rx.language : 'en-IN';
  const query = (format: 'a4' | 'thermal') => (format === 'thermal' ? '?format=thermal' : '?');

  return (
    <div className="rx-page">
      <style>{thermal ? '@page { size: 80mm auto; margin: 2mm; }' : '@page { size: A4; margin: 8mm; }'}</style>
      <AutoPrint enabled={autoprint} />

      <div className="rx-toolbar">
        <PrintButton />
        <Link className="rx-btn" href={`/rx/${rx.id}/print${query('a4')}`}>
          A4
        </Link>
        <Link className="rx-btn" href={`/rx/${rx.id}/print${query('thermal')}`}>
          80 mm thermal
        </Link>
      </div>
      {!rx.translationAvailable && rx.language !== 'en-IN' && (
        <p className="rx-note">
          Patient-language instructions were not available when this was signed, so the instructions are in English. The 🌅 ☀️ 🌙 icons
          show the dosing.
        </p>
      )}

      <article className={`rx-sheet ${thermal ? 'rx-thermal' : 'rx-a4'}`}>
        <header className="rx-head">
          <div>
            <div className="rx-brand">Nuskha · {both(EN.teleconsultation, L?.teleconsultation)}</div>
            <div className="rx-muted rx-small">
              {rx.booth.name}, {rx.booth.district}, {rx.booth.state}
            </div>
          </div>
          <div style={thermal ? undefined : { textAlign: 'right' }}>
            <div style={{ fontWeight: 700 }}>{rx.doctor.name}</div>
            <div>{rx.doctor.qualification}</div>
            <div>
              Reg. No. {rx.doctor.registrationNumber} · {rx.doctor.council}
            </div>
            <div className="rx-muted rx-small">
              {signed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })},{' '}
              {signed.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        </header>

        <section className="rx-section">
          <h2>{both(EN.patient, L?.patient)}</h2>
          <div className="rx-grid">
            <b>{rx.patient.name}</b>
            <span>
              {rx.patient.age} y · {rx.patient.sex.toLowerCase()}
            </span>
            <span className="rx-muted rx-small">Case {rx.caseId}</span>
          </div>
        </section>

        {(rx.provisionalDiagnosis || rx.advicePatient || rx.adviceEn) && (
          <section className="rx-section">
            <h2>{both(EN.assessment, L?.assessment)}</h2>
            {rx.provisionalDiagnosis && <div>{rx.provisionalDiagnosis}</div>}
            {(rx.advicePatient || rx.adviceEn) && (
              <div lang={textLang} style={{ marginTop: 4 }}>
                <b>{both(EN.advice, L?.advice)}:</b> {rx.advicePatient || rx.adviceEn}
              </div>
            )}
          </section>
        )}

        <section className="rx-section">
          <h2>{both(EN.medicines, L?.medicines)}</h2>
          {thermal ? (
            rx.items.map((i, n) => <ThermalMed key={i.id} n={n + 1} item={i} L={L} textLang={textLang} />)
          ) : (
            <table className="rx-table">
              <thead>
                <tr>
                  <th style={{ width: '22%' }}>Medicine</th>
                  <th style={{ width: '13%' }}>Strength / form</th>
                  <th>{both(EN.howToTake, L?.howToTake)}</th>
                  <th style={{ width: '20%' }}>
                    {both(EN.morning, L?.morning)} · {both(EN.afternoon, L?.afternoon)} · {both(EN.night, L?.night)}
                  </th>
                  <th style={{ width: '8%' }}>{both(EN.days, L?.days)}</th>
                </tr>
              </thead>
              <tbody>
                {rx.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <b>{i.medicineGeneric}</b>
                      {i.medicineBrand && <div className="rx-muted rx-small">({i.medicineBrand})</div>}
                    </td>
                    <td>{[i.strength, i.form].filter(Boolean).join(' · ')}</td>
                    <td lang={textLang}>{i.instructionsPatient ?? i.instructionsEn ?? ''}</td>
                    <td>
                      <Slots item={i} L={L} />
                    </td>
                    <td style={{ fontWeight: 700, fontSize: '1.2em' }}>{i.durationDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {alternatives.length > 0 && (
          <section className="rx-section">
            <h2>{both(EN.alternatives, L?.alternatives)}</h2>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {alternatives.map((i) => (
                <li key={i.id}>
                  {i.medicineBrand ?? i.medicineGeneric} → {i.allowedAlternatives.join(', ')}
                </li>
              ))}
            </ul>
          </section>
        )}

        {dangerList.length > 0 && (
          <section className="rx-section rx-danger" lang={rx.dangerSignsPatient.length ? textLang : 'en-IN'}>
            ⚠ {both(EN.dangerTitle, L?.dangerTitle)}
            <ul>
              {dangerList.map((d, n) => (
                <li key={n}>{d}</li>
              ))}
            </ul>
          </section>
        )}

        {rx.followUpDays && (
          <section className="rx-section" style={{ fontWeight: 700 }}>
            📅 {EN.followUp(rx.followUpDays)}
            {L && <div lang={rx.language}>{L.followUp(rx.followUpDays)}</div>}
          </section>
        )}

        <footer className="rx-foot">
          <div className="rx-sign">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored signature file */}
            {rx.doctor.signatureUrl && <img src={rx.doctor.signatureUrl} alt={`Signature of ${rx.doctor.name}`} />}
            <div style={{ fontWeight: 700 }}>{rx.doctor.name}</div>
            <div className="rx-small">
              ✓ {both(EN.signed, L?.signed)} · {signed.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="rx-qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
            <img src={qr} alt="QR code to verify this prescription" />
            <div className="rx-small">{both(EN.scan, L?.scan)}</div>
          </div>
        </footer>
      </article>
    </div>
  );
}

function Slots({ item, L }: { item: PrintableItem; L: RxLabels | undefined }) {
  const on = slotsOf(item.frequency);
  const count = doseCount(item.dose);
  const food = item.timing === 'BEFORE_FOOD' ? both(EN.beforeFood, L?.beforeFood) : item.timing === 'AFTER_FOOD' ? both(EN.afterFood, L?.afterFood) : both(EN.anyTime, L?.anyTime);
  return (
    <div>
      <div className="rx-slots" aria-label={`Frequency ${item.frequency}`}>
        {(['🌅', '☀️', '🌙'] as const).map((icon, i) => (
          <span key={icon} className={`rx-slot ${on[i] ? '' : 'off'}`}>
            {icon}
            <small>{on[i] ? (count ?? '✓') : '–'}</small>
          </span>
        ))}
      </div>
      <div className="rx-food">
        🍽️ {food} · {item.dose}
      </div>
    </div>
  );
}

function ThermalMed({ n, item, L, textLang }: { n: number; item: PrintableItem; L: RxLabels | undefined; textLang: string }) {
  return (
    <div className="rx-med">
      <div>
        <b>
          {n}. {item.medicineGeneric}
        </b>{' '}
        {item.medicineBrand && <span className="rx-muted">({item.medicineBrand})</span>} {[item.strength, item.form].filter(Boolean).join(' · ')}
      </div>
      <Slots item={item} L={L} />
      <div lang={textLang}>{item.instructionsPatient ?? item.instructionsEn ?? ''}</div>
      <div style={{ fontWeight: 700 }}>
        {both(EN.days, L?.days)}: {item.durationDays}
      </div>
    </div>
  );
}
