# How Silverhour works

## How a photo is developed

1. **Light.** The photo becomes linear light. A soft lens blurs it a little, most at the edges, and a flash lights the middle. Halation, mist, the vignette and the printed date are light too, so the film reacts to them. So are light leaks, and the second photo of a double exposure.
2. **Film.** The photo is first taken back to roughly the light the camera saw, because phones and cameras add contrast to what they save. Three layers each take in their part of it, hold each other back, and turn darker along their own curves. A negative is then printed on paper, which has curves of its own. Slides and instant film skip that step. The last sum is the dyes: how much light they let through at sixteen wavelengths, and what colour that is.
3. **Print.** Contrast, highlights, shadows, saturation and fade work on the result.
4. **Grain.** Soft clumps, partly shared between the layers. How strong they are at each colour comes from the density of the film and the contrast of its paper, at the strength real scans show. They scale with the photo, so a preview and a full-size export match.
5. **Dust and frame.** Dust, hairs and scratches lie on the finished picture, and the frame goes around it.

Steps 2 and 3, and the strength of the grain, are worked out once for a 33×33×33 table, which the preview and the export both read.

## Effects and frames

- **Flash** lights what is in the middle and near, and lets the surroundings go dark. A photo doesn't say how far away things are, so the fall-off follows the distance from the middle.
- **Light leaks** (`leak.blood`) are a soft map of extra light, added before the film sees it. Light mostly gets in through the back of the film, where red comes through first, so a leak is red at its edge and turns orange, yellow and white where it is strong. Each film does that in its own way. Instant film has a black back, so its leaks are paler. The five kinds are the camera's door, a corner, a slit, the holes along the film's edge, and the start of the roll.
- **Double exposure** (`double.blood`) adds the light of two photos, each exposed for less time. The second photo shows most where the first is dark, as it does in a camera.
- **Dust** (`dust.blood`) is white on films that are printed, because dust on a negative holds light back, and dark on slides. Scratches run along the film, the way it is wound.
- **Frames** (`frame.blood`) use the real sizes of 35 mm film: a hole every 4.75 mm, and a slide mount of 50 by 50 mm around a picture of 24 by 36.

The shapes are drawn by us and set by eye. A seed, one number for each photo, decides where leaks and dust fall, so a preview, an export and a shared recipe show the same.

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
- Max 800 isn't matched to scans. It starts from the data sheet of Portra 800, with more contrast and warmth by eye.
- "CCD sensor" is no film. It is a small model of a digital camera from 2003, set by eye: skies and shadows that clip early, strong color, a slightly cool cast and noise in the dark.

### The classics

A film alone, even an accurate one, looks modest. What people remember is also the lab's print, the faded album and the cheap lens. The nine classics (`samples` in `app/src/model.blood`) add those to a camera and film with the same sliders anyone can move. They are set by eye, on purpose stronger than the scans, and are ordinary recipes.

To change a film, edit its line in `FILMS` in `films/fit.py` and run it. If its look changed much, run `films/match.py` first. To add one, also add it to `films()` and `stock_of()` in `core/src/cameras.blood`, and draw its roll with `art/rolls.py`. Cameras are in the same file.

## Recipes and links

A recipe is one line of text, such as `camera=leica&film=kodachrome-64&exposure=20&name=Greek summer`. It says the camera, the film and only what was changed by hand. The browser keeps saved recipes in this form, and a shared link carries it after the `#`, which browsers never send to a server.

`date=1` prints the date the photo was taken, not a fixed one.

Links are out there for good. Never change a key, an id or what a number means. New settings get a new key and are off unless a recipe names them; old versions skip keys they don't know. `app/src/recipe.blood` has both directions, and a test holds an old link.

## Layout

- `core/` is the film model. It has no access to files, the network or the screen, so every platform can share it.
- `films/` fits the films to their measurements and to real scans.
- `art/` draws the icon and the grain on the page, and models five of the cameras and all the film rolls in 3D.
- `app/` is the interface: the state, what each click and key does, and the page drawn from it. It uses [blood-web](https://github.com/anomalyco/blood-web), the web framework from Blood's makers. `app/page` writes the first screen into the page at build time, so it shows before the app has loaded.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page's script, for what the framework can't do yet: `app.js` opens photo files and downloads the results, `darkroom.js` runs the film core in a worker, and `film.js` draws the preview with WebGL 2. A test compares that drawing with the core.

[Design](design.md) says how the page should look.

The interface sends the script orders, such as `draw` or `save`, and the script reports back, such as `opened` or `saved`. `orders` in `app.js` and `heard` in `app/src/update.blood` list them.

The page is made to open on a weak signal. `web/build.sh` writes the first screen into the HTML and develops the sample photos ahead of time with the same core, so both show before any script has run. Files that stall are fetched again (`steady.js`), and what people press while the page loads is kept until it is ready. Each build's files sit in a folder of their own, which browsers can keep for good.

blood-web is young and its makers warn that it will change, so it is pinned to one commit in `app/package.blood`. `web/site/blood-dom.js` is its browser half, copied from `js/blood-dom.min.js` at that commit. Update both together.

## Deploying

Every push to `main` is built and tested on GitHub. A build that passes goes to the `site` branch, and Cloudflare serves that branch at [silverhour.rdotli.workers.dev](https://silverhour.rdotli.workers.dev).
