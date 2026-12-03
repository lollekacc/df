'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const output = process.env.HOME_STUDIO_ARTIFACTS || path.join(os.tmpdir(), 'dealett-home-studio');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
  try {
    const stat = fs.statSync(file);
    let start = 0, end = stat.size - 1, status = 200;
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
    if (range) {
      start = Number(range[1]); end = range[2] ? Math.min(end, Number(range[2])) : end;
      if (start > end) return response.writeHead(416).end();
      status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length'] = end - start + 1;
    response.writeHead(status, headers);
    fs.createReadStream(file, { start, end }).pipe(response);
  } catch { response.writeHead(404).end(); }
});

async function run() {
  fs.mkdirSync(output, { recursive: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, headless: true, args: ['--disable-gpu'] });
  const base = process.env.HOME_STUDIO_BASE_URL || `http://127.0.0.1:${server.address().port}`;
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/api/chat', route => route.fulfill({ json: { source: 'openai', reply: 'Vi hjälper dig jämföra dina alternativ.' } }));
      await page.goto(base, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.DealettChat) && document.querySelector('[data-dealett-chat-launcher]')?.sheet);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('h1:visible').count(), 1);
      assert.equal(await page.locator('.home-motion-toggle').isDisabled(), true);
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused && video.currentTime === 0), true);
      assert(await page.locator('#home-film').evaluate(video => video.preload === 'none'));
      const overflow = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth }));
      assert(overflow.content <= overflow.width + 1, `Horizontal overflow at ${width}: ${JSON.stringify(overflow)}`);
      const bounds = await page.locator('.hero-showcase').boundingBox();
      assert(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, 'Featured offers extend past the viewport');
      const filmBounds = await page.locator('.home-film').boundingBox();
      assert(filmBounds.y < bounds.y, 'The film should appear before featured offers');
      const brokenImages = await page.locator('img').evaluateAll(images => images.filter(image => image.getClientRects().length && image.currentSrc && (!image.complete || image.naturalWidth === 0)).map(image => image.getAttribute('src')));
      assert.deepEqual(brokenImages, []);
      await page.screenshot({ path: path.join(output, `hero-${width}.png`) });
      await page.screenshot({ path: path.join(output, `home-${width}.png`), fullPage: true });
      const input = page.locator('#home-ai-question');
      await input.fill('Jag vill jämföra abonnemang.');
      await page.locator('[data-home-ai-form] [type="submit"]').click();
      await page.locator('#dealett-chat-transcript').getByText('Vi hjälper dig jämföra dina alternativ.', { exact: true }).waitFor();
      const chat = await page.locator('.hero-ai-guide__composer').boundingBox();
      const finder = await page.locator('[data-hero-finder]').boundingBox();
      if (width < 901) assert(chat.y + chat.height <= finder.y, `Chat should precede the mobile finder without overlap: ${JSON.stringify({ chat, finder })}`);
      else assert(chat.x + chat.width <= finder.x, 'Chat overlaps the desktop finder');

      await page.locator('#home-film').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
      await page.locator('[data-film-time="7"]').click();
      await page.waitForFunction(() => { const video = document.getElementById('home-film'); return !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - 7.9) < .2; });
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
      assert.equal(await page.locator('[data-film-time="7"]').getAttribute('aria-pressed'), 'true');
      await page.locator('[data-film-toggle]').click();
      await page.waitForFunction(() => !document.getElementById('home-film').paused);
      await page.locator('[data-film-toggle]').click();
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
      await page.locator('.home-film__transcript summary').click();
      assert.equal(await page.locator('.home-film__transcript').getAttribute('open'), '');
      await page.locator('.home-film__transcript summary').click();
      await page.locator('.home-how').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `steps-${width}.png`) });

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('#home-film').scrollIntoViewIfNeeded();
      await page.locator('[data-film-restart]').click();
      await page.waitForFunction(() => document.getElementById('home-film').currentTime > .1 && !document.getElementById('home-film').paused);
      await page.locator('.home-motion-toggle').click();
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
      assert.equal(await page.locator('body').getAttribute('data-home-motion'), 'off');
      await page.locator('[data-film-time="11"]').click();
      await page.waitForFunction(() => { const video = document.getElementById('home-film'); return !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - 11.9) < .2; });
      await page.screenshot({ path: path.join(output, `film-${width}.png`) });
      await page.locator('.home-motion-toggle').click();
      await page.waitForFunction(() => !document.getElementById('home-film').paused);
      await page.locator('#homeHeroTitle').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.getElementById('home-film').paused);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('#home-film').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#home-film').evaluate(video => video.paused), true);
      await page.getByRole('button', { name: 'Visa mina alternativ', exact: true }).click();
      await page.waitForFunction(() => window.DealettQuiz.getState().currentStep === 1);
      assert.equal(await page.locator('#quiz-card-stack .active-step').isVisible(), true);
      assert.equal(await page.locator('.hero-finder.is-inline-quiz #quiz-card-stack .active-step').isVisible(), true);
      await page.screenshot({ path: path.join(output, `finder-${width}.png`) });
      assert.equal(errors.length, 0, errors.join('\n'));
      console.log(`Homepage ${width}px: layout, chat, lazy video, decoded chapter frames, playback, motion control, offscreen pause and finder passed.`);
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  console.log(`Screenshots: ${output}`);
}
run().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
