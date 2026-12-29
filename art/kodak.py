"""Draws the Kodak: a 1960s cartridge-film snapshot camera with a flashcube.

python3 art/kodak.py out.png [width] [samples]
"""
import sys

from studio import *

# One unit is a centimetre. The front faces -y.
box((0, 0, 0), (10.8, 3.6, 5.9), black, 0.42)
box((0, -0.05, 2.42), (10.9, 3.75, 1.35), silver, 0.3)
box((0, -0.05, -2.72), (10.9, 3.75, 0.5), silver, 0.2)
for side in (-1, 1):
    box((side * 3.72, -1.78, -0.36), (3.15, 0.2, 4.1), leather, 0.09)
box((0, -1.92, -0.34), (4.15, 0.52, 4.5), silver, 0.2)
# The lens
disc((0, -2.3, -0.62), 1.72, 0.5, black)
ring((0, -2.55, -0.62), 1.66, 0.06, bright)
disc((0, -2.62, -0.62), 1.4, 0.5, silver)
ring((0, -2.87, -0.62), 1.2, 0.045, black)
disc((0, -2.83, -0.62), 1.02, 0.14, matte)
for i in range(4):
    ring((0, -2.92 + i * 0.035, -0.62), 0.96 - i * 0.09, 0.028, black)
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=0.62, location=(0, -2.72, -0.62))
bpy.context.object.scale = (1, 0.42, 1)
finish(bpy.context.object, glass)
coated_glass((0, -2.99, -0.62), 0.72)
# The finder, in its own black window
box((0, -1.99, 2.35), (3.0, 0.22, 0.98), black, 0.12)
box((0, -2.09, 2.35), (1.55, 0.1, 0.66), bright, 0.08)
box((0, -2.14, 2.35), (1.36, 0.06, 0.5), glass, 0.05)
# A plain yellow bar, not a maker's mark
box((-4.0, -1.94, 2.42), (1.25, 0.08, 0.3), yellow, 0.035)
# Shutter and film lever
disc((-3.8, -0.2, 3.16), 0.62, 0.22, bright, "z", 0.06)
disc((-3.8, -0.2, 3.34), 0.45, 0.28, black, "z", 0.08)
box((4.55, -0.3, 3.13), (0.95, 1.5, 0.18), black, 0.07)
# The flashcube on its socket
disc((1.9, 0, 3.17), 0.98, 0.26, black, "z", 0.06)
disc((1.9, 0, 3.36), 0.8, 0.2, bright, "z", 0.05)
cube = (1.9, 0, 4.4)
box((cube[0], cube[1], 3.52), (1.9, 1.9, 0.18), black, 0.05)
box((cube[0], cube[1], 5.3), (1.9, 1.9, 0.12), material("cap", (0.7, 0.8, 0.95), 0, 0.15, coat=1), 0.05)
box(cube, (1.86, 1.86, 1.75), clear, 0.07)
for turn in range(4):
    a = turn * math.pi / 2
    n = Vector((math.sin(a), -math.cos(a), 0))
    # A dished mirror and a small bulb behind each face
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.72, location=Vector(cube) + n * 0.95)
    dish = bpy.context.object
    dish.scale = (1.0 if turn % 2 == 0 else 0.9, 0.9 if turn % 2 == 0 else 1.0, 1.08)
    cut = dish.modifiers.new("cut", "BOOLEAN")
    bpy.ops.mesh.primitive_cube_add(size=4, location=Vector(cube) + n * 2.72)
    tool = bpy.context.object
    tool.hide_render = True
    cut.object, cut.operation = tool, "DIFFERENCE"
    finish(dish, bright)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.17, location=Vector(cube) + n * 0.68)
    bpy.context.object.scale = (1, 1, 2.2)
    finish(bpy.context.object, bulb)
# Strap lug
bpy.ops.mesh.primitive_torus_add(major_radius=0.3, minor_radius=0.07, location=(5.6, 0, 1.5), rotation=(math.pi / 2, 0, 0))
finish(bpy.context.object, bright)

shoot(sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0]))
