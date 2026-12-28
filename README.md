# Silverhour

A vintage film camera for the web and macOS, written in [Blood](https://github.com/anomalyco/blood). Pick a camera, press the shutter, get a finished photo.

> Early days: the web app works in Chromium with a simulated camera. Safari and real phones are untested, and the Mac app comes next.

## Cameras

| Camera | Look |
| --- | --- |
| Everyday | Warm colour, fine grain |
| Night | Tungsten colour, red glow around lights |
| Street | Hard black and white, heavy grain |
| Instant | Soft contrast, light glow |

Every camera can print the date in the corner. You can also import a photo and develop it. Photos stay on your device: nothing is uploaded.

## Layout

- `core/` holds the cameras and the film process: colour table, halation, grain, date and frame. It has no access to files, the network or the screen, so every platform can share it.
- `web/src/` is what the browser calls, compiled to WebAssembly. It develops and encodes each photo.
- `web/site/` is the page. Its JavaScript opens the camera and draws the live view with WebGL 2, which a test compares with the core.

## Develop

Needs Blood 0.0.26, Clang and `wasm-ld`. Blood is pre-alpha and breaks between releases, so the version is pinned in `workspace.blood`.

```sh
blood check && blood test && blood lint
web/build.sh
python3 -m http.server 8080 --directory web/dist
```

Then open `http://localhost:8080`. Browsers only allow the camera on `localhost` or over https.

To run the browser tests: `cd web/test && npm install && npx playwright install chromium && npm test`.

## License

Code: [MIT](LICENSE). The colour tables in `core/looks/` come from other people's work: see [NOTICES.md](NOTICES.md).
