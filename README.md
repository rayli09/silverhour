# Silverhour

A vintage film camera for the web and macOS, written in [Blood](https://github.com/anomalyco/blood). Pick a camera, press the shutter, get a finished photo.

> Early days: only the shared film core exists so far. There is no app to run yet.

## Cameras

| Camera | Look |
| --- | --- |
| Everyday | Warm colour, fine grain |
| Night | Tungsten colour, red glow around lights |
| Street | Hard black and white, heavy grain |
| Instant | Soft contrast, light glow |

## Layout

`core/` holds the cameras and the film process: colour table, halation, then grain. It has no access to files, the network or the screen, so every platform can share it. It runs on the CPU and is the reference that the GPU shaders will have to match.

## Develop

Needs Blood 0.0.26. Blood is pre-alpha and breaks between releases, so the version is pinned in `core/package.blood`.

```sh
cd core
blood check
blood test
blood lint
```

## License

Code: [MIT](LICENSE). The colour tables in `core/looks/` come from other people's work: see [NOTICES.md](NOTICES.md).
