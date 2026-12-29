"""Draws the Silverhour logo: a sun going down into silver grain.

    pip install fonttools brotli
    python3 art/logo.py
"""
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).parent.parent
SUN, SILVER, NIGHT = '#ff8a3d', '#d8d8d4', '#171717'


def mark(across, rows, silver):
    """The sun with radius 100 around 0,0. The first row holds `across` grains, and each row below holds one fewer."""
    pitch, gap = 200 / across, 5
    out = [f'<path d="M-100 {-gap}A100 100 0 0 1 100 {-gap}Z" fill="{SUN}"/>', f'<g fill="{silver}">']
    for row in range(rows):
        radius, y = pitch * (.47 - .29 * row / (rows - 1)), gap + pitch * (.47 + .84 * row)
        for i in range(across - row):
            out.append(f'<circle cx="{(i - (across - row - 1) / 2) * pitch:.1f}" cy="{y:.1f}" r="{radius:.1f}"/>')
    return ''.join(out) + '</g>'


def word(text, size, ink):
    """`text` as outlines, so it looks the same without the font. Returns the drawing and its width."""
    font = instantiateVariableFont(TTFont(ROOT / 'web/site/font/geist.woff2'), {'wght': 560})
    glyphs, names, scale = font.getGlyphSet(), font.getBestCmap(), size / font['head'].unitsPerEm
    pen, x = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')), 0
    for letter in text:
        glyph = glyphs[names[ord(letter)]]
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        x += glyph.width * scale - size * .02
    return f'<path d="{pen.getCommands()}" fill="{ink}"/>', x


def save(path, box, body):
    (ROOT / path).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">{body}</svg>\n')


tile = f'<rect x="-160" y="-160" width="320" height="320" rx="72" fill="{NIGHT}"/>'
save('art/logo.svg', '-160 -160 320 320', tile + mark(7, 4, SILVER))
# Fewer, larger grains, so they survive in a browser tab.
save('web/site/icon.svg', '-160 -160 320 320', tile + f'<g transform="scale(1.2)">{mark(5, 3, SILVER)}</g>')
save('web/site/mark.svg', '-102 -106 204 204', mark(5, 3, SILVER))
for name, ink, silver in [('dark', '#ededed', SILVER), ('light', '#171717', '#a6a6a1')]:
    letters, width = word('Silverhour', 150, ink)
    save(f'art/logo-{name}.svg', f'-104 -108 {264 + width:.0f} 212', mark(7, 4, silver) + f'<g transform="translate(152 50)">{letters}</g>')
