<img src="art/icon.webp" alt="" width="160">

# Silverhour

Vintage film recipes for your photos: pick an old camera, load a film. It runs in your browser, and your photos never leave your device.

**[Open Silverhour](https://silverhour.rdotli.workers.dev)**

![A German moated castle in the Soft Portra look, with the nine classics on the left and the sliders on the right](art/screenshot.webp)

## The classics

Nine looks people think of when they hear "vintage", one tap each and shown on your own photo:

| Classic | Made with |
| --- | --- |
| Kodachrome | Leica M + Kodachrome 64 |
| Family album | Kodak Instamatic + Gold 200 |
| Soft Portra | Contax T2 + Portra 400 |
| Gritty Tri-X | Ricoh GR + Tri-X 400 |
| Neon night | Contax T2 + Vision3 500T |
| Fuji green | Fuji Rangefinder + Superia 400 |
| Faded instant | Instant Camera + Instax |
| Party flash | Kodak FunSaver + Max 800 |
| Y2K digicam | Canon IXUS + its CCD sensor |

## Cameras and films

Or make your own: pick a camera, then load a film. The camera brings its lens, and the film brings its color and grain. Then crop, straighten and adjust, add a flash, a light leak, dust, a second exposure or a frame, and save a JPEG at full size.

| Camera | Films |
| --- | --- |
| Kodak Instamatic | Gold 200, UltraMax 400, Portra 400, Ektar 100, Kodachrome 64 |
| Olympus Trip 35 | UltraMax 400, Gold 200, Superia 400, Ektachrome, HP5 Plus |
| Fuji Rangefinder | Pro 400H, Superia 400, Velvia 50, Provia 100F |
| Contax T2 | Portra 400, Ektar 100, Vision3 500T, Velvia 50, Tri-X 400 |
| Leica M | Kodachrome 64, Ektachrome, Portra 400, Tri-X 400, HP5 Plus |
| Ricoh GR | Tri-X 400, HP5 Plus, Vision3 500T, Superia 400 |
| Instant Camera | Instax, FP-100C |
| Kodak FunSaver | Max 800, UltraMax 400 |
| Canon IXUS | none, it has a CCD sensor |

Most films are modelled on measurements from the makers' own data sheets: how each layer sees light, how dark it turns, and the color of its dyes. [How it works](docs/how-it-works.md) has the details.

Silverhour has no connection to these companies.

## Run it

Silverhour is written in [Blood](https://github.com/anomalyco/blood), and so is its interface, with [blood-web](https://github.com/anomalyco/blood-web). You need Blood 0.0.26, Clang and `wasm-ld`.

```sh
web/build.sh
python3 -m http.server 8080 --directory web/dist
```

Then open `http://localhost:8080`. It's early: it is tested in Chromium and in Safari's engine.

To check a change, run `blood check && blood test && blood lint`. For the browser tests, run `npm install && npx playwright install chromium && npm test` in `web/test`. [How it works](docs/how-it-works.md) explains the film model and where things are.

## License

[MIT](LICENSE). The film data, the sample photos and the typeface are credited in [NOTICES.md](NOTICES.md).
