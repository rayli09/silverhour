// Calls the Blood core. Its memory can move whenever it allocates, so views are made fresh each time.

export async function loadCore(url) {
  const { instance } = await WebAssembly.instantiate(await (await fetch(url)).arrayBuffer(), {});
  const e = instance.exports;

  /** Puts `sizesOrBytes` in the core's memory while `use` runs with where they are. */
  function borrow(sizesOrBytes, use) {
    const held = [];
    try {
      for (const item of sizesOrBytes) {
        const length = typeof item === 'number' ? item : item.length;
        const at = e.blood_alloc(length, 16) >>> 0;
        if (at === 0) throw new Error('Not enough memory for this picture.');
        held.push([at, length]);
        if (typeof item !== 'number') new Uint8Array(e.memory.buffer, at, length).set(item);
      }
      return use(...held.map(([at]) => at));
    } finally {
      for (const [at, length] of held) e.blood_free(at, length);
    }
  }
  const copy = (at, length) => new Uint8Array(e.memory.buffer, at, length).slice();

  return {
    grain: (camera) => e.film_grain(camera),
    halation: (camera) => e.film_halation(camera),
    bakeLook(cube) {
      const size = 33 ** 3 * 4;
      return borrow([cube, size], (c, out) => {
        if (e.bake_look(c, cube.length, out, size) !== 0) throw new Error('This look could not be read.');
        return copy(out, size);
      });
    },
    developFrame(camera, cube, pixels, width, height) {
      return borrow([cube, pixels], (c, p) => {
        if (e.develop_frame(camera, c, cube.length, p, pixels.length, width, height) !== 0) throw new Error('This frame could not be developed.');
        return copy(p, pixels.length);
      });
    },
    takePhoto(camera, cube, pixels, width, height, date) {
      const room = pixels.length + 65536;
      return borrow([cube, pixels, room], (c, p, out) => {
        const length = e.take_photo(camera, c, cube.length, p, pixels.length, width, height, date, out, room) >>> 0;
        if (length === 0) throw new Error('This photo could not be developed.');
        return copy(out, length);
      });
    },
  };
}
