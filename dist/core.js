// Calls the Blood core. Its memory can move whenever it allocates, so views are made fresh each time.

/** The tweaks, in the order the core reads them. */
export const TWEAKS = ['strength', 'exposure', 'warmth', 'tint', 'contrast', 'highlights', 'shadows', 'saturation', 'fade',
  'grain', 'grainSize', 'halation', 'mist', 'vignette'];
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
    filters: () => lines(e.filter_list).map(([id, name, camera, note, kind, frame, ...fx]) => {
      const [grain, grainSize, halation, mist, vignette] = fx.map(Number);
      return { id, name, camera, note, mono: kind === 'mono', frame: Number(frame), effects: { grain, grainSize, halation, mist, vignette } };
    }),
    frames: () => lines(e.frame_list).map((line) => {
      const [side, bottom, ...card] = line.map(Number);
      return { side, bottom, card };
    }),
    table(filter, tweaks) {
      const t = packed(tweaks), count = SIDE ** 3 * 4;
      return borrow([t, count * 4], (a, out) => { check(e.bake_table(filter, a, t.length, out, count)); return floats(out, count); });
    },
    grainTile: () => borrow([512 * 512 * 4], (out) => copy(out, e.grain_tile(out, 512 * 512 * 4) >>> 0)),
    grainCell: (width, height, size) => e.grain_cell(width, height, size),
    glow(pixels, width, height) {
      const scale = e.glow_scale(width, height), w = Math.ceil(width / scale), h = Math.ceil(height / scale), count = w * h * 4;
      return borrow([pixels, count * 4], (p, out) => {
        check(e.glow_map(p, pixels.length, width, height, out, count));
        return { texels: floats(out, count), width: w, height: h, scale };
      });
    },
    /** The date's light and the box it fills, or null when it doesn't fit. */
    stamp(width, height, day) {
      const box = borrow([16], (at) => (e.stamp_box(width, height, day, at, 4) ? [...new Uint32Array(e.memory.buffer, at, 4)] : null));
      if (!box) return null;
      const [left, top, right, bottom] = box, size = (right - left) * (bottom - top);
      return borrow([size], (out) => { check(e.stamp_mask(width, height, day, out, size)); return { box, mask: copy(out, size) }; });
    },
    develop(filter, tweaks, pixels, width, height, day) {
      const t = packed(tweaks);
      return borrow([t, pixels], (a, p) => { check(e.develop_photo(filter, a, t.length, p, pixels.length, width, height, day)); return copy(p, pixels.length); });
    },
    export(filter, tweaks, pixels, width, height, day, frame) {
      const t = packed(tweaks), room = Math.ceil(pixels.length * 0.75) + 65536;
      return borrow([t, pixels, room], (a, p, out) => {
        const size = e.export_photo(filter, a, t.length, p, pixels.length, width, height, day, frame, out, room) >>> 0;
        if (size === 0) throw new Error('This photo could not be exported.');
        return copy(out, size);
      });
    },
  };
}

/** A filter's own settings, before anyone changes them. */
export const defaults = (filter) => ({
  strength: 1, exposure: 0, warmth: 0, tint: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, fade: 0, ...filter.effects,
});
