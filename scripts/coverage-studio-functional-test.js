const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const output = process.env.COVERAGE_ARTIFACTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(`${process.env.SUBSCRIPTION_BASE_URL || 'http://127.0.0.1:3000'}/jamfor-tackning.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('h1').innerText(), 'Rätt nät.\nPå din plats.');
      const intro = await page.locator('.coverage-intro').boundingBox();
      const map = await page.locator('.coverage-maplibre-shell').boundingBox();
      assert(intro.y + intro.height <= map.y + 1);
      if (output) await page.screenshot({ path: path.join(output, `coverage-${width}.png`) });
      const ready = await page.evaluate(() => Boolean(window.dealettCoverageMap));
      if (ready) {
        await page.locator('[data-operator="telia"]').click();
        assert.equal(await page.locator('[data-operator="telia"]').getAttribute('aria-pressed'), 'true');
        await page.locator('button[data-map-theme="light"]').click();
        assert.equal(await page.locator('button[data-map-theme="light"]').getAttribute('aria-pressed'), 'true');
      }
      console.log(`${width}px: layout passed; live map initialized: ${ready}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

