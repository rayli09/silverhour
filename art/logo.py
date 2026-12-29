"""Draws the flat logo for browser tabs, where the grains of the full icon (see icon.py) are too small to see."""
from pathlib import Path

SUN, SILVER, NIGHT = '#ff8a3d', '#d8d8d4', '#171717'
ACROSS, ROWS, GAP = 5, 3, 5

pitch = 200 / ACROSS
body = f'<rect x="-160" y="-160" width="320" height="320" rx="72" fill="{NIGHT}"/><g transform="scale(1.2)">'
body += f'<path d="M-100 {-GAP}A100 100 0 0 1 100 {-GAP}Z" fill="{SUN}"/><g fill="{SILVER}">'
for row in range(ROWS):
    radius, y = pitch * (.47 - .29 * row / (ROWS - 1)), GAP + pitch * (.47 + .84 * row)
    for i in range(ACROSS - row):
        body += f'<circle cx="{(i - (ACROSS - row - 1) / 2) * pitch:.1f}" cy="{y:.1f}" r="{radius:.1f}"/>'
icon = Path(__file__).parent.parent / 'web/site/icon.svg'
icon.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 320 320">{body}</g></g></svg>\n')
