"""Draws the Contax: a 1990 pocket camera in champagne titanium.

python3 art/contax.py out.png [width] [samples]
"""
import sys

from studio import *

titan = material("titanium", (0.5, 0.43, 0.34), 1, 0.36)
polished = material("polished", (0.62, 0.55, 0.45), 1, 0.17)
z = -0.45
slab((0, 0, 0), (11.9, 3.3, 6.5), titan, 1.3, 0.3)
# Seams above and below
for up in (2.02, -2.72):
    slab((0, 0, up), (11.92, 3.32, 0.04), black, 1.3, 0)
box((-3.95, -1.68, -0.35), (0.95, 0.16, 3.9), matte, 0.07)
# Lens: a square-shouldered plate, then two barrels
disc((0.35, -1.75, z), 2.35, 0.36, titan, round_=0.1)
ring((0.35, -1.93, z), 2.2, 0.05, polished)
disc((0.35, -2.1, z), 1.98, 0.6, black, round_=0.06)
disc((0.35, -2.5, z), 1.8, 0.7, titan, round_=0.07)
for i in range(72):
    a = i * math.pi / 36
    box((0.35 + math.sin(a) * 1.8, -2.5, z + math.cos(a) * 1.8), (0.05, 0.4, 0.05), polished, 0.01)
ring((0.35, -2.85, z), 1.66, 0.06, polished)
disc((0.35, -2.9, z), 1.52, 0.4, black, round_=0.05)
ring((0.35, -3.1, z), 1.42, 0.035, polished)
for i in range(5):
    ring((0.35, -3.16 + i * 0.012, z), 1.3 - i * 0.1, 0.035, black)
coated_glass((0.35, -3.13, z), 0.88)
# Finder and flash along the top
box((0.35, -1.66, 2.6), (2.15, 0.14, 0.86), black, 0.1)
box((0.35, -1.73, 2.6), (1.4, 0.08, 0.6), glass, 0.06)
box((0.35, -1.765, 2.6), (1.05, 0.04, 0.4), material("window", (0.08, 0.12, 0.2), 0.3, 0.05, coat=1), 0.03)
box((3.55, -1.66, 2.58), (2.1, 0.14, 0.94), polished, 0.1)
box((3.55, -1.72, 2.58), (1.86, 0.1, 0.74), material("flash", (0.85, 0.87, 0.88), 0.1, 0.25, coat=1, glow=(1, 1, 1, 0.12)), 0.06)
for i in range(9):
    box((2.75 + i * 0.2, -1.775, 2.58), (0.03, 0.03, 0.7), bright, 0.01)
disc((-2.0, -1.66, 2.6), 0.24, 0.12, black, round_=0.04)
disc((-2.0, -1.72, 2.6), 0.15, 0.06, material("lamp", (0.45, 0.02, 0.02), 0, 0.1, coat=1), round_=0.03)
# Dials on top
disc((-3.9, 0, 3.36), 0.62, 0.22, polished, "z", 0.06)
disc((-3.9, 0, 3.5), 0.42, 0.16, material("release", (0.62, 0.24, 0.05), 0.2, 0.25, coat=1), "z", 0.06)
disc((-2.0, 0, 3.36), 0.78, 0.26, polished, "z", 0.05)
for i in range(40):
    a = i * math.pi / 20
    box((-2.0 + math.sin(a) * 0.78, math.cos(a) * 0.78, 3.36), (0.05, 0.05, 0.2), titan, 0.01)
bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.07, location=(6.05, -0.1, 1.5), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.object, polished)
shoot(sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0]), look_at=(0.1, 0, 0.12), lens=80)
