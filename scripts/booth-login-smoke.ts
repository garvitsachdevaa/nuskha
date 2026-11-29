/* eslint-disable no-console */
import { chromium, type ConsoleMessage } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const EMAIL = process.env.EMAIL || 'operator@nuskha.dev';
const PASSWORD = process.env.PASSWORD || 'demo1234';

async function main() {
  await mkdir('tmp/smoke', { recursive: true });
  const browser = await chromium.launch({ headless: false, slowMo: 300 });
  const ctx = await browser.newContext({ permissions: ['microphone'] });
  const page = await ctx.newPage();

  const problems: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') problems.push(`[console-error] ${msg.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  page.on('response', async (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      let body = '';
      try { body = (await res.text()).slice(0, 200); } catch { /* ignore */ }
      problems.push(`[${res.status()}] ${res.request().method()} ${res.url()}  ${body}`);
    }
  });

  console.log(`[login] GET ${BASE}/login`);
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });

  // Force the Staff tab — in case the component defaulted elsewhere.
  const staffTab = page.getByRole('button', { name: 'Staff', exact: true });
  if (await staffTab.count()) await staffTab.click();

  await page.getByLabel(/email/i).fill(EMAIL);
  await page.getByLabel(/password/i).fill(PASSWORD);
  await page.screenshot({ path: 'tmp/smoke/10-login-filled.png', fullPage: true });

  // Click whichever submit button is present.
  const submit = page.getByRole('button', { name: /log in|login|sign in/i }).first();
  await submit.click();

  try {
    await page.waitForURL((u) => u.pathname.startsWith('/booth'), { timeout: 8000 });
    console.log(`[login] landed on ${page.url()}`);
  } catch {
    const errBanner = await page.locator('[role="alert"], .text-red-600, .text-red-700').allInnerTexts().catch(() => []);
    problems.push(`did not redirect to /booth; still at ${page.url()}`);
    if (errBanner.length) problems.push(`page error text: ${errBanner.join(' | ')}`);
    await page.screenshot({ path: 'tmp/smoke/11-login-failed.png', fullPage: true });
  }
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.screenshot({ path: 'tmp/smoke/12-after-login.png', fullPage: true });

  console.log(`[login] problems observed: ${problems.length}`);
  for (const p of problems) console.log('  - ' + p);

  console.log('[login] holding the browser open — close the window to exit.');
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
