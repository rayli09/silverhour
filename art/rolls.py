"""Draws the film rolls: 35 mm canisters and instant film packs, with labels of our own in each film's colours.

python3 art/rolls.py folder [width] [samples] [film]
"""
import os
import sys
import tempfile

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

from studio import *

here = os.path.dirname(os.path.abspath(__file__))
work = tempfile.mkdtemp()
face = TTFont(os.path.join(here, "geist.woff2"))
face.flavor = None
face.save(os.path.join(work, "geist.ttf"))


def font(size, weight):
    f = ImageFont.truetype(os.path.join(work, "geist.ttf"), size)
    f.set_variation_by_axes([weight])
    return f


INK, PAPER = "#161514", "#f4f1e8"
# Film: the big number, the name, then the ground, the number, the wide band, the thin band.
ROLLS = {
    "gold-200": ("200", "GOLD", "#f2a900", INK, "#c9201d", "#fff3cf"),
    "ultramax-400": ("400", "ULTRAMAX", "#f6b800", INK, "#1747a6", "#fff3cf"),
    "portra-400": ("400", "PORTRA", "#f0ece2", "#4a3a63", "#8d78ae", "#f2b21b"),
    "ektar-100": ("100", "EKTAR", "#d3222a", "#fff7e6", "#f6b800", "#5b0d13"),
    "kodachrome-64": ("64", "KODACHROME", "#a8161c", "#ffd24a", "#f6b800", "#f4e7c5"),
    "ektachrome": ("100", "EKTACHROME", "#12408f", "#ffffff", "#f6b800", "#6fb2ee"),
    "vision-500t": ("500T", "VISION", "#1a1b1f", "#ff9b3d", "#e2531c", "#8c8f98"),
    "tri-x-400": ("400", "TRI-X", "#191919", "#f6b800", "#f4f1e8", "#4d8b3b"),
    "pro-400h": ("400", "PRO H", "#e6efe7", "#0f5a45", "#79bda2", "#c9568c"),
    "superia-400": ("400", "SUPERIA", "#0d8a4d", "#ffffff", "#f4f1e8", "#d8262c"),
    "velvia-50": ("50", "VELVIA", "#143d2b", "#f2e9c8", "#7b3fa0", "#e8b73a"),
    "provia-100f": ("100F", "PROVIA", "#0b5b6e", "#ffffff", "#9fd3d6", "#e9e2c9"),
    "hp5-plus": ("400", "HP5", "#f3f2ee", INK, "#17794f", INK),
    "instax": ("", "INSTAX", "#f3f2ee", INK, "#4aa7d8", "#f0a3bd"),
    "max-800": ("800", "MAX", "#f6b800", INK, "#6a2a8c", "#c9201d"),
    "ccd": ("64MB", "MEMORY", "#23499b", "#ffffff", "#e8e6df", "#8fb4ee"),
    "fp-100c": ("100", "FP-100C", "#25262a", "#ffffff", "#d8262c", "#8c8f98"),
}


def label(film, wide, tall):
    """The label as a picture. The middle of it faces the front."""
    number, name, ground, ink, band, thin = ROLLS[film]
    im = Image.new("RGB", (wide, tall), ground)
    d = ImageDraw.Draw(im)
    d.rectangle((0, int(tall * 0.71), wide, int(tall * 0.92)), fill=band)
    d.rectangle((0, int(tall * 0.665), wide, int(tall * 0.71)), fill=thin)
    middle = wide * 0.5
    size = {0: 0, 1: 0.42, 2: 0.42, 3: 0.32, 4: 0.25}[len(number)] * (1 if film != "fp-100c" else 1.15)
    if number:
        d.text((middle, tall * 0.42), number, font=font(int(tall * size), 760), fill=ink, anchor="mm")
        size = min(0.12, 0.78 / len(name))
        d.text((middle, tall * 0.155), name, font=font(int(tall * size), 640), fill=ink, anchor="mm")
    else:
        d.text((middle, tall * 0.34), name, font=font(int(tall * 0.2), 700), fill=ink, anchor="mm")
    path = os.path.join(work, film + ".png")
    im.save(path)
    return path


def printed(path):
    m = material("printed", (1, 1, 1), 0.15, 0.3, coat=0.5)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    picture = nodes.new("ShaderNodeTexImage")
    picture.image = bpy.data.images.load(path)
    links.new(picture.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    return m


def sheet(points, tall, m, thick=0.02):
    """A strip that stands up and follows `points` seen from above."""
    mesh = bpy.data.meshes.new("sheet")
    n = len(points)
    mesh.from_pydata([(x, y, z) for z in (-tall / 2, tall / 2) for x, y in points], [], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    uv = mesh.uv_layers.new()
    for poly in mesh.polygons:
        for loop in poly.loop_indices:
            v = mesh.loops[loop].vertex_index
            uv.data[loop].uv = (v % n / (n - 1), v // n)
    o = bpy.data.objects.new("sheet", mesh)
    scene.collection.objects.link(o)
    o.data.materials.append(m)
    for p in mesh.polygons:
        p.use_smooth = True
    solid = o.modifiers.new("solid", "SOLIDIFY")
    solid.thickness = thick
    return o


def canister(film):
    r, tall = 1.22, 4.0
    dark = material("cap", (0.03, 0.03, 0.032), 0.9, 0.3)
    # Unwrapped so that the label's middle faces the lens, which stands a little to the right, past the mouth.
    turn = math.radians(-86)
    points = [(math.cos(turn - math.pi + 2 * math.pi * i / 160) * r, math.sin(turn - math.pi + 2 * math.pi * i / 160) * r) for i in range(161)]
    sheet(points, tall, printed(label(film, 2400, 1250)))
    disc((0, 0, 0), r - 0.03, tall, dark, "z", 0)
    for side in (-1, 1):
        disc((0, 0, side * (tall / 2 + 0.03)), r + 0.07, 0.2, bright, "z", 0.07)
        disc((0, 0, side * (tall / 2 + 0.1)), r - 0.14, 0.12, silver, "z", 0.04)
    disc((0, 0, tall / 2 + 0.36), 0.5, 0.56, black, "z", 0.07)
    disc((0, 0, tall / 2 + 0.655), 0.3, 0.02, matte, "z", 0)
    disc((0, 0, -tall / 2 - 0.22), 0.42, 0.24, black, "z", 0.05)
    # The mouth, and a little film with its two rows of holes
    mouth = 1.12
    box((r * 0.93, -0.36, 0), (0.55, 0.16, tall - 0.04), dark, 0.05)
    box((r * 0.93, -0.2, 0), (0.62, 0.1, tall - 0.1), matte, 0.03)
    wide, high = 856, 1750
    strip = Image.new("RGBA", (wide, high), (74, 46, 40, 255))
    d = ImageDraw.Draw(strip)
    if film in ("tri-x-400", "hp5-plus"):
        d.rectangle((0, 0, wide, high), fill=(62, 62, 68, 255))
    step = 214
    for i in range(4):
        for y in (92, high - 92 - 140):
            d.rounded_rectangle((i * step + 40, y, i * step + 40 + 100, y + 140), 26, fill=(0, 0, 0, 0))
    path = os.path.join(work, "strip.png")
    strip.save(path)
    m = printed(path)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = 0.22, 0.0
    m.node_tree.links.new(m.node_tree.nodes[-1].outputs["Alpha"], b.inputs["Alpha"])
    curl = [(mouth + 1.7 * t, -0.28 - 0.35 * math.sin(t * 2.2) * t) for t in (i / 60 for i in range(61))]
    sheet(curl, 3.5, m, 0.015)


def pack(film):
    """An instant film pack: a flat cassette with a finished print sliding out."""
    number, name, ground, ink, band, thin = ROLLS[film]
    body = material("body", (0.03, 0.03, 0.033), 0, 0.42)
    box((0, 0, -0.4), (5.4, 0.9, 5.6), body, 0.16)
    o = sheet([(-2.45, -0.47), (2.45, -0.47)], 5.1, printed(label(film, 1250, 1300)), 0.02)
    o.location.z = -0.4
    white = material("card", (0.86, 0.85, 0.82), 0, 0.45)
    back = box((0.12, 0.12, 1.75), (4.7, 0.07, 4.4), white, 0.03)
    w, h = 900, 560
    im = Image.new("RGB", (w, h))
    px = im.load()
    for y in range(h):
        t = y / h
        for x in range(w):
            a, b = ((58, 120, 170), (240, 178, 120))
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * min(1, t * 1.15)) for i in range(3))
    d = ImageDraw.Draw(im)
    d.ellipse((560, 250, 700, 390), fill=(255, 238, 200))
    d.polygon(((0, 470), (220, 330), (420, 450), (640, 380), (w, 480), (w, h), (0, h)), fill=(38, 62, 78))
    path = os.path.join(work, "print.png")
    im.save(path)
    shown = printed(path)
    shown.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0
    shown.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0
    shown.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
    photo = sheet([(-2.0, 0), (2.0, 0)], 2.0, shown, 0.01)
    photo.location = (0.12, 0.06, 2.65)


def memory(film):
    """The card of a digital camera: thick, blue, one corner cut off."""
    body = material("body", (0.02, 0.05, 0.16), 0, 0.4)
    w, h, cut = 1.85, 2.35, 0.75
    outline = [(-w, -h), (w, -h), (w, h - cut), (w - cut, h), (-w, h)]
    mesh = bpy.data.meshes.new("card")
    n = len(outline)
    mesh.from_pydata([(x, y, z) for y in (-0.25, 0.25) for x, z in outline], [],
                     [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    o = bpy.data.objects.new("card", mesh)
    scene.collection.objects.link(o)
    finish(o, body, 0.09)
    front = sheet([(-1.62, -0.262), (1.62, -0.262)], 3.1, printed(label(film, 1250, 1200)), 0.012)
    front.location.z = -0.55
    # The slider that protects what is on it
    box((-w - 0.01, 0, 1.15), (0.12, 0.3, 0.5), material("slider", (0.8, 0.8, 0.78), 0, 0.4), 0.03)


folder, width, samples = sys.argv[1], int((sys.argv[2:] or [600])[0]), int((sys.argv[3:] or [128])[0])
for film in sys.argv[4:] or ROLLS:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    if film in ("instax", "fp-100c"):
        pack(film)
        view = dict(look_at=(0.1, 0, 0.4), stand=(7, -33, 6), lens=140)
    elif film == "ccd":
        memory(film)
        view = dict(look_at=(0, 0, 0), stand=(9, -33, 6), lens=190)
    else:
        canister(film)
        view = dict(look_at=(0.75, 0, 0.16), stand=(10, -33, 9), lens=190)
    shoot(os.path.join(folder, film + ".png"), width, samples, tall=1, **view)
