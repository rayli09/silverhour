// Develops photos off the main thread, so the live view keeps moving.
import { loadCore } from './core.js';

const core = loadCore('silverhour.wasm');

self.onmessage = async ({ data }) => {
  const { id, camera, cube, pixels, width, height, date } = data;
  try {
    const jpeg = (await core).takePhoto(camera, cube, pixels, width, height, date);
    self.postMessage({ id, jpeg }, [jpeg.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
