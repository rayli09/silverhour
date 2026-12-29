# How Silverhour works

## How a photo is developed

1. **Light.** The photo becomes linear light. Halation, mist, the vignette and the printed date are light too, so the film reacts to them.
2. **Film.** The photo is first taken back to roughly the light the camera saw, because phones and cameras add contrast to what they save. Three layers each take in their part of it, hold each other back, and turn darker along their own curves. A negative is then printed on paper, which has curves of its own. Slides and instant film skip that step. The last sum is the dyes: how much light they let through at sixteen wavelengths, and what colour that is.
3. **Print.** Contrast, highlights, shadows, saturation and fade work on the result.
4. **Grain.** Soft clumps, partly shared between the layers. How strong they are at each colour comes from the density of the film and the contrast of its paper, at the strength real scans show. They scale with the photo, so a preview and a full-size export match.

Steps 2 and 3, and the strength of the grain, are worked out once for a 33×33×33 table, which the preview and the export both read.

## Where the films come from

`films/fit.py` reads the curves from the makers' data sheets, which two open projects have turned into numbers (see [NOTICES](../NOTICES.md)): how sensitive each layer is to each wavelength, how dark it gets, and the colour of its dyes. It boils each film down to a small table in `core/src/stocks.blood`.

Data sheets leave some things out: how strongly layers hold each other back, how hard a lab prints, how rough the grain looks once scanned, how far lights glow. For those we look at real scans.

### Matching real scans

Wikimedia Commons sorts about 1,000 scans by the film they were taken on. `films/measure.js` measures them there: how dark the blacks are, how bright the whites, which way shadows and lights lean, the colour of skies, leaves and reds, and the grain in flat areas. `films/scans.json` keeps only these numbers; no scan is in this repository.

Scans show other places than our photos, so we compare differences: scans against ordinary digital photos, and our films against the same photos without a film. `films/match.py` then finds small corrections that bring the two together and writes them to `films/matched.json`. A film with few photographers is corrected less. This halves the distance to the scans, on average. What stays open:

- Old slides on Commons are darker and bluer than ours. Some of that is age and scanning, so we don't follow it all the way.
- FP-100C has too few scans, so it isn't corrected. Instax has nine photographers, so its match is rough.
- 500T is matched to CineStill 800T, the same film without its black backing. That is where the red glow comes from. The grain is the smoother end of what scans show, because scanners add their own.
- The lenses are still set by eye.

To change a film, edit its line in `FILMS` in `films/fit.py` and run it. If its look changed much, run `films/match.py` first. To add one, also add it to `films()` and `stock_of()` in `core/src/cameras.blood`, and draw its roll with `art/rolls.py`. Cameras are in the same file.

## Recipes and links

A recipe is one line of text, such as `camera=leica&film=kodachrome-64&exposure=20&name=Greek summer`. It says the camera, the film and only what was changed by hand. The browser keeps saved recipes in this form, and a shared link carries it after the `#`, which browsers never send to a server.

Links are out there for good. Never change a key, an id or what a number means. New settings get a new key and are off unless a recipe names them; old versions skip keys they don't know. `app/src/recipe.blood` has both directions, and a test holds an old link.

## Layout

- `core/` is the film model. It has no access to files, the network or the screen, so every platform can share it.
- `films/` fits the films to their measurements and to real scans.
- `art/` draws the icon and the grain on the page, and models three of the cameras and all the film rolls in 3D.
- `app/` is the interface: the state, what each click and key does, and the page drawn from it. It uses [blood-web](https://github.com/anomalyco/blood-web), the web framework from Blood's makers. `app/page` writes the first screen into the page at build time, so it shows before the app has loaded.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page's script, for what the framework can't do yet: `app.js` opens photo files and downloads the results, `darkroom.js` runs the film core in a worker, and `film.js` draws the preview with WebGL 2. A test compares that drawing with the core.

[Design](design.md) says how the page should look.

The interface sends the script orders, such as `draw` or `save`, and the script reports back, such as `opened` or `saved`. `orders` in `app.js` and `heard` in `app/src/update.blood` list them.

The page is made to open on a weak signal. `web/build.sh` writes the first screen into the HTML and develops the sample photos ahead of time with the same core, so both show before any script has run. Files that stall are fetched again (`steady.js`), and what people press while the page loads is kept until it is ready. Each build's files sit in a folder of their own, which browsers can keep for good.

blood-web is young and its makers warn that it will change, so it is pinned to one commit in `app/package.blood`. `web/site/blood-dom.js` is its browser half, copied from `js/blood-dom.min.js` at that commit. Update both together.

## Deploying

Every push to `main` is built and tested on GitHub. A build that passes goes to the `site` branch, and Cloudflare serves that branch at [silverhour.rdotli.workers.dev](https://silverhour.rdotli.workers.dev).
