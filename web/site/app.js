import { Film } from './film.js';
import { defaults } from './core.js';

const $ = (id) => document.getElementById(id);
const PREVIEW = Math.min(2560, Math.max(1600, Math.round(Math.max(screen.width, screen.height) * devicePixelRatio)));
const THUMB = 240;
const EFFECTS = ['grain', 'grainSize', 'halation', 'mist', 'vignette'];

/** Every slider: its section, name, lowest and highest value, and how it reads. */
const SECTIONS = [
  { title: 'Light', tab: 'light', sliders: [
    ['exposure', 'Exposure', -2, 2, 'stops'], ['contrast', 'Contrast', -1, 1], ['highlights', 'Highlights', -1, 1], ['shadows', 'Shadows', -1, 1], ['fade', 'Fade', 0, 1]] },
  { title: 'Color', tab: 'light', sliders: [['warmth', 'Warmth', -1, 1], ['tint', 'Tint', -1, 1], ['saturation', 'Saturation', -1, 1]] },
  { title: 'Film', tab: 'film', sliders: [
    ['strength', 'Strength', 0, 1], ['grain', 'Grain', 0, 1], ['grainSize', 'Grain size', 0, 1], ['halation', 'Halation', 0, 1], ['mist', 'Mist', 0, 1], ['vignette', 'Vignette', -1, 1]] },
];
const RANGE = Object.fromEntries(SECTIONS.flatMap((s) => s.sliders.map(([key, , low, high, unit]) => [key, { low, high, unit }])));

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

  // The tray and the histogram want a small copy.
  small.setPhoto(photo.thumb);
  small.setTable(table);
  small.draw({ ...fx, grain: 0 }, mono, smallCell);
  histogram(small);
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

function histogram({ gl, photo: { width, height } }) {
  const pixels = new Uint8Array(width * height * 4), counts = [0, 1, 2].map(() => new Float32Array(64));
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) counts[c][pixels[i + c] >> 2]++;
  const canvas = $('histogram'), c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  // The two ends often hold a spike that would flatten the rest.
  const top = Math.max(1, ...counts.flatMap((n) => [...n.subarray(1, 63)])) * 1.08;
  c.clearRect(0, 0, w, h);
  c.globalCompositeOperation = 'lighter';
  ['#5e2420', '#205026', '#243a66'].forEach((colour, k) => {
    c.beginPath();
    c.moveTo(0, h);
    counts[k].forEach((n, i) => c.lineTo(i / 63 * w, h - Math.min(1, n / top) * (h - 8)));
    c.lineTo(w, h);
    c.fillStyle = colour;
    c.fill();
  });
  c.globalCompositeOperation = 'source-over';
}

// The photo on screen, whole or close up

const zoom = { near: false, x: .5, y: .5 };
function place() {
  if (!now?.preview) return;
  const { width: pw, height: ph } = now.preview, frame = frames[comparing ? 0 : now.edit.frame], short = Math.min(pw, ph);
  const side = frame.side * short, w = pw + side * 2, h = ph + side + frame.bottom * short;
  const { clientWidth: sw, clientHeight: sh } = $('stage'), gap = sw < 700 ? 12 : 28;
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
  if (RANGE[key].unit === 'stops') return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
  const n = Math.round(value * 100);
  return `${n > 0 && RANGE[key].low < 0 ? '+' : ''}${n}`;
}
const home = (key) => defaults(filters[now.edit.filter])[key];

function slider(key, label, low, high) {
  const range = make('input', { type: 'range', id: `s-${key}`, min: low, max: high, step: .01 });
  const value = make('input', { className: 'value', inputMode: 'decimal' });
  value.setAttribute('aria-label', `${label}, value`);
  const row = make('div', { className: 'slider' }, make('label', { htmlFor: range.id, textContent: label, title: 'Double-click to reset' }), range, value);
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
    const typed = Number.parseFloat(value.value.replace(',', '.').replace('−', '-')) / (RANGE[key].unit ? 1 : 100);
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

  for (const { title, tab, sliders: list } of SECTIONS) {
    const reset = make('button', { className: 'reset', textContent: 'Reset', hidden: true });
    reset.addEventListener('click', () => change({ tweaks: { ...now.edit.tweaks, ...Object.fromEntries(list.map(([key]) => [key, home(key)])) } }));
    const section = make('section', { className: 'section' }, make('header', {}, make('h2', { textContent: title }), reset), ...list.map((s) => slider(...s)));
    section.dataset.tab = tab;
    $('sections').append(section);
    list.reset = reset;
  }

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
  const finish = make('section', { className: 'section' }, make('header', {}, make('h2', { textContent: 'Finish' })), choices,
    make('div', { className: 'date' }, make('label', { className: 'check' }, dated, 'Print the date'), day));
  finish.dataset.tab = 'finish';
  $('sections').append(finish);
}

/** Makes every control show `photo`'s edit. */
function controls(photo) {
  const { filter, tweaks, frame, day } = photo.edit, start = defaults(filters[filter]);
  filters.forEach((f, i) => f.button.setAttribute('aria-pressed', i === filter));
  for (const [key, { row, range, value }] of Object.entries(sliders)) {
    const { low, high } = RANGE[key], at = (v) => (v - low) / (high - low), v = tweaks[key], from = at(low < 0 ? 0 : low), to = at(v);
    // The thumb is 8px wide and stays inside the track, so the fill allows for that.
    const edge = (t) => `calc(4px + (100% - 8px) * ${t})`;
    range.value = v;
    range.setAttribute('aria-valuetext', reads(key, v));
    range.style.setProperty('--from', from === 0 ? '0%' : edge(Math.min(from, to)));
    range.style.setProperty('--to', edge(Math.max(from, to)));
    if (document.activeElement !== value) value.value = reads(key, v);
    row.classList.toggle('changed', v !== start[key]);
  }
  for (const { sliders: list } of SECTIONS) list.reset.hidden = list.every(([key]) => tweaks[key] === start[key]);
  for (const b of document.querySelectorAll('[data-frame]')) b.setAttribute('aria-pressed', Number(b.dataset.frame) === frame);
  $('dated').checked = day > 0;
  $('day').hidden = day === 0;
  $('day').value = String(day || photo.taken).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3');
  $('undo').disabled = !photo.past.length;
  $('redo').disabled = !photo.future.length;
  $('about').textContent = `${filters[filter].note}${photo.preview ? ` · ${photo.preview.full.join(' × ')}` : ''}`;
  for (const p of photos) p.tab.setAttribute('aria-selected', p === photo);
}

// Photos

async function add(files) {
  const first = photos.length === 0;
  let opened = 0;
  for (const file of files) {
    const photo = {
      file, taken: dayOf(file.lastModified || Date.now()), past: [], future: [], run: null, icon: make('canvas', { width: 96, height: 96 }),
      edit: { filter: first ? 1 : (now?.edit.filter ?? 1), tweaks: null, day: 0, frame: 0, turns: 0 },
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
  if (e.key === ' ' && !e.target.matches('button, input')) { e.preventDefault(); compare(true); }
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
} catch (error) {
  $('empty').replaceChildren(make('h2', { textContent: 'Silverhour could not start' }), make('p', { textContent: error.message }));
}
