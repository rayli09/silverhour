// What the browser only gives to scripts: photo files, the worker, the canvas and downloads.
// The interface itself is Blood, in app/. It says what it wants through `orders` and hears back through `tell`.
import { mountWasm } from './blood-dom.js';
import { Film } from './film.js';
import { defaults, TWEAKS } from './core.js';
import { steady } from './steady.js';

const $ = (id) => document.getElementById(id);
const PREVIEW = Math.min(2560, Math.max(1600, Math.round(Math.max(screen.width, screen.height) * devicePixelRatio)));
const THUMB = 240;
const NO_EFFECTS = { grain: 0, grainSize: 0, halation: 0, mist: 0, vignette: 0 };

/** Tells the interface something. Until it is up, only a failure to start has to be shown. */
let tell = (event, text) => { if (event === 'trouble') boot.fail(text); };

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
  const ask = (job, ...args) => new Promise((done, fail) => { waiting.set(++last, { done, fail }); worker.postMessage({ id: last, job, args }); });
  ask.dismiss = () => worker.terminate();
  return ask;
}
const ask = hire();

const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
function copy(from, to) {
  const side = Math.min(from.width, from.height);
  to.getContext('2d').drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, to.width, to.height);
}

// Photos

/** By the id the interface knows them by: the file, a small finished copy, and the colours of its film. */
const photos = new Map();
let last = 0;
const dayOf = (time) => { const d = new Date(time); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

/** The last few pictures that were read from the files, newest last: `{ preview, thumb }`. More would fill a phone's memory. */
const read = new Map();
const nameOf = ({ turns, tilt, x, y, width, height }) => `${turns} ${tilt} ${x} ${y} ${width} ${height}`;
const WHOLE = { turns: 0, tilt: 0, x: 0, y: 0, width: 1, height: 1 };
/** The part of a photo that `shape` keeps, ready to draw. */
async function printOf(photo, shape) {
  const key = `${photo.id} ${nameOf(shape)}`;
  let print = read.get(key);
  if (!print) {
    const [preview, thumb] = await ask('open', photo.file, shape, [PREVIEW, THUMB]);
    print = { preview, thumb };
  }
  read.delete(key);
  read.set(key, print);
  if (read.size > 4) read.delete(read.keys().next().value);
  return print;
}
/** Opens files. `look` is the camera and film to open them in, when it isn't up to the interface. */
async function add(files, look = '') {
  await started;
  let first = 1;
  for (const file of files) {
    const photo = { id: ++last, file, icon: canvas(96, 96) };
    let print;
    try { print = await printOf(photo, WHOLE); } catch (error) { tell('say', `${file.name}: ${error.message}`); continue; }
    const { pixels, width, height, full } = print.thumb;
    // Shows itself plain until it is looked at.
    copy(await createImageBitmap(new ImageData(new Uint8ClampedArray(pixels), width, height)), photo.icon);
    photos.set(photo.id, photo);
    tell('opened', [photo.id, ...full, dayOf(file.lastModified || Date.now()), first, look, file.name.replaceAll('\n', ' ')].join('\n'));
    first = 0;
  }
}
/** Opens a sample photo in its camera. */
async function sample(name, look, taken, place) {
  try {
    const photo = await steady(`samples/${name}.webp`);
    // Noon, so the date is the same in every time zone nearby.
    const lastModified = new Date(`${taken.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')}T12:00`);
    await add([new File([photo], `${name}.webp`, { type: 'image/webp', lastModified })], look);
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

/** Reads one edit the interface sent. `look` is 0 for the finished picture, 1 for the original and 2 for the whole photo to crop. */
function edit(line) {
  const [id, look, turns, tilt, x, y, width, height, camera, roll, day, frame, ...tweaks] = line.split(' ').map(Number);
  const shape = { turns, tilt: tilt / 1800 * Math.PI, x: x / 1e5, y: y / 1e5, width: width / 1e5, height: height / 1e5 };
  return { id, look, shape, camera, film: roll, day, frame, tweaks: Object.fromEntries(TWEAKS.map((name, i) => [name, tweaks[i] / 100])) };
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
  const { id, look, shape, camera, film: roll, day, tweaks } = edit, plain = look === 1;
  const print = await printOf(photo, shape), { preview, thumb } = print;
  const key = `${roll} ${TWEAKS.slice(0, 9).map((name) => tweaks[name])}`;
  if (!plain && photo.tableKey !== key) { photo.table = await ask('table', roll, tweaks); photo.tableKey = key; }
  if (day && print.day !== day) { print.stamp = await ask('stamp', preview.width, preview.height, day); print.day = day; }
  const table = plain ? await stocked(cameras[0][0]) : photo.table, { mono } = cameras[camera].find((one) => one.film === roll), fx = plain ? NO_EFFECTS : tweaks;
  const [cell, smallCell] = [await cellOf(preview, fx.grainSize), await cellOf(thumb, fx.grainSize)];
  if (want.id !== id) return;

  film.setPhoto(preview);
  film.setTable(table);
  film.setStamp(day ? print.stamp : null);
  film.draw(fx, mono, cell);
  tell('shown', `${id}\n${look}\n${preview.width}\n${preview.height}`);
  if (look) return;

  // The tray wants a small copy.
  small.setPhoto(thumb);
  small.setTable(table);
  small.draw({ ...fx, grain: 0 }, mono, smallCell);
  copy(small.canvas, photo.icon);
  const shown = document.querySelector(`[data-photo="${id}"]`);
  if (shown) copy(photo.icon, shown);
  if (rack !== `${id} ${nameOf(shape)} ${camera}`) await showRack(edit, thumb);
}

/** Shows the photo on every film the camera takes, and as it came. `rack` is what is on show now. */
let rack = '';
async function showRack({ id, shape, camera }, thumb) {
  const cell = await cellOf(thumb, 0);
  for (const loaded of [cameras[0][0], ...(camera ? cameras[camera] : [])]) {
    const table = await stocked(loaded);
    if (again) return;
    small.setPhoto(thumb);
    small.setTable(table);
    small.draw({ ...loaded.effects, grain: 0 }, loaded.mono, cell);
    copy(small.canvas, $(loaded.film ? `roll-${loaded.film}` : 'bare'));
  }
  rack = `${id} ${nameOf(shape)} ${camera}`;
}

// Saving

/** iPhones put downloads in Files. Sharing is the way into Photos there. */
const shares = (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && 'canShare' in navigator;
/** Photos that are developed and wait to be shared. */
let done = [];

/** Develops photos in full and saves them. */
async function save([most, ...jobs]) {
  // Its own worker, so sliders keep working during a long save. It goes when it is done, because its memory never shrinks.
  const print = hire();
  done = [];
  try {
    await ask('forget');
    for (const [i, job] of jobs.entries()) {
      if (jobs.length > 1) tell('developing', `${i + 1}\n${jobs.length}`);
      const [line, name] = job.split('\t'), one = edit(line), { file } = photos.get(one.id);
      const jpeg = new File([await print('export', file, one.shape, Number(most) || Infinity, one)], name, { type: 'image/jpeg' });
      if (shares) done.push(jpeg); else download(jpeg);
    }
    if (shares) { tell('ready'); await share(); } else tell('saved', jobs.length);
  } catch (error) { tell('unsaved', error.message); } finally { print.dismiss(); }
}
function download(file) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
async function share() {
  if (!done.length) return;
  if (!navigator.canShare({ files: done })) { done.forEach(download); tell('saved', done.length); done = []; return; }
  try {
    await navigator.share({ files: done });
    tell('saved', done.length);
    done = [];
  } catch (error) {
    // Either it was called off, or the browser wants a fresh press. The button for that is on screen.
    if (error.name !== 'AbortError' && error.name !== 'NotAllowedError' && error.name !== 'InvalidStateError') tell('unsaved', error.message);
  }
}

// Recipes. The interface writes and reads them, see app/src/recipe.blood.

const KEPT = 'silverhour.recipes';
function kept() { try { tell('kept', localStorage.getItem(KEPT) ?? ''); } catch { /* Then there are none. */ } }
/** A recipe in the address, after the #, so it isn't sent to any server. */
function given() {
  if (!location.hash.startsWith('#camera=')) return;
  try { tell('given', decodeURIComponent(location.hash.slice(1))); } catch { tell('say', 'This link is damaged.'); }
}
async function link(title, text) {
  const url = `${location.origin}${location.pathname}#${encodeURI(text).replace(/[#'()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title, url }); return; }
    await navigator.clipboard.writeText(url);
    tell('noted', 'Link copied');
  } catch (error) { if (error.name !== 'AbortError') tell('noted', url); }
}

// What the interface can ask for

const orders = {
  draw(line) { want = edit(line); refresh(); },
  choose(look) { recipe = look; $('file').click(); },
  sample: (data) => sample(...data.split('\n')),
  forget: (id) => photos.delete(Number(id)),
  save: (data) => save(data.split('\n')),
  share: () => share(),
  dialog(what) { if (what === 'open') $('save').showModal(); else $('save').close(); },
  book(what) { if (what === 'open') $('book').showModal(); else $('book').close(); },
  keep(lines) { try { localStorage.setItem(KEPT, lines); } catch { tell('noted', 'This browser does not let Silverhour save recipes.'); } },
  link: (data) => link(...data.split('\n')),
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

/** The camera and film for the photos that are being chosen, or nothing. */
let recipe = boot.look;
const take = () => { const files = [...$('file').files]; $('file').value = ''; if (files.length) add(files, recipe); };
$('file').onchange = take;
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
$('save').addEventListener('close', () => { done = []; tell('closed'); });
$('book').addEventListener('close', () => tell('shut'));
$('book').addEventListener('click', (e) => { if (e.target.id === 'book') e.target.close(); });
$('book').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'recipe-name') $('keep').click(); });
addEventListener('hashchange', given);
addEventListener('storage', (e) => { if (e.key === KEPT) kept(); });

/** The interface. It can take clicks before the film core is there. */
const up = steady('app.wasm').then((bytes) => WebAssembly.compile(bytes)).then((app) => mountWasm(app, document.body, { resume: true }))
  .then(() => { document.body.dataset.mounted = ''; });
/** Resolves when both the interface and the film core are up. */
const started = (async () => {
  const [about] = await Promise.all([ask('about'), up]);
  ({ cameras } = about);
  film = new Film($('view'), about.tile, () => { if (want) refresh(); });
  small = new Film(canvas(1, 1), about.tile);
})();
up.then(() => { kept(); given(); }, () => {});
// What people did while the page was still loading. The script in index.html kept it.
take();
up.then(() => { if (boot.sample) document.querySelector(`[data-sample=${boot.sample}]`).click(); }, () => {});
try {
  await started;
  document.body.dataset.ready = '';
  boot.done();
} catch (error) { boot.fail(error.message); }
