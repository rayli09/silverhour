# Silverhour

Film filters for your photos, written in [Blood](https://github.com/anomalyco/blood). Import photos, pick a film, adjust it, export. Everything runs in the browser and nothing is uploaded. No photo at hand? The start screen has six to try.

> Early days: tested in Chromium only. A Mac app is planned after the web app.

## Filters

| Filter | Like | Look |
| --- | --- | --- |
| Marigold | a Kodak Instamatic | Warm family snapshots with soft corners |
| Celadon | a Fuji rangefinder | Clean light and cool greens |
| Press | a Ricoh GR | Hard black and white for the street |
| Chrome | a Leica M | Slide film: deep reds, dark blue skies |
| Sunporch | an instant camera | A faded print in its white card |

These names say what a filter takes after. Silverhour has no connection to the companies: see [NOTICES.md](NOTICES.md).

## How a photo is developed

1. **Light.** The photo becomes linear light. Halation, mist, the vignette and the printed date are light too, so the film reacts to them.
2. **Film.** Each of three layers sees a little of the others' colour and answers along its own curve. Strong colours gain dye, which darkens them, and six hues then turn the way the stock turns them.
3. **Print.** Contrast, highlights, shadows, saturation and fade work on the result.
4. **Grain.** Soft clumps, partly shared between the layers, strongest in the midtones. They scale with the photo, so a preview and a full-size export match.

Steps 2 and 3 are worked out once for a 33×33×33 table, which the preview and the export both read.

## Layout

- `core/` is the film model. It has no access to files, the network or the screen, so every platform can share it.
- `art/` draws the camera picture that is modelled in 3D.
- `web/src/` is what the browser calls, compiled to WebAssembly. It also writes the JPEG.
- `web/site/` is the page. Its JavaScript draws the preview with WebGL 2, and a test compares that with the core.

To change a filter, edit its numbers in `core/src/filters.blood` and build.

## Develop

Needs Blood 0.0.26, Clang and `wasm-ld`. Blood is pre-alpha and breaks between releases, so the version is pinned in `workspace.blood`.

```sh
blood check && blood test && blood lint
web/build.sh
python3 -m http.server 8080 --directory web/dist
```

Then open `http://localhost:8080`.

To run the browser tests: `cd web/test && npm install && npx playwright install chromium && npm test`.

## License

[MIT](LICENSE). See [NOTICES.md](NOTICES.md) for the sample photos, the typeface and film names.
