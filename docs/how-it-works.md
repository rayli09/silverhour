# How Silverhour works

## How a photo is developed

1. **Light.** The photo becomes linear light. Halation, mist, the vignette and the printed date are light too, so the film reacts to them.
2. **Film.** Each of three layers sees a little of the others' colour and answers along its own curve. Strong colours gain dye, which darkens them, and six hues then turn the way the stock turns them.
3. **Print.** Contrast, highlights, shadows, saturation and fade work on the result.
4. **Grain.** Soft clumps, partly shared between the layers, strongest in the midtones. They scale with the photo, so a preview and a full-size export match.

Steps 2 and 3 are worked out once for a 33×33×33 table, which the preview and the export both read.

## Layout

- `core/` is the film model. It has no access to files, the network or the screen, so every platform can share it.
- `art/` draws the icon, and models one of the camera pictures in 3D.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page. Its JavaScript draws the preview with WebGL 2, and a test compares that with the core.

To change a filter, edit its numbers in `core/src/filters.blood` and build.

## Deploying

Every push to `main` is built and tested on GitHub. A build that passes goes to the `site` branch, and Cloudflare serves that branch at [silverhour.rdotli.workers.dev](https://silverhour.rdotli.workers.dev).
