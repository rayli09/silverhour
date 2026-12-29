# How Silverhour works

## How a photo is developed

1. **Light.** The photo becomes linear light. Halation, mist, the vignette and the printed date are light too, so the film reacts to them.
2. **Film.** The photo is first taken back to roughly the light the camera saw, because phones and cameras add contrast to what they save. Three layers each take in their part of it, hold each other back, and turn darker along their own curves. A negative is then printed on paper, which has curves of its own. Slides and instant film skip that step. The last sum is the dyes: how much light they let through at sixteen wavelengths, and what colour that is.
3. **Print.** Contrast, highlights, shadows, saturation and fade work on the result.
4. **Grain.** Soft clumps, partly shared between the layers. How strong they are at each colour comes from the film's granularity and the contrast of its paper. They scale with the photo, so a preview and a full-size export match.

Steps 2 and 3, and the strength of the grain, are worked out once for a 33×33×33 table, which the preview and the export both read.

## Where the films come from

`films/fit.py` reads the curves from the makers' data sheets, which two open projects have turned into numbers (see [NOTICES](../NOTICES.md)): how sensitive each layer is to each wavelength, how dark it gets, and the colour of its dyes. It boils each film down to a small table in `core/src/stocks.blood`.

Data sheets leave some things out. How strongly layers hold each other back, how hard a lab prints, a slight lean in the shadows or highlights, and how far lights glow are set by eye. So is the grain of the films whose makers don't publish a granularity: Kodak's colour negatives, HP5 and instant film. The splitting of a colour negative's dyes starts from the ones Kodak published for Vision3 250D. The lenses are set by eye too.

To change a film, edit its line in `FILMS` in `films/fit.py` and run it. To add one, also add it to `films()` and `stock_of()` in `core/src/cameras.blood`, and draw its roll with `art/rolls.py`. Cameras are in the same file.

## Layout

- `core/` is the film model. It has no access to files, the network or the screen, so every platform can share it.
- `films/` fits the films to their measurements.
- `art/` draws the icon, and models three of the cameras and all the film rolls in 3D.
- `app/` is the interface: the state, what each click and key does, and the page drawn from it. It uses [blood-web](https://github.com/anomalyco/blood-web), the web framework from Blood's makers. `app/page` writes the first screen into the page at build time, so it shows before the app has loaded.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page's script, for what the framework can't do yet: `app.js` opens photo files and downloads the results, `darkroom.js` runs the film core in a worker, and `film.js` draws the preview with WebGL 2. A test compares that drawing with the core.

The interface sends the script orders, such as `draw` or `save`, and the script reports back, such as `opened` or `saved`. `orders` in `app.js` and `heard` in `app/src/update.blood` list them.

The page is made to open on a weak signal. `web/build.sh` writes the first screen into the HTML and develops the sample photos ahead of time with the same core, so both show before any script has run. Files that stall are fetched again (`steady.js`), and what people press while the page loads is kept until it is ready. Each build's files sit in a folder of their own, which browsers can keep for good.

blood-web is young and its makers warn that it will change, so it is pinned to one commit in `app/package.blood`. `web/site/blood-dom.js` is its browser half, copied from `js/blood-dom.min.js` at that commit. Update both together.

## Deploying

Every push to `main` is built and tested on GitHub. A build that passes goes to the `site` branch, and Cloudflare serves that branch at [silverhour.rdotli.workers.dev](https://silverhour.rdotli.workers.dev).
