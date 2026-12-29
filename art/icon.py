"""Draws the Silverhour icon: an amber glass sun going down into silver beads, on camera leather.

pip install bpy, then: python3 art/icon.py out.png [width] [samples]
"""
import math
import sys

import bpy
from mathutils import Vector

out, width, samples = sys.argv[1], int((sys.argv[2:] or [1024])[0]), int((sys.argv[3:] or [256])[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# The tile is 2.9 wide and lies flat, seen from above. The sun has radius 1.
SIDE, CORNER, GAP = 2.9, 0.65, 0.05


def material(name, color, metal=0.0, rough=0.5, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    return m, m.node_tree.nodes, m.node_tree.links, b


def bump(m, height, strength, distance):
    _, nodes, links, b = m
    node = nodes.new("ShaderNodeBump")
    node.inputs["Strength"].default_value, node.inputs["Distance"].default_value = strength, distance
    links.new(height, node.inputs["Height"])
    links.new(node.outputs["Normal"], b.inputs["Normal"])


def noise(m, scale, kind="ShaderNodeTexNoise", output="Fac", detail=4):
    _, nodes, links, _ = m
    where, tex = nodes.new("ShaderNodeTexCoord"), nodes.new(kind)
    tex.inputs["Scale"].default_value = scale
    if "Detail" in tex.inputs:
        tex.inputs["Detail"].default_value = detail
    links.new(where.outputs["Object"], tex.inputs["Vector"])
    return tex.outputs[output]


leather = material("leather", (0.0085, 0.0085, 0.009), rough=0.5)
bump(leather, noise(leather, 19, "ShaderNodeTexVoronoi", "Distance"), 0.6, 0.04)
rim = material("rim", (0.62, 0.6, 0.57), metal=1, rough=0.2)
silver = material("silver", (0.86, 0.85, 0.83), metal=1, rough=0.33)
bump(silver, noise(silver, 22), 0.3, 0.02)

# Amber: gold at the top, ember at the horizon, with grain in it.
amber = material("amber", (1, 0.4, 0.05), rough=0.45, coat=0.45)
_, nodes, links, b = amber
where, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
links.new(where.outputs["Object"], split.inputs[0])
mix = nodes.new("ShaderNodeMath")
mix.operation = "MULTIPLY_ADD"
links.new(noise(amber, 78, detail=3), mix.inputs[0])
mix.inputs[1].default_value = 0.7
shift = nodes.new("ShaderNodeMath")
shift.operation = "SUBTRACT"
links.new(split.outputs["Y"], shift.inputs[0])
shift.inputs[1].default_value = 0.35
links.new(shift.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], ramp.inputs[0])
stops = ramp.color_ramp.elements
stops[0].position, stops[0].color = 0.0, (0.55, 0.035, 0.008, 1)
stops[1].position, stops[1].color = 1.0, (1.0, 0.5, 0.06, 1)
for at, color in ((0.3, (0.95, 0.13, 0.012, 1)), (0.62, (1.0, 0.3, 0.025, 1))):
    stop = stops.new(at)
    stop.color = color
links.new(ramp.outputs[0], b.inputs["Base Color"])
links.new(ramp.outputs[0], b.inputs["Emission Color"])
b.inputs["Emission Strength"].default_value = 0.3
b.inputs["Subsurface Weight"].default_value = 0.25
b.inputs["Subsurface Radius"].default_value = (0.3, 0.1, 0.03)
b.inputs["Subsurface Scale"].default_value = 0.4


def smooth(o, m, round_=0.0, clamp=True):
    o.data.materials.append(m[0])
    for p in o.data.polygons:
        p.use_smooth = True
    if round_:
        bevel = o.modifiers.new("bevel", "BEVEL")
        bevel.width, bevel.segments, bevel.limit_method = round_, 8, "ANGLE"
        bevel.use_clamp_overlap = clamp
        o.modifiers.new("weight", "WEIGHTED_NORMAL")
    return o


def slab(outline, low, high, m, round_, hole=None):
    """A flat shape with the given outline, from height `low` to `high`."""
    curve = bpy.data.curves.new("slab", "CURVE")
    curve.dimensions, curve.fill_mode = "2D", "BOTH"
    curve.extrude = (high - low) / 2
    for points in [outline] + ([hole] if hole else []):
        line = curve.splines.new("POLY")
        line.points.add(len(points) - 1)
        for p, (x, y) in zip(line.points, points):
            p.co = (x, y, 0, 1)
        line.use_cyclic_u = True
    o = bpy.data.objects.new("slab", curve)
    scene.collection.objects.link(o)
    o.location.z = (low + high) / 2
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    # The sides and faces come apart, and a bevel needs them joined.
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-4)
    bpy.ops.mesh.normals_make_consistent()
    bpy.ops.mesh.dissolve_limited(angle_limit=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")
    return smooth(bpy.context.object, m, round_, clamp=False)


def tile(side, corner):
    reach, points = side / 2 - corner, []
    for quarter in range(4):
        cx, cy = ((1, 1), (-1, 1), (-1, -1), (1, -1))[quarter]
        for i in range(33):
            a = (quarter + i / 32) * math.pi / 2
            points.append((cx * reach + corner * math.cos(a), cy * reach + corner * math.sin(a)))
    return points


slab(tile(SIDE, CORNER), -0.3, 0.05, rim, 0.026, tile(SIDE - 0.11, CORNER - 0.055))
slab(tile(SIDE - 0.1, CORNER - 0.05), -0.3, -0.02, leather, 0)


def half_circle(radius, y):
    return [(radius * math.cos(math.pi * i / 128), y + radius * math.sin(math.pi * i / 128)) for i in range(129)]


# A silver tray holds the sun, which swells out of it.
slab(half_circle(1.0, GAP), -0.1, 0.09, rim, 0.03)
bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=0.93, location=(0, GAP + 0.06, 0.02))
sun = bpy.context.object
sun.scale.z = 0.42
bpy.ops.object.transform_apply(location=False, scale=True)
cut = sun.modifiers.new("cut", "BOOLEAN")
bpy.ops.mesh.primitive_cube_add(size=4, location=(0, GAP + 0.06 - 2, 0))
tool = bpy.context.object
tool.hide_render = True
cut.object, cut.operation, cut.solver = tool, "DIFFERENCE", "EXACT"
smooth(sun, amber, 0.03)

# The same rows of grains as in logo.py
across, rows = 7, 4
pitch = 2 / across
for row in range(rows):
    radius, y = pitch * (0.47 - 0.29 * row / (rows - 1)), -GAP - pitch * (0.47 + 0.84 * row)
    for i in range(across - row):
        x = (i - (across - row - 1) / 2) * pitch
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=radius, location=(x, y, radius * 0.15))
        bead = bpy.context.object
        # Turned a little, so no two carry the same dents
        bead.rotation_euler = (i * 1.7 + row, row * 2.3 + i, i * 0.9)
        smooth(bead, silver)


def lamp(at, size, power, color=(1, 1, 1), tall=None):
    bpy.ops.object.light_add(type="AREA", location=at)
    o = bpy.context.object
    o.data.shape = "DISK"
    o.data.energy, o.data.size, o.data.color = power, size, color
    if tall:
        o.data.shape, o.data.size_y = "RECTANGLE", tall
    o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()


lamp((-3.2, 5, 5.5), 4.5, 460, (1, 0.93, 0.84))
lamp((0.5, 7, 1.6), 5, 260, (1, 0.72, 0.45), 0.8)
lamp((5, -1, 4), 1.2, 110, (0.8, 0.88, 1), 5)
lamp((-1, -6, 3), 5, 70, (0.75, 0.85, 1), 1)
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.53, 0.58, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

bpy.ops.object.camera_add(location=(0, 0, 14))
camera = bpy.context.object
camera.data.type, camera.data.ortho_scale = "ORTHO", SIDE
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = width
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.exposure = 0.0
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
