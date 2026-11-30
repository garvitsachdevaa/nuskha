#!/usr/bin/env node
// Doctor + prescription + calls smoke test (Abhinav, A9). Runs against a RUNNING app (web + worker + seeded DB,
// DEMO_MODE not "false"). Works with no keys (zero-key path) and with *_PROVIDER=mock.
//   node scripts/doctor-smoke.mjs [baseUrl]        (default http://localhost:3000)
// Exit code 0 = all checks passed.
const BASE = (process.argv[2] || process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `  (${detail})` : ''}`);
};
const json = async (r) => r.json().catch(() => null);

const SEEDED_DOCTORS = ['dr.mehta@nuskha.dev', 'dr.rao@nuskha.dev', 'dr.iyer@nuskha.dev'];

async function loginAs(email) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'demo1234' }) });
  return r.ok ? (r.headers.get('set-cookie') || '').split(';')[0] : null;
}

async function main() {
  let cookie = await loginAs(SEEDED_DOCTORS[0]);
  check('doctor login', !!cookie);
  const api = async (method, path, body) => {
    const r = await fetch(`${BASE}${path}`, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await json(r) };
  };

  const demo = await api('POST', '/api/dev/demo-case', { urgency: 'ROUTINE' });
  check('demo case created + routed (A1)', demo.status === 200 && !!demo.body?.doctorId, demo.body?.doctorId ? 'assigned' : JSON.stringify(demo.body));
  // Continue as whichever seeded doctor the router picked.
  for (const email of SEEDED_DOCTORS) {
    const c = await loginAs(email);
    const me = c ? await json(await fetch(`${BASE}/api/doctor/me`, { headers: { cookie: c } })) : null;
    if (me?.id === demo.body?.doctorId) {
      cookie = c;
      console.log(`   continuing as ${email}`);
      break;
    }
  }
  const caseId = demo.body?.caseId;

  const queue = await api('GET', '/api/doctor/queue');
  check('queue loads (A2)', queue.status === 200 && Array.isArray(queue.body?.items), `${queue.body?.items?.length ?? 0} cases`);
  const view = await api('GET', `/api/doctor/cases/${caseId}`);
  check('case view loads with cited package (A2)', view.status === 200 && !!view.body?.package, `${view.status}`);
  if (view.status !== 200) return;

  const ai = await api('POST', `/api/doctor/cases/${caseId}/ask-ai`, { question: 'Any allergies recorded?', language: 'en-IN' });
  check('Ask-AI answers or says KEY_NOT_SET (A3, R8)', (ai.status === 200 && typeof ai.body?.item?.available === 'boolean') || (ai.status === 503 && ai.body?.error === 'KEY_NOT_SET'), ai.status === 503 ? 'no key' : `available=${ai.body?.item?.available}`);
  const ap = await api('POST', `/api/doctor/cases/${caseId}/ask-patient`, { question: 'Does the pain spread to your arm?', language: 'en-IN' });
  check('Ask-patient delivers (booth / phone / text only) (A3)', ap.status === 200 && !!ap.body?.delivery, ap.body?.delivery);

  const dict = await api('POST', `/api/doctor/cases/${caseId}/dictation`, { text: 'Dolo 650 one tablet twice daily after food for 3 days' });
  check('dictation drafts or says KEY_NOT_SET (A4)', dict.status === 200 || (dict.status === 503 && dict.body?.error === 'KEY_NOT_SET'), dict.status === 503 ? 'no key → manual entry' : 'drafted');

  let rx = (await api('POST', `/api/doctor/cases/${caseId}/prescription`)).body?.prescription;
  check('manual prescription draft (A4, works with no keys)', !!rx?.id);
  rx = (await api('PUT', `/api/doctor/prescriptions/${rx.id}`, {
    provisionalDiagnosis: 'Fever (provisional)', adviceEn: 'Drink plenty of fluids.', followUpDays: 7, dangerSigns: ['High fever for more than 3 days'],
    items: [{ medicineGeneric: 'Paracetamol', medicineBrand: 'Dolo', strength: '650 mg', form: 'tablet', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 3, allowedAlternatives: ['Crocin'], confirmedByDoctor: true }],
  })).body?.prescription;
  check('LIST_O medicine allowed in an ASYNC first consult (R10)', rx?.items?.[0]?.check?.ok === true);

  const early = await api('POST', `/api/doctor/prescriptions/${rx.id}/sign`);
  check('sign refused before preview (R4/R9)', early.status === 400 && early.body?.blockers?.some((b) => b.code === 'NO_PREVIEW'), (early.body?.blockers || []).map((b) => b.code).join(','));
  const beforePrint = await fetch(`${BASE}/rx/${rx.id}/print`, { headers: { cookie }, redirect: 'manual' });
  check('print page is 404 before signing (R4)', beforePrint.status === 404, `${beforePrint.status}`);

  // 1×1 PNG signature (the doctor draws one once in the app).
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await api('POST', '/api/doctor/me/signature', { dataUrl: png });
  const prev = await api('POST', `/api/doctor/prescriptions/${rx.id}/preview`);
  check('preview builds (patient language or English fallback) (A4)', prev.status === 200 && !!prev.body?.prescription?.preview, prev.body?.prescription?.preview?.source);
  const sign = await api('POST', `/api/doctor/prescriptions/${rx.id}/sign`);
  check('sign succeeds after preview (A4)', sign.status === 200 && sign.body?.prescription?.status === 'SIGNED');

  const print = await fetch(`${BASE}/rx/${rx.id}/print`, { headers: { cookie } });
  const html = await print.text();
  // R9 fields on the A4 printout: teleconsultation mark, the doctor's registration number, the signature.
  const r9 = { tele: html.includes('Teleconsultation'), reg: /Reg\.(?:\s|<[^>]+>)*[A-Za-z0-9]/.test(html), sign: html.includes('Signature of ') };
  check('printable prescription after signing (A5, R9)', print.status === 200 && r9.tele && r9.reg && r9.sign, `${print.status} ${JSON.stringify(r9)}`);

  // Explanation call (A6): created after the response (Next after()); poll the simulator phone.
  let ringing = null;
  for (let i = 0; i < 20 && !ringing; i++) {
    await new Promise((r) => setTimeout(r, 500));
    ringing = (await json(await fetch(`${BASE}/api/dev/phone/demo`)))?.ringing ?? null;
  }
  check('explanation call rings the phone simulator (A6)', !!ringing, ringing ? ringing.type : 'no ringing call (patient/consent?)');
  if (ringing) {
    const tel = async (body) => json(await fetch(`${BASE}/api/telephony/calls/${ringing.callId}/respond`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    let t = await tel({ action: 'answer' });
    check('call starts with the AI disclosure (R14)', /automated assistant/i.test(t?.say?.[0]?.textEn ?? t?.say?.[0]?.text ?? ''));
    let guard = 0;
    while (t?.gather && guard++ < 8) t = await tel({ stepId: t.gather.stepId, digit: t.gather.expect === 'YES_NO' ? '1' : t.gather.expect === 'REPEAT_OR_NEXT' ? '2' : '#' });
    check('call completes on the keypad (captions work without keys) (A6)', t?.end === true);
  }

  const ff = await json(await fetch(`${BASE}/api/dev/followup/trigger`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patientId: (await json(await fetch(`${BASE}/api/dev/phone/demo`)))?.patientId, type: 'REMINDER' }) }));
  check('reminder plan exists after opt-in → fast-forward rings (A7)', !!ff?.callId, ff?.error ?? ff?.medicines);
}

main()
  .catch((e) => check('smoke run', false, e instanceof Error ? e.message : String(e)))
  .finally(() => {
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed}/${results.length} checks passed`);
    process.exit(failed ? 1 : 0);
  });
