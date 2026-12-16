"""Caps, hats, sunglasses, watches and the like from the Mint free 3D models catalog
(https://github.com/mintdotgg/free-3d-models, CC0), fitted to the squad rig as accessories.

The sources live outside the repo, one folder per model (E:\\blender\\mint_accessories\\<slug>\\model.glb;
set MINT_ACCESSORIES to move them). Only this build reads them. Each is an AI-made model of about
19k triangles with its own textures, scaled so its longest side is about 1.9 m: the catalog's
dimensionsMeters are not real sizes, so every piece is fitted to the player instead (the head, the
eyes, the wrist), from the body and the procedural cap.

Each piece drops its textures: the colour of the texture under every face picks a palette region
(cap, hat, dark, lens, gold, leather, white), so a team kit repaints it like the rest of the player.
It is decimated to a game budget and bound rigidly to one bone: head pieces to "head", watches and
bands to "forearm_L/R".

Tried and left out: the flat-brim snapback (the source has its strap opening at the front) and the
gold chain necklace (a rigid chain cannot sit round the shirt collar).

If a source is missing, its builder returns None and the accessory is left out.
"""
import bpy, bmesh, os, math
import numpy as np
from mathutils import Vector, Matrix
import cricket_lib as L

SRC = os.environ.get("MINT_ACCESSORIES", r"E:\blender\mint_accessories")
R = L.R


# ---------------------------------------------------------------- loading
def _load(slug):
    """Import <slug>/model.glb as one mesh in its own space, with the texture colour under each face."""
    path = os.path.join(SRC, slug, "model.glb")
    if not os.path.exists(path):
        return None, None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o not in meshes:
            bpy.data.objects.remove(o)
    obj = L.join(meshes, slug) if len(meshes) > 1 else meshes[0]
    obj.name = obj.data.name = slug
    cols = _face_colors(obj)
    # the palette is the only texture: drop the source's UVs, colours and materials
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    for a in [a.name for a in obj.data.color_attributes]:
        obj.data.color_attributes.remove(obj.data.color_attributes[a])
    imgs = {n.image for m in obj.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
    obj.data.materials.clear()
    for im in imgs:
        bpy.data.images.remove(im)
    return obj, cols


def _face_colors(obj):
    """Mean base colour (0..1 RGB) under each face, from three of its corners."""
    me = obj.data
    n = len(me.polygons)
    img = None
    for m in me.materials:
        if m and m.use_nodes:
            for nd in m.node_tree.nodes:
                if nd.type == 'BSDF_PRINCIPLED':
                    for lk in nd.inputs["Base Color"].links:
                        if lk.from_node.type == 'TEX_IMAGE':
                            img = lk.from_node.image
    if img is None or not me.uv_layers:
        return np.full((n, 3), 0.5, dtype=np.float32)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    uv = np.zeros(len(me.loops) * 2, dtype=np.float32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    ls = np.zeros(n, dtype=np.int32)
    lt = np.zeros(n, dtype=np.int32)
    me.polygons.foreach_get("loop_start", ls)
    me.polygons.foreach_get("loop_total", lt)
    cols = np.zeros((n, 3), dtype=np.float32)
    for k in range(3):
        i = ls + np.minimum(k, lt - 1)
        u = np.clip((uv[i, 0] % 1) * w, 0, w - 1).astype(int)
        v = np.clip((uv[i, 1] % 1) * h, 0, h - 1).astype(int)
        cols += px[v, u, :3]
    return cols / 3


def _regions(obj, cols, rule):
    L.set_regions(obj, [R[rule(c)] for c in cols])


def _verts(obj):
    co = np.zeros(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def _decimate_to(obj, target):
    n = L.tris(obj)
    if n > target:
        m = obj.modifiers.new("dec", 'DECIMATE')
        m.ratio = target / n
        m.use_collapse_triangulate = True
        L.apply_mod(obj, m)


def _remesh(obj, voxel=0.0035, smooth=4):
    """One clean shell in place of the AI model's crumpled, overlapping cloth panels (they crack
    apart when decimated): a voxel remesh at game scale, lightly smoothed. Each new face takes
    the region of the nearest original face."""
    from mathutils.bvhtree import BVHTree
    src = obj.data.copy()
    regions = np.zeros(len(src.polygons), dtype=np.int32)
    src.attributes["region"].data.foreach_get("value", regions)
    m = obj.modifiers.new("remesh", 'REMESH')
    m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', voxel, True
    L.apply_mod(obj, m)
    if smooth:
        m = obj.modifiers.new("smooth", 'SMOOTH')
        m.factor, m.iterations = 0.5, smooth
        L.apply_mod(obj, m)
    bm = bmesh.new()
    bm.from_mesh(src)
    tree = BVHTree.FromBMesh(bm)
    vals = []
    for p in obj.data.polygons:
        _, _, i, _ = tree.find_nearest(p.center)
        vals.append(int(regions[i]) if i is not None else 0)
    bm.free()
    bpy.data.meshes.remove(src)
    L.set_regions(obj, vals)


def _finish(obj, name, bone, tris):
    _decimate_to(obj, tris)
    obj.name = obj.data.name = name
    obj.data.shade_smooth()
    return L.rigid(obj, bone)


# ---------------------------------------------------------------- the player's measurements
def _head_verts(body, weight=0.5, group="head"):
    g = body.vertex_groups.get(group)
    if g is None:
        return _verts(body)
    gi = g.index
    return np.array([v.co[:] for v in body.data.vertices if any(e.group == gi and e.weight > weight for e in v.groups)], dtype=np.float32)


def head_frame(body, cap):
    """Where the head pieces go (final head space): the procedural cap's crown, and the eyes."""
    c = _verts(cap)
    top = c[:, 2].max()
    crown = c[c[:, 2] > top - 0.06]
    band = c[np.abs(c[:, 2] - (top - 0.05)) < 0.006]
    hv = _head_verts(body)
    eye = L.HEAD_XF @ Vector((L.EYE[0], 0, L.EYE[1]))
    band = hv[np.abs(hv[:, 2] - eye.z) < 0.008]
    cols = band[(np.abs(band[:, 0]) > 0.015) & (np.abs(band[:, 0]) < 0.05)]
    return dict(cap_w=band[:, 0].max() - band[:, 0].min(), cap_top=top, cap_back=c[:, 1].max(),
                crown_y=(crown[:, 1].min() + crown[:, 1].max()) / 2, crown_w=crown[:, 0].max() - crown[:, 0].min(),
                eye_z=eye.z, eye_y=cols[:, 1].min(), head_w_eye=band[:, 0].max() - band[:, 0].min(),
                ear_y=band[:, 1].max())


def wrist_frame(body, arm, S, back=0.035):
    """A frame on the forearm a little above the wrist joint: origin at the centre of the arm's
    cross-section, d along the forearm towards the hand, n out of the back of the wrist, and the
    arm's half-width (across) and half-depth (back to palm) there."""
    b = arm.data.bones["forearm_" + S]
    h = arm.data.bones["hand_" + S]
    mw = arm.matrix_world
    elbow, wrist = mw @ b.head_local, mw @ b.tail_local
    d = (wrist - elbow).normalized()
    palm = (mw.to_3x3() @ h.matrix_local.to_3x3()).col[2]
    n = -(palm - d * palm.dot(d)).normalized()
    side = d.cross(n)
    p0 = wrist - d * back
    v = _head_verts(body, 0.3, "forearm_" + S)
    rel = v - np.array(p0[:])
    along = rel @ np.array(d[:])
    ring = rel[(np.abs(along) < 0.03) & (np.linalg.norm(rel, axis=1) < 0.08)]
    a, s = ring @ np.array(n[:]), ring @ np.array(side[:])
    centre = p0 + n * float((a.max() + a.min()) / 2) + side * float((s.max() + s.min()) / 2)
    return dict(o=centre, d=d, n=n, side=side, half_depth=float(a.max() - a.min()) / 2, half_width=float(s.max() - s.min()) / 2)


def _place(obj, M):
    obj.data.transform(M)
    obj.data.update()


# ---------------------------------------------------------------- head pieces
def _fit_crown(obj, hf, width, top_lift=0.0, crown_frac=None, align="back"):
    """Scale a cap or hat so its crown is `width` across, and set it on the head: its top
    `top_lift` above the procedural cap's, centred left-right; the back of the crown on the cap's
    back, or (align="crown") the crown's middle on the cap crown's middle."""
    v = _verts(obj)
    lo, hi = v.min(0), v.max(0)
    crown = v if crown_frac is None else v[v[:, 2] > lo[2] + crown_frac * (hi[2] - lo[2])]
    s = width / (crown[:, 0].max() - crown[:, 0].min())
    cx = (crown[:, 0].max() + crown[:, 0].min()) / 2
    if align == "back":
        y0, y1 = crown[:, 1].max(), hf["cap_back"]
    else:
        y0, y1 = (crown[:, 1].max() + crown[:, 1].min()) / 2, hf["crown_y"]
    _place(obj, Matrix.Translation((-cx * s, y1 - y0 * s, hf["cap_top"] + top_lift - hi[2] * s)) @ Matrix.Scale(s, 4))


def build_cap(hf, slug="black-baseball-cap", name="cap_mint"):
    obj, cols = _load(slug)
    if obj is None:
        return None
    _regions(obj, cols, lambda c: "cap")
    _fit_crown(obj, hf, hf["cap_w"] * 1.17, top_lift=0.012)
    _remesh(obj)
    return _finish(obj, name, "head", 1400)


def build_bucket_hat(hf):
    obj, cols = _load("blue-bucket-hat")
    if obj is None:
        return None
    _regions(obj, cols, lambda c: "cap")
    _place(obj, Matrix.Diagonal((1, 1, 0.82, 1)))      # a lower crown: a cricket sun hat, not a fisherman's
    _fit_crown(obj, hf, hf["cap_w"] * 1.10, top_lift=0.03, crown_frac=0.6, align="crown")
    _remesh(obj, voxel=0.002, smooth=3)
    return _finish(obj, "hat_bucket", "head", 1500)


def build_panama_hat(hf):
    obj, cols = _load("woven-panama-hat")
    if obj is None:
        return None
    _regions(obj, cols, lambda c: "dark" if c.max() < 0.2 else "hat")
    _fit_crown(obj, hf, hf["cap_w"] * 1.13, top_lift=0.035, crown_frac=0.45, align="crown")
    _remesh(obj)
    return _finish(obj, "hat_panama", "head", 1500)


def _fit_glasses(obj, hf):
    v = _verts(obj)
    lo, hi = v.min(0), v.max(0)
    s = hf["head_w_eye"] * 0.80 / (hi[0] - lo[0])
    front = v[v[:, 1] < lo[1] + 0.12 * (hi[1] - lo[1])]
    lens_z = (front[:, 2].max() + front[:, 2].min()) / 2
    _place(obj, Matrix.Translation((-(lo[0] + hi[0]) / 2 * s, hf["eye_y"] - 0.016 - lo[1] * s, hf["eye_z"] - 0.006 - lens_z * s)) @ Matrix.Scale(s, 4))
    # the arms splay outwards behind the hinges and their tips came out through the side of a
    # cap or hat: behind the frame they run straight back, against the side of the head
    v = _verts(obj)
    front = v[:, 1].min()
    hinge = np.abs(v[v[:, 1] < front + 0.012][:, 0]).max() - 0.003
    back = v[:, 1] > front + 0.012
    v[back, 0] = np.sign(v[back, 0]) * np.minimum(np.abs(v[back, 0]), hinge)
    obj.data.vertices.foreach_set("co", v.ravel())
    obj.data.update()


def build_aviators(hf):
    obj, cols = _load("aviator-sunglasses")
    if obj is None:
        return None

    def rule(c):
        r, g, b = c
        if g >= r and c.max() < 0.5:
            return "lens"
        if c.max() < 0.3:
            return "dark"
        return "gold"
    _regions(obj, cols, rule)
    _fit_glasses(obj, hf)
    return _finish(obj, "glasses_aviator", "head", 600)


def build_shades(hf):
    obj, cols = _load("black-square-sunglasses")
    if obj is None:
        return None
    _regions(obj, cols, lambda c: "lens" if c[2] - c[0] > 0.05 else "dark")
    _fit_glasses(obj, hf)
    return _finish(obj, "glasses_square", "head", 600)


# ---------------------------------------------------------------- wrist pieces
def _wrist_matrix(wf, s, model_center, ax_d, ax_n):
    """Model axes ax_d (along the forearm) and ax_n (out of the back of the wrist), given as
    unit vectors in model space, onto the wrist frame; model_center onto its centre."""
    ad, an = Vector(ax_d), Vector(ax_n)
    ab = ad.cross(an)
    src = Matrix((ad, an, ab)).transposed()          # model axes as columns
    dst = Matrix((wf["d"], wf["n"], wf["d"].cross(wf["n"]))).transposed()
    rot = (dst @ src.inverted()).to_4x4()
    sc = Matrix.Diagonal((*s, 1.0)) if hasattr(s, "__len__") else Matrix.Scale(s, 4)
    return Matrix.Translation(wf["o"]) @ rot @ sc @ Matrix.Translation(-Vector(model_center))


def build_watch(body, arm, slug="digital-sports-watch", S="L"):
    """A watch on the wrist (left by default), rigid on the forearm."""
    obj, cols = _load(slug)
    if obj is None:
        return None
    if slug == "digital-sports-watch":
        rule = lambda c: "dark"        # one matt black: the screen's bluish tint smeared onto the strap
    else:
        def rule(c):
            r, g, b = c
            if c.min() > 0.75 and c.max() - c.min() < 0.12:
                return "white"
            if r > 0.6 and g > 0.5 and r - b > 0.2:
                return "gold"
            return "leather"
    _regions(obj, cols, rule)
    wf = wrist_frame(body, arm, S)
    v = _verts(obj)
    lo, hi = v.min(0), v.max(0)
    # the model's strap loops round X and the face looks along -Y; Z runs across the wrist.
    # Fitted per axis: the loop 4 mm clear of the arm across, the clasp 3 mm off the palm side
    # and the case standing 10 mm off the back of the wrist
    sz = (2 * wf["half_width"] + 0.008) / (hi[2] - lo[2])
    sy = (2 * wf["half_depth"] + 0.013) / (hi[1] - lo[1])
    cy = hi[1] - (wf["half_depth"] + 0.003) / sy
    M = _wrist_matrix(wf, (sz, sy, sz), ((lo[0] + hi[0]) / 2, cy, (lo[2] + hi[2]) / 2), (1, 0, 0), (0, -1, 0))
    _place(obj, M)
    _remesh(obj, voxel=0.0005, smooth=1)
    return _finish(obj, "watch_" + ("digital" if slug == "digital-sports-watch" else "leather"), "forearm_" + S, 600)


def build_bracelet(body, arm, S="R"):
    obj, cols = _load("gold-bracelet")
    if obj is None:
        return None
    _regions(obj, cols, lambda c: "gold")
    wf = wrist_frame(body, arm, S, back=0.02)
    v = _verts(obj)
    lo, hi = v.min(0), v.max(0)
    s = (2 * max(wf["half_width"], wf["half_depth"]) + 0.016) / (hi[0] - lo[0])
    _place(obj, _wrist_matrix(wf, s, (lo + hi) / 2, (0, 0, 1), (0, -1, 0)))
    _remesh(obj, voxel=0.0006, smooth=1)
    return _finish(obj, "bracelet_gold", "forearm_" + S, 700)


def build_wristband(body, arm, S="R", length=0.06, thick=0.006, seg=16):
    """A towelling sweatband: an oval tube round the arm just above the wrist (procedural)."""
    wf = wrist_frame(body, arm, S, back=0.04)
    bm = bmesh.new()
    rings = []
    for k, t in enumerate((-0.5, -0.5, 0.5, 0.5)):
        grow = thick if k in (1, 2) else 0.002
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            p = wf["o"] + wf["d"] * (t * length) + wf["n"] * ((wf["half_depth"] + grow) * math.cos(a)) + wf["side"] * ((wf["half_width"] + grow) * math.sin(a))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:] + rings[:1]):
        for i in range(seg):
            bm.faces.new((r0[i], r0[(i + 1) % seg], r1[(i + 1) % seg], r1[i]))
    me = bpy.data.meshes.new("wristband_" + S)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(me.name, me)
    L.coll().objects.link(obj)
    L.set_regions(obj, [R["white"]] * len(me.polygons))
    obj.data.shade_smooth()
    return L.rigid(obj, "forearm_" + S)
