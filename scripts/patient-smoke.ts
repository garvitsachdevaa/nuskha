/* eslint-disable no-console */
import { chromium, type ConsoleMessage, type Request } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const PHONE = process.env.TEST_PHONE || '9000000001';
const OTP = process.env.DEMO_OTP || '123456';

type Issue = { kind: 'console' | 'pageerror' | 'response'; detail: string };

async function main() {
  await mkdir('tmp/smoke', { recursive: true });
  const browser = await chromium.launch({ headless: false, slowMo: 300 });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const issues: Issue[] = [];

  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      issues.push({ kind: 'console', detail: `${msg.type()}: ${msg.text()}` });
    }
  });
  page.on('pageerror', (e) => issues.push({ kind: 'pageerror', detail: e.message }));
  page.on('response', async (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      let body = '';
      try {
        body = (await res.text()).slice(0, 200);
      } catch {
        /* ignore */
      }
      issues.push({ kind: 'response', detail: `${res.status()} ${res.request().method()} ${res.url()}  ${body}` });
    }
  });

  console.log(`[smoke] GET ${BASE}/login?next=/patient`);
  await page.goto(`${BASE}/login?next=/patient`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: 'tmp/smoke/01-login.png', fullPage: true });

  // Patient tab should be auto-selected via ?next=/patient. Click it anyway to be safe.
  const patientTab = page.getByRole('button', { name: 'Patient', exact: true });
  if (await patientTab.count()) {
    await patientTab.click();
  }

  // Fill phone + OTP.
  await page.getByLabel(/phone number/i).fill(PHONE);
  await page.getByLabel(/otp/i).fill(OTP);

  // Submit — the LoginForm's submit button.
  const submit = page.getByRole('button', { name: /log in|login|sign in|continue/i });
  const submitCount = await submit.count();
  if (submitCount === 0) {
    issues.push({ kind: 'pageerror', detail: 'No login submit button found on page' });
  } else {
    await submit.first().click();
  }

  // Wait up to 8s for redirect to /patient.
  try {
    await page.waitForURL((u) => u.pathname.startsWith('/patient'), { timeout: 8000 });
  } catch {
    issues.push({ kind: 'pageerror', detail: `No redirect to /patient; currently at ${page.url()}` });
  }
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'tmp/smoke/02-patient-home.png', fullPage: true });

  const html = await page.content();
  await writeFile('tmp/smoke/02-patient-home.html', html);

  const title = await page.title();
  const url = page.url();
  console.log(`[smoke] landed on ${url}  title="${title}"`);
  console.log(`[smoke] issues observed: ${issues.length}`);
  for (const i of issues) {
    console.log(`  - [${i.kind}] ${i.detail}`);
  }

  if (process.env.HOLD !== '0') {
    console.log('[smoke] holding the browser open — close the window or press Ctrl+C to exit.');
    await new Promise<void>((resolve) => {
      browser.on('disconnected', () => resolve());
      process.on('SIGINT', () => resolve());
    });
  }
  await browser.close().catch(() => undefined);
  // Expose the issues count so the script can be used in CI.
  process.exitCode = issues.length > 0 ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
