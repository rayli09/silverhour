"""Draws the Silverhour icon: light crossing in a pinhole, silver above and golden hour below. It is an hourglass too.

    pip install numpy scipy pillow
    python3 art/icon.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).parent.parent
SIZE = 1200
HALF_ANGLE = np.radians(37)
SILVER = [(0, '#fff6e2'), (.25, '#e8e6df'), (.65, '#a9b2b5'), (1, '#5d6a72')]
GOLD = [(0, '#fff6e2'), (.2, '#ffd98c'), (.5, '#ff9430'), (.8, '#ea4a1e'), (1, '#b3201f')]
NIGHT = [(0, '#2b1418'), (.6, '#1a0f14'), (1, '#0f0a0e')]


def light(color):
    """A hex colour as linear light."""
    return (np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / 255) ** 2.2


def ramp(at, stops):
    colors = np.array([light(c) for _, c in stops]) ** (1 / 2.2)
    return np.stack([np.interp(at, [p for p, _ in stops], colors[:, k]) for k in range(3)], -1) ** 2.2


def draw(reach, grain, round_=True):
    """The icon with rays of length `reach`, where the tile runs from -1 to 1. `grain` is how strong the film grain is."""
    rng = np.random.default_rng(7)
    y, x = (np.mgrid[0:SIZE, 0:SIZE] + .5) / SIZE * 2 - 1
    inside = lambda distance: np.clip(.5 - distance * SIZE / 2, 0, 1)
    blur = lambda image, by: np.stack([gaussian_filter(image[..., k], by * SIZE / 2, mode='nearest') for k in range(3)], -1)

    def noise(size):
        n = gaussian_filter(rng.standard_normal((SIZE, SIZE)), size)
        return n / n.std()

    far, angle = np.hypot(x, y), np.arctan2(abs(x), abs(y))
    rays = inside(np.maximum(far - reach, far * np.sin(np.clip(angle - HALF_ANGLE, -1.5, 1.5))))[..., None]
    silver = ramp(far / reach, SILVER) * rays * (y < 0)[..., None]
    gold = ramp(far / reach, GOLD) * rays * (y >= 0)[..., None]
    # Bright light spreads through film, and comes back red.
    halo = blur(gold, .09) * [.75, .19, .075] + blur(silver, .08) * [.175, .21, .26]
    pinhole = np.exp(-(far / .05) ** 2) * 1.2 + np.exp(-(far / .16) ** 1.3) * .35
    image = ramp(far / 1.3, NIGHT) * (1 - rays) + silver + gold + halo * (1 - .8 * rays) + pinhole[..., None] * light('#ffd9a0')

    # Grain is strongest in the midtones, and a little different in each colour.
    seen = np.clip(image, 0, 1) ** (1 / 2.2)
    tone = np.clip((image @ [.3, .59, .11]), 0, 1) ** (1 / 2.2)
    amount = grain * (.35 + 1.3 * np.sqrt(np.clip(tone * (1.05 - tone), 0, 1)))
    shared = .8 * noise(1.5) + .45 * noise(3.9)
    seen += amount[..., None] * np.stack([.75 * shared + .25 * noise(1.5) for _ in range(3)], -1)

    corner = .44
    edge = np.hypot(np.maximum(abs(x) - 1 + corner, 0), np.maximum(abs(y) - 1 + corner, 0)) - corner
    alpha = inside(edge) if round_ else np.ones_like(x)
    pixels = np.concatenate([np.clip(seen, 0, 1), alpha[..., None]], -1)
    return Image.fromarray((pixels * 255 + .5).astype('uint8'), 'RGBA')


def save(image, path, size, **how):
    image.resize((size, size), Image.LANCZOS).save(ROOT / path, **how)


save(draw(.72, .055), 'art/icon.webp', 1024, quality=92)
save(draw(.8, .02), 'web/site/logo.webp', 96, quality=95)
# Phones round the corners themselves.
save(draw(.72, .04, round_=False).convert('RGB'), 'web/site/icon.png', 180, optimize=True)

# Browser tabs get plain shapes, drawn larger.
a, b = 88 * np.sin(HALF_ANGLE), 88 * np.cos(HALF_ANGLE)
stops = lambda ramp_: ''.join(f'<stop offset="{at}" stop-color="{color}"/>' for at, color in ramp_)
gradient = lambda name, ramp_: f'<radialGradient id="{name}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="120">{stops(ramp_)}</radialGradient>'
(ROOT / 'web/site/icon.svg').write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -100 200 200">{gradient("s", SILVER)}{gradient("g", GOLD)}'
    f'<rect x="-100" y="-100" width="200" height="200" rx="44" fill="{NIGHT[1][1]}"/>'
    f'<path d="M0 0L{-a:.1f} {-b:.1f}A88 88 0 0 1 {a:.1f} {-b:.1f}Z" fill="url(#s)"/>'
    f'<path d="M0 0L{a:.1f} {b:.1f}A88 88 0 0 1 {-a:.1f} {b:.1f}Z" fill="url(#g)"/></svg>\n')
