# Notices

The films are Silverhour's own models, fitted to measurements the makers published on their data sheets. Two projects read those charts and turned them into numbers. Silverhour uses their numbers, changed by `films/fit.py`, and none of their code:

- [spectral_film_lut](https://github.com/JanLohse/spectral_film_lut) at `dd6b3ff`, Copyright (c) 2026 Jan Lohse, under the [MIT License](licenses/spectral_film_lut.txt): all films but the ones below, the colour papers, and the sensitivity of Tri-X.
- [Fixer](https://github.com/AllastorV/Fixer) at `da3d978`, Copyright 2026 Alp Cavas, under the [Apache License 2.0](licenses/Fixer.txt): Ektachrome, HP5 Plus, the curve of Tri-X, and the black and white paper.

Small corrections come from measuring scans on Wikimedia Commons. Only the measurements are here, no scan or part of one. The photos the films are tried on are from [wikimedia-commons-fp-set](https://github.com/waitblock/wikimedia-commons-fp-set) (CC0).

They approximate how a film looks. No maker supplied, checked or endorses them. [How it works](docs/how-it-works.md) says which parts are set by eye.

Kodak, Fuji, Ilford, Olympus, Contax, Leica, Ricoh, Canon and the names of their cameras and films belong to their owners. They say what a look takes after and don't imply endorsement.

The pictures of cameras and films are illustrations without logos, not product photos. The Kodak, Olympus, Contax and Canon cameras, all film rolls and the memory card are modelled in `art/`, with labels of our own design. The other cameras come from [OpenDazz](https://github.com/rayli09/open-dazz) (MIT, Copyright (c) 2026 Ray Li).

The sample photos show places in Europe. They are Wikimedia Commons featured pictures dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), taken from [wikimedia-commons-fp-set](https://github.com/waitblock/wikimedia-commons-fp-set), then cropped and made smaller:

| Photo | Source |
| --- | --- |
| Montmartre, Paris, by Pierre Blaché | [Restaurants, Place du Tertre](https://commons.wikimedia.org/wiki/File:Restaurants,_Place_du_Tertre,_Paris_30_September_2019.jpg) |
| Karystos, Greece | [Bourtzi castle harbour](https://commons.wikimedia.org/wiki/File:Bourtzi_castle_harbour_Karystos_Euboea_Greece.jpg) |
| Tiber, Rome | [Sant'Angelo bridge, dusk](https://commons.wikimedia.org/wiki/File:Sant%27Angelo_bridge,_dusk,_Rome,_Italy.jpg) |
| Viborg, Denmark | [Les Parapluies de Viborg](https://commons.wikimedia.org/wiki/File:Les_Parapluies_de_Viborg.jpg) |
| Bernina Pass, Switzerland | [Berninabahn im Winter](https://commons.wikimedia.org/wiki/File:Berninabahn_zwischen_Lagalb_und_Ospizio_Bernina_im_Winter.jpg) |
| Mespelbrunn, Germany | [Wasserschloss Mespelbrunn](https://commons.wikimedia.org/wiki/File:Wasserschloss_Mespelbrunn,_6.jpg) |
| Børsen, Copenhagen | [Børsen](https://commons.wikimedia.org/wiki/File:B%C3%B8rsen_Copenhagen_Denmark.jpg) |
| Abbotsford, Scotland, by Michael D Beckwith | [Abbotsford House study room](https://commons.wikimedia.org/wiki/File:Abbotsford_House_Study_Room.jpg) |
| Arc de Triomphe, Paris, by Wilfredor | [Arc de Triomphe at night](https://commons.wikimedia.org/wiki/File:Arc_de_Triomphe_de_l%27%C3%89toile_at_night_vertical_fix.jpg) |

The page uses the [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk) typeface under the [SIL Open Font License](licenses/FamiljenGrotesk-OFL.txt). The labels on the film rolls use [Geist](https://github.com/vercel/geist-font) under the [same license](licenses/Geist-OFL.txt).

The interface is built with [blood-web](https://github.com/anomalyco/blood-web) under the [MIT License](licenses/blood-web.txt). `web/site/blood-dom.js` is a copy of its browser runtime.
