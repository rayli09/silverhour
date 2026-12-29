// Runs the Blood core off the main thread, so the page never waits for it.
import { loadCore } from './core.js';
import { steady } from './steady.js';

const core = steady('silverhour.wasm').then(loadCore);
core.catch(() => {});

/** The photo turned a quarter `turns` times and made to fit `most` pixels on its longer side. */
async function open(file, turns, most) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, most / Math.max(image.width, image.height), Math.sqrt(48e6 / (image.width * image.height)));
  const w = Math.max(1, Math.round(image.width * scale)), h = Math.max(1, Math.round(image.height * scale));
  const [width, height] = turns % 2 ? [h, w] : [w, h];
  const c = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  // Clear parts of a PNG become paper, not black.
  c.fillStyle = '#fff';
  c.fillRect(0, 0, width, height);
  c.imageSmoothingQuality = 'high';
  c.translate(width / 2, height / 2);
  c.rotate(turns * Math.PI / 2);
  c.drawImage(image, -w / 2, -h / 2, w, h);
  const full = turns % 2 ? [image.height, image.width] : [image.width, image.height];
  image.close();
  return { pixels: new Uint8Array(c.getImageData(0, 0, width, height).data.buffer), width, height, full };
}

const jobs = {
  about: (core) => ({ cameras: core.cameras(), tile: core.grainTile() }),
  async open(core, file, turns, sizes) {
    const out = [];
    for (const most of sizes) {
      const photo = await open(file, turns, most);
      out.push({ ...photo, glow: core.glow(photo.pixels, photo.width, photo.height) });
    }
    return out;
  },
  table: (core, film, tweaks) => core.table(film, tweaks),
  stamp: (core, width, height, day) => core.stamp(width, height, day),
  cell: (core, width, height, size) => core.grainCell(width, height, size),
  async export(core, file, turns, most, { film, tweaks, day, frame }) {
    const { pixels, width, height } = await open(file, turns, most);
    return core.export(film, tweaks, pixels, width, height, day, frame);
  },
};

self.onmessage = async ({ data: { id, job, args } }) => {
  try {
    self.postMessage({ id, value: await jobs[job](await core, ...args) });
  } catch (error) {
    self.postMessage({ id, error: error.name === 'InvalidStateError' ? 'This file is not a photo the browser can open.' : error.message });
  }
};
