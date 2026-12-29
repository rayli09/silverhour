// Calls the Blood core. Its memory can move whenever it allocates, so views are made fresh each time.

/** The tweaks, in the order the core reads them. */
export const TWEAKS = ['strength', 'exposure', 'warmth', 'tint', 'contrast', 'highlights', 'shadows', 'saturation', 'fade',
  'grain', 'grainSize', 'halation', 'mist', 'vignette', 'leakStrength', 'dustAmount', 'blend', 'flash', 'softness'];
export const SIDE = 33;

const packed = (tweaks) => Float32Array.from(TWEAKS, (name) => tweaks[name]);

export async function loadCore(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;

  /** Puts `items` (arrays to pass, or byte counts to reserve) in the core's memory while `use` runs with where they are. */
  function borrow(items, use) {
    const held = [];
    try {
      for (const item of items) {
        const size = typeof item === 'number' ? item : item.byteLength;
        const at = e.blood_alloc(size, 16) >>> 0;
        if (at === 0) throw new Error('This photo needs more memory than the browser allows.');
        held.push([at, size]);
        if (typeof item !== 'number') new Uint8Array(e.memory.buffer, at, size).set(new Uint8Array(item.buffer, item.byteOffset, size));
      }
      return use(...held.map(([at]) => at));
    } finally {
      for (const [at, size] of held) e.blood_free(at, size);
    }
  }
  const copy = (at, size) => new Uint8Array(e.memory.buffer, at, size).slice();
  const floats = (at, count) => new Float32Array(e.memory.buffer, at, count).slice();
  const check = (code) => { if (code !== 0) throw new Error(`The film core refused this photo (${code}).`); };
  const lines = (list) => borrow([8192], (at) => new TextDecoder().decode(copy(at, list(at, 8192) >>> 0)).trimEnd().split('\n').map((l) => l.split('\t')));

  return {
    /** For each camera, the films it takes: `{ film, mono, slide, effects }`, with the one it comes with first. */
    cameras() {
      const all = [];
      for (const [camera, film, kind, look, ...fx] of lines(e.camera_list)) {
        const [grain, grainSize, halation, mist, vignette, flash, softness] = fx.map(Number);
        (all[camera] ??= []).push({ film: Number(film), mono: kind === 'mono', slide: look === 'slide', effects: { grain, grainSize, halation, mist, vignette, flash, softness } });
      }
      return all;
    },
    table(film, tweaks) {
      const t = packed(tweaks), count = SIDE ** 3 * 4;
      return borrow([t, count * 4], (a, out) => { check(e.bake_table(film, a, t.length, out, count)); return floats(out, count); });
    },
    grainTile: () => borrow([512 * 512 * 4], (out) => copy(out, e.grain_tile(out, 512 * 512 * 4) >>> 0)),
    grainCell: (width, height, size) => e.grain_cell(width, height, size),
    /** The light that spreads around in a photo, and in `soft` the photo without fine detail. */
    glow(pixels, width, height) {
      const map = (scale, make) => {
        const w = Math.ceil(width / scale), h = Math.ceil(height / scale), count = w * h * 4;
        return borrow([pixels, count * 4], (p, out) => {
          check(make(p, pixels.length, width, height, out, count));
          return { texels: floats(out, count), width: w, height: h, scale };
        });
      };
      return { ...map(e.glow_scale(width, height), e.glow_map), soft: map(e.soft_scale(width, height), e.soft_map) };
    },
    /** The light a leak adds, as a map like the glow's. */
    leak(film, kind, seed, width, height) {
      const scale = e.glow_scale(width, height), w = Math.ceil(width / scale), h = Math.ceil(height / scale), count = w * h * 4;
      return borrow([count * 4], (out) => { check(e.leak_light(film, kind, seed, width, height, out, count)); return { texels: floats(out, count), width: w, height: h, scale }; });
    },
    /** How much of each pixel dust covers, a byte for each. */
    dust(width, height, seed, amount) {
      return borrow([width * height], (out) => { check(e.dust_cover(width, height, seed, amount, out, width * height)); return copy(out, width * height); });
    },
    /** `pixels` with a second photo of the same size on the same piece of film. */
    expose(pixels, second, blend) {
      return borrow([pixels, second], (a, b) => { check(e.expose_twice(a, pixels.length, b, second.length, blend)); return copy(a, pixels.length); });
    },
    frameSize: (width, height, frame) => borrow([8], (at) => { check(e.frame_size(width, height, frame, at, 2)); return [...new Uint32Array(e.memory.buffer, at, 2)]; }),
    /** The frame alone, clear where the photo shows. `seed` picks the number of the picture and the rough edge. */
    frame(width, height, frame, film, seed) {
      const [w, h] = this.frameSize(width, height, frame), size = w * h * 4;
      return borrow([size], (out) => { check(e.frame_overlay(width, height, frame, film, seed, out, size)); return { pixels: copy(out, size), width: w, height: h }; });
    },
    frameShrink: (width, height, frame) => e.frame_shrink(width, height, frame),
    /** The date's light and the box it fills, or null when it doesn't fit. */
    stamp(width, height, day) {
      const box = borrow([16], (at) => (e.stamp_box(width, height, day, at, 4) ? [...new Uint32Array(e.memory.buffer, at, 4)] : null));
      if (!box) return null;
      const [left, top, right, bottom] = box, size = (right - left) * (bottom - top);
      return borrow([size], (out) => { check(e.stamp_mask(width, height, day, out, size)); return { box, mask: copy(out, size) }; });
    },
    develop(film, tweaks, pixels, width, height, day, leak = 0, seed = 0) {
      const t = packed(tweaks);
      return borrow([t, pixels], (a, p) => { check(e.develop_photo(film, a, t.length, p, pixels.length, width, height, day, leak, seed)); return copy(p, pixels.length); });
    },
    /** `bands` gives the photo's pixels a piece at a time, so a big one is never held twice. */
    export(film, tweaks, bands, width, height, day, frame, leak, seed) {
      const t = packed(tweaks), room = width * height * 4 + 65536;
      return borrow([t, room], (a, p) => {
        let at = p;
        for (const band of bands) { new Uint8Array(e.memory.buffer, at, band.length).set(band); at += band.length; }
        const size = e.export_photo(film, a, t.length, p, room, width, height, day, frame, leak, seed) >>> 0;
        if (size === 0) throw new Error('This photo could not be exported.');
        return copy(p, size);
      });
    },
  };
}

/** The settings of a camera with a film in it, before anyone changes them. */
export const defaults = (loaded) => ({
  strength: 1, exposure: 0, warmth: 0, tint: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, fade: 0, leakStrength: 0, dustAmount: 0, blend: 0, ...loaded.effects,
});
