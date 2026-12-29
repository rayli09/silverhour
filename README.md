<picture>
  <source media="(prefers-color-scheme: dark)" srcset="art/logo-dark.svg">
  <img src="art/logo-light.svg" alt="Silverhour" width="360">
</picture>

Make your photos look like they came from an old camera. It runs in your browser, and your photos never leave your device.

![A Greek harbour in the Celadon filter, with the five cameras on the left and the sliders on the right](art/screenshot.webp)

## Cameras

| Filter | Like | Look |
| --- | --- | --- |
| Marigold | a Kodak Instamatic | Warm family snapshots with soft corners |
| Celadon | a Fuji rangefinder | Clean light and cool greens |
| Press | a Ricoh GR | Hard black and white for the street |
| Chrome | a Leica M | Slide film: deep reds, dark blue skies |
| Sunporch | an instant camera | A faded print in its white card |

Silverhour has no connection to these companies.

## Run it

Silverhour is written in [Blood](https://github.com/anomalyco/blood). You need Blood 0.0.26, Clang and `wasm-ld`.

```sh
web/build.sh
python3 -m http.server 8080 --directory web/dist
```

Then open `http://localhost:8080`. It's early: so far it has only been tested in Chromium.

To check a change, run `blood check && blood test && blood lint`. For the browser tests, run `npm install && npx playwright install chromium && npm test` in `web/test`. [How it works](docs/how-it-works.md) explains the film model and where things are.

## License

[MIT](LICENSE). The sample photos and the typeface are credited in [NOTICES.md](NOTICES.md).
