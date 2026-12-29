"""Draws the Olympus: a 1967 holiday camera with a light-powered meter around its lens.

python3 art/trip.py out.png [width] [samples]
"""
import sys

from studio import *

box((0, 0, -0.2), (11.6, 3.0, 5.4), black, 0.5)
# Top and bottom plates
box((0, 0, 2.35), (11.7, 3.1, 1.75), silver, 0.42)
box((0, 0, -2.78), (11.7, 3.1, 0.72), silver, 0.26)
box((0, -1.5, -0.45), (11.1, 0.16, 3.86), leather, 0.07)
# The lens: a wide silver collar, then the meter's ring of small glass beads
z = -0.3
disc((0, -1.95, z), 2.62, 0.75, silver, round_=0.09)
disc((0, -2.42, z), 2.44, 0.3, black, round_=0.05)
for i in range(60):
    a = i * math.pi / 30
    box((math.sin(a) * 2.45, -2.42, z + math.cos(a) * 2.45), (0.1, 0.3, 0.1), black, 0.02)
disc((0, -2.75, z), 2.2, 0.5, silver, round_=0.08)
ring((0, -3.0, z), 2.1, 0.06, bright)
disc((0, -2.98, z), 1.98, 0.08, black, round_=0)
bead = material("bead", (0.16, 0.17, 0.155), 0.85, 0.16, coat=1)
for r, n in ((1.8, 44), (1.55, 38), (1.3, 32)):
    for i in range(n):
        a = (i + (0.5 if r == 1.55 else 0)) * 2 * math.pi / n
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.128, location=(math.sin(a) * r, -3.03, z + math.cos(a) * r))
        bpy.context.object.scale = (1, 0.6, 1)
        finish(bpy.context.object, bead)
disc((0, -3.06, z), 1.14, 0.16, black, round_=0.04)
ring((0, -3.14, z), 1.1, 0.05, bright)
for i in range(4):
    ring((0, -3.2 + i * 0.015, z), 1.0 - i * 0.08, 0.03, black)
coated_glass((0, -3.16, z), 0.74)
# Windows: the finder, and a small one beside it
box((1.75, -1.56, 2.42), (2.0, 0.12, 1.02), black, 0.1)
box((1.75, -1.62, 2.42), (1.55, 0.08, 0.68), glass, 0.06)
coated = material("gold window", (0.1, 0.075, 0.03), 0.5, 0.05, coat=1)
box((1.75, -1.655, 2.42), (1.2, 0.04, 0.44), coated, 0.04)
box((-0.4, -1.56, 2.42), (0.95, 0.1, 0.62), black, 0.08)
# On top: shoe, shutter button, counter, rewind crank
box((1.4, 0.1, 3.27), (1.9, 1.8, 0.12), bright, 0.03)
box((1.4, 0.1, 3.35), (1.3, 1.8, 0.1), black, 0.02)
disc((-3.7, -0.35, 3.28), 0.55, 0.18, bright, "z", 0.05)
disc((-3.7, -0.35, 3.44), 0.4, 0.26, bright, "z", 0.08)
disc((-2.1, 0.2, 3.25), 0.42, 0.1, black, "z", 0.03)
disc((4.4, 0.1, 3.35), 0.86, 0.34, bright, "z", 0.06)
disc((4.4, 0.1, 3.55), 0.62, 0.1, black, "z", 0.03)
box((4.62, -0.02, 3.64), (0.95, 0.26, 0.12), bright, 0.05)
for side in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.07, location=(side * 5.98, -0.2, 1.95), rotation=(math.pi / 2, 0, 0))
    finish(bpy.context.object, bright)
shoot(sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0]), look_at=(0.1, 0, 0.15), lens=80)
