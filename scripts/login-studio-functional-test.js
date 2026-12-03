const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const output = process.env.LOGIN_ARTIFACTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      const calls = [];
      await page.route('**/api/bankid/**', async route => {
        calls.push(route.request().url().split('/').pop());
        await route.fulfill({ json: { orderRef: 'local-ui-test', status: 'pending', hintCode: 'outstandingTransaction' } });
      });
      await page.goto(`${process.env.LOGIN_BASE_URL || 'http://127.0.0.1:3000'}/login.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('h1').innerText(), 'Logga in');
      assert.equal(await page.locator('.login-mini-card').evaluate(el => getComputedStyle(el).animationName), 'none');
      if (output) await page.screenshot({ path: path.join(output, `login-${width}.png`) });
      await page.locator('#bankidLoginBtn').click();
      await page.locator('.bankid-modal').waitFor();
      await page.waitForFunction(() => document.querySelector('[data-bankid-status]')?.textContent.includes('Öppna BankID'));
      assert(calls.includes('start'));
      await page.locator('button[data-bankid-close]').click();
      await page.locator('.bankid-modal').waitFor({ state: 'detached' });
      await page.locator('#registerDemoBtn').click();
      await page.waitForURL('**/account.html');
      assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('dealett_user')).authMode), 'demo');
      console.log(`${width}px: layout, reduced motion, BankID dialog with mocked API, cancellation and demo redirect passed.`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
