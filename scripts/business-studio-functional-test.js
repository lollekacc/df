const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
 const browser = await chromium.launch({ headless: true });
 const output = process.env.BUSINESS_ARTIFACTS;
 if (output) fs.mkdirSync(output, { recursive: true });
 try {
  for (const width of [1440, 390]) {
   const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
   await page.goto(`${process.env.BUSINESS_BASE_URL || 'http://127.0.0.1:3000'}/foretag.html`, { waitUntil: 'networkidle' });
   await page.evaluate(() => document.fonts.ready);
   assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
   assert.equal(await page.locator('.company-plan-card:visible').count(), 15);
   assert(await page.locator('.company-plan-card__logo img').evaluateAll(imgs => imgs.every(i => i.complete && i.naturalWidth > 0)));
   const original = await page.locator('.company-plan-card').evaluateAll(cards => cards.map(c => ({ name: c.querySelector('h3').textContent, price: c.dataset.price })));
   assert.equal(original.length, 15);
   await page.locator('[data-size="large"]').click();
   assert.match(await page.locator('[data-size-guidance]').innerText(), /100\+/);
   await page.locator('[data-operator-filter="telia"]').click();
   assert(await page.locator('.company-plan-card:visible').evaluateAll(cards => cards.every(c => c.dataset.operator === 'telia')));
   await page.locator('#companyPlanSort').selectOption('price');
   const prices = await page.locator('.company-plan-card:visible').evaluateAll(cards => cards.map(c => +c.dataset.price));
   assert.deepEqual(prices, [...prices].sort((a,b) => a-b));
   const first = page.locator('.company-plan-card:visible').first();
   await first.locator('summary').click();
   assert(await first.locator('details').evaluate(el => el.open));
   const link = new URL(await first.locator('[data-plan-cta]').getAttribute('href'));
   assert.equal(link.searchParams.get('size'), 'large');
   assert.equal(link.searchParams.get('operator'), 'telia');
   await page.locator('[data-reset-filters]').click();
   assert.equal(await page.locator('.company-plan-card:visible').count(), 15);
   await page.locator('[data-business-ai-prompt]').first().click();
   assert.match(await page.locator('#home-ai-question').inputValue(), /samla/);
   await page.evaluate(() => { window.__questions = []; window.DealettChat.ask = (q, opts) => { window.__questions.push({ q, opts }); return true; }; });
   await page.locator('#home-ai-question').press('Enter');
   assert.equal(await page.evaluate(() => window.__questions[0].opts.audience), 'business');
   const video = page.locator('.company-film video');
   await video.evaluate(el => el.play());
   await page.waitForFunction(() => document.querySelector('.company-film video').currentTime > .2);
   await video.evaluate(el => { el.pause(); el.currentTime = 1; });
   await page.waitForFunction(() => !document.querySelector('.company-film video').seeking);
   await page.evaluate(() => scrollTo(0,0));
   if(output) await page.screenshot({path: path.join(output, `business-${width}.png`)});
   console.log(`${width}px: layout, logos, filters, sorting, details, quote parameters, reset, mocked AI submission and video passed.`);
   await page.close();
  }
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
