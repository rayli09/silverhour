// Runs the Blood core off the main thread, so the page never waits for it.
import { loadCore } from './core.js';
import { steady } from './steady.js';

const core = steady('silverhour.wasm').then(loadCore);
core.catch(() => {});

/** The last photo that was read. Reading a big one takes a phone a while, and each new crop starts from it. */
let kept = {};
async function read(file) {
  if (kept.file !== file) {
    kept.image?.close();
    kept = {};
    kept = { image: await createImageBitmap(file), file };
  }
  return kept.image;
}
function forget() {
  kept.image?.close();
  kept = {};
}
/** Bigger photos than this are not kept, to leave a phone some memory. */
const KEEP = 25e6;

/** The size of the part of `image` that `shape` keeps, made to fit `most` pixels on its longer side. */
function sizeOf(image, { turns, width, height }, most) {
  const [w, h] = turns % 2 ? [image.height, image.width] : [image.width, image.height], wide = w * width, high = h * height;
  const scale = Math.min(1, most / Math.max(wide, high), Math.sqrt(48e6 / (wide * high)));
  return { w, h, wide, high, width: Math.max(1, Math.round(wide * scale)), height: Math.max(1, Math.round(high * scale)) };
}
/** That part's pixels, a band at a time: phones limit how big a canvas can be. `size` is from `sizeOf`. */
function* bandsOf(image, { turns, tilt, x, y }, size) {
  const { width, height } = size, most = Math.min(height, Math.max(1, Math.floor(4e6 / width)));
  let c, tall = 0;
  for (let top = 0; top < height; top += most) {
    if (tall !== Math.min(most, height - top)) {
      tall = Math.min(most, height - top);
      c = new OffscreenCanvas(width, tall).getContext('2d', { willReadFrequently: true });
      c.imageSmoothingQuality = 'high';
      // Clear parts of a PNG become paper, not black.
      c.fillStyle = '#fff';
    }
    c.resetTransform();
    c.fillRect(0, 0, width, tall);
    c.translate(width / 2, height / 2 - top);
    c.scale(width / size.wide, height / size.high);
    c.translate(-x * size.w, -y * size.h);
    c.rotate(tilt + turns * Math.PI / 2);
    c.drawImage(image, -image.width / 2, -image.height / 2);
    yield new Uint8Array(c.getImageData(0, 0, width, tall).data.buffer);
  }
  c.canvas.width = 0;
}

/** The biggest second photo that is kept whole. Two big ones at once are too much for a phone. */
const SECOND = 16e6;
/** The middle of a second photo in the shape of the first, `width` by `height`, a band at a time like the first. */
function* secondOf(image, width, height) {
  const wide = Math.min(image.width, image.height * width / height), high = Math.min(image.height, image.width * height / width);
  yield* bandsOf(image, { turns: 0, tilt: 0, x: 0, y: 0 }, { w: image.width, h: image.height, wide, high, width, height });
}
function gather(bands, width, height) {
  const pixels = new Uint8Array(width * height * 4);
  let at = 0;
  for (const band of bands) { pixels.set(band, at); at += band.length; }
  return pixels;
}
/** The double exposure on screen: both photos, in each size. */
let pair = [];

const jobs = {
  about: (core) => ({ cameras: core.cameras(), tile: core.grainTile() }),
  /** The part of a photo that `shape` keeps, once for each size. */
  async open(core, file, shape, sizes) {
    const image = await read(file), full = [image.width, image.height];
    const out = sizes.map((most) => {
      const size = sizeOf(image, shape, most), { width, height } = size, pixels = gather(bandsOf(image, shape, size), width, height);
      return { pixels, width, height, full, glow: core.glow(pixels, width, height) };
    });
    if (image.width * image.height > KEEP) forget();
    return out;
  },
  forget,
  table: (core, film, tweaks) => core.table(film, tweaks),
  stamp: (core, width, height, day) => core.stamp(width, height, day),
  cell: (core, width, height, size) => core.grainCell(width, height, size),
  leak: (core, film, kind, seed, width, height) => core.leak(film, kind, seed, width, height),
  dust: (core, width, height, seed, amount) => core.dust(width, height, seed, amount),
  frame: (core, width, height, frame, film, seed) => core.frame(width, height, frame, film, seed),
  /** Fits a second photo to each of `firsts`, which are the same photo in different sizes. */
  async second(core, file, firsts) {
    const image = await createImageBitmap(file);
    pair = firsts.map(({ pixels, width, height }) => ({ width, height, first: pixels, second: gather(secondOf(image, width, height), width, height) }));
    image.close();
    return pair.map(({ second }) => second);
  },
  /** The glow of the last double exposure, in each size. */
  glows: (core, blend) => pair.map(({ width, height, first, second }) => core.glow(core.expose(first, second, blend), width, height)),
  async export(core, file, shape, most, { film, tweaks, day, frame, leak, seed }, other) {
    let second = other && await createImageBitmap(other);
    if (second && second.width * second.height > SECOND) {
      const k = Math.sqrt(SECOND / (second.width * second.height)), big = second;
      second = await createImageBitmap(big, { resizeWidth: Math.round(big.width * k), resizeHeight: Math.round(big.height * k), resizeQuality: 'high' });
      big.close();
    }
    const image = await read(file);
    let size = sizeOf(image, shape, most);
    const k = core.frameShrink(size.width, size.height, frame);
    if (k < 1) size = sizeOf(image, shape, Math.floor(Math.max(size.width, size.height) * k));
    // Once its pixels are read, the photo itself makes room for the work on them.
    function* pixels() {
      const over = second && secondOf(second, size.width, size.height);
      for (const band of bandsOf(image, shape, size)) yield over ? core.expose(band, over.next().value, tweaks.blend) : band;
      second?.close();
      forget();
    }
    return core.export(film, tweaks, pixels(), size.width, size.height, day, frame, leak, seed);
  },
};

self.onmessage = async ({ data: { id, job, args } }) => {
  try {
    self.postMessage({ id, value: await jobs[job](await core, ...args) });
  } catch (error) {
    self.postMessage({ id, error: error.name === 'InvalidStateError' ? 'This file is not a photo the browser can open.' : error.message });
  }
};
