'use strict';

const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const ffmpeg = require('@ffmpeg-installer/ffmpeg').path;
const W = 1280, H = 720, FPS = 30, DURATION = 18;
const cuts = [0, 3.4, 7, 11, 14.5, 18];
const C = { paper: '#f5f1e9', ink: '#27362e', peach: '#efcaa6', sage: '#e4eadc', violet: '#e2dced', muted: '#697060', white: '#fffdf7', orange: '#ad5226' };
const output = path.resolve(__dirname, '../assets/home-film');
fs.mkdirSync(output, { recursive: true });
for (const [file, name] of [['arial.ttf', 'Film'], ['arialbd.ttf', 'Film Bold']]) {
  const font = path.join(process.env.WINDIR || 'C:/Windows', 'Fonts', file);
  if (fs.existsSync(font)) GlobalFonts.registerFromPath(font, name);
}
const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
const nextCanvas = createCanvas(W, H), next = nextCanvas.getContext('2d');
const ease = n => 1 - Math.pow(1 - Math.max(0, Math.min(1, n)), 4);
function box(c, x, y, w, h, r, fill) { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
function text(c, value, x, y, size = 32, color = C.ink, bold = false, align = 'left') {
  c.font = `${size}px "${bold ? 'Film Bold' : 'Film'}", Arial, sans-serif`;
  c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(value, x, y);
}
function circle(c, x, y, radius, color) { c.fillStyle = color; c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fill(); }
function check(c, x, y, size, color) {
  c.save(); c.strokeStyle = color; c.lineWidth = size * .14; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x - size * .4, y); c.lineTo(x - size * .1, y + size * .3); c.lineTo(x + size * .45, y - size * .35); c.stroke(); c.restore();
}
function flower(c, x, y, radius, angle, color) {
  c.save(); c.translate(x, y); c.rotate(angle);
  for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); box(c, -radius * .13, -radius, radius * .26, radius * 2, radius * .13, color); }
  c.restore();
}
function label(c, index) {
  const dark = index === 2 || index === 4;
  text(c, 'dealett.', 52, 60, 30, dark ? C.paper : C.ink, true);
  text(c, 'BÄTTRE DEALS, HELT ENKELT.', W - 52, 56, 13, dark ? C.sage : C.muted, false, 'right');
  text(c, `0${index + 1} / 05`, 52, H - 40, 16, dark ? C.sage : C.muted);
  text(c, 'Din vardag. Ditt val.', W - 52, H - 40, 16, dark ? C.sage : C.muted, false, 'right');
}
function draw(c, index, t) {
  c.save(); c.globalAlpha = 1; c.fillStyle = [C.paper, C.peach, C.ink, C.violet, C.ink][index]; c.fillRect(0, 0, W, H);
  const e = ease(t / .8);
  if (index === 0) {
    ['surf', 'streaming', 'familj'].forEach((word, i) => {
      const x = 95 + i * 440 + Math.sin(t * .6 + i) * 20, y = i === 1 ? 540 : 155;
      box(c, x, y, 200, 62, 31, [C.sage, C.violet, C.peach][i]); text(c, word, x + 100, y + 40, 24, C.muted, false, 'center');
    });
    text(c, 'Mindre', 590, 336 + (1 - e) * 55, 122, C.ink, true, 'center');
    text(c, 'letande.', 590, 466 + (1 - ease((t - .15) / .8)) * 55, 122, C.orange, true, 'center');
    flower(c, 1060, 365, 65, t * .25, C.orange);
    c.strokeStyle = '#ba9976'; c.lineWidth = 2; c.beginPath(); c.ellipse(590, 392, 375 + e * 25, 173, Math.sin(t * .4) * .07, 0, Math.PI * 2); c.stroke();
  } else if (index === 1) {
    text(c, 'Din vardag.', 80, 285 + (1 - e) * 45, 86, C.ink, true);
    text(c, 'På ditt sätt.', 80, 385 + (1 - e) * 45, 86, C.ink, true);
    text(c, 'En person? Hela familjen? Mer surf?', 84, 455, 25, C.ink);
    c.save(); c.translate(952, 360 + (1 - e) * 70); c.rotate(-.07 + Math.sin(t) * .02);
    box(c, -132, -220, 264, 440, 42, C.ink); box(c, -122, -210, 244, 420, 34, C.white);
    box(c, -42, -195, 84, 12, 6, C.ink); text(c, 'DIN VARDAG', 0, -125, 15, C.muted, false, 'center');
    for (let i = 0; i < 4; i++) box(c, -60 + i * 35, 30 - i * 24, 23, 30 + i * 24, 5, C.orange);
    text(c, 'Hitta rätt.', 0, 126, 33, C.ink, true, 'center'); c.restore();
    box(c, 1040, 160, 155, 57, 28, C.sage); text(c, 'Familj', 1117, 197, 23, C.ink, true, 'center');
    box(c, 740, 495, 180, 57, 28, C.white); text(c, 'Mer surf', 830, 531, 23, C.ink, true, 'center');
  } else if (index === 2) {
    text(c, 'Se hela', 80, 262 + (1 - e) * 40, 93, C.paper, true);
    text(c, 'bilden.', 80, 365 + (1 - e) * 40, 93, C.peach, true);
    text(c, 'Mer än en siffra i månaden.', 84, 440, 27, C.sage);
    ['Pris & villkor', 'Surf & täckning', 'Streaming & förmåner'].forEach((word, i) => {
      const x = 700 + (1 - ease((t - i * .15) / .8)) * 140, y = 200 + i * 122;
      box(c, x, y, 500, 94, 18, i === 0 ? C.peach : C.paper); text(c, word, x + 28, y + 58, 26, C.ink, true); check(c, x + 455, y + 47, 27, C.orange);
    });
  } else if (index === 3) {
    text(c, 'Samma mobil.', 80, 283 + (1 - e) * 40, 77, C.ink, true);
    text(c, 'Mer värde.', 80, 378 + (1 - e) * 40, 86, C.ink, true);
    text(c, 'Presentkort och förmåner på köpet.', 84, 451, 25, C.muted);
    c.save(); c.translate(948, 360 + Math.sin(t) * 9); c.rotate(-.08 + Math.sin(t * .8) * .03);
    box(c, -210, -135, 420, 270, 24, C.ink); text(c, 'dealett.', -176, -78, 28, C.paper, true);
    text(c, 'Lite extra.', -176, 17, 48, C.peach, true); text(c, 'Till det du gillar.', -176, 58, 25, C.paper);
    box(c, -176, 91, 144, 19, 9, C.peach); flower(c, 164, -75, 28, t * .2, C.peach); c.restore();
    circle(c, 1140, 185, 36, C.peach); check(c, 1140, 185, 28, C.ink);
  } else {
    for (let i = 0; i < 4; i++) { c.strokeStyle = '#e6d1b225'; c.lineWidth = 1; c.beginPath(); c.arc(640, 360, 140 + i * 60 + Math.sin(t) * 10, 0, Math.PI * 2); c.stroke(); }
    flower(c, 640, 193, 46, t * .35, C.peach);
    text(c, 'En bättre deal.', 640, 410 + (1 - e) * 40, 105, C.paper, true, 'center');
    text(c, 'För livet du faktiskt lever.', 640, 482, 30, C.sage, false, 'center');
    box(c, 510, 540, 260, 59, 30, C.peach); text(c, 'dealett.', 640, 580, 32, C.ink, true, 'center');
  }
  label(c, index); c.restore();
}

async function main() {
  const args = ['-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${W}x${H}`, '-framerate', String(FPS), '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(output, 'dealett-story.mp4')];
  const process = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let errors = '';
  process.stderr.on('data', data => { errors = (errors + data).slice(-2000); });
  const completion = once(process, 'close');
  for (let frame = 0; frame < DURATION * FPS; frame++) {
    const time = frame / FPS;
    const index = cuts.findIndex((start, i) => i < 5 && time >= start && time < cuts[i + 1]);
    draw(ctx, index, time - cuts[index] + .5);
    const remaining = cuts[index + 1] - time;
    if (remaining < .5) {
      draw(next, (index + 1) % 5, .5 - remaining); ctx.save(); ctx.globalAlpha = ease((.5 - remaining) / .5); ctx.drawImage(nextCanvas, 0, 0); ctx.restore();
    }
    if (frame === 30) fs.writeFileSync(path.join(output, 'poster.jpg'), canvas.toBuffer('image/jpeg', 85));
    if (!process.stdin.write(Buffer.from(ctx.getImageData(0, 0, W, H).data))) await once(process.stdin, 'drain');
  }
  process.stdin.end();
  const [code] = await completion;
  if (code !== 0) throw new Error(errors);
  console.log(`Rendered ${DURATION}s Dealett film (${(fs.statSync(path.join(output, 'dealett-story.mp4')).size / 1048576).toFixed(2)} MB)`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
