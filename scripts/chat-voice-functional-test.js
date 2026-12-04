const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../../db/server');

async function run() {
  const server = createServer({ publicPreview: false });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, headless: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
      const errors = [];
      const requests = [];
      let voiceStatus = 200;
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.voiceTest = { stopped: 0, calls: [], mode: 'ok', peers: [] };
        window.SpeechRecognition = class {
          start() { voiceTest.recognition = this; }
          stop() { this.onend(); }
          abort() { this.onend(); }
        };
        const originalSetTimeout = window.setTimeout.bind(window);
        window.setTimeout = (callback, delay, ...args) => {
          if (delay === 60000) voiceTest.minuteTimers = (voiceTest.minuteTimers || 0) + 1;
          return originalSetTimeout(callback, delay, ...args);
        };
        const track = () => ({ stop() { voiceTest.stopped++; }, addEventListener() {} });
        navigator.mediaDevices.getUserMedia = async () => {
          if (voiceTest.mode === 'denied') throw new DOMException('Denied', 'NotAllowedError');
          if (voiceTest.mode === 'pending') await new Promise(resolve => { voiceTest.release = resolve; });
          const microphone = track();
          microphone.enabled = true;
          voiceTest.microphone = microphone;
          return { getTracks: () => [microphone], getAudioTracks: () => [microphone] };
        };
        window.RTCPeerConnection = class {
          constructor() { voiceTest.peers.push(this); }
          addTrack() {}
          createDataChannel() {
            this.channel = {
              readyState: 'connecting', send(data) {
                const event = JSON.parse(data);
                voiceTest.calls.push(event);
                if (event.type === 'response.create') {
                  voiceTest.responseId = `response-${voiceTest.calls.length}`;
                  queueMicrotask(() => voiceTest.emit({ type: 'response.created', response: { id: voiceTest.responseId, metadata: event.response.metadata } }));
                }
              },
              close() { this.readyState = 'closed'; this.onclose?.(); },
            };
            return this.channel;
          }
          async createOffer() { return { type: 'offer', sdp: 'v=0\r\nmock-offer' }; }
          async setLocalDescription() {}
          async setRemoteDescription() { this.channel.readyState = 'open'; this.channel.onopen(); }
          close() { this.connectionState = 'closed'; this.onconnectionstatechange?.(); }
        };
        voiceTest.emit = data => voiceTest.peers.at(-1).channel.onmessage({ data: JSON.stringify(data) });
        voiceTest.speak = (text, id) => {
          voiceTest.emit({ type: 'input_audio_buffer.speech_started' });
          voiceTest.emit({ type: 'input_audio_buffer.committed', item_id: id });
          voiceTest.emit({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: text });
        };
      });
      await page.route('**/api/voice/session', route => route.fulfill({ status: voiceStatus, json: voiceStatus === 200 ? { sdp: 'v=0\r\nmock-answer' } : { code: 'VOICE_QUOTA_EXHAUSTED' } }));
      await page.route('**/api/chat', route => {
        requests.push(route.request().postDataJSON());
        return route.fulfill({ json: { reply: 'Hej! Jag hjälper dig hitta rätt abonnemang.', source: 'openai' } });
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.DealettChat));
      await page.waitForFunction(() => Boolean(document.querySelector('link[data-dealett-chat-launcher]')?.sheet));
      const mic = page.locator('[data-home-ai-form] .dealett-chat-voice');
      const notice = page.locator('.dealett-chat-voice-notice');
      const input = page.locator('#home-ai-question');
      assert.equal(await mic.getAttribute('aria-label'), 'Starta röstsamtal');
      assert.equal(await mic.evaluate(button => getComputedStyle(button.querySelector('svg')).stroke), 'rgb(83, 74, 67)', 'Idle microphone must remain visible on the white composer');
      await page.evaluate(() => { voiceTest.mode = 'denied'; });
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Tillåt mikrofonen'));
      assert.equal(await mic.getAttribute('aria-pressed'), 'false');
      await page.evaluate(() => { voiceTest.mode = 'ok'; });
      voiceStatus = 402;
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-voice-status').textContent.includes('otillgängliga just nu'));
      assert(!(await notice.innerText()).includes('För många'));
      voiceStatus = 200;
      await page.evaluate(() => { voiceTest.stopped = 0; });
      await input.fill('Min oskickade text');
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Lyssnar'));
      assert.equal(await input.inputValue(), 'Min oskickade text');
      assert.equal(await mic.getAttribute('aria-label'), 'Avsluta röstsamtal');
      assert.equal(await page.locator('.dealett-voice-orb').isVisible(), true);
      await page.getByRole('button', { name: 'Stäng av mikrofon', exact: true }).click();
      assert.equal(await page.evaluate(() => voiceTest.microphone.enabled), false);
      assert((await notice.innerText()).includes('Mikrofonen är avstängd'));
      await page.getByRole('button', { name: 'Slå på mikrofon', exact: true }).click();
      assert.equal(await page.evaluate(() => voiceTest.microphone.enabled), true);
      await page.evaluate(() => voiceTest.speak('Vi är fyra i familjen', 'first'));
      await page.waitForFunction(() => voiceTest.calls.some(call => call.type === 'response.create'));
      assert.equal(requests.length, 1);
      assert.equal(requests[0].message, 'Vi är fyra i familjen');
      const spokenReply = await page.evaluate(() => voiceTest.calls.find(call => call.type === 'response.create').response);
      assert.deepEqual(spokenReply.input, []);
      assert(spokenReply.instructions.includes(JSON.stringify('Hej! Jag hjälper dig hitta rätt abonnemang.')));
      assert.deepEqual(spokenReply.output_modalities, ['audio']);
      assert((await page.locator('.dealett-chat-messages').innerText()).includes('Vi är fyra i familjen'));
      assert((await page.locator('.dealett-chat-messages').innerText()).includes('Jag hjälper dig'));
      assert.equal(await input.inputValue(), 'Min oskickade text');
      await page.evaluate(() => voiceTest.emit({ type: 'output_audio_buffer.started', response_id: voiceTest.responseId }));
      assert((await notice.innerText()).includes('pratar'));
      assert.equal(await page.locator('.dealett-voice-orb-flow').evaluate(element => getComputedStyle(element).animationName), 'none');
      const callControls = await page.locator('.dealett-voice-controls').boundingBox();
      const composer = await page.locator('[data-home-ai-form]').boundingBox();
      assert(callControls.y + callControls.height <= composer.y + 1, 'Call controls must not overlap the text composer');
      if (process.env.CHAT_SCREENSHOT_DIR) await page.locator('.hero-ai-guide__composer').screenshot({ path: path.join(process.env.CHAT_SCREENSHOT_DIR, `voice-${width}.png`) });
      const boxes = await Promise.all([mic.boundingBox(), page.locator('[data-home-ai-form] [type="submit"]').boundingBox(), input.boundingBox()]);
      assert(boxes.every(box => box && box.width > 15 && box.x >= 0 && box.x + box.width <= width));
      assert(boxes[0].x + boxes[0].width <= boxes[1].x + 1, 'Microphone and send must not overlap');
      await page.getByRole('button', { name: 'Avsluta samtal', exact: true }).click();
      assert.equal(await page.locator('.dealett-voice-orb').isVisible(), false);
      assert.equal(await mic.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => voiceTest.stopped), 1);
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Lyssnar'));
      await input.fill('Kan jag skriva också?');
      await input.press('Enter');
      await page.waitForFunction(() => document.querySelector('.dealett-chat-messages').getAttribute('aria-busy') === 'false');
      assert.equal(requests.length, 2);
      assert.equal(requests[1].conversationId, requests[0].conversationId);
      assert(requests[1].messages.some(message => message.content === 'Vi är fyra i familjen'));
      assert.equal(await page.evaluate(() => voiceTest.stopped), 2);
      await page.evaluate(() => { voiceTest.mode = 'pending'; });
      await mic.click();
      await page.waitForFunction(() => Boolean(voiceTest.release));
      await mic.click();
      await page.evaluate(() => voiceTest.release());
      await page.waitForFunction(() => voiceTest.stopped === 3);
      assert.equal(await mic.getAttribute('aria-pressed'), 'false');
      await page.evaluate(() => { voiceTest.mode = 'ok'; });
      await mic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Lyssnar'));
      await page.evaluate(() => DealettChat.close());
      assert.equal(await page.evaluate(() => voiceTest.stopped), 4);
      await page.goto(`http://127.0.0.1:${server.address().port}/mobilabonnemang.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.DealettChat));
      await page.evaluate(() => DealettChat.open());
      const widgetMic = page.locator('#dealettChat .dealett-chat-voice');
      const widgetInput = page.locator('.dealett-chat-input');
      await widgetInput.fill('Sparat utkast');
      await widgetMic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Lyssnar'));
      const countBefore = requests.length;
      await page.evaluate(() => {
        voiceTest.emit({ type: 'input_audio_buffer.committed', item_id: 'a' });
        voiceTest.emit({ type: 'input_audio_buffer.committed', item_id: 'b' });
        voiceTest.emit({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'b', transcript: 'Andra röstmeddelandet' });
        voiceTest.emit({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'a', transcript: 'Första röstmeddelandet' });
      });
      await page.waitForFunction(() => voiceTest.calls.some(call => call.type === 'response.create'));
      assert.deepEqual(requests.slice(countBefore).map(request => request.message), ['Första röstmeddelandet', 'Andra röstmeddelandet']);
      assert.equal(await widgetInput.inputValue(), 'Sparat utkast');
      assert.equal(await page.evaluate(() => voiceTest.calls.find(call => call.type === 'response.create').response.conversation), 'auto');
      if (process.env.CHAT_SCREENSHOT_DIR) await page.locator('.dealett-chat-panel').screenshot({ path: path.join(process.env.CHAT_SCREENSHOT_DIR, `voice-widget-${width}.png`) });
      await page.evaluate(() => voiceTest.emit({ type: 'input_audio_buffer.speech_started' }));
      assert((await notice.innerText()).includes('Lyssnar'));
      await page.getByRole('button', { name: '+ Ny chatt', exact: true }).click();
      assert.equal(await page.evaluate(() => voiceTest.stopped), 1);
      assert.equal(await widgetMic.getAttribute('aria-pressed'), 'false');
      const minuteTimers = await page.evaluate(() => voiceTest.minuteTimers || 0);
      await widgetMic.click();
      await page.waitForFunction(() => document.querySelector('.dealett-chat-voice-notice').textContent.includes('Lyssnar'));
      assert.equal(await page.evaluate(() => voiceTest.minuteTimers || 0), minuteTimers, 'Voice must not schedule a one-minute cutoff');
      await page.getByRole('button', { name: 'Avsluta samtal', exact: true }).click();
      assert.equal(await page.evaluate(() => voiceTest.stopped), 2);
      assert.equal(await widgetMic.getAttribute('aria-pressed'), 'false');
      assert.equal(await notice.isVisible(), false);
      assert.equal(await widgetInput.isEnabled(), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    try {
      await page.addInitScript(() => {
        window.SpeechRecognition = class {
          start() { window.recognition = this; }
          abort() { this.onend(); }
        };
      });
      const aiRequests = [];
      await page.route('**/api/**', route => {
        if (['/api/chat', '/api/voice/session'].includes(new URL(route.request().url()).pathname)) {
          aiRequests.push(route.request().url());
          return route.fulfill({ status: 423 });
        }
        return route.continue();
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
      const input = page.locator('#home-ai-question');
      await input.fill('Jag söker');
      await page.getByRole('button', { name: 'Diktera meddelande' }).first().click();
      await page.evaluate(() => {
        if (recognition.lang !== 'sv-SE') throw new Error('Expected Swedish dictation');
        const result = Object.assign([{ transcript: 'ett familjeabonnemang' }], { isFinal: true });
        recognition.onresult({ resultIndex: 0, results: [result] });
        recognition.onresult({ resultIndex: 0, results: [result] });
        recognition.onend();
      });
      assert.equal(await input.inputValue(), 'Jag söker ett familjeabonnemang');
      assert.deepEqual(aiRequests, []);
    } finally {
      await page.close();
    }
    const levelsPage = await browser.newPage();
    try {
      await levelsPage.goto(`http://127.0.0.1:${server.address().port}/`);
      await levelsPage.evaluate(async () => {
        const { createChatVoice } = await import('/assets/chat-voice.js');
        const context = new AudioContext();
        await context.resume();
        const tone = context.createOscillator();
        const input = context.createMediaStreamDestination();
        const output = context.createMediaStreamDestination();
        tone.connect(input);
        tone.connect(output);
        tone.start();
        window.audioTest = { context, tone, input, output, levels: {}, updates: 0 };
        navigator.mediaDevices.getUserMedia = async () => input.stream;
        window.DealettNetwork.fetchJson = async () => ({ sdp: 'test-answer' });
        window.RTCPeerConnection = class {
          constructor() { audioTest.peer = this; }
          addTrack() {}
          createDataChannel() { return this.channel = { readyState: 'open', close() {}, send() {} }; }
          async createOffer() { return { sdp: 'test-offer' }; }
          async setLocalDescription() {}
          async setRemoteDescription() { this.channel.onopen(); }
          close() {}
        };
        audioTest.controller = createChatVoice({ language: () => 'sv', onState() {}, onTranscript() {},
          onLevels(levels) { audioTest.levels = levels; audioTest.updates++; } });
        await audioTest.controller.start();
        audioTest.peer.ontrack({ streams: [output.stream] });
      });
      await levelsPage.waitForFunction(() => audioTest.levels.input > .5 && audioTest.levels.output > .5);
      await levelsPage.evaluate(() => audioTest.controller.setMuted(true));
      await levelsPage.waitForFunction(() => audioTest.levels.input < .01 && audioTest.levels.output > .5);
      assert.equal(await levelsPage.evaluate(() => audioTest.input.stream.getAudioTracks()[0].enabled), false);
      await levelsPage.evaluate(() => audioTest.controller.setMuted(false));
      await levelsPage.waitForFunction(() => audioTest.levels.input > .5);
      await levelsPage.evaluate(() => audioTest.controller.stop());
      assert.deepEqual(await levelsPage.evaluate(() => audioTest.levels), { input: 0, output: 0 });
      assert.equal(await levelsPage.evaluate(() => audioTest.input.stream.getAudioTracks()[0].readyState), 'ended');
      const updates = await levelsPage.evaluate(() => audioTest.updates);
      await levelsPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await levelsPage.evaluate(() => audioTest.updates), updates);
      await levelsPage.evaluate(async () => { audioTest.tone.stop(); audioTest.output.stream.getTracks().forEach(track => track.stop()); await audioTest.context.close(); });
    } finally { await levelsPage.close(); }
    console.log('Voice orb, audio levels, mute, end call, cleanup and independent dictation passed.');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
