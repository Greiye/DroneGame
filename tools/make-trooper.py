# Headless Blender: build the Iron Sparrow trooper (an original camo soldier) from primitives, paint its
# 1024 px texture atlas in code and rig it with Mixamo bone names, so tools/cut-kori.py can bake it onto
# the humanoid pivot skeleton like KORI. Every part is weighted 100 % to one bone (the game moves rigid
# pieces anyway). Nothing here comes from another model or texture.
# Run: python3 -I tools/make-trooper.py assets-src/models/trooper.glb --low        (the game's version)
#      python3 -I tools/make-trooper.py assets-src/models/trooper-hd.glb           (detailed version)
#      python3 -I tools/cut-kori.py assets-src/models/trooper.glb src/assets/trooperModel.js public/models/trooper.webp 4000
import bpy, bmesh, sys, math, os, tempfile, numpy as np
from mathutils import Vector, Matrix
from PIL import Image

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
LOW = '--low' in sys.argv  # performance version: ~1/3 the triangles, 512 px atlas, no small details
OUT = ARGS[0]
SEED = 7
rng = np.random.default_rng(SEED)
TEX = 512 if LOW else 1024
PX = TEX / 1024  # texel sizes below are given for the 1024 px atlas
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------------------------------------------------------------- texture atlas
# UV cells (u0, v0, u1, v1). The game tints only the cloth cell (u < 0.5) per kit.
CELLS = {
    'cloth': (0.0, 0.0, 0.5, 1.0),
    'gear': (0.5, 0.5, 0.75, 1.0),
    'face': (0.75, 0.75, 1.0, 1.0),
    'helmet': (0.75, 0.5, 1.0, 0.75),
    'boot': (0.5, 0.25, 0.75, 0.5),
    'skin': (0.75, 0.25, 1.0, 0.5),
    'dark': (0.5, 0.0, 0.75, 0.25),
    'web': (0.75, 0.0, 1.0, 0.25),
}

def noise(h, w, cell, seed):
    r = np.random.default_rng(seed).random((h // cell + 3, w // cell + 3)).astype(np.float32)
    im = Image.fromarray((r * 255).astype(np.uint8)).resize(((w // cell + 3) * cell, (h // cell + 3) * cell), Image.BICUBIC)
    return np.asarray(im, np.float32)[cell:cell + h, cell:cell + w] / 255.0

def fbm(h, w, cells, seed):
    out = np.zeros((h, w), np.float32); tot = 0
    for i, c in enumerate(cells):
        a = 1.0 / (i + 1); out += noise(h, w, c, seed + i * 31) * a; tot += a
    return out / tot

def fabric(h, w, seed, amt=10):
    y, x = np.mgrid[0:h, 0:w]
    weave = (np.sin(x * 1.9) * np.sin(y * 1.9)) * 0.5 + 0.5
    return (noise(h, w, 2, seed) - 0.5) * amt + (weave - 0.5) * amt * 0.5

def flat(h, w, rgb, seed, amt=12, cells=(24, 6)):
    n = (fbm(h, w, cells, seed) - 0.5) * amt * 2 + fabric(h, w, seed + 5, amt * 0.4)
    return np.clip(np.array(rgb, np.float32)[None, None] + n[..., None], 0, 255)

def camo(h, w):
    # Woodland-style blobs: tan ground, olive and brown patches, thin black streaks.
    out = np.empty((h, w, 3), np.float32); out[:] = (172, 156, 114)
    a = fbm(h, w, (88, 40, 14), 11); out[a > 0.53] = (96, 104, 60)
    b = fbm(h, w, (72, 30, 10), 23); out[b > 0.56] = (106, 80, 52)
    c = fbm(h, w, (56, 22, 8), 37); d = fbm(h, w, (120, 40), 41)
    out[(c > 0.63) & (d > 0.5)] = (40, 38, 31)
    out += fabric(h, w, 3, 9)[..., None]
    out *= (0.9 + 0.2 * fbm(h, w, (160, 60), 51))[..., None]  # gentle fading
    return np.clip(out, 0, 255)

def gear(h, w, rgb, seed):
    g = flat(h, w, rgb, seed, 9)
    y = np.arange(h)[:, None]
    R, B, C = max(2, round(26 * PX)), max(1, round(8 * PX)), max(2, round(34 * PX))
    band = ((y % R) < B) & ((np.arange(w)[None] % C) > max(1, round(3 * PX)))  # webbing rows, cut every few cm
    g[band] *= 0.82
    edge = ((y % R) == B) | ((y % R) == 0)
    g[np.broadcast_to(edge, (h, w))] *= 0.7
    return g

def face(h, w):
    f = flat(h, w, (196, 148, 116), 61, 7, (40, 10))
    X, Y = np.meshgrid(np.linspace(-1, 1, w), np.linspace(1, -1, h))  # x right on screen, y up
    def ell(cx, cy, rx, ry): return ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2
    def paint(mask, rgb, k=1.0):
        f[mask] = f[mask] * (1 - k) + np.array(rgb, np.float32) * k
    # projection: x -0.09..0.09 m -> -1..1, z 1.53..1.76 m -> -1..1 (see head_uv)
    zc = lambda z: (z - 1.645) / 0.115
    xc = lambda x: x / 0.09
    paint(Y > zc(1.715), (44, 34, 28), 0.9)  # short hair, mostly under the helmet
    k = np.clip((zc(1.612) - Y) * 4, 0, 1) * np.clip(1 - ell(0, zc(1.575), 1.0, 0.6), 0, 1) ** 0.5 * 0.16
    f = f * (1 - k[..., None]) + np.array((70, 62, 54), np.float32) * k[..., None]  # stubble
    for s in (-1, 1):
        paint(ell(xc(s * 0.032), zc(1.651), 0.2, 0.07) < 1, (236, 232, 222))
        paint(ell(xc(s * 0.032), zc(1.651), 0.085, 0.07) < 1, (64, 78, 62))
        paint((ell(xc(s * 0.033), zc(1.673), 0.27, 0.035) < 1), (58, 44, 34), 0.85)  # brows
    paint(ell(0, zc(1.586), 0.26, 0.03) < 1, (130, 84, 72), 0.8)  # mouth
    paint(ell(0, zc(1.62), 0.12, 0.1) < 1, (178, 128, 100), 0.5)  # nose shade
    sh = np.clip(np.abs(X) - 0.6, 0, 1)[..., None] * 0.35  # darker toward the sides
    return np.clip(f * (1 - sh), 0, 255)

def build_atlas(path):
    A = np.zeros((TEX, TEX, 3), np.float32)
    def put(name, img):
        u0, v0, u1, v1 = CELLS[name]
        x0, x1 = int(u0 * TEX), int(u1 * TEX); y0, y1 = int((1 - v1) * TEX), int((1 - v0) * TEX)
        A[y0:y1, x0:x1] = img
    put('cloth', camo(TEX, TEX // 2))
    put('gear', gear(TEX // 2, TEX // 4, (150, 126, 88), 71))
    put('face', face(TEX // 4, TEX // 4))
    put('helmet', flat(TEX // 4, TEX // 4, (112, 110, 78), 81, 14, (30, 8)))
    put('boot', flat(TEX // 4, TEX // 4, (62, 50, 40), 91, 8, (20, 4)))
    put('skin', flat(TEX // 4, TEX // 4, (196, 148, 116), 101, 6, (30, 8)))
    put('dark', flat(TEX // 4, TEX // 4, (30, 32, 34), 111, 6, (16, 4)))
    put('web', gear(TEX // 4, TEX // 4, (84, 88, 60), 121))
    Image.fromarray(A.astype(np.uint8)).save(path)
    return path

# ---------------------------------------------------------------- skeleton
# Joint positions in metres: z up, figure faces -Y, its left side at +X (mirrored for the right).
J = {'hips': (0, 0, 0.98), 'spine': (0, 0, 1.10), 'chest': (0, 0, 1.30), 'neck': (0, 0, 1.50),
     'head': (0, 0, 1.58), 'head_top': (0, 0, 1.80)}
for s, k in ((1, 'l'), (-1, 'r')):
    J.update({'clav_' + k: (0.05 * s, 0, 1.45), 'shoulder_' + k: (0.215 * s, 0, 1.43),
              'elbow_' + k: (0.225 * s, 0.01, 1.15), 'wrist_' + k: (0.235 * s, -0.005, 0.91),
              'hand_' + k: (0.24 * s, -0.01, 0.80), 'hip_' + k: (0.095 * s, 0, 0.95),
              'knee_' + k: (0.10 * s, -0.01, 0.52), 'ankle_' + k: (0.10 * s, 0.01, 0.10),
              'toe_' + k: (0.10 * s, -0.13, 0.02)})
BONES = [('Hips', None, 'hips', 'spine'), ('Spine', 'Hips', 'spine', 'chest'), ('Spine2', 'Spine', 'chest', 'neck'),
         ('Neck', 'Spine2', 'neck', 'head'), ('Head', 'Neck', 'head', 'head_top')]
for k, S in (('l', 'Left'), ('r', 'Right')):
    BONES += [(S + 'Shoulder', 'Spine2', 'clav_' + k, 'shoulder_' + k), (S + 'Arm', S + 'Shoulder', 'shoulder_' + k, 'elbow_' + k),
              (S + 'ForeArm', S + 'Arm', 'elbow_' + k, 'wrist_' + k), (S + 'Hand', S + 'ForeArm', 'wrist_' + k, 'hand_' + k),
              (S + 'UpLeg', 'Hips', 'hip_' + k, 'knee_' + k), (S + 'Leg', S + 'UpLeg', 'knee_' + k, 'ankle_' + k),
              (S + 'Foot', S + 'Leg', 'ankle_' + k, 'toe_' + k)]

def build_armature():
    data = bpy.data.armatures.new('Armature'); arm = bpy.data.objects.new('Armature', data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for b, p, a, t in BONES:
        e = data.edit_bones.new('mixamorig:' + b); e.head = J[a]; e.tail = J[t]; e.roll = 0
        if p: e.parent = eb[p]
        eb[b] = e
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm

# ---------------------------------------------------------------- parts
PARTS = []  # (object, bone, cell)
SMOOTH = False

def _obj(name, bm, bone, cell):
    for f in bm.faces:
        f.smooth = SMOOTH and len(f.verts) <= 4
        if not f.smooth:
            for e in f.edges: e.smooth = False  # hard edge around flat caps
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    PARTS.append((o, bone, cell)); return o

def tube(name, a, b, r1, r2, bone, cell, segs=10, ys=1.0, caps=True, r1y=None, r2y=None):
    if LOW: segs = max(6, segs // 2)
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    rings = []
    for (p, r, ry) in ((a, r1, r1y), (b, r2, r2y)):
        ring = []
        for i in range(segs):
            t = 2 * math.pi * i / segs
            ring.append(bm.verts.new((math.cos(t) * r, math.sin(t) * (ry if ry else r * ys), 0)))
        rings.append(ring)
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
    if caps:
        bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[1])
    d = b - a
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    for v in rings[1]: v.co.z = d.length
    bmesh.ops.transform(bm, matrix=Matrix.Translation(a) @ rot, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    global SMOOTH; SMOOTH = True
    o = _obj(name, bm, bone, cell); SMOOTH = False; return o

def box(name, c, size, bone, cell, bevel=0.15, rot=None, detail=False):
    if LOW and detail: return None
    if LOW: bevel = 0
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel / 2, segments=1, affect='EDGES', profile=0.5)
    m = Matrix.Diagonal((*size, 1))
    if rot: m = Matrix.Rotation(math.radians(rot[1]), 4, rot[0]) @ m
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ m, verts=bm.verts)
    return _obj(name, bm, bone, cell)

def blob(name, c, radii, bone, cell, segs=12, rings=8, cut=None):
    if LOW: segs, rings = max(6, segs * 2 // 3), max(4, rings * 2 // 3)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*radii, 1)), verts=bm.verts)
    if cut:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut(v.co)], context='VERTS')
    global SMOOTH; SMOOTH = True
    o = _obj(name, bm, bone, cell); SMOOTH = False; return o

def model():
    for s, S in ((1, 'Left'), (-1, 'Right')):
        x = 0.10 * s
        # legs: trousers, cargo pocket, knee pad, boots
        tube('thigh' + S, (0.095 * s, 0, 0.97), (x, -0.005, 0.51), 0.088, 0.062, S + 'UpLeg', 'cloth', ys=1.08)
        box('pocket' + S, (x + 0.078 * s, -0.005, 0.72), (0.035, 0.12, 0.14), S + 'UpLeg', 'cloth', 0.3)
        tube('shin' + S, (x, -0.005, 0.54), (x, 0.01, 0.15), 0.064, 0.05, S + 'Leg', 'cloth')
        box('kneepad' + S, (x, -0.055, 0.51), (0.10, 0.04, 0.12), S + 'Leg', 'boot', 0.35)
        tube('bootshaft' + S, (x, 0.012, 0.06), (x, 0.012, 0.21), 0.058, 0.054, S + 'Foot', 'boot')
        box('boot' + S, (x, -0.03, 0.05), (0.105, 0.28, 0.10), S + 'Foot', 'boot', 0.4)
        box('sole' + S, (x, -0.03, 0.012), (0.11, 0.29, 0.025), S + 'Foot', 'dark', 0.2, detail=True)
        # arms: sleeves, shoulder patch, elbow pad, gloves
        sh, el, wr = Vector(J['shoulder_l']), Vector(J['elbow_l']), Vector(J['wrist_l'])
        if s < 0: sh, el, wr = (Vector((-v.x, v.y, v.z)) for v in (sh, el, wr))
        tube('upperarm' + S, sh + Vector((0, 0, 0.02)), el, 0.06, 0.047, S + 'Arm', 'cloth', ys=1.1)
        if not LOW: blob('deltoid' + S, sh + Vector((0.004 * s, 0, -0.03)), (0.064, 0.064, 0.058), S + 'Arm', 'cloth', 10, 6)
        box('patch' + S, sh + Vector((0.06 * s, 0, -0.08)), (0.012, 0.06, 0.07), S + 'Arm', 'web', 0.3, detail=True)
        tube('forearm' + S, el + Vector((0, 0, 0.02)), wr + Vector((0, 0, 0.01)), 0.047, 0.037, S + 'ForeArm', 'cloth', ys=1.1)
        box('elbowpad' + S, el + Vector((0, 0.04, 0)), (0.07, 0.035, 0.08), S + 'ForeArm', 'boot', 0.4, detail=True)
        if not LOW: tube('cuff' + S, wr + Vector((0, 0, 0.035)), wr + Vector((0, 0, -0.015)), 0.042, 0.04, S + 'Hand', 'boot', segs=8)
        box('glove' + S, wr + Vector((0.004 * s, -0.008, -0.075)), (0.05, 0.09, 0.11), S + 'Hand', 'boot', 0.45)
        box('thumb' + S, wr + Vector((-0.012 * s, -0.05, -0.05)), (0.026, 0.03, 0.06), S + 'Hand', 'boot', 0.45, rot=('X', -20), detail=True)
        box('strap' + S, (0.1 * s, -0.02, 1.4), (0.05, 0.25, 0.045), 'Spine2', 'web', 0.2, rot=('X', 8))
        box('magside' + S, (0.17 * s, -0.04, 1.19), (0.03, 0.08, 0.12), 'Spine2', 'gear', 0.3, detail=True)
    # pelvis and torso
    tube('hips', (0, 0, 0.84), (0, 0, 1.06), 0.165, 0.165, 'Hips', 'cloth', segs=12, r1y=0.12, r2y=0.115)
    tube('belt', (0, 0, 0.985), (0, 0, 1.035), 0.172, 0.172, 'Hips', 'web', segs=12, r1y=0.124, r2y=0.124)
    box('buckle', (0, -0.126, 1.01), (0.05, 0.012, 0.035), 'Hips', 'dark', 0.2, detail=True)
    box('droppouch', (-0.17, 0.02, 0.92), (0.03, 0.12, 0.12), 'Hips', 'gear', 0.3, detail=True)
    tube('belly', (0, 0, 1.03), (0, 0, 1.24), 0.155, 0.17, 'Spine', 'cloth', segs=12, r1y=0.11, r2y=0.115)
    tube('chest', (0, 0, 1.22), (0, 0, 1.44), 0.175, 0.15, 'Spine2', 'cloth', segs=12, r1y=0.12, r2y=0.11)
    box('plate', (0, -0.004, 1.27), (0.33, 0.27, 0.29), 'Spine2', 'gear', 0.25)
    if LOW: box('mags', (0, -0.155, 1.18), (0.25, 0.055, 0.12), 'Spine2', 'gear')
    for i, x in enumerate(() if LOW else (-0.085, 0, 0.085)):
        box('mag%d' % i, (x, -0.155, 1.18), (0.075, 0.055, 0.12), 'Spine2', 'gear', 0.3)
        box('flap%d' % i, (x, -0.17, 1.235), (0.078, 0.03, 0.035), 'Spine2', 'web', 0.3, detail=True)
    box('radio', (0.1, -0.15, 1.355), (0.055, 0.045, 0.085), 'Spine2', 'web', 0.3, detail=True)
    box('antenna', (0.13, 0.12, 1.5), (0.008, 0.008, 0.2), 'Spine2', 'dark', 0, detail=True)
    box('pack', (0, 0.16, 1.27), (0.25, 0.07, 0.27), 'Spine2', 'web', 0.3)
    tube('collar', (0, 0, 1.42), (0, 0, 1.47), 0.085, 0.072, 'Spine2', 'web', segs=10, r1y=0.08, r2y=0.07)
    tube('gaiter', (0, 0.005, 1.46), (0, 0.005, 1.54), 0.064, 0.06, 'Neck', 'cloth', segs=10)
    # head: face, ears, nose, eye protection, helmet
    tube('neck', (0, 0, 1.46), (0, 0, 1.58), 0.055, 0.055, 'Neck', 'skin', segs=8)
    blob('head', (0, -0.005, 1.645), (0.078, 0.094, 0.11), 'Head', 'face', 14, 10)
    if not LOW: blob('jaw', (0, -0.035, 1.585), (0.06, 0.06, 0.045), 'Head', 'face', 10, 6)
    box('nose', (0, -0.1, 1.625), (0.022, 0.03, 0.04), 'Head', 'skin', 0.5, rot=('X', 12))
    for s in (1, -1):
        if not LOW: blob('ear%d' % s, (0.08 * s, 0.0, 1.645), (0.012, 0.025, 0.032), 'Head', 'skin', 8, 6)
    box('glasses', (0, -0.088, 1.652), (0.15, 0.03, 0.034), 'Head', 'dark', 0.3)
    blob('helmet', (0, 0.006, 1.676), (0.104, 0.12, 0.1), 'Head', 'helmet', 16, 10,
         cut=lambda co: 1.664 - 0.014 * (co.y / 0.12))
    box('nvgmount', (0, -0.114, 1.715), (0.045, 0.018, 0.035), 'Head', 'dark', 0.3, detail=True)
    for s in (1, -1):
        box('rail%d' % s, (0.1 * s, 0.0, 1.69), (0.012, 0.1, 0.016), 'Head', 'dark', 0.2, detail=True)
        box('chinstrap%d' % s, (0.077 * s, -0.03, 1.6), (0.006, 0.012, 0.09), 'Head', 'web', 0, rot=('X', -25), detail=True)

# ---------------------------------------------------------------- UVs
def area3(me): return sum(p.area for p in me.polygons)

def place_uvs(o, cell, density):
    me = o.data
    bpy.context.view_layer.objects.active = o
    for q in bpy.context.view_layer.objects: q.select_set(q == o)
    if cell == 'face':
        head_uv(o); return
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.array([d.uv[:] for d in me.uv_layers.active.data])
    a2 = 0.0
    for p in me.polygons:
        pts = uv[list(p.loop_indices)]
        a2 += 0.5 * abs(np.dot(pts[:, 0], np.roll(pts[:, 1], 1)) - np.dot(pts[:, 1], np.roll(pts[:, 0], 1)))
    k = math.sqrt(area3(me) / max(a2, 1e-9)) * density
    uv = (uv - uv.min(0)) * k
    u0, v0, u1, v1 = CELLS[cell]; m = 4 / TEX
    span = np.array([u1 - u0 - 2 * m, v1 - v0 - 2 * m])
    ext = uv.max(0)
    if (ext > span).any(): uv *= (span / ext).min(); ext = uv.max(0)
    off = np.array([u0 + m, v0 + m]) + rng.random(2) * (span - ext)
    uv = uv + off
    for d, c in zip(me.uv_layers.active.data, uv): d.uv = c

def head_uv(o):
    # Front projection into the face cell; the back of the head maps to the hair strip at the top.
    me = o.data
    if not me.uv_layers: me.uv_layers.new()
    u0, v0, u1, v1 = CELLS['face']
    for p in me.polygons:
        back = p.normal.y > 0.35
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            x = max(-1, min(1, co.x / 0.09)); z = max(-1, min(1, (co.z - 1.645) / 0.115))
            if back: z = max(z, 0.8) if co.z > 1.6 else -0.9  # hair, or the jaw's skin under the helmet
            me.uv_layers.active.data[li].uv = (u0 + (x + 1) / 2 * (u1 - u0), v0 + (z + 1) / 2 * (v1 - v0))

# ---------------------------------------------------------------- build
def main():
    tex = build_atlas(ARGS[1] if len(ARGS) > 1 else os.path.join(tempfile.mkdtemp(), 'trooper_atlas.png'))
    arm = build_armature()
    model()
    DENS = {'cloth': 0.42, 'gear': 0.4, 'web': 0.4, 'boot': 0.35, 'helmet': 0.6, 'skin': 0.5, 'dark': 0.3}
    for o, bone, cell in PARTS:
        if not o.data.uv_layers: o.data.uv_layers.new()
        place_uvs(o, cell, DENS.get(cell, 0.4))
        g = o.vertex_groups.new(name='mixamorig:' + bone); g.add(range(len(o.data.vertices)), 1.0, 'REPLACE')
    objs = [p[0] for p in PARTS]
    for q in bpy.context.view_layer.objects: q.select_set(q in objs)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = o.data.name = 'trooper'
    img = bpy.data.images.load(tex); img.name = 'trooper'
    mat = bpy.data.materials.new('trooper'); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    o.data.materials.append(mat)
    o.parent = arm; md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('trooper tris', tris, 'height', round(max(v.co.z for v in o.data.vertices), 3))
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_animations=False,
                              export_image_format='WEBP', export_image_quality=92)

main()
