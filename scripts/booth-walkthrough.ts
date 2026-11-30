/* eslint-disable no-console */
// Drives a full booth session with Playwright and reports what breaks.
// Watches every network response so we can see whether /utterance returns a
// `replyAudioUrl` and whether /api/files/audio/* actually serves bytes.
import { chromium, type ConsoleMessage, type Response as PwResponse } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const EMAIL = process.env.EMAIL || 'operator@nuskha.dev';
const PASSWORD = process.env.PASSWORD || 'demo1234';
const PHONE = process.env.PHONE || '9000000001'; // Shubham
const COMPLAINT = process.env.COMPLAINT || 'chest burning for three days';

type Trace = {
  utteranceResponses: Array<{ url: string; status: number; replyAudioUrl?: string; replyText?: string; state?: string }>;
  audioResponses: Array<{ url: string; status: number; bytes: number; contentType?: string }>;
  problems: string[];
};

async function main() {
  await mkdir('tmp/smoke', { recursive: true });
  const browser = await chromium.launch({ headless: false, slowMo: 400 });
  const ctx = await browser.newContext({ permissions: ['microphone'] });
  const page = await ctx.newPage();
  const trace: Trace = { utteranceResponses: [], audioResponses: [], problems: [] };

  page.on('console', (msg: ConsoleMessage) => {
    const text = msg.text();
    if (msg.type() === 'error' || /audio play failed|KEY_NOT_SET|NetworkError/i.test(text)) {
      trace.problems.push(`[console-${msg.type()}] ${text}`);
    }
  });
  page.on('pageerror', (e) => trace.problems.push(`[pageerror] ${e.message}`));

  page.on('response', async (res: PwResponse) => {
    const url = res.url();
    const status = res.status();
    if (status >= 400 && !url.includes('favicon')) {
      let body = '';
      try { body = (await res.text()).slice(0, 300); } catch { /* ignore */ }
      trace.problems.push(`[${status}] ${res.request().method()} ${url}  ${body}`);
    }
    if (url.includes('/api/booth/sessions/') && url.includes('/utterance') && status === 200) {
      try {
        const data = await res.json();
        trace.utteranceResponses.push({
          url,
          status,
          replyAudioUrl: data.replyAudioUrl ?? undefined,
          replyText: data.replyText ?? undefined,
          state: data.state ?? undefined,
        });
      } catch {
        trace.problems.push('[utterance] body was not JSON');
      }
    }
    if (url.includes('/api/booth/sessions/') && url.includes('/tap') && status === 200) {
      try {
        const data = await res.json();
        trace.utteranceResponses.push({
          url,
          status,
          replyAudioUrl: data.replyAudioUrl ?? undefined,
          replyText: data.replyText ?? undefined,
          state: data.state ?? undefined,
        });
      } catch { /* ignore */ }
    }
    if (url.includes('/api/files/audio/') || url.includes('/api/files/') && (url.endsWith('.mp3') || url.endsWith('.wav'))) {
      let bytes = 0;
      try { bytes = (await res.body()).length; } catch { /* ignore */ }
      trace.audioResponses.push({ url, status, bytes, contentType: res.headers()['content-type'] });
    }
  });

  console.log(`[walk] 1. login as ${EMAIL}`);
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  const staffTab = page.getByRole('button', { name: 'Staff', exact: true });
  if (await staffTab.count()) await staffTab.click();
  await page.getByLabel(/email/i).fill(EMAIL);
  await page.getByLabel(/password/i).fill(PASSWORD);
  await page.getByRole('button', { name: /log in|login/i }).first().click();
  await page.waitForURL((u) => u.pathname === '/booth', { timeout: 10000 });
  console.log('[walk]   landed on /booth');
  await page.screenshot({ path: 'tmp/smoke/w1-booth-home.png', fullPage: true });

  console.log('[walk] 2. Start new patient');
  await page.getByRole('button', { name: /start new patient/i }).click();
  await page.waitForURL(/\/booth\/session\/.+/, { timeout: 10000 });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'tmp/smoke/w2-session-start.png', fullPage: true });

  console.log('[walk] 3. pick Telugu');
  await page.getByRole('button', { name: /తెలుగు/ }).click();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'tmp/smoke/w3-consent-1.png', fullPage: true });

  console.log('[walk] 4. tap Yes on all 4 consent screens');
  for (let i = 0; i < 4; i++) {
    const yes = page.getByRole('button', { name: /✅|అవును, సరిగ్గా|Yes|అవును/ }).first();
    try {
      await yes.waitFor({ state: 'visible', timeout: 5000 });
      await yes.click();
      await page.waitForTimeout(600);
    } catch {
      console.log(`[walk]   consent step ${i + 1}: no Yes button visible (maybe already past)`);
      break;
    }
  }
  await page.screenshot({ path: 'tmp/smoke/w4-identify.png', fullPage: true });

  console.log('[walk] 5. identify phone ' + PHONE);
  for (const d of PHONE) {
    const digitBtn = page.getByRole('button', { name: d, exact: true }).first();
    if (await digitBtn.count()) await digitBtn.click();
  }
  const okBtn = page.getByRole('button', { name: /^✓$/ }).first();
  if (await okBtn.count()) await okBtn.click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'tmp/smoke/w5-after-identify.png', fullPage: true });

  // If the patient exists we go straight to Chief complaint (Talk screen).
  // If not we'd have to type name/age — but 9000000001 is seeded so this shouldn't hit.
  try {
    await page.waitForFunction(() => document.body.innerText.includes('🎤') || document.querySelector('[placeholder*="patient"]') !== null, { timeout: 10000 });
  } catch {
    trace.problems.push('[walk] Talk screen never showed up');
  }
  await page.screenshot({ path: 'tmp/smoke/w6-talk-ready.png', fullPage: true });

  console.log('[walk] 6. send a tap message (bypasses mic): "' + COMPLAINT + '"');
  // The TalkScreen falls back to the typed textarea when voice is "not available".
  // Our Sarvam/OpenAI keys ARE set so it shows the mic. We'll bypass mic by using
  // the operator typing path if present; otherwise call /tap directly from the browser.
  const typedInput = page.locator('input[placeholder], textarea[placeholder]').first();
  if (await typedInput.count()) {
    await typedInput.fill(COMPLAINT);
    const send = page.getByRole('button', { name: /send|పంపు|భేజో|పంపండి/i }).first();
    if (await send.count()) await send.click();
  } else {
    // Keys are set so mic mode is on. Call /tap from inside the page.
    const sessionId = page.url().split('/').pop();
    const resp = await page.evaluate(async ({ id, text }) => {
      const r = await fetch(`/api/booth/sessions/${id}/tap`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer: text }),
      });
      return { status: r.status, body: await r.text() };
    }, { id: sessionId, text: COMPLAINT });
    console.log('[walk]   /tap →', resp.status, resp.body.slice(0, 300));
  }
  // Give the server time to STT→translate→LLM→translate→TTS.
  await page.waitForTimeout(20000);
  await page.screenshot({ path: 'tmp/smoke/w7-after-reply.png', fullPage: true });

  console.log('[walk] 7. try to play the last replyAudioUrl in the page');
  const lastReply = trace.utteranceResponses.findLast?.((r) => r.replyAudioUrl) ??
    [...trace.utteranceResponses].reverse().find((r) => r.replyAudioUrl);
  if (lastReply?.replyAudioUrl) {
    const playResult = await page.evaluate(async (url) => {
      try {
        const a = new Audio(url);
        a.muted = false;
        const played = new Promise<string>((resolve) => {
          a.onplaying = () => resolve('playing');
          a.onerror = () => resolve(`error ${a.error?.code ?? '?'}`);
          setTimeout(() => resolve('timeout'), 4000);
        });
        try { await a.play(); } catch (e) { return `play-threw: ${(e as Error).message}`; }
        return await played;
      } catch (e) {
        return `exception: ${(e as Error).message}`;
      }
    }, lastReply.replyAudioUrl);
    console.log('[walk]   playback result:', playResult);
    trace.problems.push(`[audio-playback] ${playResult} for ${lastReply.replyAudioUrl}`);
  } else {
    trace.problems.push('[audio-playback] no reply with replyAudioUrl captured');
  }

  await writeFile('tmp/smoke/trace.json', JSON.stringify(trace, null, 2));
  console.log('\n[walk] Summary');
  console.log(`  utterance/tap responses: ${trace.utteranceResponses.length}`);
  for (const u of trace.utteranceResponses) {
    console.log(`    - state=${u.state ?? '?'}  replyText="${u.replyText?.slice(0, 60) ?? ''}"  replyAudioUrl=${u.replyAudioUrl ?? '<none>'}`);
  }
  console.log(`  audio responses: ${trace.audioResponses.length}`);
  for (const a of trace.audioResponses) {
    console.log(`    - ${a.status} ${a.contentType}  ${a.bytes} bytes  ${a.url}`);
  }
  console.log(`  problems: ${trace.problems.length}`);
  for (const p of trace.problems) console.log(`    - ${p}`);

  console.log('\n[walk] Browser held open — close the window to exit.');
  await new Promise<void>((resolve) => {
    browser.on('disconnected', () => resolve());
    process.on('SIGINT', () => resolve());
  });
  await browser.close().catch(() => undefined);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
