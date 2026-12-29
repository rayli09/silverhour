import { Film } from './film.js';
import { defaults } from './core.js';

const $ = (id) => document.getElementById(id);
const PREVIEW = Math.min(2560, Math.max(1600, Math.round(Math.max(screen.width, screen.height) * devicePixelRatio)));
const THUMB = 240;
const EFFECTS = ['grain', 'grainSize', 'halation', 'mist', 'vignette'];

/** The three sliders everyone sees: key, name, lowest and highest value, what its two ends do. */
const SIMPLE = [
  ['strength', 'Filter', 0, 1, 'Less', 'More'],
  ['exposure', 'Brightness', -2, 2, 'Darker', 'Brighter'],
  ['warmth', 'Color', -1, 1, 'Cooler', 'Warmer'],
];
/** The rest, behind "Fine-tune". */
const FINE = [
  ['contrast', 'Contrast', -1, 1], ['highlights', 'Highlights', -1, 1], ['shadows', 'Shadows', -1, 1], ['fade', 'Fade', 0, 1],
  ['saturation', 'Vividness', -1, 1], ['tint', 'Tint', -1, 1],
  ['grain', 'Grain', 0, 1], ['grainSize', 'Grain size', 0, 1], ['halation', 'Glow', 0, 1], ['mist', 'Mist', 0, 1], ['vignette', 'Dark corners', -1, 1],
];
/** Photos to try, each opened with the filter that suits it. `taken` is when the shutter went. */
const SAMPLES = [
  { id: 'montmartre', place: 'Montmartre, Paris', filter: 'marigold', taken: '2019-09-30' },
  { id: 'karystos', place: 'Karystos, Greece', filter: 'celadon', taken: '2016-07-18' },
  { id: 'bernina', place: 'Bernina Pass, Switzerland', filter: 'chrome', taken: '2007-03-21' },
  { id: 'viborg', place: 'Viborg, Denmark', filter: 'sunporch', taken: '2017-04-15' },
  { id: 'rome', place: 'Tiber, Rome', filter: 'press', taken: '2013-08-25' },
  { id: 'seine', place: 'Pont Royal, Paris', filter: 'marigold', taken: '2020-07-10' },
];
const RANGE = Object.fromEntries([...SIMPLE, ...FINE].map(([key, , low, high]) => [key, { low, high }]));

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

let filters, frames, film, small, now = null;
const photos = [];
const stock = [];

let hush;
function say(text) {
  $('status').textContent = text;
  clearTimeout(hush);
  hush = setTimeout(() => { $('status').textContent = ''; }, 5000);
}

// Editing

const dayOf = (time) => { const d = new Date(time); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Changes the photo's edit. Changes that share a `run` (one drag of a slider) undo together. */
function change(part, run = null) {
  const photo = now, next = { ...photo.edit, ...part };
  if (same(next, photo.edit)) return;
  if (run === null || run !== photo.run) { photo.past.push(photo.edit); photo.future = []; }
  photo.run = run;
  photo.edit = next;
  refresh();
}
function step(from, to) {
  if (!now || !now[from].length) return;
  now[to].push(now.edit);
  now.edit = now[from].pop();
  now.run = null;
  refresh();
}
function pick(index) {
  const { filter, tweaks, frame } = now.edit, was = filters[filter].effects, next = { ...tweaks, strength: 1 };
  // Effects follow the new film, except the ones a person set.
  for (const key of EFFECTS) if (tweaks[key] === was[key]) next[key] = filters[index].effects[key];
  // So does the frame.
  change({ filter: index, tweaks: next, frame: frame === filters[filter].frame ? filters[index].frame : frame });
}
const tweak = (key, value, run) => change({ tweaks: { ...now.edit.tweaks, [key]: value } }, run);

// Drawing

const NO_EFFECTS = { grain: 0, grainSize: 0, halation: 0, mist: 0, vignette: 0 };
let comparing = false, drawing = false, again = false;

/** The film's size on screen depends only on the shorter side, as in the core. */
const cells = new Map();
async function cellOf(photo, size) {
  const key = `${Math.min(photo.width, photo.height)} ${size}`;
  if (!cells.has(key)) cells.set(key, await ask('cell', photo.width, photo.height, size));
  return cells.get(key);
}
const colourKey = ({ filter, tweaks }) => `${filter} ${Object.entries(tweaks).filter(([k]) => !EFFECTS.includes(k)).map(([, v]) => v)}`;

async function ready(photo) {
  if (photo.turned === photo.edit.turns) return;
  const turns = photo.edit.turns;
  [photo.preview, photo.thumb] = await ask('open', photo.file, turns, [PREVIEW, THUMB]);
  photo.turned = turns;
}

/** Draws the newest edit. While one drawing is under way, later calls only ask for another. */
async function refresh() {
  // The controls answer at once, even while a drawing is under way.
  if (now) controls(now);
  again = true;
  if (drawing) return;
  drawing = true;
  document.body.dataset.busy = '';
  try {
    while (again) {
      again = false;
      if (now) await draw(now);
    }
  } catch (error) { say(error.message); } finally { drawing = false; delete document.body.dataset.busy; }
}

async function draw(photo) {
  const { edit } = photo;
  await ready(photo);
  if (photo === now) controls(photo);
  const plain = comparing, filter = plain ? 0 : edit.filter, tweaks = plain ? defaults(filters[0]) : edit.tweaks, day = plain ? 0 : edit.day;
  const key = colourKey({ filter, tweaks });
  if (plain) await sample(0);
  else if (photo.tableKey !== key) { photo.table = await ask('table', filter, tweaks); photo.tableKey = key; }
  const stampKey = `${photo.turned} ${day}`;
  if (day && photo.stampKey !== stampKey) { photo.stamp = await ask('stamp', photo.preview.width, photo.preview.height, day); photo.stampKey = stampKey; }
  const table = plain ? stock[0] : photo.table, { mono } = filters[filter], fx = plain ? NO_EFFECTS : tweaks;
  const [cell, smallCell] = [await cellOf(photo.preview, fx.grainSize), await cellOf(photo.thumb, fx.grainSize)];
  if (photo !== now) return;

  film.setPhoto(photo.preview);
  film.setTable(table);
  film.setStamp(day ? photo.stamp : null);
  film.draw(fx, mono, cell);
  $('badge').hidden = !plain;
  place();

  // The tray wants a small copy.
  small.setPhoto(photo.thumb);
  small.setTable(table);
  small.draw({ ...fx, grain: 0 }, mono, smallCell);
  if (!plain) copy(small.canvas, photo.icon);
  if (photo.sampled !== photo.turned) await samples(photo);
}

function copy(from, to) {
  const side = Math.min(from.width, from.height);
  to.getContext('2d').drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, to.width, to.height);
}

/** The filter's table as it was made, kept for the thumbnails. */
async function sample(index) { return (stock[index] ??= await ask('table', index, defaults(filters[index]))); }

/** Shows the photo in every filter. */
async function samples(photo) {
  for (const [i, filter] of filters.entries()) {
    await sample(i);
    const cell = await cellOf(photo.thumb, 0);
    if (photo !== now || again) return;
    small.setPhoto(photo.thumb);
    small.setTable(stock[i]);
    small.draw({ ...filter.effects, grain: 0 }, filter.mono, cell);
    copy(small.canvas, filter.icon);
  }
  photo.sampled = photo.turned;
}

// The photo on screen, whole or close up

const zoom = { near: false, x: .5, y: .5 };
function place() {
  if (!now?.preview) return;
  const { width: pw, height: ph } = now.preview, frame = frames[comparing ? 0 : now.edit.frame], short = Math.min(pw, ph);
  const side = frame.side * short, w = pw + side * 2, h = ph + side + frame.bottom * short;
  const { clientWidth: sw, clientHeight: high } = $('stage'), gap = sw < 700 ? 12 : 28;
  // The button under the photo gets its own strip, unless the photo is close up.
  const sh = zoom.near ? high : high - 44;
  const fit = Math.min((sw - gap * 2) / w, (sh - gap * 2) / h);
  const scale = zoom.near ? Math.max(1 / devicePixelRatio, fit * 2) : fit;
  const spot = (room, size, at) => (size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, room / 2 - size * at)));
  const card = $('card');
  card.className = zoom.near ? 'near' : '';
  card.style.cssText = `width:${w * scale}px;height:${h * scale}px;transform:translate(${spot(sw, w * scale, zoom.x)}px,${spot(sh, h * scale, zoom.y)}px);background:${frame.side ? `rgb(${frame.card})` : 'none'}`;
  $('view').style.cssText = `left:${side * scale}px;top:${side * scale}px;width:${pw * scale}px;height:${ph * scale}px`;
}
new ResizeObserver(place).observe($('stage'));

let drag = null;
$('card').addEventListener('pointerdown', (e) => {
  if (e.button) return;
  $('card').setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, from: { ...zoom }, moved: false };
});
$('card').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!zoom.near || !drag.moved) return;
  const box = $('card').getBoundingClientRect(), keep = (v) => Math.min(1, Math.max(0, v));
  zoom.x = keep(drag.from.x - dx / box.width);
  zoom.y = keep(drag.from.y - dy / box.height);
  place();
  $('card').classList.add('held');
});
$('card').addEventListener('pointerup', (e) => {
  if (drag && !drag.moved) {
    const box = $('card').getBoundingClientRect();
    closer((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  }
  drag = null;
  $('card').classList.remove('held');
});
$('card').addEventListener('pointercancel', () => { drag = null; });
function closer(x = .5, y = .5) { zoom.near = !zoom.near; zoom.x = x; zoom.y = y; place(); }

// The controls

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const sliders = {};

function reads(key, value) {
  const n = Math.round(value / RANGE[key].high * 100);
  return `${n > 0 && RANGE[key].low < 0 ? '+' : ''}${n}`;
}
const home = (key) => defaults(filters[now.edit.filter])[key];

function slider(key, label, low, high, less, more) {
  const range = make('input', { type: 'range', id: `s-${key}`, min: low, max: high, step: .01 });
  const value = make('input', { className: 'value', inputMode: 'decimal' });
  value.setAttribute('aria-label', `${label}, value`);
  const name = make('label', { htmlFor: range.id, textContent: label, title: 'Double-click to reset' });
  const row = make('div', { className: less ? 'slider simple' : 'slider' }, name, range, value);
  if (less) row.append(make('span', { textContent: less }), make('span', { textContent: more }));
  row.dataset.key = key;
  let run = 0;
  range.addEventListener('pointerdown', () => { run++; });
  range.addEventListener('input', () => {
    // A small catch at the starting value makes it easy to come back to.
    const v = Number(range.value), start = home(key);
    tweak(key, Math.abs(v - start) < (high - low) * .012 ? start : v, `${key} ${run}`);
  });
  range.addEventListener('change', () => { run++; });
  for (const node of [row.firstChild, range]) node.addEventListener('dblclick', () => tweak(key, home(key)));
  value.addEventListener('change', () => {
    const typed = Number.parseFloat(value.value.replace(',', '.').replace('−', '-')) / 100 * high;
    if (Number.isFinite(typed)) tweak(key, Math.min(high, Math.max(low, typed)));
    controls(now);
  });
  value.addEventListener('focus', () => value.select());
  value.addEventListener('keydown', (e) => { if (e.key === 'Enter') value.blur(); });
  sliders[key] = { row, range, value };
  return row;
}

function build() {
  filters.forEach((filter, i) => {
    filter.icon = make('canvas', { width: 208, height: 208 });
    const words = make('span', {}, make('strong', { textContent: filter.name }), filter.camera ? `Like ${filter.camera}` : filter.note);
    const button = filter.button = make('button', { className: 'filter', title: filter.note }, filter.icon, words);
    if (filter.camera) button.prepend(make('img', { src: `cameras/${filter.id}.webp`, alt: '' }));
    button.dataset.filter = filter.id;
    button.addEventListener('click', () => pick(i));
    $('filters').append(button);
  });

  const part = (tab, ...children) => {
    const section = make('section', { className: 'section' }, ...children);
    section.dataset.tab = tab;
    $('panel').append(section);
  };
  const fine = make('details', { id: 'fine' }, make('summary', { textContent: 'Fine-tune' }), ...FINE.map((s) => slider(...s)));
  const reset = make('button', { id: 'reset', textContent: 'Start over' });
  reset.addEventListener('click', () => {
    const { filter, turns } = now.edit;
    change({ tweaks: defaults(filters[filter]), frame: filters[filter].frame, day: 0, turns });
  });

  const choices = make('div', { className: 'choices' });
  ['None', 'White', 'Black', 'Instant'].forEach((name, i) => {
    const button = make('button', {}, make('i'), name);
    button.dataset.frame = i;
    button.addEventListener('click', () => change({ frame: i }));
    choices.append(button);
  });
  const dated = make('input', { type: 'checkbox', id: 'dated' }), day = make('input', { type: 'date', id: 'day' });
  day.setAttribute('aria-label', 'Date to print');
  dated.addEventListener('change', () => change({ day: dated.checked ? now.taken : 0 }));
  day.addEventListener('change', () => { if (day.value) { now.taken = Number(day.value.replaceAll('-', '')); change({ day: now.taken }); } });
  part('adjust', ...SIMPLE.map((s) => slider(...s)));
  part('frame', make('h2', { textContent: 'Frame' }), choices, make('div', { className: 'date' }, make('label', { className: 'check' }, dated, 'Date stamp'), day));
  part('adjust', fine, reset);
}

/** Makes every control show `photo`'s edit. */
function controls(photo) {
  const { filter, tweaks, frame, day } = photo.edit, start = defaults(filters[filter]);
  filters.forEach((f, i) => f.button.setAttribute('aria-pressed', i === filter));
  for (const [key, { row, range, value }] of Object.entries(sliders)) {
    const { low, high } = RANGE[key], at = (v) => (v - low) / (high - low), v = tweaks[key], from = at(low < 0 ? 0 : low), to = at(v);
    // The thumb stays inside the track, so the fill allows for that.
    const edge = (t) => `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${t})`;
    range.value = v;
    range.setAttribute('aria-valuetext', reads(key, v));
    range.style.setProperty('--from', from === 0 ? '0%' : edge(Math.min(from, to)));
    range.style.setProperty('--to', edge(Math.max(from, to)));
    if (document.activeElement !== value) value.value = reads(key, v);
    row.classList.toggle('changed', v !== start[key]);
  }
  $('reset').hidden = same(tweaks, start) && frame === filters[filter].frame && day === 0;
  for (const b of document.querySelectorAll('[data-frame]')) b.setAttribute('aria-pressed', Number(b.dataset.frame) === frame);
  $('dated').checked = day > 0;
  $('day').hidden = day === 0;
  $('day').value = String(day || photo.taken).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3');
  $('undo').disabled = !photo.past.length;
  $('redo').hidden = !photo.future.length;
  for (const p of photos) p.tab.setAttribute('aria-selected', p === photo);
}

// Photos

async function add(files, look = null) {
  const first = photos.length === 0;
  let opened = 0;
  for (const file of files) {
    const photo = {
      file, taken: dayOf(file.lastModified || Date.now()), past: [], future: [], run: null, icon: make('canvas', { width: 96, height: 96 }),
      edit: { filter: look ?? (first ? 1 : (now?.edit.filter ?? 1)), tweaks: null, day: 0, frame: 0, turns: 0 },
    };
    photo.edit.tweaks = defaults(filters[photo.edit.filter]);
    photo.edit.frame = filters[photo.edit.filter].frame;
    try { await ready(photo); } catch (error) { say(`${file.name}: ${error.message}`); continue; }
    opened++;
    photo.tab = make('button', { title: file.name }, photo.icon);
    photo.tab.setAttribute('role', 'option');
    photo.tab.addEventListener('click', () => show(photo));
    const remove = make('button', { className: 'remove', title: `Remove ${file.name}`, innerHTML: '<svg viewBox="0 0 20 20"><path d="M4 4l12 12M16 4 4 16"/></svg>' });
    remove.addEventListener('click', () => drop(photo));
    photo.item = make('div', { className: 'shot' }, photo.tab, remove);
    photos.push(photo);
    // Shows itself plain until it is looked at.
    copy(await createImageBitmap(new ImageData(new Uint8ClampedArray(photo.thumb.pixels), photo.thumb.width, photo.thumb.height)), photo.icon);
    if (opened === 1) show(photo);
    tray();
  }
}
/** Opens one of the sample photos, already in its filter. */
async function trySample({ id, place, filter, taken }) {
  try {
    const answer = await fetch(`samples/${id}.jpg`);
    if (!answer.ok) throw new Error();
    // Noon, so the date is the same in every time zone nearby.
    await add([new File([await answer.blob()], `${id}.jpg`, { type: 'image/jpeg', lastModified: new Date(`${taken}T12:00`) })], filters.findIndex((f) => f.id === filter));
  } catch { say(`${place} could not be loaded. Check your connection.`); }
}
/** Hangs the samples on the start screen, each developed in its filter. */
async function hang() {
  const wall = SAMPLES.map((one) => {
    const picture = make('canvas', { width: 480, height: 360 }), index = filters.findIndex((f) => f.id === one.filter);
    const button = make('button', { className: 'sample' }, picture, make('strong', { textContent: one.place }), make('span', { textContent: filters[index].name }));
    button.dataset.sample = one.id;
    button.addEventListener('click', async () => { button.disabled = true; await trySample(one); button.disabled = false; });
    return { ...one, index, picture, button };
  });
  $('wall').replaceChildren(...wall.map((one) => one.button));
  for (const { id, index, picture, button } of wall) {
    const [photo] = await ask('open', await (await fetch(`samples/${id}-small.webp`)).blob(), 0, [640]);
    await sample(index);
    const { mono, effects } = filters[index], cell = await cellOf(photo, effects.grainSize);
    small.setPhoto(photo);
    small.setTable(stock[index]);
    small.draw(effects, mono, cell);
    const { width: w, height: h } = small.canvas, k = Math.min(w / 4, h / 3);
    picture.getContext('2d').drawImage(small.canvas, (w - k * 4) / 2, (h - k * 3) / 2, k * 4, k * 3, 0, 0, 480, 360);
    button.dataset.hung = '';
  }
}
/** One photo needs no tray. */
function tray() { $('tray').replaceChildren(...(photos.length > 1 ? photos.map((p) => p.item) : [])); }
function show(photo) {
  now = photo;
  zoom.near = false;
  document.body.dataset.view = photo ? 'edit' : 'empty';
  // One set of thumbnails is on the page, so it is drawn again for each photo.
  if (photo) { photo.sampled = null; refresh(); photo.item.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
function drop(photo) {
  const at = photos.indexOf(photo);
  photos.splice(at, 1);
  tray();
  if (photo === now) show(photos[Math.min(at, photos.length - 1)] ?? null);
}

// Export

const SIZES = [['Full size', Infinity], ['Large', 3000], ['For sharing', 1600]];
function askExport() {
  const [w, h] = now.preview.full, long = Math.max(w, h);
  $('sizes').replaceChildren($('sizes').firstElementChild, ...SIZES.filter(([, most]) => most === Infinity || most < long).map(([name, most], i) => {
    const k = Math.min(1, most / long, Math.sqrt(48e6 / (w * h)));
    return make('label', { className: 'size' }, make('input', { type: 'radio', name: 'size', value: most, checked: i === 0 }), name, make('small', { textContent: `${Math.round(w * k)} × ${Math.round(h * k)}` }));
  }));
  $('every').hidden = photos.length < 2;
  $('every').lastElementChild.textContent = `All ${photos.length} photos, each with its own edit`;
  $('save-note').textContent = '';
  $('save').showModal();
}
async function save() {
  const form = $('save').querySelector('form'), most = Number(form.elements.size.value), list = !$('every').hidden && form.elements.every.checked ? [...photos] : [now];
  $('go').disabled = true;
  try {
    for (const [i, photo] of list.entries()) {
      $('save-note').textContent = list.length > 1 ? `Developing ${i + 1} of ${list.length}` : 'Developing';
      const { edit, file } = photo, jpeg = await print('export', file, edit.turns, most, edit);
      const link = make('a', { href: URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' })), download: `${file.name.replace(/\.[^.]+$/, '')}-${filters[edit.filter].id}.jpg` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
    $('save').close();
    say(list.length > 1 ? `Saved ${list.length} photos` : 'Saved');
  } catch (error) { $('save-note').textContent = error.message; } finally { $('go').disabled = false; }
}

// Input

function compare(on) { if (now && comparing !== on) { comparing = on; refresh(); } }
const turn = () => change({ turns: (now.edit.turns + 1) % 4 });
$('add').onclick = $('choose').onclick = () => $('file').click();
$('file').onchange = () => { add([...$('file').files]); $('file').value = ''; };
$('undo').onclick = () => step('past', 'future');
$('redo').onclick = () => step('future', 'past');
$('turn').onclick = turn;
$('compare').addEventListener('pointerdown', (e) => { $('compare').setPointerCapture(e.pointerId); compare(true); });
for (const end of ['pointerup', 'pointercancel']) $('compare').addEventListener(end, () => compare(false));
$('compare').addEventListener('contextmenu', (e) => e.preventDefault());
$('export').onclick = askExport;
$('go').onclick = save;
for (const tab of document.querySelectorAll('#tabs button')) tab.onclick = () => {
  document.body.dataset.tab = tab.dataset.tab;
  for (const t of document.querySelectorAll('#tabs button')) t.setAttribute('aria-selected', t === tab);
};
document.body.dataset.tab = 'filters';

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
  if (filters) add([...e.dataTransfer.files]);
});
addEventListener('paste', (e) => { const files = [...e.clipboardData.files]; if (files.length && filters) add(files); });

addEventListener('keydown', (e) => {
  if (!now || $('save').open) return;
  const typing = e.target.matches('.value, input[type=date]');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); step(...(e.shiftKey ? ['future', 'past'] : ['past', 'future'])); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); askExport(); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.matches('button:not(#compare), input')) { e.preventDefault(); compare(true); }
  if (e.key === 'r') turn();
  if (e.key === 'z') closer();
  if (e.target.matches('input')) return;
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key], along = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (by) { e.preventDefault(); const i = (now.edit.filter + by + filters.length) % filters.length; pick(i); filters[i].button.scrollIntoView({ block: 'nearest' }); }
  if (along && photos.length > 1) show(photos[(photos.indexOf(now) + along + photos.length) % photos.length]);
});
addEventListener('keyup', (e) => { if (e.key === ' ') compare(false); });
addEventListener('blur', () => compare(false));

try {
  const about = await ask('about');
  ({ filters, frames } = about);
  film = new Film($('view'), about.tile);
  small = new Film(document.createElement('canvas'), about.tile);
  build();
  document.body.dataset.ready = '';
  hang().catch(() => { $('wall').hidden = true; });
} catch (error) {
  $('empty').replaceChildren(make('h2', { textContent: 'Silverhour could not start' }), make('p', { textContent: error.message }));
}
