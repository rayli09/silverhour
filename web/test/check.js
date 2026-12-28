// Runs web/dist in Chromium with a made-up camera. Build first with web/build.sh.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'silverhour-'));
const shots = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

const server = createServer((request, response) => {
  const path = join(dist, normalize(new URL(request.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!path.startsWith(dist) || !existsSync(path)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
  createReadStream(path).pipe(response);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://localhost:${server.address().port}/`;

/** A dusk scene with a few lamps, as one YUV 4:2:0 frame that Chromium plays as its camera. */
function scene(w, h) {
  const y = Buffer.alloc(w * h), u = Buffer.alloc(w * h / 4), v = Buffer.alloc(w * h / 4);
  const lamps = [[0.2, 0.35], [0.5, 0.28], [0.78, 0.38]];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const a = i / w, b = j / h, ground = b > 0.68;
      let c = ground ? [90 - 60 * (b - 0.68), 66, 58] : [70 + 130 * b, 80 + 60 * b, 130 - 20 * b];
      if (!ground && b > 0.5 - 0.12 * Math.abs(Math.sin(a * 9)) && Math.floor(a * 14) % 3) c = [44, 40, 52];
      for (const [x, z] of lamps) if (Math.hypot(a - x, (b - z) * h / w) < 0.018) c = [255, 244, 214];
      const [r, g, l] = c;
      y[j * w + i] = 16 + 0.183 * r + 0.614 * g + 0.062 * l;
      if (!(i % 2) && !(j % 2)) {
        const k = (j / 2) * (w / 2) + i / 2;
        u[k] = 128 - 0.101 * r - 0.339 * g + 0.439 * l;
        v[k] = 128 + 0.439 * r - 0.399 * g - 0.04 * l;
      }
    }
  }
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\nFRAME\n`), y, u, v]);
}
const video = join(work, 'camera.y4m');
writeFileSync(video, scene(1280, 720));

const flags = ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`];
const browser = await chromium.launch({ args: [...flags, '--use-fake-ui-for-media-stream'] });
const problems = [];
async function visit(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('body[data-ready]', { timeout: 20000 });
  return page;
}
const sizeOf = (page) => page.evaluate(async () => {
  const image = document.getElementById('photo');
  await image.decode();
  return [image.naturalWidth, image.naturalHeight];
});
async function shoot(page) {
  await page.evaluate(() => { document.getElementById('status').textContent = ''; });
  await page.click('#shutter');
  await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Tap'), null, { timeout: 20000 });
}

try {
  const page = await visit(await browser.newContext({ viewport: { width: 390, height: 844 } }));

  // The live view has to look like the core's film process.
  const gaps = await page.evaluate(async () => {
    const { loadCore } = await import('./core.js');
    const { Film } = await import('./film.js');
    const core = await loadCore('silverhour.wasm'), w = 360, h = 270, out = [];
    const picture = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = picture.getContext('2d', { willReadFrequently: true });
    const sky = c.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, '#123a7a'); sky.addColorStop(0.5, '#d98a55'); sky.addColorStop(1, '#1c2b18');
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.fillRect(60, 40, 14, 14); c.fillRect(250, 180, 30, 6);
    const pixels = new Uint8Array(c.getImageData(0, 0, w, h).data.buffer);
    const canvas = document.createElement('canvas'), film = new Film(canvas);
    for (const [i, id] of ['everyday', 'night', 'street', 'instant'].entries()) {
      const cube = new Uint8Array(await (await fetch(`looks/${id}.cube`)).arrayBuffer());
      const want = core.developFrame(i, cube, pixels, w, h);
      film.load(core.bakeLook(cube), core.grain(i), core.halation(i));
      film.resize(w, h);
      film.draw(picture, { x: 0, y: 0, w: 1, h: 1 }, false, 0);
      const got = new Uint8Array(w * h * 4);
      film.gl.readPixels(0, 0, w, h, film.gl.RGBA, film.gl.UNSIGNED_BYTE, got);
      let sum = 0, most = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
        const gap = Math.abs(want[(y * w + x) * 4 + k] - got[((h - 1 - y) * w + x) * 4 + k]);
        sum += gap; most = Math.max(most, gap);
      }
      out.push({ id, mean: sum / (w * h * 3), most });
    }
    return out;
  });
  console.log('live view against the core:', JSON.stringify(gaps));
  for (const { id, mean, most } of gaps) assert.ok(mean < 1 && most <= 8, `${id}: mean ${mean}, most ${most}`);

  await page.click('#start');
  await page.waitForSelector('#shutter:not([disabled])');
  await page.waitForTimeout(500);
  if (shots) await page.screenshot({ path: join(shots, 'phone.png') });

  const sizes = { 0: [960, 720], 1: [960, 720], 2: [960, 720], 3: [806, 921] };
  for (const [i, size] of Object.entries(sizes)) {
    await page.click(`#films button:nth-child(${+i + 1})`);
    await shoot(page);
    await page.click('#roll');
    assert.deepEqual(await sizeOf(page), size);
    if (shots) {
      const bytes = await page.evaluate(async () => [...new Uint8Array(await (await fetch(document.getElementById('photo').src)).arrayBuffer())]);
      writeFileSync(join(shots, `photo-${i}.jpg`), Buffer.from(bytes));
    }
    await page.click('#close');
  }

  // Arrow keys move between films, and the timer counts down before it shoots.
  await page.focus('#films button:nth-child(4)');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#films button:nth-child(1)', 'aria-checked'), 'true');
  await page.click('#timer');
  await page.click('#shutter');
  assert.equal(await page.textContent('#count'), '3');
  await page.click('#shutter');
  assert.equal(await page.textContent('#count'), '');

  // An imported photo is developed, and the camera can be opened again after it.
  const portrait = await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 900 });
    c.getContext('2d').fillRect(0, 0, 300, 900);
    return [...new Uint8Array(await (await new Promise((done) => c.toBlob(done))).arrayBuffer())];
  });
  await page.setInputFiles('#file', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(portrait) });
  await page.waitForSelector('#shutter[aria-label="Develop this photo"]');
  await shoot(page);
  await page.click('#roll');
  assert.deepEqual(await sizeOf(page), [600, 800]);
  await page.click('#close');
  await page.click('#flip');
  await page.waitForSelector('#shutter[aria-label="Take a photo"]:not([disabled])');
  await page.setInputFiles('#file', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('could not be opened'));

  const wide = await visit(await browser.newContext({ viewport: { width: 1280, height: 800 } }));
  await wide.click('#start');
  await wide.waitForSelector('#shutter:not([disabled])');
  await wide.click('#films button:nth-child(2)');
  await wide.waitForTimeout(500);
  if (shots) await wide.screenshot({ path: join(shots, 'desktop.png') });

  // Without permission, it says what to do.
  const strict = await browser.newContext();
  await strict.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); };
  });
  const denied = await visit(strict);
  await denied.click('#start');
  await denied.waitForFunction(() => document.getElementById('message').textContent.includes('blocked'));

  assert.deepEqual(problems, []);
  console.log('ok');
} finally {
  await browser.close();
  server.close();
}
