"""The studio every camera and film roll is drawn in: materials, shapes, lights and the lens.

pip install bpy. One unit is a centimetre, and the front faces -y.
"""
import math

import bpy
from mathutils import Vector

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


def slab(at, size, m, corner, round_=0.1):
    """A block whose upright edges are rounded by `corner`, as a pocket camera's ends are."""
    w, d, h = size
    around = []
    for (sx, sy), start in (((1, -1), -90), ((1, 1), 0), ((-1, 1), 90), ((-1, -1), 180)):
        for i in range(25):
            a = math.radians(start + 90 * i / 24)
            around.append((sx * (w / 2 - corner) + math.cos(a) * corner, sy * (d / 2 - corner) + math.sin(a) * corner))
    n = len(around)
    mesh = bpy.data.meshes.new("slab")
    mesh.from_pydata([(x, y, z) for z in (-h / 2, h / 2) for x, y in around], [],
                     [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
    o = bpy.data.objects.new("slab", mesh)
    o.location = at
    scene.collection.objects.link(o)
    return finish(o, m, round_)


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


def lamp(at, size, power, color=(1, 1, 1), tall=None):
    bpy.ops.object.light_add(type="AREA", location=at)
    o = bpy.context.object
    o.data.energy, o.data.size, o.data.color = power, size, color
    if tall:
        o.data.shape, o.data.size_y = "RECTANGLE", tall
    o.rotation_euler = (Vector((0, 0, 0.5)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


def shoot(out, width, samples, tall=2 / 3, look_at=(0.15, 0, 1.12), stand=(11, -33, 7.5), lens=84):
    """Lights the scene and renders it with a clear background."""
    lamp((-11, -13, 15), 9, 3400)
    lamp((-3, -30, 9), 20, 5200, tall=12)
    lamp((14, -11, 3), 3, 900, (0.93, 0.96, 1), 12)
    lamp((2, 11, 12), 12, 1900)
    lamp((-15, -3, 2), 3, 600, tall=12)
    scene.world = bpy.data.worlds.new("world")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.53, 0.57, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.22

    at = Vector(stand)
    bpy.ops.object.camera_add(location=at)
    camera = bpy.context.object
    camera.rotation_euler = (Vector(look_at) - at).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = lens
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = width, int(width * tall)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - High Contrast"
    scene.view_settings.exposure = 0.35
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
