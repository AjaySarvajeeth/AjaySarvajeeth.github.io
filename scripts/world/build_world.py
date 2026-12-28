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
                for loop in face.loops:
                    loop[self.col] = (*color, 1.0)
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

    # Rim: a glowing band around the edge and a lip
    rim = []
    for i in range(SEG + 1):
        x, z = OUTLINE[i % SEG]
        L = math.hypot(x, z)
        rim.append((x - x / L * 0.0, 0.02, z - z / L * 0.0))
        rim.append((x - x / L * 0.18, 0.02, z - z / L * 0.18))
    NEONB.add(rim, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(SEG)], NEON_MATS['cyan'], color=NEON['cyan'], up=True)
    side = []
    for i in range(SEG + 1):
        x, z = OUTLINE[i % SEG]
        side.append((x * 1.001, -0.12, z * 1.001))
        side.append((x * 1.001, -0.2, z * 1.001))
    NEONB.add(side, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(SEG)], NEON_MATS['violet'], color=NEON['violet'])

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
    rock_faces(pts, tip, (0.07, 0.075, 0.11), (0.012, 0.01, 0.03))

    # Crystals hanging under the island
    for i in range(14):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(8, 24)
        y = -random.uniform(1.4, 6) * (1 - r / 32) - 1.2
        crystal((r * math.cos(a), y, r * math.sin(a)), random.uniform(0.25, 0.6), random.choice(['cyan', 'violet', 'sky']))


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
        rim = 0.25 * max(0.0, 1 - abs(nrm.y)) * t
        return (base[0] * lit + rim * 0.04, base[1] * lit + rim * 0.12, base[2] * lit + rim * 0.2)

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
    ROCK.add(top, [tuple(range(seg))], M_DARK, up=True, color=(0.05, 0.055, 0.08))
    rings = [top]
    for s, dy in ((0.85, -radius * 0.45), (0.55, -radius * 0.95), (0.25, -radius * 1.4)):
        rings.append([(c[0] + (p[0] - c[0]) * s * random.uniform(0.9, 1.1), c[1] + dy + random.uniform(-0.3, 0.3),
                       c[2] + (p[2] - c[2]) * s * random.uniform(0.9, 1.1)) for p in top])
    rock_faces(rings, (c[0], c[1] - radius * 1.9, c[2]), (0.06, 0.065, 0.1), (0.01, 0.01, 0.025), cx=c[0], cz=c[2])
    ring = []
    for i in range(seg + 1):
        p = top[i % seg]
        ring.append((p[0], c[1] + 0.02, p[2]))
        ring.append((c[0] + (p[0] - c[0]) * 0.93, c[1] + 0.02, c[2] + (p[2] - c[2]) * 0.93))
    NEONB.add(ring, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(seg)], NEON_MATS[neon], color=neon_color(neon), up=True)
    for _ in range(3):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(0, radius * 0.5)
        crystal((c[0] + r * math.cos(a), c[1] + 0.1, c[2] + r * math.sin(a)), random.uniform(0.3, 0.7), neon)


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
    point_light((c[0], 3.4, c[2]), NEON['cyan'], 380, 0.6)
    point_light((c[0], 0.9, c[2]), NEON['cyan'], 90, 0.4)
    # Plaza inlays and benches
    floor_ring(c, 6.95, 7.05, 'cyan')
    floor_ring(c, 4.15, 4.2, 'sky')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        p = (5.6 * math.cos(a), 0, 5.6 * math.sin(a))
        yaw = math.atan2(-p[0], -p[2])
        box(PROPS, xf((0, 0.42, 0), p, yaw), (2.2, 0.12, 0.62), M_PANEL, yaw=yaw, collide=True)
        for s in (-0.85, 0.85):
            box(PROPS, xf((s, 0.18, 0), p, yaw), (0.12, 0.36, 0.5), M_DARK, yaw=yaw)
        box(None, xf((0, 0.34, 0.27), p, yaw), (2.0, 0.03, 0.03), None, yaw=yaw, neon='sky')
    sp = LAYOUT['spawn']['pos']
    floor_ring(sp, 1.45, 1.55, 'cyan')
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
        area_light(xf((0, 2.3, 0.4), p, yaw), NEON['cyan'], 90, 2.4, yaw)
        # server racks behind each kiosk
        for j, s in enumerate((-0.75, 0.75)):
            rp = xf((s, 1.1, -2.6), p, yaw)
            box(PROPS, rp, (1.0, 2.2, 1.0), M_DARK, yaw=yaw, collide=True)
            for row in range(7):
                box(None, xf((s - 0.3 + (row % 3) * 0.06, 0.4 + row * 0.26, -2.09), p, yaw), (0.22, 0.025, 0.02), None, yaw=yaw,
                    neon='cyan' if (row + j) % 3 else 'violet')
    # arc walkway lights
    floor_ring((0, 0, 0), 13.9, 14.0, 'cyan', a0=math.radians(-130), a1=math.radians(-50), seg=40)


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
    segs = [((x0, z0), (x1, z0)), ((x0, z0), (x0, z1)), ((x1, z0), (x1, z1)), ((x0, z1), (rx0, z1)), ((rx1, z1), (x1, z1))]
    for (ax, az), (bx, bz) in segs:
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        sx, sz = max(abs(bx - ax), 0.08), max(abs(bz - az), 0.08)
        box(PROPS, (mx, h + 0.04, mz), (sx, 0.08, sz), M_DARK)
        box(None, (mx, h + rail_h, mz), (sx, 0.05, sz), None, neon='sky')
        box(PROPS, (mx, h + rail_h / 2, mz), (max(sx - 0.06, 0.03) if sx > 0.1 else 0.03, rail_h - 0.1, max(sz - 0.06, 0.03) if sz > 0.1 else 0.03), M_GLASS)
        collide_box((mx, h + rail_h / 2, mz), (sx / 2, rail_h / 2 + 0.3, sz / 2))
    point_light((cx, h + 2.2, cz), NEON['sky'], 70, 0.3)


def build_lamps():
    for p in LAYOUT['lamps']:
        prism(PROPS, p, 0.16, 0.25, M_PANEL, seg=8, collide=False)
        prism(PROPS, (p[0], 0.25, p[2]), 0.06, 2.6, M_DARK, seg=6)
        prism(None, (p[0], 2.85, p[2]), 0.16, 0.22, None, seg=8, neon='white')
        prism(PROPS, (p[0], 3.07, p[2]), 0.22, 0.06, M_DARK, seg=8)
        collide_cyl(p, 0.18, 3.1)
        point_light((p[0], 2.75, p[2]), (0.55, 0.88, 1.0), 70, 0.12)


def build_labels():
    floor_text('PROJECTS', (0, 0, -10.6), 0.0, 0.85, 'cyan')
    floor_text('SKILLS', (10.8, 0, 1.4), math.atan2(-1, 0), 0.85, 'violet')
    floor_text('EXPERIENCE', (-11.2, 0, 0), math.atan2(1, 0), 0.85, 'teal')
    floor_text('CERTIFICATIONS', (6.9, 0, 8.4), math.atan2(-0.6, -0.8), 0.6, 'amber')
    floor_text('CONTACT', (-6.7, 0, 9.4), math.atan2(0.55, -0.83), 0.7, 'pink')
    floor_text('AJAY SARVAJEETH', (0, 0, 14.4), 0.0, 1.05, 'white')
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
    n = GROUND_RES
    t = (np.arange(n) + 0.5) / n
    px = -EXTENT + t * 2 * EXTENT
    X, Z = np.meshgrid(px, px)  # row index = z (image v); flipped when written
    col = np.zeros((n, n, 3), np.float32)
    base = np.array([0.03, 0.035, 0.048], np.float32)
    col[:] = base
    # 2 m tiles with slight per-tile variation and thin grout
    tx, tz = np.floor(X / 2), np.floor(Z / 2)
    rnd = (np.sin(tx * 12.9898 + tz * 78.233) * 43758.5453) % 1
    col *= (0.88 + 0.24 * rnd)[..., None]
    gx = np.abs(((X + 1) % 2) - 1)
    gz = np.abs(((Z + 1) % 2) - 1)
    grout = (np.minimum(gx, gz) < 0.025)
    col[grout] = [0.05, 0.065, 0.08]

    def paint(mask, c, k=1.0):
        col[mask] = col[mask] * (1 - k) + np.array(c, np.float32) * k

    R = np.hypot(X, Z)
    # paths
    path_c = [0.052, 0.06, 0.075]
    edge_c = [0.11, 0.15, 0.19]
    w = 1.3
    segs = [((0, -7), (0, -13.5)), ((7, 0), (13, 2.4)), ((-7, 0), (-14.4, 0)), ((0, 7), (0, 10)),
            ((5, 5), (9.6, 10.6)), ((-5, 5), (-8.7, 11.8)), ((-0.9, 16.5), (-3.4, 14.8))]
    d = np.full_like(X, 99)
    for a, b in segs:
        d = np.minimum(d, seg_dist(X, Z, a, b))
    ang = np.arctan2(Z, X)
    arc = (np.abs(R - 14.6) < 1.5) & (ang > math.radians(-132)) & (ang < math.radians(-48))
    on_path = (d < w) | arc
    paint(on_path & ~grout, path_c)
    paint(((np.abs(d - w) < 0.05) & ~arc) | ((np.abs(np.abs(R - 14.6) - 1.5) < 0.05) & (ang > math.radians(-132)) & (ang < math.radians(-48))), edge_c)
    # experience walkway
    wk = LAYOUT['walkway']
    walk = (X > wk['x'][0]) & (X < wk['x'][1]) & (Z > wk['z'][0]) & (Z < wk['z'][1])
    paint(walk & ~grout, [0.045, 0.062, 0.066])
    for zz in np.arange(wk['z'][0] + 1, wk['z'][1], 1.0):
        paint(walk & (np.abs(Z - zz) < 0.03), [0.07, 0.11, 0.11])
    # plaza: lighter disc with concentric rings and radial ribs
    plaza = R < 7.0
    paint(plaza & ~grout, [0.06, 0.068, 0.085])
    for rr in (2.9, 5.0):
        paint(np.abs(R - rr) < 0.04, edge_c)
    rib = (np.abs(((ang + math.pi / 12) % (math.pi / 6)) - math.pi / 12) * R < 0.04) & (R > 4.2) & (R < 7)
    paint(rib, edge_c)
    # zone floors
    g = LAYOUT['garden']['center']
    gr = np.hypot(X - g[0], Z - g[2])
    paint((gr < LAYOUT['garden']['radius']) & ~grout, [0.055, 0.05, 0.08])
    for cr in LAYOUT['garden']['crystals']:
        p = cr['pos']
        paint(np.abs(np.hypot(X - p[0], Z - p[2]) - 1.0) < 0.03, [0.16, 0.12, 0.26])
    for pd in LAYOUT['podiums']:
        p = pd['pos']
        paint(np.hypot(X - p[0], Z - p[2]) < 1.3, [0.07, 0.062, 0.05])
    pt = LAYOUT['portal']['pos']
    paint(np.hypot(X - pt[0], Z - pt[2]) < 4.2, [0.07, 0.05, 0.07])
    lo = LAYOUT['lookout']
    paint((X > lo['min'][0] - 0.4) & (X < lo['max'][0] + 0.4) & (Z > lo['min'][1] - 0.4) & (Z < lo['max'][1] + 0.4), [0.04, 0.05, 0.062])
    # rim band following the outline
    rim_r = np.vectorize(outline_radius)(ang)
    paint((rim_r - R < 0.9) & (rim_r - R > 0), [0.08, 0.1, 0.13])
    paint(np.abs(rim_r - R - 0.9) < 0.04, edge_c)
    # image rows run bottom-up in blender (v = -z), the grid was drawn with row 0 at z = -EXTENT
    return np.ascontiguousarray(np.flipud(col))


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
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.014, 0.02, 0.04, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.world = world
    sun = bpy.data.lights.new('moon', 'SUN')
    sun.energy = 0.55
    sun.color = (0.62, 0.74, 1.0)
    sun.angle = math.radians(4)
    so = bpy.data.objects.new('moon', sun)
    so.rotation_euler = (math.radians(38), math.radians(-18), math.radians(28))
    sc.collection.objects.link(so)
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
    for name, pos, target in (('spawn', (0, 4.2, 19.5), (0, 1.2, 4)), ('aerial', (26, 26, 34), (0, -2, 0))):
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
    albedo = draw_ground()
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
    satellite((-44, -3, -26), 5.5, 'violet')
    satellite((47, 2, -14), 4.0, 'cyan')
    satellite((-20, 6, -52), 6.5, 'sky')
    satellite((30, -7, 40), 4.5, 'pink')

    ground = GROUND.build()
    props = PROPS.build()
    neon = NEONB.build()
    rock = ROCK.build()
    for ob in (neon, rock):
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
    atlas = bake(props, PROPS_RES, 'COMBINED', 'props_atlas')
    save_webp(blur(atlas, 1), os.path.join(OUT, 'props.webp'))

    # Export meshes only: materials are rebuilt in three.js from the baked textures
    for ob in bpy.data.objects:
        ob.select_set(ob.name in ('ground', 'props', 'neon', 'rock'))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'world.raw.glb'), export_format='GLB', use_selection=True,
        export_materials='NONE', export_normals=False, export_texcoords=True,
        export_vertex_color='ACTIVE', export_yup=True)

    json.dump({'outline': [[round(x, 3), round(z, 3)] for x, z in OUTLINE], 'shapes': COLLIDERS},
              open(os.path.join(ROOT, 'components', 'explore', 'colliders.json'), 'w'), separators=(',', ':'))
    print('colliders', len(COLLIDERS))


M_GROUND = None
main()
