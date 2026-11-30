/* eslint-disable no-console */
// End-to-end booth questionnaire in Hindi, driven by /tap — mic bypassed on purpose
// so we can isolate "does the code path work" from "does the mic work".
import { chromium, type ConsoleMessage, type Response as PwResponse } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const EMAIL = process.env.EMAIL || 'operator@nuskha.dev';
const PASSWORD = process.env.PASSWORD || 'demo1234';
const PHONE = process.env.PHONE || '9000000001';
// Non-emergency chief complaint so we get into the adaptive-question loop.
const CHIEF = process.env.CHIEF || 'fever and body pain for two days';

type Turn = { state?: string; replyText?: string; replyAudioUrl?: string; emergency?: boolean; readBack?: unknown };
type TurnLog = { nth: number; sent: string; reply: Turn; audioStatus?: number; audioBytes?: number };

async function main() {
  await mkdir('tmp/smoke', { recursive: true });
  const browser = await chromium.launch({ headless: false, slowMo: 300 });
  const ctx = await browser.newContext({ permissions: ['microphone'] });
  const page = await ctx.newPage();
  const problems: string[] = [];
  const audioByUrl = new Map<string, { status: number; bytes: number }>();

  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error') problems.push(`[console-error] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('response', async (res: PwResponse) => {
    const url = res.url();
    const status = res.status();
    if (status >= 400 && !url.includes('favicon')) {
      let body = '';
      try { body = (await res.text()).slice(0, 200); } catch { /* ignore */ }
      problems.push(`[${status}] ${res.request().method()} ${url}  ${body}`);
    }
    if (url.includes('/api/files/audio/')) {
      let bytes = 0;
      try { bytes = (await res.body()).length; } catch { /* ignore */ }
      audioByUrl.set(url, { status, bytes });
    }
  });

  console.log(`[hindi] 1. login ${EMAIL}`);
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  const staffTab = page.getByRole('button', { name: 'Staff', exact: true });
  if (await staffTab.count()) await staffTab.click();
  await page.getByLabel(/email/i).fill(EMAIL);
  await page.getByLabel(/password/i).fill(PASSWORD);
  await page.getByRole('button', { name: /log in|login/i }).first().click();
  await page.waitForURL((u) => u.pathname === '/booth', { timeout: 10000 });

  console.log('[hindi] 2. start new patient');
  await page.getByRole('button', { name: /start new patient/i }).click();
  await page.waitForURL(/\/booth\/session\/.+/, { timeout: 10000 });
  await page.waitForLoadState('networkidle');
  const sessionId = page.url().split('/').pop()!;

  console.log('[hindi] 3. pick Hindi');
  await page.getByRole('button', { name: /हिन्दी/ }).click();
  await page.waitForLoadState('networkidle');

  console.log('[hindi] 4. tap Yes on 4 consent screens');
  for (let i = 0; i < 4; i++) {
    const yes = page.getByRole('button', { name: /✅|हाँ, सही|Yes|हाँ/ }).first();
    try {
      await yes.waitFor({ state: 'visible', timeout: 5000 });
      await yes.click();
      await page.waitForTimeout(500);
    } catch { break; }
  }

  console.log('[hindi] 5. identify phone');
  for (const d of PHONE) {
    const btn = page.getByRole('button', { name: d, exact: true }).first();
    if (await btn.count()) await btn.click();
  }
  const okBtn = page.getByRole('button', { name: /^✓$/ }).first();
  if (await okBtn.count()) await okBtn.click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tmp/smoke/h1-talk-ready.png', fullPage: true });

  // Direct /tap calls from inside the page, then play the reply audio audibly
  // and wait for it to finish so the user can hear each turn.
  async function sendTap(answer: string | number): Promise<Turn> {
    const reply = await page.evaluate(async ({ id, ans }) => {
      const r = await fetch(`/api/booth/sessions/${id}/tap`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer: ans }),
      });
      if (!r.ok) {
        return { state: `HTTP_${r.status}`, replyText: await r.text() };
      }
      return r.json();
    }, { id: sessionId, ans: answer });

    if (reply.replyAudioUrl) {
      // Render the Hindi line prominently in the page itself, play the audio audibly,
      // and wait up to 15s for the clip to finish before the next turn.
      await page.evaluate(({ url, text }) => {
        const el = document.getElementById('nuskha-smoke-reply') ?? (() => {
          const d = document.createElement('div');
          d.id = 'nuskha-smoke-reply';
          d.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);background:white;border:4px solid #2563eb;border-radius:16px;padding:32px 48px;font-size:32px;line-height:1.3;color:#111;box-shadow:0 10px 30px rgba(0,0,0,0.25);z-index:999999;max-width:85vw;text-align:center';
          document.body.appendChild(d);
          return d;
        })();
        el.textContent = text;
      }, { url: reply.replyAudioUrl, text: reply.replyText ?? '' });

      await page.evaluate((url: string) => {
        return new Promise<string>((resolve) => {
          const a = new Audio(url);
          a.muted = false;
          a.volume = 1;
          a.onended = () => resolve('ended');
          a.onerror = () => resolve('error');
          const t = setTimeout(() => { try { a.pause(); } catch {}; resolve('timeout'); }, 15000);
          a.onended = () => { clearTimeout(t); resolve('ended'); };
          void a.play().catch(() => resolve('play-rejected'));
        });
      }, reply.replyAudioUrl);
    }
    // Small breath between turns.
    await page.waitForTimeout(800);
    return reply;
  }

  console.log(`[hindi] 6. chief complaint via /tap: "${CHIEF}"`);
  const turns: TurnLog[] = [];
  const first = await sendTap(CHIEF);
  turns.push({ nth: 1, sent: CHIEF, reply: first });
  console.log(`[hindi]   state=${first.state}  reply="${(first.replyText ?? '').slice(0, 80)}"`);

  if (first.emergency) {
    console.log('[hindi]   ⚠ chief complaint triggered EMERGENCY — stopping questionnaire loop');
  } else {
    console.log('[hindi] 7. loop adaptive questions (answer NO, 2, etc.) until state leaves ADAPTIVE');
    for (let i = 0; i < 20; i++) {
      // Pick a sane answer based on reply text clues.
      const text = (turns[turns.length - 1]?.reply.replyText ?? '').toLowerCase();
      const isNumber = /कितने|कितनी|दिन|वर्ष|तापमान|डिग्री|how many|days|number/i.test(text);
      const answer: string | number = isNumber ? 2 : 'NO';
      const reply = await sendTap(answer);
      turns.push({ nth: turns.length + 1, sent: String(answer), reply });
      console.log(`[hindi]   turn ${turns.length}: sent=${answer}  state=${reply.state}  reply="${(reply.replyText ?? '').slice(0, 80)}"`);
      if (!reply.state || reply.state === 'VITALS' || reply.state === 'EMERGENCY' || reply.state === 'END' || reply.state?.startsWith('HTTP_')) break;
      if (reply.state !== 'ADAPTIVE_QUESTIONS' && reply.state !== 'CHIEF_COMPLAINT') break;
    }
  }

  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tmp/smoke/h2-after-questions.png', fullPage: true });

  await writeFile('tmp/smoke/hindi-turns.json', JSON.stringify({ turns, problems }, null, 2));

  console.log('\n[hindi] Summary');
  console.log(`  turns: ${turns.length}`);
  for (const t of turns) {
    const audio = t.reply.replyAudioUrl ? audioByUrl.get(`http://localhost:3000${t.reply.replyAudioUrl}`) : undefined;
    console.log(`    #${t.nth}  sent="${t.sent.slice(0, 50)}"  state=${t.reply.state}  audio=${audio ? `${audio.status}/${audio.bytes}B` : 'none'}`);
  }
  console.log(`  problems: ${problems.length}`);
  for (const p of problems) console.log('    - ' + p);

  console.log('\n[hindi] Browser held open — close the window to exit.');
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
