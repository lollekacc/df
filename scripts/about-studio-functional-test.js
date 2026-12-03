const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
 const browser = await chromium.launch({ headless: true });
 const output = process.env.ABOUT_ARTIFACTS;
 if (output) fs.mkdirSync(output, { recursive: true });
 try {
  for (const width of [1440, 390]) {
   const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
   await page.goto(`${process.env.ABOUT_BASE_URL || 'http://127.0.0.1:3000'}/om-oss.html`, { waitUntil: 'networkidle' });
   await page.evaluate(() => document.fonts.ready);
   assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
   assert.equal(await page.locator('.about-process-card').count(), 3);
   assert(await page.locator('.about-hero-copy > p').evaluate(el => el.getBoundingClientRect().width > 280));
   assert.deepEqual(await page.locator('.about-partner-card img').evaluateAll(images => images.map(img => [img.alt, img.complete && img.naturalWidth > 0])), [['Telia',true],['Tele2',true],['Telenor',true],['Tre',true]]);
   assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.effect?.target?.closest('.about-main')).length), 0);
   if (output) await page.screenshot({ path: path.join(output, `about-${width}.png`), fullPage: true });
   await page.locator('.about-link').click();
   assert.equal(new URL(page.url()).hash, '#sa-fungerar-det');
   const video = page.locator('.about-film video');
   assert(await video.evaluate(el => el.controls && !el.autoplay));
   await video.scrollIntoViewIfNeeded();
   await video.evaluate(el => el.play());
   await page.waitForFunction(() => document.querySelector('.about-film video').currentTime > .2);
   await video.evaluate(el => { el.pause(); el.currentTime = 8; });
   await page.waitForFunction(() => !document.querySelector('.about-film video').seeking);
   assert(await video.evaluate(el => el.videoWidth > 0 && el.currentTime >= 8));
   console.log(`${width}px: layout, partner logos, content, reduced motion, section link and video playback/seek passed.`);
   await page.close();
  }
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
