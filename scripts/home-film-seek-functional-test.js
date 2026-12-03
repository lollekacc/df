'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const { createServer } = require('../../db/server');
const server = createServer({ publicPreview: true, staticRoot: root });

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, headless: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce', hasTouch: true });
      await page.goto(process.env.HOME_STUDIO_BASE_URL || `http://127.0.0.1:${server.address().port}`, { waitUntil: 'domcontentloaded' });
      const slider = page.locator('[data-film-seek]');
      await slider.scrollIntoViewIfNeeded();
      let box = await slider.boundingBox();
      const x = fraction => box.x + box.width * fraction;
      let y = box.y + box.height / 2;
      async function expectTime(target) {
        await page.waitForFunction(target => {
          const video = document.getElementById('home-film');
          return !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < .3;
        }, target);
        assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
        assert(Math.abs(Number(await slider.inputValue()) - target) < .3);
      }
      await page.mouse.click(x(.7), y);
      await expectTime(12.6);
      await page.mouse.click(x(.2), y);
      await expectTime(3.6);
      await page.mouse.move(x(.2), y);
      await page.mouse.down();
      await page.mouse.move(x(.8), y, { steps: 8 });
      await page.mouse.up();
      await expectTime(14.4);
      await page.mouse.move(x(.8), y);
      await page.mouse.down();
      await page.mouse.move(x(.3), y, { steps: 8 });
      await page.mouse.up();
      await expectTime(5.4);
      await slider.press('ArrowRight');
      await expectTime(5.5);
      box = await slider.boundingBox();
      y = box.y + box.height / 2;
      await page.touchscreen.tap(x(.6), y);
      await expectTime(10.8);
      await page.locator('#home-film').scrollIntoViewIfNeeded();
      box = await slider.boundingBox();
      y = box.y + box.height / 2;
      await page.locator('[data-film-toggle]').click();
      await page.waitForFunction(() => !document.getElementById('home-film').paused);
      await page.mouse.click(x(.4), y);
      await page.waitForFunction(() => { const video = document.getElementById('home-film'); return !video.paused && video.currentTime >= 7 && video.currentTime < 9; });
      await page.locator('[data-film-restart]').click();
      await page.waitForFunction(() => { const video = document.getElementById('home-film'); return !video.paused && video.currentTime < 2; });
      console.log(`${width}px: click, forward/backward drag, keyboard, touch, paused/playing seek and restart passed`);
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
