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
- `app/` is the interface: the state, what each click and key does, and the page drawn from it. It uses [blood-web](https://github.com/anomalyco/blood-web), the web framework from Blood's makers. `app/page` writes the first screen into the page at build time, so it shows before the app has loaded.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page's script, for what the framework can't do yet: `app.js` opens photo files and downloads the results, `darkroom.js` runs the film core in a worker, and `film.js` draws the preview with WebGL 2. A test compares that drawing with the core.

The interface sends the script orders, such as `draw` or `save`, and the script reports back, such as `opened` or `saved`. `orders` in `app.js` and `heard` in `app/src/update.blood` list them.

blood-web is young and its makers warn that it will change, so it is pinned to one commit in `app/package.blood`. `web/site/blood-dom.js` is its browser half, copied from `js/blood-dom.min.js` at that commit. Update both together.

To change a filter, edit its numbers in `core/src/filters.blood` and build.

## Deploying

Every push to `main` is built and tested on GitHub. A build that passes goes to the `site` branch, and Cloudflare serves that branch at [silverhour.rdotli.workers.dev](https://silverhour.rdotli.workers.dev).
