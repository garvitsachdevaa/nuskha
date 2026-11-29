// End-to-end smoke test (G11): booth → doctor → sign → print → phone call → disease radar,
// across everyone's code, against a RUNNING stack in MOCK mode:
//
//   pnpm db:seed:demo                                  (or: docker compose exec web pnpm --filter @nuskha/db seed:demo)
//   docker compose -f docker-compose.yml -f docker/compose.mock.yml up --build
//   pnpm smoke [baseUrl]                               (default http://localhost:3000)
//
// Case A — Shubham (9000000001) speaks (mock voice): chest burning → questions → vitals → confirm → submit
//          → assigned → dictation → R10 blocks a LIST_A medicine until video → sign → rx:ready → print → call.
// Case B — Lakshmi (9000000002) types/taps: fever with rash → submit → radar alert (Kothapalli 6 vs usual 3).
// Exit code 0 = every check passed. Run `pnpm db:seed:demo` again afterwards, before a real demo.
import { io, type Socket } from 'socket.io-client';

const BASE = (process.argv[2] || process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const started = new Date();
const results: { name: string; ok: boolean }[] = [];

function check(name: string, ok: boolean, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}
class Abort extends Error {}
function must(name: string, ok: boolean, detail = '') {
  if (!check(name, ok, detail)) throw new Abort(name);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- HTTP helpers

type Res = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any -- JSON from many routes

async function call(cookie: string | null, method: string, path: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = cookie ? { cookie } : {};
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const r = await fetch(`${BASE}${path}`, { method, headers, body: payload, redirect: 'manual' });
  const text = await r.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* HTML or empty */
  }
  return { status: r.status, body: parsed };
}

async function login(email: string): Promise<string> {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo1234' }),
  });
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  if (!r.ok || !cookie) throw new Abort(`login ${email} failed (${r.status})`);
  return cookie;
}

/** Deep key scan: true if `key` appears anywhere in the JSON value. */
function hasKey(v: unknown, key: string): boolean {
  if (Array.isArray(v)) return v.some((x) => hasKey(x, key));
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => k === key || hasKey(x, key));
  return false;
}

/** 0.3 s of silent 16 kHz mono WAV: the mock speech-to-text ignores the audio and "hears" MOCK_STT_TEXT. */
function silentWav(): Blob {
  const samples = 4800;
  const b = new Uint8Array(44 + samples * 2);
  const v = new DataView(b.buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples * 2, true);
  return new Blob([b], { type: 'audio/wav' });
}

// ---------------------------------------------------------------- booth visit

type Answer = { kind: 'voice' } | { kind: 'tap'; complaint: string };

async function boothVisit(op: string, label: string, phone: string, how: Answer, vitals: Record<string, number>) {
  const s = await call(op, 'POST', '/api/booth/sessions', {});
  must(`${label}: booth session created`, s.status === 200 && !!s.body?.id, `${s.status}`);
  const sid: string = s.body.id;
  const B = `/api/booth/sessions/${sid}`;

  const lang = await call(op, 'POST', `${B}/language`, { language: 'te-IN' });
  must(`${label}: language chosen (Telugu)`, lang.body?.state === 'CONSENT', lang.body?.state);

  let consent: Res | null = null;
  for (const type of ['DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR']) {
    consent = await call(op, 'POST', `${B}/consent`, { type, granted: true, capturedVia: 'BUTTON' });
  }
  must(`${label}: consent captured, R12 (DATA, SHARE_DOCTOR, CALLS, RADAR)`, consent?.body?.state === 'IDENTIFY', consent?.body?.state);

  const id = await call(op, 'POST', `${B}/identify`, { phone, forWhom: 'SELF' });
  must(`${label}: patient identified by phone`, id.body?.state === 'CHIEF_COMPLAINT', id.body?.state ?? JSON.stringify(id.body));

  // Conversation until the booth moves on to vitals.
  let state = 'CHIEF_COMPLAINT';
  let turns = 0;
  let leaked = false;
  let readBack = false;
  while (state !== 'VITALS' && turns < 30) {
    let r: Res;
    if (how.kind === 'voice') {
      const form = new FormData();
      form.append('audio', silentWav(), 'turn.wav');
      r = await call(op, 'POST', `${B}/utterance`, form);
    } else {
      const answer = turns === 0 ? how.complaint : readBack ? 'YES' : 'NO';
      r = await call(op, 'POST', `${B}/tap`, { answer });
    }
    turns++;
    if (r.status === 503) must(`${label}: providers are in mock mode`, false, `${r.body?.key} key not set — start with docker/compose.mock.yml`);
    must(`${label}: turn ${turns} answered`, r.status === 200, `${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
    if (r.body?.emergency) must(`${label}: no unexpected emergency`, false, 'state EMERGENCY');
    leaked ||= hasKey(r.body, 'considerations');
    readBack = !!r.body?.readBack;
    state = r.body?.state;
  }
  check(
    `${label}: ${how.kind === 'voice' ? 'voice' : 'typed/tapped'} conversation reached vitals`,
    state === 'VITALS' && turns >= 4,
    `${turns} turns`,
  );
  check(`${label}: R3 no doctor-only "considerations" in any booth reply`, !leaked);

  const v = await call(op, 'POST', `${B}/vitals`, vitals);
  must(`${label}: vitals saved`, v.body?.state === 'REPORT_UPLOAD', v.body?.state ?? JSON.stringify(v.body));
  const rep = await call(op, 'POST', `${B}/reports/done`, {});
  must(`${label}: reports step done`, rep.body?.state === 'CONFIRMATION', rep.body?.state);
  const lines = await call(op, 'GET', `${B}/confirmation`);
  check(`${label}: confirmation summary built`, lines.status === 200, `${lines.status}`);
  const conf = await call(op, 'POST', `${B}/confirmation`, { confirmed: true });
  must(`${label}: patient confirmed`, conf.body?.state === 'CASE_SUBMITTED', conf.body?.state);

  return { sid, submit: () => call(op, 'POST', `${B}/submit`, {}) };
}

// ---------------------------------------------------------------- main

async function main() {
  const health = await call(null, 'GET', '/api/health');
  must('app is running', health.status === 200, BASE);

  const dso = await login('dso@nuskha.dev');
  const radarBefore = await call(dso, 'GET', '/api/gov/radar?window=7');
  const kotha = (radarBefore.body?.cells ?? []).find((c: any) => c.areaCode === 'Kothapalli' && c.cluster === 'FEVER_RASH'); // eslint-disable-line @typescript-eslint/no-explicit-any
  const openAlerts = ((await call(dso, 'GET', '/api/gov/alerts')).body?.alerts ?? []).filter((a: any) => a.areaCode === 'Kothapalli' && a.status !== 'DISMISSED'); // eslint-disable-line @typescript-eslint/no-explicit-any
  must('demo data is fresh (Kothapalli fever-with-rash = 5, no alert yet)', kotha?.count === 5 && openAlerts.length === 0, `count=${kotha?.count ?? 0}, alerts=${openAlerts.length} — run pnpm db:seed:demo`);

  const op = await login('operator@nuskha.dev');

  // ---------- Case A: Shubham, voice
  console.log('\n— Case A: Shubham speaks (chest burning) —');
  const A = await boothVisit(op, 'A', '9000000001', { kind: 'voice' }, { bpSys: 128, bpDia: 82, pulse: 78, spo2: 98, tempC: 37.0, weightKg: 68 });

  // Listen like the booth's waiting screen does.
  const { realtimeUrl } = (await call(null, 'GET', '/api/config')).body as { realtimeUrl: string };
  let rxReady: { prescriptionId: string; printUrl: string } | null = null;
  const socket: Socket = io(realtimeUrl, { transports: ['websocket'] });
  await new Promise<void>((resolve) => {
    socket.on('connect', () => { socket.emit('join', `booth:${A.sid}`); setTimeout(resolve, 300); });
    setTimeout(resolve, 4000);
  });
  socket.on('rx:ready', (p) => { rxReady = p; });
  check('A: booth is listening on the realtime server', socket.connected);

  const t0 = Date.now();
  const sub = await A.submit();
  must('A: case submitted', sub.status === 200 && !!sub.body?.caseId, `${sub.status} ${JSON.stringify(sub.body).slice(0, 160)}`);
  check('A: R3 submit response has no considerations', !hasKey(sub.body, 'considerations'));
  const caseId: string = sub.body.caseId;

  // Which doctor did routing pick? (Abhinav's assignCase)
  let dr = '';
  let drName = '';
  for (const email of ['dr.rao@nuskha.dev', 'dr.mehta@nuskha.dev', 'dr.iyer@nuskha.dev']) {
    const c = await login(email);
    const q = await call(c, 'GET', '/api/doctor/queue');
    if ((q.body?.items ?? []).some((i: any) => (i.caseId ?? i.id) === caseId)) { dr = c; drName = email; break; } // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  must('A: case assigned to a doctor and in their queue', !!dr, `${drName || 'not found'} after ${Date.now() - t0} ms`);

  const view = await call(dr, 'GET', `/api/doctor/cases/${caseId}`);
  must('A: doctor opens the cited case', view.status === 200 && !!view.body?.package, `${view.status}`);

  const dict = await call(dr, 'POST', `/api/doctor/cases/${caseId}/dictation`, {
    text: 'Tab Pan 40 mg one tablet once daily before breakfast for 14 days. If Pan is not available give Pantocid. Avoid spicy and oily food. Come back if chest pain spreads to the arm or jaw, or with sweating or breathlessness, or black stools. Review in 14 days.',
  });
  must('A: dictation → prescription draft (mock rx-structurer)', dict.status === 200 && (dict.body?.prescription?.items?.length ?? 0) > 0, `${dict.status}`);
  let rx = dict.body.prescription;
  const confirmed = (items: any[]) => items.map((i: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
    medicineGeneric: i.medicineGeneric, medicineBrand: i.medicineBrand ?? null, strength: i.strength ?? null, form: i.form ?? null,
    dose: i.dose, frequency: i.frequency, timing: i.timing, durationDays: i.durationDays,
    allowedAlternatives: i.allowedAlternatives ?? [], confirmedByDoctor: true,
  }));
  const edit = { provisionalDiagnosis: rx.provisionalDiagnosis ?? 'Acid reflux (provisional)', adviceEn: rx.adviceEn ?? 'Avoid spicy food.', followUpDays: rx.followUpDays ?? 14, dangerSigns: rx.dangerSigns ?? [] };

  rx = (await call(dr, 'PUT', `/api/doctor/prescriptions/${rx.id}`, { ...edit, items: confirmed(rx.items) })).body?.prescription;
  const blocked = (rx?.items ?? []).some((i: any) => i.check && i.check.ok === false); // eslint-disable-line @typescript-eslint/no-explicit-any
  check('A: R10 blocks a LIST_A medicine in an async first consult', blocked, (rx?.items ?? []).map((i: any) => `${i.medicineGeneric}:${i.check?.reason ?? 'ok'}`).join(', ')); // eslint-disable-line @typescript-eslint/no-explicit-any
  const video = await call(dr, 'POST', `/api/doctor/cases/${caseId}/consult-mode`, { mode: 'VIDEO' });
  check('A: doctor starts a video consult', video.status === 200, `${video.status}`);
  rx = (await call(dr, 'PUT', `/api/doctor/prescriptions/${rx.id}`, { ...edit, items: confirmed(rx.items) })).body?.prescription;
  must('A: R10 allows it after switching to video', (rx?.items ?? []).every((i: any) => i.check?.ok === true), (rx?.items ?? []).map((i: any) => i.check?.reason ?? 'ok').join(',')); // eslint-disable-line @typescript-eslint/no-explicit-any

  const early = await call(op, 'GET', `/rx/${rx.id}/print`);
  check('A: R4 print page is 404 before signing', early.status === 404, `${early.status}`);
  check('A: R4 no explanation call before signing', !(await call(null, 'GET', '/api/dev/phone/demo')).body?.ringing);

  await call(dr, 'POST', '/api/doctor/me/signature', {
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  });
  const prev = await call(dr, 'POST', `/api/doctor/prescriptions/${rx.id}/preview`);
  check('A: patient-language preview built', prev.status === 200, `${prev.status}`);
  const sign = await call(dr, 'POST', `/api/doctor/prescriptions/${rx.id}/sign`);
  must('A: doctor signs', sign.status === 200 && sign.body?.prescription?.status === 'SIGNED', `${sign.status} ${JSON.stringify(sign.body?.blockers ?? '')}`);

  for (let i = 0; i < 20 && !rxReady; i++) await sleep(250);
  check('A: booth receives rx:ready live', !!rxReady, rxReady ? (rxReady as { printUrl: string }).printUrl : 'nothing within 5 s');
  socket.close();

  const print = await call(op, 'GET', `/rx/${rx.id}/print`);
  const html = typeof print.body === 'string' ? print.body : '';
  check('A: booth prints the signed prescription (R9 fields)', print.status === 200 && html.includes('Teleconsultation') && html.includes('Pantoprazole'), `${print.status}`);

  let ringing: { callId: string; type: string } | null = null;
  for (let i = 0; i < 20 && !ringing; i++) {
    await sleep(500);
    ringing = (await call(null, 'GET', '/api/dev/phone/demo')).body?.ringing ?? null;
  }
  check('A: explanation call rings the patient (CallLog RX_EXPLAIN)', ringing?.type === 'RX_EXPLAIN', ringing ? ringing.type : 'no call');
  if (ringing) {
    const ans = await call(null, 'POST', `/api/telephony/calls/${ringing.callId}/respond`, { action: 'answer' });
    check('A: R14 call opens with the AI disclosure', /automated assistant/i.test(ans.body?.say?.[0]?.textEn ?? ans.body?.say?.[0]?.text ?? ''));
    check('A: R3 call script has no considerations', !hasKey(ans.body, 'considerations'));
  }

  // The printout's QR is an image of /verify/<qrToken>; read the token from the DB (skipped if unreachable).
  const qr = await import('@nuskha/db')
    .then(({ prisma }) => prisma.prescription.findUnique({ where: { id: rx.id }, select: { qrToken: true } }).finally(() => prisma.$disconnect()))
    .then((r) => r?.qrToken)
    .catch(() => undefined);
  if (qr) {
    const v = await call(null, 'GET', `/verify/${qr}`);
    const vh = typeof v.body === 'string' ? v.body : '';
    check('A: QR check page says Signed, without patient details', v.status === 200 && vh.includes('Signed') && !vh.includes('Shubham') && !vh.includes('9000000001'));
  } else console.log('⏭  A: QR check skipped (database not reachable from here)');

  // ---------- Case B: Lakshmi, typed, fever with rash → radar
  console.log('\n— Case B: Lakshmi types (fever with rash) —');
  const Bv = await boothVisit(op, 'B', '9000000002', { kind: 'tap', complaint: 'I have fever and a rash on my body for two days' }, { bpSys: 132, bpDia: 84, pulse: 92, spo2: 97, tempC: 38.4, weightKg: 58 });
  const subB = await Bv.submit();
  must('B: case submitted', subB.status === 200 && !!subB.body?.caseId, `${subB.status}`);

  let alert: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (let i = 0; i < 12 && !alert; i++) {
    const list = (await call(dso, 'GET', '/api/gov/alerts')).body?.alerts ?? [];
    alert = list.find((a: any) => a.areaCode === 'Kothapalli' && a.cluster === 'FEVER_RASH' && new Date(a.createdAt) >= new Date(started.getTime() - 60_000)) ?? null; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!alert) await sleep(500);
  }
  check('B: radar alert raised for Kothapalli fever-with-rash (6 vs usual 3)', !!alert, alert ? `${alert.observed} vs ${alert.baseline} = ${alert.ratio}×, ${alert.status}` : 'no alert');
  const radar = await call(dso, 'GET', '/api/gov/radar?window=7');
  const cell = (radar.body?.cells ?? []).find((c: any) => c.areaCode === 'Kothapalli' && c.cluster === 'FEVER_RASH'); // eslint-disable-line @typescript-eslint/no-explicit-any
  check('B: radar map shows 6 cases', cell?.count === 6, `${cell?.count}`);
  const govText = JSON.stringify([radar.body, alert]);
  check('B: R13 radar has no patient identifiers', !/Lakshmi|Shubham|900000000[12]/.test(govText) && !hasKey(radar.body, 'patientId'));
}

main()
  .catch((e) => {
    if (!(e instanceof Abort)) check('smoke run', false, e instanceof Error ? e.message : String(e));
    else console.log(`\nStopped: "${e.message}" failed, later steps depend on it.`);
  })
  .finally(() => {
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed}/${results.length} checks passed in ${((Date.now() - started.getTime()) / 1000).toFixed(1)} s`);
    console.log('Reset before a real demo: pnpm db:seed:demo');
    process.exit(failed ? 1 : 0);
  });
