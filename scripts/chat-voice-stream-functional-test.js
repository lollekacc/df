const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../../db/server');
const { setOpenAiTransportForTests } = require('../../db/chat-service');
process.env.OPENAI_API_KEY = 'test-key';
const gates = new Map();
const reply = 'Du kan spara 100 kr. Men bara om byteskostnaden inte äter upp besparingen.';
const frame = event => Buffer.from(`data: ${JSON.stringify(event)}\n\n`);
setOpenAiTransportForTests(async (_url, options) => {
  const request = JSON.parse(options.body);
  const message = JSON.parse(request.input.at(-1).content).latestMessage;
  if (request.text.format.name === 'dealett_customer_need') return { ok: true, json: async () => ({ output_text: JSON.stringify(message.startsWith('offers-') ? { interactionStage: 'solve', recommendationRequested: true, offerPreference: 'preview', qualification: { monthlyBudget: { amount: 300, scope: 'total', inclusive: false } } } : { interactionStage: 'greeting', qualification: null }) }) };
  const gate = {};
  const claim = new Promise(resolve => { gate.claim = resolve; });
  const metadata = new Promise(resolve => { gate.metadata = resolve; });
  gates.set(message, gate);
  return { ok: true, body: (async function* () {
    const prefix = '{"reply":"Du kan spara 100 kr. ';
    yield frame({ type: 'response.output_text.delta', delta: prefix });
    await claim;
    const ready = '{"reply":' + JSON.stringify(reply);
    yield frame({ type: 'response.output_text.delta', delta: ready.slice(prefix.length) });
    await metadata;
    if (message.includes('failure')) throw new Error('simulated late failure');
    const answer = { reply, showOfferCards: false, quickReplies: [], ...(message.startsWith('offers-') ? {
      bestMatchReason: '', lowestEffectiveCostReason: '', bestMatchBenefits: [], lowestEffectiveCostBenefits: [],
      offerCardCopy: { bestMatchLabel: 'Exempel', lowestEffectiveCostLabel: 'Alternativ', dataTitle: 'Surf', monthlyPriceTitle: 'Pris',
        perPersonPriceTitle: 'Per person', totalPriceTitle: 'Totalt', bindingTitle: 'Bindningstid', perMonthSuffix: '/mån',
        perPersonSuffix: '/person', bindingMonthsSuffix: ' månader', rewardLabel: 'Presentkort', ctaLabel: 'Välj' },
    } : {}) };
    yield frame({ type: 'response.output_text.delta', delta: JSON.stringify(answer).slice(ready.length) });
    yield frame({ type: 'response.completed', response: { status: 'completed', output_text: JSON.stringify(answer) } });
  })() };
});
(async () => {
  const server = require('node:http').createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.CORS_ORIGINS = `http://127.0.0.1:${server.address().port}`;
  const application = createServer({ publicPreview: false });
  server.on('request', (request, response) => application.emit('request', request, response));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, headless: true });
  try {
    for (const width of [1440, 390]) for (const scenario of ['success', 'offers', 'failure', 'voice-error', 'disconnect', 'interrupt-pending', 'interrupt-before-ready']) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        window.voiceTest = { calls: [], stopped: 0, holdCreated: false };
        navigator.mediaDevices.getUserMedia = async () => {
          const track = { enabled: true, stop() { voiceTest.stopped++; }, addEventListener() {} };
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        };
        window.RTCPeerConnection = class {
          constructor() { voiceTest.peer = this; }
          addTrack() {}
          createDataChannel() {
            return this.channel = { readyState: 'connecting', close() {}, send(value) {
              const event = JSON.parse(value);
              voiceTest.calls.push(event);
              if (event.type === 'response.create') {
                const response = { id: `response-${voiceTest.calls.length}`, metadata: event.response.metadata };
                voiceTest.lastResponse = response;
                if (!voiceTest.holdCreated) queueMicrotask(() => {
                  voiceTest.emit({ type: 'response.created', response });
                  voiceTest.emit({ type: 'output_audio_buffer.started', response_id: response.id });
                });
              }
            } };
          }
          async createOffer() { return { sdp: 'v=0\r\nmock', type: 'offer' }; }
          async setLocalDescription() {}
          async setRemoteDescription() { this.channel.readyState = 'open'; this.channel.onopen(); }
          close() {}
        };
        voiceTest.emit = data => voiceTest.peer.channel.onmessage({ data: JSON.stringify(data) });
        voiceTest.speak = (message, id) => {
          voiceTest.emit({ type: 'input_audio_buffer.speech_started' });
          voiceTest.emit({ type: 'input_audio_buffer.committed', item_id: id });
          voiceTest.emit({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: message });
        };
      });
      await page.route('**/api/voice/session', route => route.fulfill({ json: { sdp: 'v=0\r\nmock-answer' } }));
      await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
      const mic = page.locator('[data-home-ai-form] .dealett-chat-voice');
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-voice-status')?.textContent.includes('Lyssnar'));
      if (scenario === 'interrupt-pending') await page.evaluate(() => { voiceTest.holdCreated = true; });
      const message = `${scenario}-${width}`;
      await page.evaluate(message => voiceTest.speak(message, 'turn-one'), message);
      await page.waitForFunction(() => document.querySelector('[data-streaming]')?.textContent.includes('Du kan spara 100 kr.'));
      assert.equal(await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create').length), 0);
      if (scenario === 'interrupt-before-ready') await page.evaluate(() => voiceTest.emit({ type: 'input_audio_buffer.speech_started' }));
      gates.get(message).claim();
      if (scenario === 'interrupt-before-ready') {
        gates.get(message).metadata();
        await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
        assert.equal(await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create').length), 0);
      } else {
        await page.waitForFunction(() => voiceTest.calls.some(x => x.type === 'response.create'));
        const requests = await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create'));
        assert.equal(requests.length, 1);
        assert(requests[0].response.instructions.endsWith(JSON.stringify(reply)));
        assert.equal(await page.locator('.dealett-chat-messages').getAttribute('aria-busy'), 'true');
        if (scenario === 'voice-error' || scenario === 'disconnect') {
          await page.evaluate(scenario => {
            if (scenario === 'disconnect') voiceTest.peer.channel.onclose();
            else voiceTest.emit({ type: 'response.done', response: { ...voiceTest.lastResponse, status: 'failed' } });
          }, scenario);
          assert.equal(await mic.getAttribute('aria-pressed'), 'false');
          assert.equal(await page.locator('audio[hidden]').count(), 0);
          assert.equal(await page.evaluate(() => voiceTest.stopped), 1);
          gates.get(message).metadata();
          await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
          assert((await page.locator('.dealett-chat-messages').innerText()).includes(reply));
          assert.equal(await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create').length), 1);
        } else if (scenario === 'success' || scenario === 'offers') {
          if (scenario === 'offers') assert.equal(await page.locator('.dealett-chat-offer-card').count(), 0);
          await page.waitForFunction(() => document.querySelector('.dealett-voice-status').textContent.includes('pratar'));
          if (process.env.CHAT_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.CHAT_SCREENSHOT_DIR, `voice-early-${width}.png`) });
          gates.get(message).metadata();
          await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
          assert.equal(await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create').length), 1);
          assert((await page.locator('.dealett-chat-messages').innerText()).includes(reply));
          if (scenario === 'offers') {
            await mic.click();
            const cards = page.locator('.dealett-chat-offer-card');
            assert.equal(await cards.count(), 2);
            assert((await cards.nth(0).innerText()).includes('229'));
            assert((await cards.nth(1).innerText()).includes('299'));
            assert(!(await cards.allInnerTexts()).join(' ').includes('undefined'));
            for (const card of await cards.all()) assert(await card.isVisible());
            for (const image of await cards.locator('img').all()) assert(await image.evaluate(el => el.complete && el.naturalWidth > 0));
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            await cards.first().locator('.offer-card__stat-value').filter({ hasText: /^229/ }).evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            if (process.env.CHAT_SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.CHAT_SCREENSHOT_DIR, `voice-offers-${width}.png`) });
            assert.deepEqual(errors, []);
            await page.close();
            continue;
          }

          await page.evaluate(() => {
            voiceTest.emit({ type: 'input_audio_buffer.speech_started' });
            voiceTest.emit({ type: 'output_audio_buffer.started', response_id: voiceTest.lastResponse.id });
          });
          assert((await page.locator('.dealett-voice-status').innerText()).includes('Lyssnar'));
          assert.equal(await page.locator('audio[hidden]').evaluate(el => el.muted), true);
          assert(await page.evaluate(() => voiceTest.calls.some(x => x.type === 'response.cancel')));
          const nextMessage = `next-${width}`;
          await page.evaluate(message => {
            voiceTest.oldResponse = voiceTest.lastResponse;
            voiceTest.speak(message, 'turn-two');
          }, nextMessage);
          await page.waitForFunction(() => document.querySelector('[data-streaming]')?.textContent.includes('Du kan spara 100 kr.'));
          gates.get(nextMessage).claim();
          await page.waitForFunction(() => voiceTest.calls.filter(x => x.type === 'response.create').length === 2);
          await page.evaluate(() => {
            voiceTest.emit({ type: 'response.created', response: voiceTest.oldResponse });
            voiceTest.emit({ type: 'response.done', response: { ...voiceTest.oldResponse, status: 'failed' } });
            voiceTest.emit({ type: 'output_audio_buffer.cleared', response_id: voiceTest.oldResponse.id });
          });
          assert.equal(await mic.getAttribute('aria-pressed'), 'true');
          assert.equal(await page.locator('audio[hidden]').evaluate(el => el.muted), false);
          gates.get(nextMessage).metadata();
          await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
          await page.evaluate(() => {
            voiceTest.emit({ type: 'response.done', response: { ...voiceTest.lastResponse, status: 'completed' } });
            voiceTest.emit({ type: 'output_audio_buffer.stopped', response_id: voiceTest.lastResponse.id });
          });
          assert((await page.locator('.dealett-voice-status').innerText()).includes('Lyssnar'));

        } else if (scenario === 'failure') {
          gates.get(message).metadata();
          await page.waitForFunction(() => document.querySelector('[data-home-ai-form] .dealett-chat-voice').getAttribute('aria-pressed') === 'false');
          assert.equal(await page.locator('audio[hidden]').count(), 0);
          assert.equal(await page.evaluate(() => voiceTest.stopped), 1);
          assert(await page.evaluate(() => voiceTest.calls.some(x => x.type === 'response.cancel') && voiceTest.calls.some(x => x.type === 'output_audio_buffer.clear')));
        } else {
          await page.evaluate(() => {
            voiceTest.emit({ type: 'input_audio_buffer.speech_started' });
            voiceTest.emit({ type: 'response.created', response: voiceTest.lastResponse });
            voiceTest.emit({ type: 'output_audio_buffer.started', response_id: voiceTest.lastResponse.id });
            const cancel = voiceTest.calls.find(x => x.type === 'response.cancel');
            voiceTest.emit({ type: 'error', error: { event_id: cancel.event_id, code: 'response_cancel_not_active' } });
          });
          assert.equal(await mic.getAttribute('aria-pressed'), 'true');
          assert.equal(await page.locator('audio[hidden]').evaluate(el => el.muted), true);
          assert((await page.locator('.dealett-voice-status').innerText()).includes('Lyssnar'));
          gates.get(message).metadata();
          await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
          assert.equal(await page.evaluate(() => voiceTest.calls.filter(x => x.type === 'response.create').length), 1);
        }
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Early full-reply voice, complete caveats, late failure, voice failure, disconnect, stale response cancellation and interruptions passed at desktop and mobile widths.');
  } finally {
    for (const gate of gates.values()) { gate.claim(); gate.metadata(); }
    setOpenAiTransportForTests();
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
