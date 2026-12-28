"""
Builds the explorable "AI campus" island for /explore and bakes its lighting.

  blender -b --factory-startup --python scripts/world/build_world.py -- [--samples 256] [--render]

Reads components/explore/layout.json (shared with the React scene) and writes:
  public/models/world/world.raw.glb   meshes: ground (uv), props (uv), neon (vertex colour), rock (vertex colour)
  public/models/world/ground.webp     ground albedo (markings, tiles, paths), drawn procedurally
  public/models/world/ground-light.webp  ground lightmap (baked irradiance / LM_SCALE)
  public/models/world/props.webp      props atlas (baked albedo x lighting)
  components/explore/colliders.json   physics shapes, in three.js space
--render renders two Cycles previews to /tmp/world-*.png instead of baking.

Everything is authored in three.js space (y up, camera looks down -z) and converted to Blender's
z-up space at the last moment: three (x, y, z) -> blender (x, -z, y). A yaw about three's y equals a
rotation about blender's z.
"""

import bpy
import bmesh
import json
import math
import os
import random
import sys

import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'world')
LAYOUT = json.load(open(os.path.join(ROOT, 'components', 'explore', 'layout.json')))
FONT = os.path.join(os.path.dirname(__file__), 'fonts', 'JetBrainsMono-Bold.ttf')

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 256
RENDER_ONLY = '--render' in argv

EXTENT = 32.0  # ground textures cover [-EXTENT, EXTENT] on x and z
GROUND_RES = 2048
LIGHT_RES = 1024
PROPS_RES = 2048
LM_SCALE = 4.0  # lightmap stores irradiance / LM_SCALE so bright pools don't clip

random.seed(7)
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- palette (linear RGB)
NEON = {
    'cyan': (0.13, 0.83, 0.93),
    'violet': (0.65, 0.55, 0.98),
    'teal': (0.18, 0.83, 0.75),
    'amber': (0.98, 0.75, 0.14),
    'pink': (0.96, 0.45, 0.71),
    'white': (0.85, 0.95, 1.0),
    'ivory': (0.62, 0.62, 0.58),
    'warm': (0.62, 0.42, 0.2),
    'cyanDim': (0.05, 0.3, 0.34),
    'sky': (0.22, 0.74, 0.97),
}
SKILL_COLORS = ['#22d3ee', '#a78bfa', '#f0abfc', '#34d399', '#60a5fa', '#fbbf24']


def hex_lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# ---------------------------------------------------------------- space helpers
def tob(p):
    return Vector((p[0], -p[2], p[1]))


def xf(local, pos=(0, 0, 0), yaw=0.0, pitch=0.0):
    x, y, z = local
    if pitch:
        cp, sp = math.cos(pitch), math.sin(pitch)
        y, z = y * cp - z * sp, y * sp + z * cp
    if yaw:
        cy, sy = math.cos(yaw), math.sin(yaw)
        x, z = x * cy + z * sy, -x * sy + z * cy
    return (x + pos[0], y + pos[1], z + pos[2])


COLLIDERS = []


def collide_box(center, half, yaw=0.0, pitch=0.0):
    COLLIDERS.append({'type': 'box', 'pos': [round(v, 3) for v in center], 'half': [round(v, 3) for v in half],
                      'rot': [round(pitch, 4), round(yaw, 4), 0]})


def collide_cyl(base, r, h):
    COLLIDERS.append({'type': 'cyl', 'pos': [round(base[0], 3), round(base[1] + h / 2, 3), round(base[2], 3)],
                      'radius': round(r, 3), 'halfHeight': round(h / 2, 3)})


# ---------------------------------------------------------------- mesh builder
class Builder:
    """Accumulates one exported mesh: faces with material slots and an optional per-corner colour."""

    def __init__(self, name, coloured=False):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []
        self.col = self.bm.loops.layers.float_color.new('Col') if coloured else None

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, verts, faces, mat, inside=None, color=None, up=False):
        """verts in three space. `inside(p)` returns a point the face should face away from;
        `up` forces faces to point up (flat floor pieces)."""
        vs = [self.bm.verts.new(tob(v)) for v in verts]
        idx = self.slot(mat)
        out = []
        for f in faces:
            pts = [verts[i] for i in f]
            n = Vector(pts[1]) - Vector(pts[0])
            n = n.cross(Vector(pts[2]) - Vector(pts[0]))
            c = sum((Vector(p) for p in pts), Vector()) / len(pts)
            flip = False
            if up:
                flip = n.y < 0
            elif inside is not None:
                flip = n.dot(c - Vector(inside(c))) < 0
            order = list(reversed(f)) if flip else f
            try:
                face = self.bm.faces.new([vs[i] for i in order])
            except ValueError:
                continue
            face.material_index = idx
            if self.col is not None and color is not None:
                rgb = color
                if callable(color):
                    nn = (-n if flip else n).normalized()
                    rgb = color(nn, c)
                for loop in face.loops:
                    loop[self.col] = (*rgb, 1.0)
            out.append(face)
        return out

    def build(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


GROUND = Builder('ground')
PROPS = Builder('props')
NEONB = Builder('neon', coloured=True)
ROCK = Builder('rock', coloured=True)


# ---------------------------------------------------------------- materials
def material(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    if image is not None:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = image
        m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m


M_DARK = material('dark', (0.032, 0.036, 0.05), 0.5, 0.4)
M_PANEL = material('panel', (0.075, 0.085, 0.11), 0.45, 0.3)
M_LIGHT = material('light', (0.32, 0.36, 0.42), 0.4, 0.2)
M_GLASS = material('glass', (0.02, 0.05, 0.07), 0.2, 0.0)
NEON_MATS = {k: material('neon_' + k, (0, 0, 0), emit=v, strength=10.0) for k, v in NEON.items()}
for i, h in enumerate(SKILL_COLORS):
    NEON_MATS['skill%d' % i] = material('neon_skill%d' % i, (0, 0, 0), emit=hex_lin(h), strength=10.0)


def neon_color(key):
    if key.startswith('skill'):
        return hex_lin(SKILL_COLORS[int(key[5:])])
    return NEON[key]


# ---------------------------------------------------------------- primitives
BOX_FACES = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)]


def box(b, center, size, mat, yaw=0.0, pitch=0.0, bottom=False, collide=False, neon=None):
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    corners = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
               (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    verts = [xf(c, center, yaw, pitch) for c in corners]
    faces = BOX_FACES if bottom else BOX_FACES[:5]
    if neon:
        b, mat, col = NEONB, NEON_MATS[neon], neon_color(neon)
    else:
        col = None
    b.add(verts, faces, mat, inside=lambda c: Vector(center), color=col)
    if collide:
        collide_box(center, (hx, hy, hz), yaw, pitch)


def prism(b, base, r, h, mat, seg=8, yaw=0.0, r_top=None, bottom=False, top=True, collide=False, neon=None, phase=0.0):
    rt = r if r_top is None else r_top
    verts = []
    for i in range(seg):
        a = phase + 2 * math.pi * i / seg
        verts.append(xf((r * math.cos(a), 0, r * math.sin(a)), base, yaw))
    for i in range(seg):
        a = phase + 2 * math.pi * i / seg
        verts.append(xf((rt * math.cos(a), h, rt * math.sin(a)), base, yaw))
    faces = [(i, seg + i, seg + (i + 1) % seg, (i + 1) % seg) for i in range(seg)]
    if top:
        faces.append(tuple(range(seg, 2 * seg)))
    if bottom:
        faces.append(tuple(range(seg)))
    col = None
    if neon:
        b, mat, col = NEONB, NEON_MATS[neon], neon_color(neon)
    mid = Vector((base[0], base[1] + h / 2, base[2]))
    b.add(verts, faces, mat, inside=lambda c: Vector((mid.x, c.y if abs(c.y - mid.y) < h / 2 - 1e-4 else mid.y, mid.z)), color=col)
    if collide:
        collide_cyl(base, max(r, rt), h)


def torus(center, R, r, neon=None, b=None, mat=None, yaw=0.0, flat=False, seg=48, tube=8):
    """Vertical ring facing local +z (or lying flat with flat=True)."""
    verts = []
    for i in range(seg):
        u = 2 * math.pi * i / seg
        for j in range(tube):
            v = 2 * math.pi * j / tube
            rr = R + r * math.cos(v)
            p = (rr * math.cos(u), rr * math.sin(u), r * math.sin(v))
            if flat:
                p = (p[0], p[2], p[1])
            verts.append(xf(p, center, yaw))
    faces = []
    for i in range(seg):
        for j in range(tube):
            a = i * tube + j
            b2 = ((i + 1) % seg) * tube + j
            c = ((i + 1) % seg) * tube + (j + 1) % tube
            d = i * tube + (j + 1) % tube
            faces.append((a, b2, c, d))

    def inside(c):
        # nearest point on the ring's centre circle
        lx, ly, lz = c.x - center[0], c.y - center[1], c.z - center[2]
        cy, sy = math.cos(-yaw), math.sin(-yaw)
        lx, lz = lx * cy + lz * sy, -lx * sy + lz * cy
        if flat:
            ang = math.atan2(lz, lx)
            q = (R * math.cos(ang), 0, R * math.sin(ang))
        else:
            ang = math.atan2(ly, lx)
            q = (R * math.cos(ang), R * math.sin(ang), 0)
        return Vector(xf(q, center, yaw))

    col = None
    if neon:
        b, mat, col = NEONB, NEON_MATS[neon], neon_color(neon)
    b.add(verts, faces, mat, inside=inside, color=col)


def floor_ring(center, r_in, r_out, neon, y=0.012, seg=64, a0=0.0, a1=2 * math.pi):
    """Flat glowing ring (or arc) inlaid in the floor."""
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    n = seg if full else seg + 1
    verts = []
    for i in range(n):
        a = a0 + (a1 - a0) * i / seg
        verts.append((center[0] + r_in * math.cos(a), y, center[2] + r_in * math.sin(a)))
        verts.append((center[0] + r_out * math.cos(a), y, center[2] + r_out * math.sin(a)))
    faces = []
    for i in range(seg):
        j = (i + 1) % n
        faces.append((2 * i, 2 * i + 1, 2 * j + 1, 2 * j))
    NEONB.add(verts, faces, NEON_MATS[neon], color=neon_color(neon), up=True)


def strip(p0, p1, width, neon, y=0.012):
    dx, dz = p1[0] - p0[0], p1[2] - p0[2]
    L = math.hypot(dx, dz)
    nx, nz = -dz / L * width / 2, dx / L * width / 2
    verts = [(p0[0] + nx, y, p0[2] + nz), (p1[0] + nx, y, p1[2] + nz), (p1[0] - nx, y, p1[2] - nz), (p0[0] - nx, y, p0[2] - nz)]
    NEONB.add(verts, [(0, 1, 2, 3)], NEON_MATS[neon], color=neon_color(neon), up=True)


def floor_text(text, pos, yaw, size, neon, y=0.014):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = text
    cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.space_character = 1.12
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    # blender text lies in its xy plane with +y up the letters; that is three's -z
    verts = [xf((v.co.x, y, -v.co.y), pos, yaw) for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    NEONB.add(verts, faces, NEON_MATS[neon], color=neon_color(neon), up=True)


# ---------------------------------------------------------------- island
def outline_radius(a):
    return 30.0 + 1.3 * math.sin(3 * a + 0.4) + 0.8 * math.cos(5 * a) + 0.4 * math.sin(9 * a + 1.1)


SEG = 96
OUTLINE = [(outline_radius(2 * math.pi * i / SEG) * math.cos(2 * math.pi * i / SEG),
            outline_radius(2 * math.pi * i / SEG) * math.sin(2 * math.pi * i / SEG)) for i in range(SEG)]
SLAB = 0.7


def build_island():
    top = [(x, 0, z) for x, z in OUTLINE]
    low = [(x * 0.985, -SLAB, z * 0.985) for x, z in OUTLINE]
    verts = top + low
    faces = [tuple(range(SEG))]
    faces += [(i, (i + 1) % SEG, SEG + (i + 1) % SEG, SEG + i) for i in range(SEG)]
    GROUND.add(verts, faces, M_GROUND, inside=lambda c: Vector((0, c.y if c.y < -0.01 else -1, 0)))
    tris = [[0, i, i + 1] for i in range(1, SEG - 1)]
    COLLIDERS.append({'type': 'trimesh', 'vertices': [[round(x, 3), 0, round(z, 3)] for x, z in OUTLINE] +
                      [[round(x * 0.985, 3), -SLAB, round(z * 0.985, 3)] for x, z in OUTLINE],
                      'indices': tris + [[SEG, SEG + i + 1, SEG + i] for i in range(1, SEG - 1)] +
                      [t for i in range(SEG) for t in ([i, SEG + i, (i + 1) % SEG], [(i + 1) % SEG, SEG + i, SEG + (i + 1) % SEG])]})

    # Underside: a faceted rock cone, shaded by fake light baked into vertex colours
    rings = [(0.985, -SLAB), (0.9, -2.2), (0.72, -4.6), (0.5, -7.6), (0.28, -10.6), (0.1, -13.2)]
    pts = []
    for k, (s, y) in enumerate(rings):
        row = []
        for i in range(SEG // 2):
            x, z = OUTLINE[i * 2]
            j = 1.0 if k == 0 else 1.0 + random.uniform(-0.09, 0.09)
            row.append((x * s * j, y + (0 if k == 0 else random.uniform(-0.5, 0.5)), z * s * j))
        pts.append(row)
    tip = (random.uniform(-1, 1), -15.5, random.uniform(-1, 1))
    rock_faces(pts, tip, EARTH_TOP, EARTH_BOTTOM)

    # A few crystals still glint in the rock underneath
    for i in range(6):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(8, 24)
        y = -random.uniform(1.4, 6) * (1 - r / 32) - 1.2
        crystal((r * math.cos(a), y, r * math.sin(a)), random.uniform(0.25, 0.5), random.choice(['violet', 'sky']))


def rock_faces(rings, tip, top_col, bot_col, light=(0.4, 0.8, 0.45), cx=0.0, cz=0.0):
    lv = Vector(light).normalized()
    n = len(rings[0])
    ys = [r[0][1] for r in rings] + [tip[1]]
    y0, y1 = max(ys), min(ys)

    def shade(pts):
        a, b, c = (Vector(p) for p in pts[:3])
        nrm = (b - a).cross(c - a).normalized()
        cy = sum(p[1] for p in pts) / len(pts)
        t = (cy - y1) / ((y0 - y1) or 1)
        base = [bot_col[i] + (top_col[i] - bot_col[i]) * t for i in range(3)]
        lit = 0.55 + 0.6 * max(0.0, abs(nrm.dot(lv)))
        # faint violet bounce from the dusk sky on the upper rock
        rim = 0.25 * max(0.0, 1 - abs(nrm.y)) * t
        return (base[0] * lit + rim * 0.05, base[1] * lit + rim * 0.03, base[2] * lit + rim * 0.08)

    for k in range(len(rings) - 1):
        for i in range(n):
            q = [rings[k][i], rings[k][(i + 1) % n], rings[k + 1][(i + 1) % n], rings[k + 1][i]]
            for tri in ((q[0], q[1], q[2]), (q[0], q[2], q[3])):
                ROCK.add(list(tri), [(0, 1, 2)], M_DARK, inside=lambda c: Vector((cx, c.y, cz)), color=shade(tri))
    last = rings[-1]
    for i in range(n):
        tri = (last[i], last[(i + 1) % n], tip)
        ROCK.add(list(tri), [(0, 1, 2)], M_DARK, inside=lambda c: Vector((cx, c.y + 0.5, cz)), color=shade(tri))


def crystal(c, s, neon):
    pts = [(0, s * 2.2, 0), (s, 0, 0), (0, 0, s), (-s, 0, 0), (0, 0, -s), (0, -s * 1.4, 0)]
    yaw = random.uniform(0, math.pi)
    verts = [xf(p, c, yaw) for p in pts]
    faces = [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)]
    NEONB.add(verts, faces, NEON_MATS[neon], inside=lambda _: Vector(c), color=neon_color(neon))


def satellite(c, radius, neon):
    seg = 18
    top = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        r = radius * (1 + random.uniform(-0.12, 0.12))
        top.append((c[0] + r * math.cos(a), c[1], c[2] + r * math.sin(a)))
    ROCK.add(top, [tuple(range(seg))], M_DARK, up=True, color=(0.035, 0.06, 0.022))
    rings = [top]
    for s, dy in ((0.85, -radius * 0.45), (0.55, -radius * 0.95), (0.25, -radius * 1.4)):
        rings.append([(c[0] + (p[0] - c[0]) * s * random.uniform(0.9, 1.1), c[1] + dy + random.uniform(-0.3, 0.3),
                       c[2] + (p[2] - c[2]) * s * random.uniform(0.9, 1.1)) for p in top])
    rock_faces(rings, (c[0], c[1] - radius * 1.9, c[2]), EARTH_TOP, EARTH_BOTTOM, cx=c[0], cz=c[2])
    for _ in range(max(1, int(radius / 2.2))):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(0, radius * 0.45)
        tree((c[0] + r * math.cos(a), c[1], c[2] + r * math.sin(a)), random.uniform(3, 4.5), collide=False)
    for _ in range(4):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(radius * 0.4, radius * 0.8)
        bush((c[0] + r * math.cos(a), c[1], c[2] + r * math.sin(a)), random.uniform(0.4, 0.7))


# ---------------------------------------------------------------- nature
# Lit in three.js (flat-shaded Lambert with vertex colours): trunks, rocks, flowers; leaves sway in the wind
NATURE = Builder('nature', coloured=True)
FOLIAGE = Builder('foliage', coloured=True)
WATER = Builder('water')
FALLS = Builder('falls')
M_NATURE = material('nature', (0.06, 0.08, 0.04), 0.85)
M_WATER = material('water', (0.01, 0.03, 0.05), 0.1)
EARTH_TOP = (0.075, 0.058, 0.042)
EARTH_BOTTOM = (0.018, 0.015, 0.02)

LEAF = [(0.03, 0.085, 0.028), (0.045, 0.1, 0.03), (0.024, 0.07, 0.036), (0.06, 0.095, 0.026)]
PINE = [(0.018, 0.055, 0.035), (0.022, 0.065, 0.04)]
BARK = (0.07, 0.045, 0.03)
STONE = (0.075, 0.072, 0.068)
MOSS = (0.04, 0.075, 0.028)
FLOWERS = [(0.55, 0.12, 0.25), (0.62, 0.46, 0.06), (0.6, 0.6, 0.55), (0.3, 0.14, 0.55)]

PATHS = [((0, -7), (0, -13.5)), ((7, 0), (13, 2.4)), ((-7, 0), (-14.4, 0)), ((0, 7), (0, 10)),
         ((5, 5), (9.6, 10.6)), ((-5, 5), (-8.7, 11.8)), ((-0.9, 16.5), (-3.4, 14.8))]


def vary(c, k=0.18):
    f = 1 + random.uniform(-k, k)
    return tuple(v * f for v in c)


def shaded(base, k=0.16, up_boost=0.35):
    """Per-face colour: random variation plus lighter tops (reads as sky light on low-poly)."""
    def fn(n, _c):
        f = (1 + random.uniform(-k, k)) * (0.85 + up_boost * max(0.0, n.y))
        return tuple(v * f for v in base)
    return fn


def blob(center, radius, squash=0.85, jit=0.14, subdiv=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    bm.verts.index_update()
    verts = []
    for v in bm.verts:
        k = radius * (1 + random.uniform(-jit, jit))
        verts.append((center[0] + v.co.x * k, center[1] + v.co.z * k * squash, center[2] + v.co.y * k))
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


def cone(builder, base, r0, r1, h, seg, color, yaw=0.0):
    verts = []
    for y, r in ((0, r0), (h, r1)):
        for i in range(seg):
            a = yaw + 2 * math.pi * i / seg
            verts.append((base[0] + r * math.cos(a), base[1] + y, base[2] + r * math.sin(a)))
    faces = [(i, seg + i, seg + (i + 1) % seg, (i + 1) % seg) for i in range(seg)]
    if r1 > 1e-4:
        faces.append(tuple(range(seg, 2 * seg)))
    else:
        verts = verts[:seg] + [(base[0], base[1] + h, base[2])]
        faces = [(i, seg, (i + 1) % seg) for i in range(seg)]
    mid = Vector((base[0], base[1] + h * 0.35, base[2]))
    builder.add(verts, faces, M_NATURE, inside=lambda c: Vector((mid.x, min(c.y, mid.y), mid.z)), color=color)


def tree(p, h, collide=True, pine=None):
    pine = random.random() < 0.3 if pine is None else pine
    lean = (random.uniform(-0.15, 0.15), random.uniform(-0.15, 0.15))
    trunk_h = h * (0.35 if pine else 0.5)
    cone(NATURE, p, 0.16 + h * 0.025, 0.08, trunk_h + 0.3, 6, shaded(BARK, 0.1, 0.1), random.uniform(0, 6))
    if pine:
        col = random.choice(PINE)
        for k, (y0, r) in enumerate(((0.28, 0.42), (0.5, 0.33), (0.7, 0.22))):
            base = (p[0] + lean[0] * k * 0.3, p[1] + h * y0, p[2] + lean[1] * k * 0.3)
            cone(FOLIAGE, base, h * r, 0, h * 0.34, 7, shaded(col, 0.12, 0.4), random.uniform(0, 6))
    else:
        col = random.choice(LEAF)
        top = (p[0] + lean[0], p[1] + trunk_h + h * 0.22, p[2] + lean[1])
        r0 = h * 0.26
        for dx, dy, dz, s in ((0, 0, 0, 1.0), (0.55, -0.25, 0.2, 0.72), (-0.45, -0.18, -0.35, 0.78), (0.1, 0.45, -0.1, 0.66)):
            c = (top[0] + dx * r0, top[1] + dy * r0, top[2] + dz * r0)
            v, f = blob(c, r0 * s)
            FOLIAGE.add(v, f, M_NATURE, inside=lambda _c, c=c: Vector(c), color=shaded(vary(col, 0.1)))
    if collide:
        collide_cyl(p, 0.35, trunk_h + 0.5)


def bush(p, s):
    col = random.choice(LEAF)
    for _ in range(random.randint(2, 3)):
        c = (p[0] + random.uniform(-0.4, 0.4) * s, p[1] + s * 0.45, p[2] + random.uniform(-0.4, 0.4) * s)
        v, f = blob(c, s * random.uniform(0.55, 0.8), squash=0.7, jit=0.2)
        FOLIAGE.add(v, f, M_NATURE, inside=lambda _c, c=c: Vector(c), color=shaded(vary(col, 0.12)))


def stone(p, s, collide=True):
    c = (p[0], p[1] + s * 0.25, p[2])
    v, f = blob(c, s, squash=random.uniform(0.45, 0.7), jit=0.28, subdiv=1)

    def col(n, _c):
        base = MOSS if n.y > 0.55 else STONE
        return tuple(x * (0.8 + 0.4 * random.random()) * (0.85 + 0.3 * max(0.0, n.y)) for x in base)
    NATURE.add(v, f, M_NATURE, inside=lambda _c: Vector(c), color=col)
    if collide and s > 0.45:
        collide_cyl(p, s * 0.85, s * 0.9)


def flowers(p):
    col = random.choice(FLOWERS)
    for _ in range(random.randint(4, 8)):
        q = (p[0] + random.uniform(-0.7, 0.7), p[1], p[2] + random.uniform(-0.7, 0.7))
        h = random.uniform(0.18, 0.34)
        NATURE.add([(q[0] - 0.008, 0, q[2]), (q[0] + 0.008, 0, q[2]), (q[0], h, q[2])], [(0, 1, 2)], M_NATURE,
                   inside=lambda _c, q=q: Vector((q[0], 0, q[2] - 1)), color=(0.03, 0.07, 0.02))
        s = random.uniform(0.04, 0.07)
        pts = [(q[0], h + s, q[2]), (q[0] + s, h, q[2]), (q[0], h, q[2] + s), (q[0] - s, h, q[2]), (q[0], h, q[2] - s), (q[0], h - s * 0.6, q[2])]
        NATURE.add(pts, [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)], M_NATURE,
                   inside=lambda _c, q=q, h=h: Vector((q[0], h, q[2])), color=vary(col, 0.15))


def path_dist(x, z):
    best = 99.0
    for (ax, az), (bx, bz) in PATHS:
        dx, dz = bx - ax, bz - az
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - (ax + t * dx), z - (az + t * dz)))
    return best


def falls_origin():
    pond = LAYOUT['pond']['pos']
    a = math.atan2(pond[2], pond[0])
    r = outline_radius(a)
    return a, (r * math.cos(a), 0, r * math.sin(a))


def blocked(x, z, clear):
    """True where scenery would get in the way of a zone, path or sight line."""
    R = math.hypot(x, z)
    a = math.atan2(z, x)
    near = lambda p, d: math.hypot(x - p[0], z - p[-1]) < d + clear
    if R > outline_radius(a) - 1.5 or R < 8.6 + clear:
        return True
    if abs(R - 14.6) < 2.2 + clear and math.radians(-135) < a < math.radians(-45):
        return True
    if any(near(k['pos'], 4.6) for k in LAYOUT['kiosks']):
        return True
    if near(LAYOUT['garden']['center'], LAYOUT['garden']['radius'] + 1.2):
        return True
    wk = LAYOUT['walkway']
    if wk['x'][0] - 1.6 - clear < x < wk['x'][1] + 1.6 + clear and wk['z'][0] - 1 < z < wk['z'][1] + 1:
        return True
    if any(near(pd['pos'], 2.0) for pd in LAYOUT['podiums']):
        return True
    if near(LAYOUT['portal']['pos'], 5.0) or near(LAYOUT['terminal']['pos'], 2.4) or near(LAYOUT['spawn']['pos'], 3.0):
        return True
    lo = LAYOUT['lookout']
    if lo['min'][0] - 1.5 - clear < x < lo['max'][0] + 1.5 + clear and lo['min'][1] - 1.5 - clear < z < lo['ramp']['z'][1] + 1.5 + clear:
        return True
    cl = LAYOUT['climb']['ledge']
    if cl['x'][0] - 0.5 - clear < x < cl['x'][1] + 3.0 + clear and cl['z'][0] - 1.5 - clear < z < cl['z'][1] + 1.5 + clear:
        return True
    if -8.5 - clear < x < 8.5 + clear and 13.2 - clear < z < 16.8 + clear:
        return True
    if path_dist(x, z) < 2.0 + clear:
        return True
    if any(near(p, 1.4) for p in LAYOUT['lamps']) or any(near(p, 1.8) for p in LAYOUT['cubes']) or any(near(p, 1.8) for p in LAYOUT['shards']):
        return True
    pond = LAYOUT['pond']
    if near(pond['pos'], pond['radius'] + 1.0):
        return True
    _, o = falls_origin()
    p0 = pond['pos']
    dx, dz = o[0] - p0[0], o[2] - p0[2]
    t = max(0.0, min(1.0, ((x - p0[0]) * dx + (z - p0[2]) * dz) / (dx * dx + dz * dz)))
    if math.hypot(x - (p0[0] + t * dx), z - (p0[2] + t * dz)) < 1.6 + clear:
        return True
    return False


def scatter(n, clear, spacing, placed, r_min=9.0, tries=6000):
    out = []
    for _ in range(tries):
        if len(out) >= n:
            break
        r = math.sqrt(random.uniform(r_min ** 2, 29.5 ** 2))
        a = random.uniform(0, 2 * math.pi)
        x, z = r * math.cos(a), r * math.sin(a)
        if blocked(x, z, clear) or any(math.hypot(x - q[0], z - q[2]) < spacing for q in placed + out):
            continue
        out.append((x, 0, z))
    return out


def build_pond():
    pond = LAYOUT['pond']
    c, R = pond['pos'], pond['radius']
    seg = 40
    rim = [R * (1 + 0.06 * math.sin(3 * i * 2 * math.pi / seg + 1) + 0.04 * math.cos(5 * i * 2 * math.pi / seg)) for i in range(seg)]
    verts = [(c[0], 0.04, c[2])] + [(c[0] + rim[i] * math.cos(2 * math.pi * i / seg), 0.04, c[2] + rim[i] * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    WATER.add(verts, [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)], M_WATER, up=True)
    # Stream to the edge, a slight meander
    a, o = falls_origin()
    ux, uz = math.cos(a), math.sin(a)
    nx, nz = -uz, ux
    start = math.hypot(c[0], c[2]) + R * 0.8
    end = math.hypot(o[0], o[2]) + 0.05
    sv = []
    steps = 8
    for i in range(steps + 1):
        t = i / steps
        d = start + (end - start) * t
        wig = math.sin(t * math.pi * 2) * 0.35
        w = 0.55 + 0.1 * t
        cx, cz = ux * d + nx * wig, uz * d + nz * wig
        sv += [(cx + nx * w, 0.035, cz + nz * w), (cx - nx * w, 0.035, cz - nz * w)]
    WATER.add(sv, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(steps)], M_WATER, up=True)
    # Waterfall: arcs out from the rim and thins into mist far below
    fv = []
    k = 14
    for i in range(k + 1):
        t = i / k
        out = 0.1 + 2.4 * t ** 0.7
        y = 0.03 - 16 * t ** 1.3
        w = 0.62 + 0.9 * t
        cx, cz = o[0] + ux * out, o[2] + uz * out
        fv += [(cx + nx * w, y, cz + nz * w), (cx - nx * w, y, cz - nz * w)]
    FALLS.add(fv, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(k)], M_WATER, inside=lambda q: Vector((0, q.y, 0)))
    # Shore stones, leaving gaps for the stream
    for i in range(22):
        t = 2 * math.pi * i / 22
        if abs(math.atan2(math.sin(t - a), math.cos(t - a))) < 0.35:
            continue
        rr = R * 1.06 + random.uniform(-0.1, 0.15)
        stone((c[0] + rr * math.cos(t), 0, c[2] + rr * math.sin(t)), random.uniform(0.22, 0.42), collide=False)
    COLLIDERS.append({'type': 'cyl', 'pos': [c[0], 0.6, c[2]], 'radius': round(R * 0.95, 3), 'halfHeight': 0.6, 'player': True})
    point_light((c[0], 1.2, c[2]), (0.4, 0.75, 1.0), 25, 0.5)


def build_nature():
    build_pond()
    trees = scatter(48, 1.2, 3.4, [], r_min=10)
    for p in trees:
        tree(p, random.uniform(3.2, 5.6))
    rocks = scatter(26, 0.6, 2.2, trees, r_min=9)
    for p in rocks:
        stone(p, random.uniform(0.3, 0.85))
    bushes = scatter(60, 0.3, 1.4, trees + rocks, r_min=9)
    for p in bushes:
        bush(p, random.uniform(0.35, 0.75))
    for p in scatter(45, 0.1, 1.6, trees + rocks, r_min=8.8):
        flowers(p)
    print('nature', len(trees), 'trees', len(rocks), 'rocks', len(bushes), 'bushes')


# ---------------------------------------------------------------- zones
LIGHTS = []


def point_light(pos, color, power, radius=0.15):
    LIGHTS.append(('POINT', pos, color, power, radius, 0))


def area_light(pos, color, power, size, yaw=0.0, down=False):
    LIGHTS.append(('AREA', pos, color, power, size, (yaw, down)))


def build_core():
    c = LAYOUT['core']['pos']
    prism(PROPS, c, 2.4, 0.22, M_PANEL, seg=12, collide=True)
    prism(PROPS, (c[0], 0.22, c[2]), 1.8, 0.22, M_DARK, seg=12, collide=True)
    prism(PROPS, (c[0], 0.44, c[2]), 0.55, 4.6, M_DARK, seg=6, r_top=0.32, collide=True)
    for i in range(6):
        a = 2 * math.pi * i / 6
        p = (c[0] + 0.5 * math.cos(a), 0.6, c[2] + 0.5 * math.sin(a))
        box(None, (p[0], 2.6, p[2]), (0.05, 4.0, 0.05), None, yaw=-a, neon='cyan')
    floor_ring(c, 2.4, 2.48, 'cyan', y=0.235)
    floor_ring(c, 1.8, 1.86, 'cyan', y=0.455)
    point_light((c[0], 3.4, c[2]), NEON['cyan'], 220, 0.6)
    point_light((c[0], 0.9, c[2]), NEON['cyan'], 60, 0.4)
    # Plaza inlays and benches
    floor_ring(c, 6.95, 7.05, 'cyanDim')
    floor_ring(c, 4.15, 4.2, 'cyanDim')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        p = (5.6 * math.cos(a), 0, 5.6 * math.sin(a))
        yaw = math.atan2(-p[0], -p[2])
        box(PROPS, xf((0, 0.42, 0), p, yaw), (2.2, 0.12, 0.62), M_PANEL, yaw=yaw, collide=True)
        for s in (-0.85, 0.85):
            box(PROPS, xf((s, 0.18, 0), p, yaw), (0.12, 0.36, 0.5), M_DARK, yaw=yaw)
        box(None, xf((0, 0.34, 0.27), p, yaw), (2.0, 0.03, 0.03), None, yaw=yaw, neon='warm')
    sp = LAYOUT['spawn']['pos']
    floor_ring(sp, 1.45, 1.55, 'cyanDim')
    floor_ring(sp, 0.9, 0.94, 'sky')
    point_light((sp[0], 0.6, sp[2]), NEON['cyan'], 30, 0.3)


def build_kiosks():
    for k in LAYOUT['kiosks']:
        p, yaw = k['pos'], k['yaw']
        box(PROPS, xf((0, 0.5, 0), p, yaw), (1.7, 1.0, 0.8), M_PANEL, yaw=yaw)
        box(PROPS, xf((0, 1.02, 0.12), p, yaw), (1.5, 0.08, 0.5), M_DARK, yaw=yaw, pitch=-0.35)
        for s in (-1.42, 1.42):
            box(PROPS, xf((s, 1.75, -0.25), p, yaw), (0.12, 3.5, 0.16), M_DARK, yaw=yaw)
        box(PROPS, xf((0, 3.42, -0.25), p, yaw), (2.96, 0.12, 0.16), M_DARK, yaw=yaw)
        box(None, xf((0, 3.35, -0.16), p, yaw), (2.7, 0.03, 0.03), None, yaw=yaw, neon='cyan')
        box(None, xf((0, 1.0, 0.41), p, yaw), (1.5, 0.03, 0.02), None, yaw=yaw, neon='cyan')
        for s in (-1.42, 1.42):
            box(None, xf((s, 1.75, -0.16), p, yaw), (0.03, 3.3, 0.03), None, yaw=yaw, neon='sky')
        collide_box(xf((0, 0.6, 0), p, yaw), (0.85, 0.6, 0.4), yaw)
        for s in (-1.42, 1.42):
            collide_box(xf((s, 1.75, -0.25), p, yaw), (0.08, 1.75, 0.1), yaw)
        floor_ring(xf((0, 0, 1.9), p, yaw), 0.55, 0.6, 'cyan')
        area_light(xf((0, 2.3, 0.4), p, yaw), NEON['cyan'], 60, 2.4, yaw)
        # server racks behind each kiosk
        for j, s in enumerate((-0.75, 0.75)):
            rp = xf((s, 1.1, -2.6), p, yaw)
            box(PROPS, rp, (1.0, 2.2, 1.0), M_DARK, yaw=yaw, collide=True)
            for row in range(7):
                box(None, xf((s - 0.3 + (row % 3) * 0.06, 0.4 + row * 0.26, -2.09), p, yaw), (0.22, 0.025, 0.02), None, yaw=yaw,
                    neon='cyan' if (row + j) % 3 else 'violet')
    # arc walkway lights
    floor_ring((0, 0, 0), 13.9, 14.0, 'cyanDim', a0=math.radians(-130), a1=math.radians(-50), seg=40)


def build_garden():
    g = LAYOUT['garden']
    c = g['center']
    prism(PROPS, c, 1.5, 0.35, M_PANEL, seg=6, collide=True)
    floor_ring((c[0], 0, c[2]), 1.5, 1.56, 'violet', y=0.36, seg=6)
    floor_ring(c, g['radius'] - 0.08, g['radius'], 'violet')
    floor_ring(c, 3.0, 3.05, 'violet', seg=48)
    point_light((c[0], 2.2, c[2]), NEON['violet'], 160, 0.5)
    for i, cr in enumerate(g['crystals']):
        p = cr['pos']
        prism(PROPS, p, 0.62, 0.45, M_PANEL, seg=6, collide=True, r_top=0.55)
        floor_ring((p[0], 0, p[2]), 0.5, 0.56, 'skill%d' % i, y=0.46, seg=6)
        point_light((p[0], 1.5, p[2]), hex_lin(SKILL_COLORS[i]), 70, 0.25)


def build_gates():
    w = LAYOUT['walkway']
    for x in w['x']:
        strip((x, 0, w['z'][0]), (x, 0, w['z'][1]), 0.07, 'teal')
    for gt in LAYOUT['gates']:
        p = gt['pos']
        for s in (-2.4, 2.4):
            box(PROPS, (p[0] + s, 1.8, p[2]), (0.5, 3.6, 0.5), M_PANEL, collide=True)
            box(None, (p[0] + s * 0.9, 1.8, p[2]), (0.04, 3.2, 0.52), None, neon='teal')
        box(PROPS, (p[0], 3.82, p[2]), (5.4, 0.45, 0.55), M_DARK)
        box(None, (p[0], 3.58, p[2]), (4.3, 0.04, 0.3), None, neon='teal')
        strip((p[0] - 2.1, 0, p[2]), (p[0] + 2.1, 0, p[2]), 0.06, 'teal')
        area_light((p[0], 3.4, p[2]), NEON['teal'], 70, 1.6, down=True)


def build_certs():
    for i, pd in enumerate(LAYOUT['podiums']):
        p, yaw = pd['pos'], pd['yaw']
        prism(PROPS, p, 0.55, 1.0, M_PANEL, seg=8, r_top=0.45, collide=True, phase=math.pi / 8)
        floor_ring((p[0], 0, p[2]), 0.38, 0.43, 'amber', y=1.01, seg=8)
        floor_ring(p, 0.85, 0.9, 'amber', seg=24)
        point_light((p[0], 1.9, p[2]), NEON['amber'], 30, 0.2)


def build_portal():
    pt = LAYOUT['portal']
    p, yaw = pt['pos'], pt['yaw']
    box(PROPS, xf((0, 0.15, 0), p, yaw), (6.2, 0.3, 2.4), M_PANEL, yaw=yaw, collide=True)
    torus(xf((0, 2.75, 0), p, yaw), 2.3, 0.28, b=PROPS, mat=M_DARK, yaw=yaw, seg=48, tube=8)
    torus(xf((0, 2.75, 0.12), p, yaw), 2.02, 0.05, neon='pink', yaw=yaw, seg=64, tube=6)
    torus(xf((0, 2.75, -0.12), p, yaw), 2.02, 0.05, neon='pink', yaw=yaw, seg=64, tube=6)
    for s in (-1, 1):
        box(PROPS, xf((s * 2.45, 0.9, 0), p, yaw), (0.6, 1.5, 0.9), M_DARK, yaw=yaw)
        collide_box(xf((s * 2.45, 1.6, 0), p, yaw), (0.5, 1.6, 0.45), yaw)
    floor_ring(xf((0, 0, 2.6), p, yaw), 1.1, 1.16, 'pink')
    point_light(xf((0, 2.75, 0.6), p, yaw), NEON['pink'], 260, 0.6)
    t = LAYOUT['terminal']
    q, ty = t['pos'], t['yaw']
    box(PROPS, xf((0, 0.55, 0), q, ty), (1.1, 1.1, 0.6), M_PANEL, yaw=ty, collide=True)
    box(PROPS, xf((0, 1.2, -0.05), q, ty), (1.1, 0.7, 0.08), M_DARK, yaw=ty, pitch=-0.25)
    box(None, xf((0, 1.21, 0.0), q, ty), (0.95, 0.56, 0.02), None, yaw=ty, pitch=-0.25, neon='cyan')
    area_light(xf((0, 1.3, 0.4), q, ty), NEON['cyan'], 25, 0.8, ty)


def build_lookout():
    lo = LAYOUT['lookout']
    (x0, z0), (x1, z1), h = lo['min'], lo['max'], lo['height']
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    box(PROPS, (cx, h - 0.15, cz), (x1 - x0, 0.3, z1 - z0), M_PANEL, bottom=True, collide=True)
    for px in (x0 + 0.4, x1 - 0.4):
        for pz in (z0 + 0.4, z1 - 0.4):
            box(PROPS, (px, (h - 0.3) / 2, pz), (0.4, h - 0.3, 0.4), M_DARK, collide=True)
    r = lo['ramp']
    rx0, rx1 = r['x']
    rz0, rz1 = r['z']
    run = rz1 - rz0
    pitch = math.atan2(h, run)
    L = math.hypot(h, run)
    nrm = (0, math.cos(pitch), math.sin(pitch))
    mid = ((rx0 + rx1) / 2, h / 2 - 0.15 * nrm[1], (rz0 + rz1) / 2 - 0.15 * nrm[2])
    box(PROPS, mid, (rx1 - rx0, 0.3, L), M_PANEL, pitch=pitch, bottom=True, collide=True)
    for x in (rx0 + 0.05, rx1 - 0.05):
        box(None, (x, h / 2 + 0.01, (rz0 + rz1) / 2), (0.05, 0.03, L), None, pitch=pitch, neon='sky')
    # Railings with a gap over the ramp
    rail_h = 1.0
    # East side has a gap where the climbing route comes over the edge
    cg = LAYOUT['climb']['ledge']['z']
    segs = [((x0, z0), (x1, z0)), ((x0, z0), (x0, z1)), ((x1, z0), (x1, cg[0])), ((x1, cg[1]), (x1, z1)), ((x0, z1), (rx0, z1)), ((rx1, z1), (x1, z1))]
    for (ax, az), (bx, bz) in segs:
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        sx, sz = max(abs(bx - ax), 0.08), max(abs(bz - az), 0.08)
        box(PROPS, (mx, h + 0.04, mz), (sx, 0.08, sz), M_DARK)
        box(None, (mx, h + rail_h, mz), (sx, 0.05, sz), None, neon='sky')
        box(PROPS, (mx, h + rail_h / 2, mz), (max(sx - 0.06, 0.03) if sx > 0.1 else 0.03, rail_h - 0.1, max(sz - 0.06, 0.03) if sz > 0.1 else 0.03), M_GLASS)
        collide_box((mx, h + rail_h / 2, mz), (sx / 2, rail_h / 2 + 0.3, sz / 2))
    point_light((cx, h + 2.2, cz), NEON['sky'], 70, 0.3)
    # Climbing ledge: a block half the deck's height, with glowing grip lines on both climbable faces
    cl = LAYOUT['climb']['ledge']
    lx0, lx1 = cl['x']
    lz0, lz1 = cl['z']
    lt = cl['top']
    box(PROPS, ((lx0 + lx1) / 2, lt / 2, (lz0 + lz1) / 2), (lx1 - lx0, lt, lz1 - lz0), M_PANEL, collide=True)
    for wall in LAYOUT['climb']['walls']:
        wx = wall['x'] - wall['dir'][0] * 0.015
        for k in range(1, 4):
            y = wall['from'] + (wall['top'] - wall['from']) * k / 4
            box(None, (wx, y, (lz0 + lz1) / 2), (0.02, 0.035, lz1 - lz0 - 0.3), None, neon='sky')
        box(None, (wx, wall['top'] - 0.02, (lz0 + lz1) / 2), (0.03, 0.04, lz1 - lz0), None, neon='cyan')


def build_lamps():
    for p in LAYOUT['lamps']:
        prism(PROPS, p, 0.16, 0.25, M_PANEL, seg=8, collide=False)
        prism(PROPS, (p[0], 0.25, p[2]), 0.06, 2.6, M_DARK, seg=6)
        prism(None, (p[0], 2.85, p[2]), 0.16, 0.22, None, seg=8, neon='warm')
        prism(PROPS, (p[0], 3.07, p[2]), 0.22, 0.06, M_DARK, seg=8)
        collide_cyl(p, 0.18, 3.1)
        point_light((p[0], 2.75, p[2]), (1.0, 0.72, 0.42), 55, 0.12)


def build_labels():
    floor_text('PROJECTS', (0, 0, -10.6), 0.0, 0.85, 'cyan')
    floor_text('SKILLS', (10.8, 0, 1.4), math.atan2(-1, 0), 0.85, 'violet')
    floor_text('EXPERIENCE', (-11.2, 0, 0), math.atan2(1, 0), 0.85, 'teal')
    floor_text('CERTIFICATIONS', (6.9, 0, 8.4), math.atan2(-0.6, -0.8), 0.6, 'amber')
    floor_text('CONTACT', (-6.7, 0, 9.4), math.atan2(0.55, -0.83), 0.7, 'pink')
    floor_text('AJAY SARVAJEETH', (0, 0, 14.4), 0.0, 1.05, 'ivory')
    floor_text('AI / ML ENGINEER', (0, 0, 15.9), 0.0, 0.55, 'cyan')


# ---------------------------------------------------------------- ground albedo
def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    t = np.clip(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1)
    return np.hypot(px - (ax + t * dx), pz - (az + t * dz))


def draw_ground():
    """Ground albedo (linear, blender row order) and the grass mask (row 0 at z = -EXTENT)."""
    n = GROUND_RES
    t = (np.arange(n) + 0.5) / n
    px = -EXTENT + t * 2 * EXTENT
    X, Z = np.meshgrid(px, px)
    R = np.hypot(X, Z)
    ang = np.arctan2(Z, X)

    # Grass: two scales of value noise in green with soil showing through in places
    def noise(f, seed):
        return (np.sin(X * f + seed) * np.cos(Z * f * 1.3 - seed * 0.7) + np.sin((X + Z) * f * 0.7 + seed * 2.1)) * 0.25 + 0.5
    n1 = noise(0.35, 1.7)
    n2 = noise(1.9, 4.2)
    grass_c = np.array([0.032, 0.062, 0.022], np.float32)
    col = grass_c * (0.7 + 0.45 * n1 + 0.2 * n2)[..., None]
    soil = (n1 * 0.7 + n2 * 0.3) > 0.78
    col[soil] = col[soil] * 0.4 + np.array([0.05, 0.04, 0.026], np.float32) * 0.6

    def paint(mask, c, k=1.0):
        col[mask] = col[mask] * (1 - k) + np.array(c, np.float32) * k

    # Paving: 1 m stone tiles only where people walk
    tx, tz = np.floor(X), np.floor(Z)
    rnd = (np.sin(tx * 12.9898 + tz * 78.233) * 43758.5453) % 1
    gx = np.abs(((X + 0.5) % 1) - 0.5)
    gz = np.abs(((Z + 0.5) % 1) - 0.5)
    grout = np.minimum(gx, gz) < 0.02
    stone = np.array([0.058, 0.056, 0.054], np.float32)
    edge_c = [0.1, 0.098, 0.094]

    d = np.full_like(X, 99)
    for a, b in PATHS:
        d = np.minimum(d, seg_dist(X, Z, a, b))
    w = 1.3
    arc = (np.abs(R - 14.6) < 1.5) & (ang > math.radians(-132)) & (ang < math.radians(-48))
    paved = (d < w) | arc | (R < 7.0)
    wk = LAYOUT['walkway']
    walk = (X > wk['x'][0]) & (X < wk['x'][1]) & (Z > wk['z'][0]) & (Z < wk['z'][1])
    paved |= walk
    for k in LAYOUT['kiosks']:
        kp, ky = k['pos'], k['yaw']
        # pad under the kiosk and its racks
        lx = (X - kp[0]) * math.cos(ky) - (Z - kp[2]) * math.sin(ky)
        lz = (X - kp[0]) * math.sin(ky) + (Z - kp[2]) * math.cos(ky)
        paved |= (np.abs(lx) < 1.9) & (lz > -3.4) & (lz < 2.6)
    for pd in LAYOUT['podiums']:
        paved |= np.hypot(X - pd['pos'][0], Z - pd['pos'][2]) < 1.3
    pt = LAYOUT['portal']['pos']
    paved |= np.hypot(X - pt[0], Z - pt[2]) < 4.2
    tp = LAYOUT['terminal']['pos']
    paved |= np.hypot(X - tp[0], Z - tp[2]) < 1.5
    sp = LAYOUT['spawn']['pos']
    paved |= np.hypot(X - sp[0], Z - sp[2]) < 2.0
    paved |= (np.abs(X) < 8.6) & (Z > 13.3) & (Z < 16.6)
    lo = LAYOUT['lookout']
    under_lookout = (X > lo['min'][0] - 0.4) & (X < lo['max'][0] + 0.4) & (Z > lo['min'][1] - 0.4) & (Z < lo['max'][1] + 0.4)
    ramp = (X > lo['ramp']['x'][0] - 0.3) & (X < lo['ramp']['x'][1] + 0.3) & (Z > lo['ramp']['z'][0]) & (Z < lo['ramp']['z'][1] + 0.6)
    paved |= under_lookout | ramp

    tile = stone * (0.85 + 0.3 * rnd)[..., None]
    col[paved] = tile[paved]
    paint(paved & grout, [0.04, 0.04, 0.04])
    # Curbs where paving meets grass
    edge = (((np.abs(d - w) < 0.06) & ~arc & (R > 7.0)) | ((np.abs(np.abs(R - 14.6) - 1.5) < 0.06) & arc)) & ~walk
    paint(edge, edge_c)
    # Plaza rings and ribs
    for rr in (2.9, 5.0, 7.0):
        paint(np.abs(R - rr) < 0.05, edge_c)
    rib = (np.abs(((ang + math.pi / 12) % (math.pi / 6)) - math.pi / 12) * R < 0.04) & (R > 4.2) & (R < 7)
    paint(rib, edge_c)
    paint(walk & ~grout, [0.05, 0.058, 0.056])
    for zz in np.arange(wk['z'][0] + 1, wk['z'][1], 1.0):
        paint(walk & (np.abs(Z - zz) < 0.03), [0.07, 0.1, 0.095])
    paint(np.hypot(X - pt[0], Z - pt[2]) < 4.2, [0.068, 0.055, 0.062], 0.5)
    # Skills garden: stepping stones round the crystals, grass in between
    for cr in LAYOUT['garden']['crystals']:
        p = cr['pos']
        dd = np.hypot(X - p[0], Z - p[2])
        paint(dd < 1.05, [0.062, 0.058, 0.066])
        paint(np.abs(dd - 1.05) < 0.035, [0.12, 0.1, 0.16])
        paved |= dd < 1.05
    gc = LAYOUT['garden']['center']
    paint(np.hypot(X - gc[0], Z - gc[2]) < 1.9, [0.062, 0.058, 0.066])
    paved |= np.hypot(X - gc[0], Z - gc[2]) < 1.9

    # Pond and stream beds
    pond = LAYOUT['pond']
    pc = pond['pos']
    wet = np.hypot(X - pc[0], Z - pc[2]) < pond['radius'] * 1.12
    a, o = falls_origin()
    ux, uz = math.cos(a), math.sin(a)
    along = X * ux + Z * uz
    across = -X * uz + Z * ux
    start = math.hypot(pc[0], pc[2])
    wig = np.sin((along - start) / (math.hypot(o[0], o[2]) - start) * math.pi * 2) * 0.35
    stream = (along > start) & (np.abs(across - (-pc[0] * uz + pc[2] * ux) - wig) < 0.85)
    wet |= stream
    paint(wet, [0.022, 0.026, 0.02])

    # Soil lip at the island edge
    rim_r = np.vectorize(outline_radius)(ang)
    lip = (rim_r - R < 0.35) & (rim_r - R > -0.5)
    paint(lip, [0.045, 0.034, 0.024])

    grass = (rim_r - R > 0.45) & ~paved & ~wet
    return np.ascontiguousarray(np.flipud(col)), grass


def save_mask(mask, path, size=512):
    step = mask.shape[0] // size
    m = mask[::step, ::step].astype(np.float32)
    rgb = np.repeat(m[..., None], 3, axis=2)
    im = image_from(np.ascontiguousarray(np.flipud(rgb)), 'grass_mask')
    im.file_format = 'PNG'
    im.save(filepath=path)
    print('wrote', path)


def image_from(arr, name, encode=True):
    h, w = arr.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=not encode)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = srgb(arr) if encode else arr
    im.pixels.foreach_set(rgba.ravel())
    # generated images are re-generated (blank) by the renderer unless their pixels are packed
    im.pack()
    return im


def save_webp(arr_linear, path, quality=88):
    im = image_from(arr_linear, os.path.basename(path))
    im.file_format = 'WEBP'
    im.save(filepath=path, quality=quality)
    print('wrote', path)


# ---------------------------------------------------------------- scene, lights, bake
def setup_scene():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e:  # CPU fallback
        print('GPU unavailable', e)
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.017, 0.04, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.world = world
    sun = bpy.data.lights.new('moon', 'SUN')
    sun.energy = 0.55
    sun.color = (0.62, 0.74, 1.0)
    sun.angle = math.radians(4)
    so = bpy.data.objects.new('moon', sun)
    so.rotation_euler = (math.radians(38), math.radians(-18), math.radians(28))
    sc.collection.objects.link(so)
    # Low warm afterglow from the sunset side (three's -z)
    dusk = bpy.data.lights.new('dusk', 'SUN')
    dusk.energy = 0.18
    dusk.color = (1.0, 0.55, 0.42)
    dusk.angle = math.radians(8)
    do = bpy.data.objects.new('dusk', dusk)
    do.rotation_euler = (math.radians(78), 0, math.radians(180))
    sc.collection.objects.link(do)
    for kind, pos, color, power, size, extra in LIGHTS:
        ld = bpy.data.lights.new('l', kind)
        ld.color = color
        ld.energy = power
        if kind == 'POINT':
            ld.shadow_soft_size = size
        else:
            ld.size = size
        ob = bpy.data.objects.new('l', ld)
        ob.location = tob(pos)
        if kind == 'AREA':
            yaw, down = extra
            # area lights emit along blender -z (down); tilt to emit along three's +z, then yaw
            ob.rotation_euler = (0, 0, 0) if down else (math.radians(-90), 0, yaw)
        sc.collection.objects.link(ob)


def bake(ob, res, kind, name):
    img = bpy.data.images.new(name, res, res, alpha=False, float_buffer=True)
    for m in ob.data.materials:
        nodes = m.node_tree.nodes
        node = nodes.get('bake_target') or nodes.new('ShaderNodeTexImage')
        node.name = 'bake_target'
        node.image = img
        nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bk = bpy.context.scene.render.bake
    bk.margin = 6
    bk.use_clear = True
    if kind == 'DIFFUSE':
        bk.use_pass_direct = True
        bk.use_pass_indirect = True
        bk.use_pass_color = False
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, use_clear=True)
    else:
        bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, margin=6, use_clear=True)
    arr = np.empty(res * res * 4, np.float32)
    img.pixels.foreach_get(arr)
    print('baked', name, float(arr.max()), float(arr[0::4].mean()))
    for m in ob.data.materials:
        m.node_tree.nodes.remove(m.node_tree.nodes['bake_target'])
    return arr.reshape(res, res, 4)[..., :3]


def blur(a, passes=1):
    for _ in range(passes):
        p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode='edge')
        a = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 4 * p[1:-1, 1:-1]) / 8
    return a


def planar_uv(ob):
    me = ob.data
    uv = me.uv_layers.new(name='uv')
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co  # blender (x, -z, y)
        uv.data[loop.index].uv = ((co.x + EXTENT) / (2 * EXTENT), (co.y + EXTENT) / (2 * EXTENT))


def smart_uv(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def render_previews():
    sc = bpy.context.scene
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    for name, pos, target in (('spawn', (0, 4.2, 19.5), (0, 1.2, 4)), ('aerial', (26, 26, 34), (0, -2, 0)),
                              ('pond', (-6, 5, 12), (3, 0, 22))):
        cam = bpy.data.cameras.new(name)
        cam.lens = 28
        co = bpy.data.objects.new(name, cam)
        sc.collection.objects.link(co)
        co.location = tob(pos)
        d = tob(target) - tob(pos)
        co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co
        sc.render.filepath = '/tmp/world-%s.png' % name
        bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- main
def main():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    global M_GROUND
    albedo, grass = draw_ground()
    albedo_img = image_from(albedo, 'ground_albedo', encode=False)
    albedo_img.colorspace_settings.name = 'Linear Rec.709'
    M_GROUND = material('ground', (1, 1, 1), 0.55, 0.0, image=albedo_img)

    build_island()
    build_core()
    build_kiosks()
    build_garden()
    build_gates()
    build_certs()
    build_portal()
    build_lookout()
    build_lamps()
    build_labels()
    build_nature()
    satellite((-44, -3, -26), 5.5, 'violet')
    satellite((47, 2, -14), 4.0, 'cyan')
    satellite((-20, 6, -52), 6.5, 'sky')
    satellite((30, -7, 40), 4.5, 'pink')

    ground = GROUND.build()
    props = PROPS.build()
    neon = NEONB.build()
    rock = ROCK.build()
    nature = NATURE.build()
    foliage = FOLIAGE.build()
    WATER.build()
    FALLS.build()
    for ob in (neon, rock, nature, foliage):
        ob.data.color_attributes.active_color = ob.data.color_attributes['Col']
    setup_scene()

    if RENDER_ONLY:
        planar_uv(ground)
        render_previews()
        return

    planar_uv(ground)
    smart_uv(props)

    light = bake(ground, LIGHT_RES, 'DIFFUSE', 'ground_light')
    light = blur(light, 2) / LM_SCALE
    save_webp(light, os.path.join(OUT, 'ground-light.webp'))
    save_webp(albedo, os.path.join(OUT, 'ground.webp'))
    save_mask(grass, os.path.join(OUT, 'grass-mask.png'))
    atlas = bake(props, PROPS_RES, 'COMBINED', 'props_atlas')
    save_webp(blur(atlas, 1), os.path.join(OUT, 'props.webp'))

    # Export meshes only: materials are rebuilt in three.js from the baked textures
    for ob in bpy.data.objects:
        ob.select_set(ob.name in ('ground', 'props', 'neon', 'rock', 'nature', 'foliage', 'water', 'falls'))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'world.raw.glb'), export_format='GLB', use_selection=True,
        export_materials='NONE', export_normals=False, export_texcoords=True,
        export_vertex_color='ACTIVE', export_yup=True)

    json.dump({'outline': [[round(x, 3), round(z, 3)] for x, z in OUTLINE], 'shapes': COLLIDERS},
              open(os.path.join(ROOT, 'components', 'explore', 'colliders.json'), 'w'), separators=(',', ':'))
    print('colliders', len(COLLIDERS))


M_GROUND = None
main()
