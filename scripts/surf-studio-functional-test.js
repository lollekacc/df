const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const output = process.env.SURF_ARTIFACTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(`${process.env.SUBSCRIPTION_BASE_URL || 'http://127.0.0.1:3000'}/surfkalkyl.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('[data-surf-activity="video"][data-minutes="60"]').click();
      assert.equal(await page.locator('#surf-gb').innerText(), '21');
      assert.equal(await page.locator('#surf-recommended').innerText(), '26');
      await page.locator('#surf-music-minutes').fill('60');
      await page.locator('#surf-music-minutes').press('Tab');
      assert.equal(await page.locator('#surf-recommended').innerText(), '29');
      await page.locator('#surf-video-minutes').fill('1440');
      await page.locator('#surf-video-minutes').press('Tab');
      assert.equal(await page.locator('#surf-total').innerText(), '24 tim');
      await page.locator('[data-surf-activity="video"][data-minutes="60"]').click();
      assert.equal(await page.locator('.surf-apply').getAttribute('href'), 'mobilabonnemang.html');
      await page.locator('.surf-result summary').click();
      assert(await page.locator('.surf-result details').evaluate(el => el.open));
      await page.evaluate(() => window.scrollTo(0, 0));
      if (output) await page.screenshot({ path: path.join(output, `surf-${width}.png`) });
      console.log(`${width}px: layout, presets, numeric inputs, calculation, daily limit and comparison link passed.`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
