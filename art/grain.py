"""Draws web/site/grain.webp, the film grain on the page. It repeats without a seam. Needs numpy and Pillow."""
from pathlib import Path

import numpy as np
from PIL import Image

SIDE = 128
DARK, LIGHT = 28, 7  # How strong the specks are, out of 255. Light ones stand out more on a dark page.

noise = np.random.default_rng(1228).normal(size=(SIDE, SIDE))
# Soft clumps a little over a pixel wide. Rolling wraps around, so the edges meet.
soft = noise + .3 * sum(np.roll(noise, step, axis) for step in (-1, 1) for axis in (0, 1))
soft /= soft.std()
# White and black specks on nothing, so it needs no blending on a phone.
light = np.where(soft > 0, 255, 0)
alpha = np.abs(soft) * np.where(soft > 0, LIGHT, DARK)
picture = np.dstack([light, light, light, alpha]).astype(np.uint8)
Image.fromarray(picture, "RGBA").save(Path(__file__).parent.parent / "web/site/grain.webp", quality=50, alpha_quality=90, method=6)
