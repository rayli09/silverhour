// Runs web/dist with made-up photos, in Chromium or, with BROWSER=webkit, in Safari's engine. Build first with web/build.sh.
import assert from 'node:assert/strict';
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as browsers from 'playwright';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const shots = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };

const server = createServer((request, response) => {
  const path = join(dist, normalize(new URL(request.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!path.startsWith(dist) || !existsSync(path)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
  createReadStream(path).pipe(response);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://localhost:${server.address().port}/`;

const browser = await browsers[process.env.BROWSER ?? 'chromium'].launch();
const problems = [];
async function visit(options) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('body[data-ready]');
  return page;
}

/** A dusk scene with a few lamps, as a PNG to import. */
async function scene(page, name, width, height) {
  const bytes = await page.evaluate(async ([w, h]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d');
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#24407c'); sky.addColorStop(.6, '#e09a62'); sky.addColorStop(1, '#2a2430');
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d2a1a'; c.fillRect(0, h * .75, w, h * .25);
    c.fillStyle = '#c23a2c'; c.fillRect(w * .1, h * .5, w * .2, h * .3);
    c.fillStyle = '#fff'; for (const x of [.4, .6, .8]) c.fillRect(w * x, h * .45, w * .02, w * .02);
    return [...new Uint8Array(await (await new Promise((done) => canvas.toBlob(done))).arrayBuffer())];
  }, [width, height]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(bytes) };
}
/** Waits until the page has nothing left to draw. */
const settled = (page) => page.waitForFunction(() => !('busy' in document.body.dataset));
/** The middle colour of the photo on screen. */
const look = (page) => page.evaluate(() => {
  const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  c.drawImage(document.getElementById('view'), 0, 0, 1, 1);
  return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
});
async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#go')]);
  const parts = [];
  for await (const part of await file.createReadStream()) parts.push(part);
  const size = await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
    return [image.width, image.height];
  }, Buffer.concat(parts).toString('base64'));
  return { name: file.suggestedFilename(), size };
}

try {
  const page = await visit({ viewport: { width: 1440, height: 900 } });

  // The preview has to look like the core's own developing, which is what an export uses.
  const gaps = await page.evaluate(async () => {
    const { loadCore, defaults } = await import('./core.js');
    const { Film } = await import('./film.js');
    const core = await loadCore(await (await fetch('silverhour.wasm')).arrayBuffer()), w = 640, h = 400, out = [];
    const picture = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = picture.getContext('2d', { willReadFrequently: true });
    const sky = c.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, '#123a7a'); sky.addColorStop(0.5, '#d98a55'); sky.addColorStop(1, '#1c2b18');
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.fillRect(60, 40, 14, 14); c.fillRect(250, 180, 30, 6);
    ['#f00', '#0f0', '#00f', '#ff0', '#0ff', '#f0f', '#000'].forEach((v, i) => { c.fillStyle = v; c.fillRect(300 + i * 30, 300, 30, 30); });
    const pixels = new Uint8Array(c.getImageData(0, 0, w, h).data.buffer), photo = { pixels, width: w, height: h, glow: core.glow(pixels, w, h) };
    const flip = core.expose(pixels, pixels.slice().reverse().map((v, i) => i % 4 === 3 ? 255 : v), 1);
    const film = new Film(document.createElement('canvas'), core.grainTile()), stamp = core.stamp(w, h, 20261228);
    // Every film once, in the first camera that takes it.
    const films = new Map(core.cameras().flat().reverse().map((one) => [one.film, one]));
    for (const [i, one] of [...films].sort(([a], [b]) => a - b)) {
      const tweaks = { ...defaults(one), exposure: .4, warmth: -.2, saturation: .2, ...(i === 4 ? { vignette: -1, grain: 1, mist: 1 } : {}) };
      // The extras too: a leak on most films, dust on some, and a second photo on others.
      const leak = i % 6, seed = i, second = i % 3 === 1 ? flip : null;
      Object.assign(tweaks, { leakStrength: .4 + i / 30, dustAmount: i % 2 ? .8 : 0, blend: .4 });
      const both = second ? core.expose(pixels, second, .4) : pixels;
      const want = core.develop(i, tweaks, both, w, h, 20261228, leak, seed), got = new Uint8Array(w * h * 4);
      film.setPhoto(photo);
      film.setGlow(second ? core.glow(both, w, h) : photo.glow);
      film.setSecond(second);
      film.setLeak(leak ? core.leak(i, leak, seed, w, h) : null);
      film.setDust(i % 2 ? core.dust(w, h, seed, .8) : null);
      film.setTable(core.table(i, tweaks));
      film.setStamp(stamp);
      film.draw(tweaks, one, core.grainCell(w, h, tweaks.grainSize));
      film.gl.readPixels(0, 0, w, h, film.gl.RGBA, film.gl.UNSIGNED_BYTE, got);
      let sum = 0, most = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
        const gap = Math.abs(want[(y * w + x) * 4 + k] - got[((h - 1 - y) * w + x) * 4 + k]);
        sum += gap; most = Math.max(most, gap);
      }
      out.push({ id: i, mean: +(sum / (w * h * 3)).toFixed(3), most });
    }
    return out;
  });
  console.log('preview against the core:', gaps.map(({ id, mean, most }) => `${id} ${mean}/${most}`).join(', '));
  for (const { id, mean, most } of gaps) assert.ok(mean < 0.5 && most <= 4, `${id}: mean ${mean}, most ${most}`);

  // A file that is not a photo says so, and the page stays usable.
  await page.setInputFiles('#file', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('not a photo'));

  await page.setInputFiles('#file', [await scene(page, 'dusk.png', 1800, 1200), await scene(page, 'tall.png', 600, 900)]);
  await page.waitForSelector('.shot:nth-child(2)');
  await settled(page);
  if (shots) await page.screenshot({ path: join(shots, 'desktop.png') });

  // Both open in the best known look. Every classic shows itself on the photo, and no two alike.
  const classic = (i) => page.getAttribute(`[data-classic="${i}"]`, 'aria-pressed');
  assert.equal(await classic(0), 'true');
  assert.equal(await page.innerText('#recipe strong'), 'Kodachrome');
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.classic canvas')].map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((sum, v, i) => (sum * 31 + v * (i % 7 + 1)) % 1e9, 0)));
  assert.equal(new Set(tiles).size, 10);
  const slide = await look(page);
  await page.click('[data-classic="3"]');
  await settled(page);
  const gritty = await look(page);
  assert.ok(Math.max(...gritty) - Math.min(...gritty) <= 2, `Gritty Tri-X has colour: ${gritty}`);
  await page.keyboard.press('ArrowDown');
  assert.equal(await classic(4), 'true');
  // The flash is in this one, and goes off again.
  await page.click('[data-classic="7"]');
  await settled(page);
  const flashed = await look(page);
  await page.click('[data-effect=flash]');
  await settled(page);
  assert.ok(Math.abs((await look(page))[0] - flashed[0]) > 3);
  for (let i = 0; i < 4; i++) await page.click('#undo');
  await settled(page);
  assert.deepEqual(await look(page), slide);

  // A camera chosen after a classic starts clean.
  await page.click('.shot:nth-child(2) button');
  await page.click('[data-rack=camera]');
  await page.click('[data-camera=instamatic]');
  await page.click('.shot:nth-child(1) button');
  await page.click('[data-camera=instamatic]');
  await settled(page);
  assert.equal(await page.innerText('#recipe'), 'Kodak Instamatic + Gold 200');
  const first = await look(page);
  if (shots) await page.screenshot({ path: join(shots, 'cameras.png') });

  // Cameras, the original, tweaks and undo.
  await page.click('[data-camera=gr]');
  await settled(page);
  const press = await look(page);
  assert.ok(Math.max(...press) - Math.min(...press) <= 2, `Tri-X has colour: ${press}`);
  assert.ok(!(await page.isVisible('#s-contrast')), 'the fine controls start closed');
  await page.locator('#s-exposure').fill('1');
  await settled(page);
  assert.ok((await look(page))[0] > press[0] + 10);
  assert.equal(await page.getAttribute('#s-exposure', 'aria-valuetext'), '+50');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await settled(page);
  assert.deepEqual(await look(page), first);
  await page.click('#redo');
  await settled(page);
  assert.deepEqual(await look(page), press);
  await page.click('#fine summary');
  await page.fill('[data-key=contrast] .value', '40');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(await page.inputValue('#s-contrast'), '0.4');
  await page.dblclick('[data-key=contrast] label');
  await settled(page);
  assert.equal(await page.inputValue('#s-contrast'), '0');

  // Start over takes back everything but the camera and film.
  await page.locator('#s-warmth').fill('0.5');
  await page.click('[data-frame="1"]');
  await page.click('#reset');
  await settled(page);
  assert.deepEqual(await look(page), press);
  assert.ok(!(await page.isVisible('#reset')));

  // The instant camera brings its white card, and takes it away again.
  await page.click('[data-camera=instant]');
  assert.equal(await page.getAttribute('[data-frame="3"]', 'aria-pressed'), 'true');
  await page.click('[data-camera=gr]');
  assert.equal(await page.getAttribute('[data-frame="0"]', 'aria-pressed'), 'true');
  await settled(page);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.camera img')].filter((i) => i.naturalWidth).length), 9);

  // A camera takes several films. Another one changes the photo, and Tri-X is still in the camera after undoing.
  assert.equal(await page.locator('.film').count(), 4);
  await page.click('[data-film=vision-500t]');
  await settled(page);
  assert.ok(Math.max(...await look(page)) - Math.min(...await look(page)) > 5);
  await page.click('#undo');
  await settled(page);
  assert.deepEqual(await look(page), press);

  // Holding compare shows the photo as it came.
  await page.hover('#compare');
  await page.mouse.down();
  await settled(page);
  assert.ok(await page.isVisible('#badge'));
  const original = await look(page);
  assert.ok(Math.max(...original) - Math.min(...original) > 5);
  await page.mouse.up();
  await settled(page);
  assert.deepEqual(await look(page), press);

  // The keyboard does the same, and leaves typing alone.
  const pressed = (id) => page.getAttribute(`[data-camera=${id}]`, 'aria-pressed');
  await page.keyboard.press('ArrowDown');
  assert.equal(await pressed('instant'), 'true');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.down(' ');
  await settled(page);
  assert.ok(await page.isVisible('#badge'));
  await page.keyboard.up(' ');
  await page.focus('[data-key=contrast] .value');
  await page.keyboard.type('zr');
  assert.equal(await page.inputValue('[data-key=contrast] .value'), 'zr');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('[data-key=contrast] .value'), '0');
  await page.keyboard.press('Control+e');
  await page.waitForSelector('#save[open]');
  await page.click('#save .quiet');
  await page.waitForSelector('#save', { state: 'hidden' });

  // A click comes closer, a drag moves the photo, and another click goes back.
  const card = () => page.locator('#card').boundingBox(), whole = await card();
  await page.mouse.click(whole.x + whole.width / 2, whole.y + whole.height / 2);
  const near = await card();
  assert.ok(near.width > whole.width * 1.9);
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(760, 420, { steps: 3 });
  await page.mouse.up();
  assert.ok(Math.abs((await card()).x - near.x - 60) < 1);
  await page.keyboard.press('z');
  assert.deepEqual(await card(), whole);
  await settled(page);
  assert.deepEqual(await look(page), press);

  // Each photo keeps its own edit, and exports with it.
  await page.click('.shot:nth-child(2) button');
  await settled(page);
  assert.equal(await page.getAttribute('[data-camera=instamatic]', 'aria-pressed'), 'true');
  await page.click('#crop');
  await page.click('#turn');
  await page.click('#cropped');
  await page.click('[data-frame="3"]');
  await page.click('.date .check');
  await settled(page);
  await page.click('#export');
  assert.deepEqual(await download(page), { name: 'tall-gold-200.jpg', size: [978, 783] });
  await page.click('.shot:nth-child(1) button');
  await settled(page);
  await page.click('#export');
  await page.click('.size:last-of-type');
  assert.deepEqual(await download(page), { name: 'dusk-tri-x-400.jpg', size: [1600, 1067] });

  // Effects: each one changes the photo, a double exposure takes the other photo, and all of it goes away again.
  const clean = await look(page);
  const mixed = async () => { await settled(page); return page.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.canvas.width = c.canvas.height = 24; c.drawImage(document.getElementById('view'), 0, 0, 24, 24); return [...c.getImageData(0, 0, 24, 24).data]; }); };
  const differ = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  const bare = await mixed();
  await page.click('[data-effect=leak]');
  const leaky = await mixed();
  assert.ok(differ(bare, leaky) > 1);
  await page.click('[data-leak=streak]');
  assert.ok(differ(leaky, await mixed()) > 1);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('leak-5'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v > 0 && v < 255); }));
  await page.click('#shuffle');
  await page.click('[data-effect=dust]');
  await page.click('[data-effect=double]');
  await mixed();
  assert.equal(await page.locator('[data-second][aria-pressed=true]').count(), 1);
  await page.click('[data-frame="6"]');
  await settled(page);
  assert.ok(await page.evaluate(() => { const c = document.getElementById('mat'); return c.width > 1000 && c.width === c.height; }));
  if (shots) await page.screenshot({ path: join(shots, 'effects.png') });
  await page.click('#export');
  assert.deepEqual((await download(page)).size, [2500, 2500]);
  await page.click('#reset');
  await settled(page);
  assert.deepEqual(await look(page), clean);
  assert.equal(differ(bare, await mixed()), 0);
  // A photo that is opened only for this stays out of the tray.
  await page.click('[data-effect=double]');
  await page.setInputFiles('#other', await scene(page, 'other.png', 700, 500));
  await page.waitForSelector('[data-second]:nth-child(2)[aria-pressed=true]');
  await settled(page);
  assert.equal(await page.locator('.shot').count(), 2);
  await page.click('#reset');
  await settled(page);

  // Cropping: a square, straightened, then a corner pulled in. The preview takes the same shape.
  const shape = () => page.evaluate(() => { const { width, height } = document.getElementById('view'); return width / height; });
  await page.click('#crop');
  await settled(page);
  if (shots) await page.screenshot({ path: join(shots, 'crop.png') });
  await page.click('[data-shape="2"]');
  await page.locator('#s-tilt').fill('5');
  const box = await page.locator('#box').boundingBox();
  assert.ok(Math.abs(box.width - box.height) < 1);
  await page.mouse.move(box.x + box.width + 4, box.y + box.height + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 80, box.y + box.height - 60, { steps: 4 });
  await page.mouse.up();
  const cut = await page.locator('#box').boundingBox();
  assert.ok(Math.abs(cut.x - box.x) < 1 && Math.abs(cut.y - box.y) < 1 && Math.abs(cut.width - cut.height) < 1 && cut.width < box.width - 50);
  if (shots) await page.screenshot({ path: join(shots, 'crop-tilted.png') });
  await page.keyboard.press('Enter');
  await settled(page);
  assert.ok(Math.abs(await shape() - 1) < .01);
  await page.click('#export');
  const { size: [side, other] } = await download(page);
  assert.ok(side < 1200 && Math.abs(side - other) <= 1, `${side} x ${other}`);
  for (let i = 0; i < 3; i++) await page.click('#undo');
  await settled(page);
  assert.ok(Math.abs(await shape() - 1.5) < .01);

  // The GPU can go away while a phone does something else.
  const lit = await look(page);
  await page.evaluate(async () => {
    const view = document.getElementById('view'), gone = view.getContext('webgl2').getExtension('WEBGL_lose_context');
    gone.loseContext();
    await new Promise((done) => setTimeout(done, 100));
    const back = new Promise((done) => view.addEventListener('webglcontextrestored', done));
    gone.restoreContext();
    await back;
  });
  await settled(page);
  assert.deepEqual(await look(page), lit);

  await page.hover('.shot:nth-child(1)');
  await page.click('.shot:nth-child(1) .remove');
  await settled(page);
  assert.equal(await page.locator('.shot').count(), 0);

  const phone = await visit({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // A sample opens with one tap, in its own look.
  await phone.waitForFunction(() => [...document.querySelectorAll('.recipe:first-child img')].filter((i) => i.naturalWidth).length === 4);
  if (shots) await phone.screenshot({ path: join(shots, 'phone-start.png'), fullPage: true });
  await phone.tap('[data-sample=rome]');
  await phone.waitForSelector('body[data-view=edit]');
  await settled(phone);
  if (shots) await phone.screenshot({ path: join(shots, 'phone.png') });
  assert.equal(await phone.getAttribute('[data-classic="3"]', 'aria-pressed'), 'true');
  await phone.waitForFunction(() => document.querySelector('[data-classic="3"]').getBoundingClientRect().right <= innerWidth);
  await phone.tap('[data-classic="4"]');
  await settled(phone);
  await phone.tap('#tabs [data-tab=camera]');
  await phone.tap('[data-camera=gr]');
  await phone.tap('#tabs [data-tab=film]');
  await phone.tap('[data-film=hp5-plus]');
  await settled(phone);
  assert.equal(await phone.getAttribute('[data-film=hp5-plus]', 'aria-pressed'), 'true');
  if (shots) await phone.screenshot({ path: join(shots, 'phone-film.png') });
  await phone.tap('#tabs [data-tab=adjust]');
  assert.ok(await phone.isVisible('#s-exposure'));
  assert.ok(!(await phone.isVisible('.choices')));
  await phone.tap('#tabs [data-tab=frame]');
  await phone.tap('.date .check');
  assert.equal(await phone.inputValue('#day'), '2013-08-25');
  await settled(phone);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.tap('#crop');
  await settled(phone);
  await phone.locator('#s-tilt').fill('-4');
  if (shots) await phone.screenshot({ path: join(shots, 'phone-crop.png') });
  assert.ok(await phone.isVisible('#cropped') && !(await phone.isVisible('#films')));
  await phone.tap('#cropped');
  await settled(phone);

  // A recipe card opens my own photo in its look, and the next photo chosen the usual way isn't bound to it.
  const mine = await visit({ viewport: { width: 1440, height: 900 } });
  const [chooser] = await Promise.all([mine.waitForEvent('filechooser'), mine.click('.recipe:first-child .use')]);
  await chooser.setFiles(await scene(mine, 'mine.png', 900, 600));
  await mine.waitForSelector('body[data-view=edit]');
  await settled(mine);
  assert.equal(await mine.innerText('#recipe strong'), 'Kodachrome');
  await mine.click('[data-rack=camera]');
  await mine.click('[data-camera=contax]');
  await mine.waitForFunction(() => document.getElementById('recipe').textContent === 'Contax T2 + Portra 400');
  await mine.locator('#s-exposure').fill('1');
  await mine.waitForFunction(() => document.getElementById('recipe').textContent === 'Contax T2 + Portra 400Brightness +50');
  await mine.dblclick('[data-key=exposure] label');
  await mine.click('[data-camera=gr]');
  const [again] = await Promise.all([mine.waitForEvent('filechooser'), mine.click('#add')]);
  await again.setFiles(await scene(mine, 'next.png', 600, 900));
  await mine.waitForSelector('.shot:nth-child(2)');
  await settled(mine);
  assert.equal(await mine.innerText('#recipe'), 'Ricoh GR + Tri-X 400');

  // It is named, saved, still there after a reload, and copied as a link that opens it for someone else.
  await mine.locator('#s-warmth').fill('0.3');
  await mine.click('#recipe');
  await mine.fill('#recipe-name', 'Night & rain #1 (夜)');
  await mine.keyboard.press('Enter');
  await mine.waitForSelector('#mine .pick');
  if (shots) await mine.screenshot({ path: join(shots, 'book.png') });
  await mine.evaluate(() => { navigator.clipboard.writeText = async (text) => { globalThis.copied = text; }; });
  await mine.click('#share-recipe');
  await mine.waitForFunction(() => document.getElementById('book-note').textContent === 'Link copied');
  const shared = await mine.evaluate(() => copied);
  assert.ok(/^\S+#camera=gr&film=tri-x-400&warmth=30&name=[^\s#()]+$/.test(shared), shared);
  await mine.click('#cook-all');
  await mine.waitForSelector('#book', { state: 'hidden' });
  await mine.click('.shot:nth-child(1) button');
  await settled(mine);
  assert.equal(await mine.innerText('#recipe strong'), 'Ricoh GR + Tri-X 400');
  await mine.reload();
  await mine.waitForSelector('body[data-ready]');
  await mine.click('[data-sample=karystos]');
  await mine.waitForSelector('body[data-view=edit]');
  await settled(mine);
  await mine.click('#recipe');
  assert.equal(await mine.innerText('#mine strong'), 'Night & rain #1 (夜)');
  await mine.click('#mine .pick');
  await settled(mine);
  assert.equal(await mine.innerText('#recipe strong'), 'Ricoh GR + Tri-X 400');

  const friend = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  friend.setDefaultTimeout(15000);
  friend.on('pageerror', (e) => problems.push(e.message));
  await friend.goto(shared);
  await friend.waitForSelector('body[data-ready]');
  assert.equal(await friend.innerText('#empty h2'), 'Night & rain #1 (夜)');
  if (shots) await friend.screenshot({ path: join(shots, 'phone-shared.png') });
  await friend.setInputFiles('#file', await scene(friend, 'theirs.png', 600, 900));
  await friend.waitForSelector('body[data-view=edit]');
  await settled(friend);
  assert.equal(await friend.textContent('#recipe span'), 'Color +30');
  await friend.tap('#recipe');
  assert.equal(await friend.inputValue('#recipe-name'), 'Night & rain #1 (夜)');
  if (shots) await friend.screenshot({ path: join(shots, 'phone-book.png') });

  // An iPhone shares the photo, so it can go to Photos. If that needs a fresh press, the button asks for one.
  const iphone = await browser.newPage({ ...browsers.devices['iPhone 15'], defaultBrowserType: undefined });
  iphone.setDefaultTimeout(15000);
  await iphone.addInitScript(() => {
    globalThis.shared = [];
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => {
      shared.push(files.map(({ name, type, size }) => [name, type, size > 1000]));
      if (shared.length === 1) throw new DOMException('No press', 'NotAllowedError');
    };
  });
  await iphone.goto(url);
  await iphone.tap('[data-sample=bernina]');
  await iphone.waitForSelector('body[data-view=edit]');
  await settled(iphone);
  await iphone.tap('#export');
  await iphone.tap('#go');
  await iphone.waitForFunction(() => document.getElementById('go').textContent === 'Save to Photos');
  if (shots) await iphone.screenshot({ path: join(shots, 'phone-save.png') });
  await iphone.tap('#go');
  await iphone.waitForSelector('#save', { state: 'hidden' });
  const file = ['bernina-kodachrome-64.jpg', 'image/jpeg', true];
  assert.deepEqual(await iphone.evaluate(() => shared), [[file], [file]]);

  // On a weak connection the page answers before it has loaded, and gets over a file that fails.
  const slow = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  slow.setDefaultTimeout(15000);
  let release, failures = 0;
  const held = new Promise((done) => { release = done; });
  await slow.context().route('**/*.wasm', async (route) => {
    await held;
    if (route.request().url().endsWith('app.wasm') && failures++ === 0) await route.abort(); else await route.continue();
  });
  await slow.goto(url);
  await slow.tap('[data-sample=karystos]');
  await slow.waitForSelector('#boot:not([hidden])');
  release();
  await slow.waitForSelector('body[data-view=edit]');
  await settled(slow);
  assert.ok(await slow.isHidden('#boot'));
  assert.equal(failures, 2);

  assert.deepEqual(problems, []);
  console.log('ok');
} finally {
  await browser.close();
  server.close();
}
