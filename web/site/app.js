import { loadCore } from './core.js';
import { Film } from './film.js';

// In the order of `Camera.all()` in core/src/camera.blood.
const CAMERAS = [
  { id: 'everyday', name: 'Everyday', about: 'warm', film: '#e2a532' },
  { id: 'night', name: 'Night', about: 'glowing', film: '#c8452f' },
  { id: 'street', name: 'Street', about: 'mono', film: '#8d8d8a' },
  { id: 'instant', name: 'Instant', about: 'soft', film: '#efe9dc' },
];
const TIMERS = [0, 3, 10];
const PREVIEW_EDGE = 1280;
const PHOTO_EDGE = 4096;

const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };
const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
const darkroom = new Worker('darkroom.js', { type: 'module' });
const waiting = new Map();
const photos = [];

let core, film, stream, camera = 0, facing = 'user', timer = 0, counting = 0, shots = 0, shown = 0, still = null;
let looks = [];

darkroom.onmessage = ({ data }) => {
  const { resolve, reject } = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.error) reject(new Error(data.error)); else resolve(data.jpeg);
};

function develop(pixels, width, height, date) {
  const id = ++shots;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    darkroom.postMessage({ id, camera, cube: looks[camera].cube, pixels, width, height, date }, [pixels.buffer]);
  });
}

/** The middle of a `w` by `h` source that this camera's film covers, in the source's pixels. */
function window_(w, h) {
  const ratio = CAMERAS[camera].id === 'instant' ? 1 : w >= h ? 4 / 3 : 3 / 4;
  const width = Math.min(w, h * ratio), height = Math.min(h, w / ratio);
  return { x: (w - width) / 2, y: (h - height) / 2, width, height };
}

const source = () => still ?? video;
const sizeOf = (s) => (s === video ? [video.videoWidth, video.videoHeight] : [s.width, s.height]);
const mirrored = () => !still && facing === 'user';

function draw(seed) {
  const s = source(), [w, h] = sizeOf(s);
  if (!w || !h) return;
  const part = window_(w, h), scale = Math.min(1, PREVIEW_EDGE / Math.max(part.width, part.height));
  film.resize(Math.round(part.width * scale), Math.round(part.height * scale));
  film.draw(s, { x: part.x / w, y: part.y / h, w: part.width / w, h: part.height / h }, mirrored(), seed);
}

let frame = 0;
function live() {
  // Film grain changes from frame to frame, but not as fast as a screen.
  if (stream && !still && video.readyState >= 2) draw(Math.floor(frame++ / 4) % 977);
  requestAnimationFrame(live);
}

function choose(i) {
  camera = i;
  [...$('films').children].forEach((b, j) => {
    b.setAttribute('aria-checked', String(j === i));
    b.tabIndex = j === i ? 0 : -1;
  });
  film.load(looks[i].table, core.grain(i), core.halation(i));
  if (still) draw(0);
}

function ready(on) {
  $('cover').hidden = on;
  $('shutter').disabled = !on;
}

const TROUBLE = {
  NotAllowedError: 'The camera is blocked. Allow it in your browser’s site settings, or import a photo.',
  NotFoundError: 'No camera was found. You can still import a photo.',
  NotReadableError: 'Another app is using the camera. Close it and try again.',
};

function stop() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function open() {
  $('start').disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This page needs https to use the camera. You can still import a photo.');
    stop();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } },
    });
    const [track] = stream.getVideoTracks();
    facing = track.getSettings().facingMode ?? facing;
    track.onended = () => { stop(); if (!still) { ready(false); $('message').textContent = 'The camera stopped.'; } };
    video.srcObject = stream;
    await video.play();
    putStillAway();
    ready(true);
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    $('flip').textContent = 'Flip';
    $('flip').hidden = inputs.length < 2;
  } catch (error) {
    stop();
    putStillAway();
    ready(false);
    $('flip').hidden = true;
    $('message').textContent = TROUBLE[error.name] ?? error.message;
  } finally {
    $('start').disabled = false;
  }
}

function putStillAway() {
  still = null;
  $('shutter').setAttribute('aria-label', 'Take a photo');
}

function today() {
  const d = new Date();
  return $('date').getAttribute('aria-pressed') === 'true' ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : 0;
}

async function expose() {
  const s = source(), [w, h] = sizeOf(s), part = window_(w, h);
  const scale = Math.min(1, PHOTO_EDGE / Math.max(part.width, part.height));
  const width = Math.round(part.width * scale), height = Math.round(part.height * scale);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (mirrored()) { c.translate(width, 0); c.scale(-1, 1); }
  c.drawImage(s, part.x, part.y, part.width, part.height, 0, 0, width, height);
  const pixels = c.getImageData(0, 0, width, height).data;
  const name = CAMERAS[camera].id;

  $('blink').classList.remove('go');
  void $('blink').offsetWidth;
  $('blink').classList.add('go');
  say('Developing…');
  try {
    const jpeg = await develop(new Uint8Array(pixels.buffer), width, height, today());
    photos.push({ url: URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' })), name: `silverhour-${name}-${photos.length + 1}.jpg` });
    $('roll').style.backgroundImage = `url(${photos.at(-1).url})`;
    $('roll').disabled = false;
    say('Tap the photo to save it.');
  } catch (error) {
    say(error.message);
  }
}

async function press() {
  if (counting) { clearInterval(counting); counting = 0; $('count').textContent = ''; return; }
  if (!timer || still) return expose();
  let left = timer;
  $('count').textContent = left;
  counting = setInterval(() => {
    left -= 1;
    $('count').textContent = left || '';
    if (left) return;
    clearInterval(counting);
    counting = 0;
    if (stream) expose();
  }, 1000);
}

async function bring(file) {
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, PHOTO_EDGE / Math.max(picture.width, picture.height));
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.round(picture.width * scale), height: Math.round(picture.height * scale),
    });
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    still = canvas;
    stop();
    $('flip').textContent = 'Camera';
    $('flip').hidden = false;
    ready(true);
    $('shutter').setAttribute('aria-label', 'Develop this photo');
    draw(0);
    say('Pick a film, then press the shutter.');
  } catch {
    say('This file could not be opened as a photo.');
  }
}

function show(i) {
  shown = i;
  const p = photos[i];
  $('photo').src = p.url;
  $('photo').alt = `Photo ${i + 1} of ${photos.length}`;
  $('place').textContent = `${i + 1} / ${photos.length}`;
  $('save').href = p.url;
  $('save').download = p.name;
  $('older').disabled = i === 0;
  $('newer').disabled = i === photos.length - 1;
}

function wire() {
  CAMERAS.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.style.setProperty('--film', c.film);
    b.append(Object.assign(document.createElement('strong'), { textContent: c.name }), Object.assign(document.createElement('span'), { textContent: c.about }));
    b.addEventListener('click', () => choose(i));
    $('films').append(b);
  });
  $('films').addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!move) return;
    e.preventDefault();
    choose((camera + move + CAMERAS.length) % CAMERAS.length);
    $('films').children[camera].focus();
  });
  $('start').addEventListener('click', open);
  $('shutter').addEventListener('click', press);
  $('flip').addEventListener('click', () => {
    if (!still) facing = facing === 'user' ? 'environment' : 'user';
    open();
  });
  $('date').addEventListener('click', () => $('date').setAttribute('aria-pressed', String($('date').getAttribute('aria-pressed') !== 'true')));
  $('timer').addEventListener('click', () => {
    timer = TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length];
    const text = timer ? `${timer}s` : 'off';
    $('timer').querySelector('b').textContent = text;
    $('timer').classList.toggle('on', timer > 0);
    $('timer').setAttribute('aria-label', `Self-timer: ${text}`);
  });
  $('file').addEventListener('change', ({ target }) => { if (target.files[0]) bring(target.files[0]); target.value = ''; });
  $('roll').addEventListener('click', () => { show(photos.length - 1); $('viewer').showModal(); });
  $('older').addEventListener('click', () => show(shown - 1));
  $('newer').addEventListener('click', () => show(shown + 1));
  $('close').addEventListener('click', () => $('viewer').close());
}

try {
  wire();
  core = await loadCore('silverhour.wasm');
  film = new Film($('view'));
  looks = await Promise.all(CAMERAS.map(async ({ id }) => {
    const cube = new Uint8Array(await (await fetch(`looks/${id}.cube`)).arrayBuffer());
    return { cube, table: core.bakeLook(cube) };
  }));
  choose(0);
  document.body.dataset.ready = 'true';
  requestAnimationFrame(live);
} catch (error) {
  $('message').textContent = error.message;
  $('start').hidden = true;
}
