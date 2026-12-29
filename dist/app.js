// What the browser only gives to scripts: photo files, the worker, the canvas and downloads.
// The interface itself is Blood, in app/. It says what it wants through `orders` and hears back through `tell`.
import { mountWasm } from './blood-dom.js';
import { Film } from './film.js';
import { defaults, TWEAKS } from './core.js';

const $ = (id) => document.getElementById(id);
const PREVIEW = Math.min(2560, Math.max(1600, Math.round(Math.max(screen.width, screen.height) * devicePixelRatio)));
const THUMB = 240;
const NO_EFFECTS = { grain: 0, grainSize: 0, halation: 0, mist: 0, vignette: 0 };

/** Tells the interface something. Until it is up, only a failure to start has to be shown. */
let tell = (event, text) => { if (event === 'trouble') $('empty').textContent = `Silverhour could not start. ${text}`; };

/** Asks a darkroom worker to do a job. */
function hire() {
  const worker = new Worker('darkroom.js', { type: 'module' }), waiting = new Map();
  let last = 0;
  worker.onmessage = ({ data: { id, value, error } }) => {
    const { done, fail } = waiting.get(id);
    waiting.delete(id);
    if (error) fail(new Error(error)); else done(value);
  };
  worker.onerror = () => { for (const { fail } of waiting.values()) fail(new Error('The film core could not start. Reload the page to try again.')); waiting.clear(); };
  return (job, ...args) => new Promise((done, fail) => { waiting.set(++last, { done, fail }); worker.postMessage({ id: last, job, args }); });
}
const ask = hire();
/** Exports get their own worker, so sliders keep working during a long one. */
let printer;
const print = (...args) => (printer ??= hire())(...args);

const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
function copy(from, to) {
  const side = Math.min(from.width, from.height);
  to.getContext('2d').drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, to.width, to.height);
}

// Photos

/** By the id the interface knows them by: the file, its pixels, and what was made from them. */
const photos = new Map();
let last = 0;
const dayOf = (time) => { const d = new Date(time); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

async function ready(photo, turns) {
  if (photo.turned === turns) return;
  [photo.preview, photo.thumb] = await ask('open', photo.file, turns, [PREVIEW, THUMB]);
  photo.turned = turns;
}
/** Opens files. `look` is the camera and film to open them in, when it isn't up to the interface. */
async function add(files, look = '') {
  await started;
  let first = 1;
  for (const file of files) {
    const photo = { file, icon: canvas(96, 96) };
    try { await ready(photo, 0); } catch (error) { tell('say', `${file.name}: ${error.message}`); continue; }
    // Shows itself plain until it is looked at.
    copy(await createImageBitmap(new ImageData(new Uint8ClampedArray(photo.thumb.pixels), photo.thumb.width, photo.thumb.height)), photo.icon);
    photos.set(++last, photo);
    const { width, height, full } = photo.preview;
    tell('opened', [last, width, height, ...full, dayOf(file.lastModified || Date.now()), first, look, file.name.replaceAll('\n', ' ')].join('\n'));
    first = 0;
  }
}
/** Opens a sample photo in its camera. */
async function sample(name, look, taken, place) {
  try {
    const answer = await fetch(`samples/${name}.jpg`);
    if (!answer.ok) throw new Error();
    // Noon, so the date is the same in every time zone nearby.
    const lastModified = new Date(`${taken.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')}T12:00`);
    await add([new File([await answer.blob()], `${name}.jpg`, { type: 'image/jpeg', lastModified })], look);
  } catch { tell('say', `${place} could not be loaded. Check your connection.`); }
  tell('tried');
}

// Drawing

let cameras, film, small, want = null, drawing = false, again = false;
const stock = [];
/** The table of a film as it was made. */
const stocked = async (loaded) => (stock[loaded.film] ??= await ask('table', loaded.film, defaults(loaded)));

/** The film's size on screen depends only on the shorter side, as in the core. */
const cells = new Map();
async function cellOf(photo, size) {
  const key = `${Math.min(photo.width, photo.height)} ${size}`;
  if (!cells.has(key)) cells.set(key, await ask('cell', photo.width, photo.height, size));
  return cells.get(key);
}

/** Reads one edit the interface sent. Its tweaks are in hundredths. */
function edit(line) {
  const [id, turns, plain, camera, roll, day, frame, ...tweaks] = line.split(' ').map(Number);
  return { id, turns, plain, camera, film: roll, day, frame, tweaks: Object.fromEntries(TWEAKS.map((name, i) => [name, tweaks[i] / 100])) };
}

/** Draws the newest edit. While one drawing is under way, later calls only ask for another. */
async function refresh() {
  again = true;
  if (drawing) return;
  drawing = true;
  document.body.dataset.busy = '';
  try {
    while (again) {
      again = false;
      if (photos.has(want.id)) await draw(want, photos.get(want.id));
    }
  } catch (error) { tell('say', error.message); } finally { drawing = false; delete document.body.dataset.busy; }
}
async function draw(edit, photo) {
  const { id, turns, plain, camera, film: roll, day, tweaks } = edit;
  await ready(photo, turns);
  const key = `${roll} ${TWEAKS.slice(0, 9).map((name) => tweaks[name])}`;
  if (!plain && photo.tableKey !== key) { photo.table = await ask('table', roll, tweaks); photo.tableKey = key; }
  const stampKey = `${turns} ${day}`;
  if (day && photo.stampKey !== stampKey) { photo.stamp = await ask('stamp', photo.preview.width, photo.preview.height, day); photo.stampKey = stampKey; }
  const table = plain ? await stocked(cameras[0][0]) : photo.table, { mono } = cameras[camera].find((one) => one.film === roll), fx = plain ? NO_EFFECTS : tweaks;
  const [cell, smallCell] = [await cellOf(photo.preview, fx.grainSize), await cellOf(photo.thumb, fx.grainSize)];
  if (want.id !== id) return;

  film.setPhoto(photo.preview);
  film.setTable(table);
  film.setStamp(day ? photo.stamp : null);
  film.draw(fx, mono, cell);
  tell('shown', `${id}\n${turns}\n${plain}`);
  if (plain) return;

  // The tray wants a small copy.
  small.setPhoto(photo.thumb);
  small.setTable(table);
  small.draw({ ...fx, grain: 0 }, mono, smallCell);
  copy(small.canvas, photo.icon);
  const shown = document.querySelector(`[data-photo="${id}"]`);
  if (shown) copy(photo.icon, shown);
  if (rack !== `${id} ${turns} ${camera}`) await showRack(edit, photo);
}

/** Shows the photo on every film the camera takes, and as it came. `rack` is what is on show now. */
let rack = '';
async function showRack({ id, turns, camera }, photo) {
  const cell = await cellOf(photo.thumb, 0);
  for (const loaded of [cameras[0][0], ...(camera ? cameras[camera] : [])]) {
    const table = await stocked(loaded);
    if (again) return;
    small.setPhoto(photo.thumb);
    small.setTable(table);
    small.draw({ ...loaded.effects, grain: 0 }, loaded.mono, cell);
    copy(small.canvas, $(loaded.film ? `roll-${loaded.film}` : 'bare'));
  }
  rack = `${id} ${turns} ${camera}`;
}
/** Hangs the samples on the start screen, each on its film. */
async function hang() {
  for (const button of document.querySelectorAll('.sample')) {
    const { sample: name, look } = button.dataset, picture = button.querySelector('canvas');
    const [photo] = await ask('open', await (await fetch(`samples/${name}-small.webp`)).blob(), 0, [640]);
    const [camera, roll] = look.split(' ').map(Number), loaded = cameras[camera].find((one) => one.film === roll);
    const table = await stocked(loaded), { mono, effects } = loaded, cell = await cellOf(photo, effects.grainSize);
    small.setPhoto(photo);
    small.setTable(table);
    small.draw(effects, mono, cell);
    const { width: w, height: h } = small.canvas, k = Math.min(w / 4, h / 3);
    picture.getContext('2d').drawImage(small.canvas, (w - k * 4) / 2, (h - k * 3) / 2, k * 4, k * 3, 0, 0, 480, 360);
    button.dataset.hung = '';
  }
}

/** Develops photos in full and downloads them. */
async function save([most, ...jobs]) {
  try {
    for (const [i, job] of jobs.entries()) {
      if (jobs.length > 1) tell('developing', `${i + 1}\n${jobs.length}`);
      const [line, name] = job.split('\t'), one = edit(line), { file } = photos.get(one.id);
      const jpeg = await print('export', file, one.turns, Number(most) || Infinity, one);
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' })), download: name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
    tell('saved', jobs.length);
  } catch (error) { tell('unsaved', error.message); }
}

// What the interface can ask for

const orders = {
  draw(line) { want = edit(line); refresh(); },
  choose: () => $('file').click(),
  sample: (data) => sample(...data.split('\n')),
  forget: (id) => photos.delete(Number(id)),
  save: (data) => save(data.split('\n')),
  dialog(what) { if (what === 'open') $('save').showModal(); else $('save').close(); },
  reveal: (selector) => document.querySelector(selector)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
};
globalThis.__bw_hooks = {
  silverhour: {
    mounted(_, { push }) { tell = (event, data = '') => push(event, String(data)); },
    onPort(_, order) { const cut = order.indexOf('\n'); orders[order.slice(0, cut)](order.slice(cut + 1)); },
  },
  thumb: { mounted(shown) { copy(photos.get(Number(shown.dataset.photo)).icon, shown); } },
};

// Input that the web framework has no events for

$('file').onchange = () => { add([...$('file').files]); $('file').value = ''; };
let over = 0;
const holdsFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => { if (holdsFiles(e)) { over++; document.body.classList.add('over'); } });
addEventListener('dragleave', (e) => { if (holdsFiles(e) && --over <= 0) { over = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', (e) => { if (holdsFiles(e)) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (!holdsFiles(e)) return;
  e.preventDefault();
  over = 0;
  document.body.classList.remove('over');
  add([...e.dataTransfer.files]);
});
addEventListener('paste', (e) => { const files = [...e.clipboardData.files]; if (files.length) add(files); });
addEventListener('dblclick', (e) => { if (e.target.matches('.slider label, .slider [type=range]')) tell('home', e.target.closest('.slider').dataset.tweak); });
addEventListener('focusin', (e) => { if (e.target.matches('.value')) e.target.select(); });
addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.value')) e.target.blur(); });
addEventListener('contextmenu', (e) => { if (e.target.id === 'compare') e.preventDefault(); });
$('save').addEventListener('close', () => tell('closed'));

/** Resolves when both the interface and the film core are up. */
const started = (async () => {
  const [about] = await Promise.all([ask('about'), mountWasm('app.wasm', document.body, { resume: true })]);
  ({ cameras } = about);
  film = new Film($('view'), about.tile);
  small = new Film(canvas(1, 1), about.tile);
})();
try {
  await started;
  document.body.dataset.ready = '';
  hang().catch(() => { $('wall').hidden = true; });
} catch (error) { tell('trouble', error.message); }
