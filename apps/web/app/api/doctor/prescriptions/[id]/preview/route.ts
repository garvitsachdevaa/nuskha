import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { KeyNotSetError } from '@nuskha/providers';
import { explainPrescription, templateExplanation, type ExplainerOutput } from '@nuskha/agents';
import type { LangCode } from '@nuskha/contracts';
import type { KeyNotice, RxPreview } from '@/components/doctor/types';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { cachedTts, noticeOf, orNotice, translateText, translateToPatient } from '../../../_lib/speech';
import type { TranslateContext } from '@nuskha/providers';
import {
  authorizeRx,
  currentHash,
  explainerInput,
  metaJson,
  patientLang,
  readMeta,
  rxInclude,
  toRxView,
  unexpectedMedicineFinder,
} from '../../../_lib/rx';

export const dynamic = 'force-dynamic';

/** Translate every patient-facing string; null if translation is unavailable. */
async function translateAll(out: ExplainerOutput, to: LangCode, who?: TranslateContext['addressee']): Promise<ExplainerOutput | KeyNotice> {
  try {
    // The doctor's advice and how to take each medicine, said to this patient (gender, respect, meaning).
    const t = (s: string) => (s ? translateToPatient(s, 'en-IN', to, { kind: 'instructions', ...(who ? { addressee: who } : {}) }) : Promise.resolve(s));
    const [advicePatient, items, dangerSignsPatient, callSegments] = await Promise.all([
      t(out.advicePatient),
      Promise.all(out.items.map(async (i) => ({ id: i.id, instructionsPatient: await t(i.instructionsPatient) }))),
      Promise.all(out.dangerSignsPatient.map(t)),
      Promise.all(out.callSegments.map(async (s) => ({ id: s.id, text: await t(s.text) }))),
    ]);
    return { advicePatient, items, dangerSignsPatient, callSegments };
  } catch (e) {
    if (e instanceof KeyNotSetError) return noticeOf(e);
    console.warn('[rx] translation failed:', e instanceof Error ? e.message : e); // e.g. unsupported language
    return { key: 'provider', feature: 'Patient-language instructions', kind: 'PROVIDER' };
  }
}

// POST /api/doctor/prescriptions/[id]/preview: patient-language explanation + English back-translation
// + audio, for the doctor to check before signing. Never blocked by missing keys: falls back to a
// deterministic English explanation built from the prescription fields (translationAvailable=false).
export const POST = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/prescriptions/[id]/preview'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const rx = await authorizeRx(auth.doctorId, id);
  if (rx instanceof Response) return rx;
  if (rx.status !== 'DRAFT') return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });
  if (rx.items.length === 0) return NextResponse.json({ error: 'NO_ITEMS' }, { status: 400 });

  const lang = patientLang(rx);
  const input = explainerInput(rx);
  const notices: KeyNotice[] = [];
  let source: RxPreview['source'] = 'agent';
  let out: ExplainerOutput | null = null;
  let translationAvailable = true;

  // 1. Explainer agent (writes directly in the patient's language), validated for R1/R5.
  try {
    const r = await explainPrescription(input, unexpectedMedicineFinder(rx));
    if (r.output) out = r.output;
    else console.warn(`[rx] explainer output rejected for ${rx.id}: ${r.reason}`);
  } catch (e) {
    if (e instanceof KeyNotSetError) notices.push({ key: e.keyName, feature: 'Patient-language instructions' });
    else console.warn(`[rx] explainer failed for ${rx.id}; using the template:`, e instanceof Error ? e.message : e);
  }

  // 2. Fallback: deterministic English template, translated if a translator is available.
  if (!out) {
    const template = templateExplanation(input);
    source = 'template';
    out = template;
    if (lang !== 'en-IN') {
      const p = rx.case.patient;
      const translated = await translateAll(template, lang, { sex: p.sex as 'MALE' | 'FEMALE' | 'OTHER', age: p.age });
      if ('key' in translated) {
        translationAvailable = false;
        // One notice per feature: the translator's key is the one that would restore patient-language text here.
        const i = notices.findIndex((n) => n.feature === 'Patient-language instructions');
        const notice: KeyNotice = { key: translated.key, feature: 'Patient-language instructions', kind: translated.kind };
        if (i >= 0) notices[i] = notice;
        else notices.push(notice);
      } else {
        out = translated;
        source = 'template+translate';
      }
    }
  }

  // 3 + 4 together (neither needs the other): the English back-translation for the doctor to check,
  // and the audio of the whole explanation (cached; missing TTS → no audio).
  const final = out;
  const spokenLang: LangCode = translationAvailable ? lang : 'en-IN';
  const [back, audio] = await Promise.all([
    translationAvailable && lang !== 'en-IN'
      ? orNotice(async () => {
          const t = (s: string) => (s ? translateText(s, lang, 'en-IN') : Promise.resolve(s));
          const [advice, items, dangerSigns] = await Promise.all([
            t(final.advicePatient),
            Promise.all(final.items.map(async (i) => ({ id: i.id, text: await t(i.instructionsPatient) }))),
            Promise.all(final.dangerSignsPatient.map(t)),
          ]);
          return { advice, items, dangerSigns };
        })
      : Promise.resolve(null),
    orNotice(() => cachedTts(final.callSegments.map((s) => s.text).join(' '), spokenLang)),
  ]);
  let backTranslation: RxPreview['backTranslation'] = null;
  if (back?.notice) notices.push({ ...back.notice, feature: 'English back-translation' });
  else if (back) backTranslation = back.value ?? null;
  if (audio.notice) notices.push({ ...audio.notice, feature: 'Spoken explanation audio' });

  const preview: RxPreview = {
    language: spokenLang,
    translationAvailable,
    source,
    advicePatient: out.advicePatient,
    items: out.items,
    dangerSignsPatient: out.dangerSignsPatient,
    callSegments: out.callSegments,
    backTranslation,
    audioUrl: audio.value ?? null,
    notices,
    hash: currentHash(rx),
    generatedAt: new Date().toISOString(),
  };
  const meta = readMeta(rx);
  await prisma.prescription.update({ where: { id: rx.id }, data: { callScript: metaJson({ ...meta, preview }) } });
  await audit(auth.session, 'prescription.preview', 'Prescription', rx.id, { source, translationAvailable, audio: !!preview.audioUrl });

  const fresh = await prisma.prescription.findUniqueOrThrow({ where: { id: rx.id }, include: rxInclude });
  return NextResponse.json({ prescription: toRxView(fresh) });
});
