"""Draws the Marigold camera: a 1960s cartridge-film snapshot camera with a flashcube.

pip install bpy, then: python3 art/kodak.py out.png [width] [samples]
"""
import math
import sys

import bpy
from mathutils import Vector

out, width, samples = sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, metal=0.0, rough=0.5, bump=None, brushed=False, glass=0.0, coat=0.0, glow=None, clear=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Transmission Weight"].default_value = glass
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.03
    b.inputs["Alpha"].default_value = clear
    if glow:
        b.inputs["Emission Color"].default_value = (*glow[:3], 1)
        b.inputs["Emission Strength"].default_value = glow[3]
    if bump or brushed:
        where = nodes.new("ShaderNodeTexCoord")
        size = nodes.new("ShaderNodeMapping")
        links.new(where.outputs["Object"], size.inputs["Vector"])
        if brushed:
            size.inputs["Scale"].default_value = (0.6, 60, 60)
            tex = nodes.new("ShaderNodeTexNoise")
            tex.inputs["Scale"].default_value = 6
            height, strength, distance = tex.outputs["Fac"], 0.10, 0.02
        else:
            tex = nodes.new("ShaderNodeTexVoronoi")
            tex.inputs["Scale"].default_value = bump
            height, strength, distance = tex.outputs["Distance"], 0.55, 0.03
        links.new(size.outputs["Vector"], tex.inputs["Vector"])
        bp = nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = strength
        bp.inputs["Distance"].default_value = distance
        links.new(height, bp.inputs["Height"])
        links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


silver = material("silver", (0.62, 0.62, 0.61), 1, 0.27, brushed=True)
bright = material("bright", (0.8, 0.8, 0.79), 1, 0.13)
black = material("black", (0.012, 0.012, 0.013), 0, 0.32)
matte = material("matte", (0.006, 0.006, 0.007), 0, 0.6)
leather = material("leather", (0.016, 0.016, 0.017), 0, 0.46, bump=16)
glass = material("glass", (0.004, 0.01, 0.014), 0, 0.03, coat=1)
yellow = material("yellow", (0.9, 0.36, 0.0), 0, 0.4)
clear = material("clear", (0.92, 0.96, 1.0), 0, 0.04, clear=0.24, coat=1)
bulb = material("bulb", (0.75, 0.85, 1.0), 0, 0.1, coat=1, glow=(0.75, 0.85, 1.0, 0.25))


def finish(o, m, round_=0.0, steps=5):
    o.data.materials.append(m)
    if round_:
        bevel = o.modifiers.new("bevel", "BEVEL")
        bevel.width, bevel.segments, bevel.limit_method = round_, steps, "ANGLE"
    for p in o.data.polygons:
        p.use_smooth = True
    o.modifiers.new("weight", "WEIGHTED_NORMAL")
    return o


def box(at, size, m, round_=0.06):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, scale=True)
    return finish(o, m, round_)


def disc(at, radius, depth, m, axis="y", round_=0.03):
    turn = {"y": (math.pi / 2, 0, 0), "z": (0, 0, 0), "x": (0, math.pi / 2, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=radius, depth=depth, location=at, rotation=turn)
    return finish(bpy.context.object, m, round_)


def ring(at, radius, thick, m):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=thick, major_segments=160, minor_segments=20, location=at, rotation=(math.pi / 2, 0, 0))
    return finish(bpy.context.object, m)


def coated_glass(at, radius):
    """The colours a coated lens reflects: soft teal above, violet below, dark in the middle."""
    m = material("coating", (0, 0, 0), 0, 0.05, coat=1)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    where = nodes.new("ShaderNodeTexCoord")
    total = None
    # Each spot: its middle, its size, and its colour.
    for (x, z), size, color in (((-0.28, 0.34), 0.62, (0.0, 0.34, 0.36)), ((0.26, -0.3), 0.5, (0.26, 0.09, 0.42)), ((-0.36, 0.42), 0.2, (0.5, 0.95, 0.95))):
        spot = nodes.new("ShaderNodeMapping")
        spot.vector_type = "TEXTURE"
        # The disc is turned to face the front, so its own y is up.
        spot.inputs["Location"].default_value = (x * radius, z * radius, 0)
        spot.inputs["Scale"].default_value = (size * radius * 1.25, size * radius * 0.85, 1)
        fall = nodes.new("ShaderNodeTexGradient")
        fall.gradient_type = "QUADRATIC_SPHERE"
        tint = nodes.new("ShaderNodeVectorMath")
        tint.operation = "SCALE"
        tint.inputs[0].default_value = color
        links.new(where.outputs["Object"], spot.inputs["Vector"])
        links.new(spot.outputs["Vector"], fall.inputs["Vector"])
        links.new(fall.outputs["Fac"], tint.inputs["Scale"])
        if total:
            both = nodes.new("ShaderNodeVectorMath")
            links.new(total, both.inputs[0])
            links.new(tint.outputs[0], both.inputs[1])
            total = both.outputs[0]
        else:
            total = tint.outputs[0]
    b = nodes["Principled BSDF"]
    links.new(total, b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.6
    disc(at, radius, 0.02, m, round_=0)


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


def lamp(at, size, power, color=(1, 1, 1), tall=None):
    bpy.ops.object.light_add(type="AREA", location=at)
    o = bpy.context.object
    o.data.energy, o.data.size, o.data.color = power, size, color
    if tall:
        o.data.shape, o.data.size_y = "RECTANGLE", tall
    o.rotation_euler = (Vector((0, 0, 0.5)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


lamp((-11, -13, 15), 9, 3400)
lamp((-3, -30, 9), 20, 5200, tall=12)
lamp((14, -11, 3), 3, 900, (0.93, 0.96, 1), 12)
lamp((2, 11, 12), 12, 1900)
lamp((-15, -3, 2), 3, 600, tall=12)
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.53, 0.57, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.22

at = Vector((11, -33, 7.5))
bpy.ops.object.camera_add(location=at)
camera = bpy.context.object
camera.rotation_euler = (Vector((0.15, 0, 1.12)) - at).to_track_quat("-Z", "Y").to_euler()
camera.data.lens = 84
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = width, width * 2 // 3
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = 0.35
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
