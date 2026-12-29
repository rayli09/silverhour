"""Draws the IXUS: a digital camera from the early 2000s, a small steel box with rounded ends.

python3 art/ixus.py out.png [width] [samples]
"""
import sys

from studio import *

steel = material("steel", (0.66, 0.67, 0.69), 1, 0.33)
edge = material("edge", (0.78, 0.79, 0.81), 1, 0.14)
dark = material("dark", (0.1, 0.1, 0.11), 0.8, 0.3)
slab((0, 0, 0), (10.4, 2.9, 6.4), steel, 1.3, 0.32)
# A polished band runs around the middle of the body
slab((0, 0.35, 0), (10.46, 1.0, 6.46), edge, 0.48, 0.12)
z = -0.45
x = 1.35
# The lens slides out in two steps from a big polished ring
disc((x, -1.5, z), 2.42, 0.2, edge, round_=0.09)
disc((x, -1.62, z), 2.2, 0.16, steel, round_=0.05)
disc((x, -1.95, z), 1.86, 0.8, steel, round_=0.09)
ring((x, -2.3, z), 1.8, 0.05, edge)
disc((x, -2.55, z), 1.56, 0.7, steel, round_=0.08)
ring((x, -2.88, z), 1.46, 0.05, edge)
disc((x, -2.9, z), 1.34, 0.08, black, round_=0.02)
for i in range(5):
    ring((x, -2.95 + i * 0.01, z), 1.2 - i * 0.1, 0.03, black)
coated_glass((x, -2.96, z), 0.78)
# Flash, finder and the small lamp in a row along the top
box((-3.35, -1.44, 2.05), (2.3, 0.16, 1.05), dark, 0.09)
box((-3.35, -1.5, 2.05), (2.08, 0.1, 0.84), material("flash", (0.86, 0.88, 0.9), 0.1, 0.22, coat=1, glow=(1, 1, 1, 0.14)), 0.06)
for i in range(11):
    box((-4.2 + i * 0.17, -1.56, 2.05), (0.03, 0.03, 0.8), edge, 0.01)
box((x, -1.44, 2.5), (1.3, 0.16, 0.78), dark, 0.09)
box((x, -1.5, 2.5), (1.0, 0.08, 0.52), glass, 0.05)
disc((-0.75, -1.45, 2.45), 0.3, 0.14, dark, round_=0.05)
disc((-0.75, -1.52, 2.45), 0.2, 0.06, material("lamp", (0.95, 0.75, 0.4), 0, 0.15, coat=1, glow=(1, 0.7, 0.3, 0.3)), round_=0.03)
# Holes of the microphone
for i in range(3):
    disc((-3.7 + i * 0.28, -1.46, -2.35), 0.07, 0.06, black, round_=0)
# On top: the zoom ring with the shutter button in it, and the power button
disc((-3.1, 0, 3.28), 0.85, 0.24, edge, "z", 0.06)
box((-3.1, -0.85, 3.3), (0.32, 0.36, 0.2), edge, 0.06)
disc((-3.1, 0, 3.44), 0.56, 0.18, steel, "z", 0.07)
disc((-1.2, 0, 3.22), 0.3, 0.1, dark, "z", 0.04)
bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.06, location=(5.25, 0.1, 1.6), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.object, edge)
shoot(sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0]), look_at=(0.1, 0, 0.1), lens=84)
