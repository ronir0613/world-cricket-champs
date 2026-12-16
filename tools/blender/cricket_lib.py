import os
"""Shared pieces for building the cricket squad in Blender: palette, skeleton, body,
outfit pieces, props, the IK animation rig, baking, export and preview renders.

Conventions (Blender space, metres, Z up; glTF export turns -Y into three.js +Z):
    Rest pose faces -Y. Left side is +X.
    Every role uses the same body and skeleton; outfits are separate skinned meshes
    on that skeleton, and all meshes share one 32x16 palette material, so the game can
    merge a player's pieces into a single draw call.
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix, Quaternion

rad = math.radians
Z = Vector((0, 0, 1))
FPS = 30


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def coll():
    return bpy.context.scene.collection


def activate(obj, *others):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in others:
        o.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_mod(obj, mod):
    activate(obj)
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tris(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def smooth(x, a, b):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- palette
REGIONS = ["skin", "shirt", "trousers", "white", "helmet", "steel", "shoe", "sole",
           "wood", "grip", "dark", "trim", "strap", "hair", "sticker", "badge",
           "sleeve", "cap", "hat", "kglove", "kweb", "kpad", "ball", "seam",
           "stump", "bail", "logo", "panel", "sponsor", "gold", "lens", "leather"]
R = {n: i for i, n in enumerate(REGIONS)}
COLORS = {"skin": "#b98563", "shirt": "#1f5fbf", "trousers": "#1b2a55", "white": "#f1f1ec",
          "helmet": "#14213d", "steel": "#9aa3ad", "shoe": "#efefea", "sole": "#2b2b2b",
          "wood": "#e2c48f", "grip": "#c8102e", "dark": "#1a1410", "trim": "#f2b705", "panel": "#163f86", "sponsor": "#f1f1ec",
          "strap": "#c3c7cc", "hair": "#17110c", "sticker": "#c8102e", "badge": "#f2b705",
          "sleeve": "#b98563", "cap": "#14213d", "hat": "#f2efe6", "kglove": "#f1f1ec",
          "kweb": "#2b2b2b", "kpad": "#f1f1ec", "ball": "#b3121f", "seam": "#f3e9d2",
          "stump": "#efe6cf", "bail": "#efe6cf", "logo": "#c8102e",
          "gold": "#b8913f", "lens": "#1c2326", "leather": "#4a2c1c"}
GX, GY, CELL = 8, 4, 4


def uv_of(i):
    return ((i % GX + 0.5) / GX, (i // GX + 0.5) / GY)


def make_material(work):
    img = bpy.data.images.new("palette", GX * CELL, GY * CELL, alpha=False)
    px = np.zeros((GY * CELL, GX * CELL, 4), dtype=np.float32)
    for name, i in R.items():
        hx = COLORS.get(name, "#ff00ff")
        rgb = [int(hx[k:k + 2], 16) / 255 for k in (1, 3, 5)]
        r, c = i // GX, i % GX
        px[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, :3] = rgb
        px[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL, 3] = 1
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(work, "palette.png")
    img.file_format = 'PNG'
    img.save()
    m = bpy.data.materials.new("cricket")
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.3
    return m


def apply_palette(obj, mat):
    me = obj.data
    me.materials.clear()
    me.materials.append(mat)
    regions = np.zeros(len(me.polygons), dtype=np.int32)
    if me.attributes.get("region"):
        me.attributes["region"].data.foreach_get("value", regions)
        me.attributes.remove(me.attributes["region"])
    uvl = me.uv_layers.new(name="UVMap")
    loop_uv = np.zeros((len(me.loops), 2), dtype=np.float32)
    for poly in me.polygons:
        loop_uv[poly.loop_start:poly.loop_start + poly.loop_total] = uv_of(int(regions[poly.index]))
    uvl.data.foreach_set("uv", loop_uv.ravel())
    me.shade_smooth()


# ---------------------------------------------------------------- skeleton
import proportions as PR
J = PR.joints()
X_BAT = -0.9
G0 = Vector((X_BAT, 0, 0.92))      # top-hand grip on the rest bat
# shoulder to grip with a slightly bent elbow
REACH = 0.97 * (PR.LEN["upper_arm"] + PR.LEN["forearm"]) + 0.05
ARM_FREE = PR.LEN["upper_arm"] + PR.LEN["forearm"] - 0.02
# ...and no closer than an elbow bent to about 65 degrees: tighter than that looks crumpled
MIN_REACH = 0.34
GRIP_Y, GRIP_Z, GRIP_ANGLE = PR.GRIP_Y, PR.GRIP_Z, rad(PR.GRIP_ANGLE)
# each fist's turn about the handle (degrees from the face frame) in the stance: the
# two-handed grip keeps to these (see grip_frame)
GRIP_TH = {"L": 96, "R": 264}


def build_armature(name="Cricketer"):
    data = bpy.data.armatures.new(name + "_rig")
    arm = bpy.data.objects.new(name, data)
    coll().objects.link(arm)
    activate(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = data.edit_bones

    def bone(n, head, tail, parent=None, roll=(0, -1, 0), connect=False):
        b = eb.new(n)
        b.head, b.tail = Vector(head), Vector(tail)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        b.align_roll(Vector(roll))
        return b

    bone("root", (0, 0, 0), (0, 0.25, 0), roll=(0, 0, 1))
    bone("hips", J["pelvis"], J["spine"], "root")
    bone("spine", J["spine"], J["chest"], "hips")
    bone("chest", J["chest"], J["chest_top"], "spine")
    bone("neck", J["neck"], J["head"], "chest")
    bone("head", J["head"], J["head_top"], "neck")
    # the jaw: hinged under the ear, pointing at the chin. game/rig.js turns it
    # about its own X axis to open the mouth (talking); the clips leave it at rest
    bone("jaw", HEAD_XF @ Vector(JAW_PIVOT), HEAD_XF @ Vector(JAW_TIP), "head", roll=(0, -0.55, 0.83))
    for S, sx in (("L", 1), ("R", -1)):
        palm = Vector((-0.707 * sx, 0, -0.707))
        bone("shoulder_" + S, J["clav_" + S], J["shoulder_" + S], "chest")
        bone("upper_arm_" + S, J["shoulder_" + S], J["elbow_" + S], "shoulder_" + S, connect=True)
        bone("forearm_" + S, J["elbow_" + S], J["wrist_" + S], "upper_arm_" + S, connect=True)
        h = bone("hand_" + S, J["wrist_" + S], J["hand_" + S], "forearm_" + S, roll=palm, connect=True)
        # prop socket in the palm: the ball (or anything held) is parented here in game
        y = (J["hand_" + S] - J["wrist_" + S]).normalized()
        c = J["wrist_" + S] + y * 0.08 + palm * 0.035
        bone("prop_" + S, c, c + y * 0.05, "hand_" + S, roll=palm)
        bone("thigh_" + S, J["hip_" + S], J["knee_" + S], "hips")
        bone("shin_" + S, J["knee_" + S], J["ankle_" + S], "thigh_" + S, connect=True)
        bone("foot_" + S, J["ankle_" + S], J["ball_" + S], "shin_" + S, roll=(0, 0, 1), connect=True)
        bone("toe_" + S, J["ball_" + S], J["toe_" + S], "foot_" + S, roll=(0, 0, 1), connect=True)
    bone("bat", G0, (X_BAT, 0, 0.40), "root")
    # finger bones: the index finger, and the other three together, from the
    # knuckles (where build_hands puts them). Unkeyed they keep the relaxed curl
    # the hand is modelled in; a signal can straighten the index and close the rest.
    for S, sx in (("L", 1), ("R", -1)):
        hb = eb["hand_" + S]
        M = hb.matrix.to_3x3()
        X, Y = M.col[0], M.col[1]
        radial = -X * sx
        for n, off in (("index_", FINGER_OFF[0]), ("fingers_", -0.0085)):
            k = hb.head + Y * 0.094 + radial * off
            b = eb.new(n + S)
            b.head, b.tail = k, k + Y * 0.045
            b.parent = hb
            b.align_roll(M.col[2])
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in ("root", "prop_L", "prop_R"):
        data.bones[n].use_deform = False
    return arm


# ---------------------------------------------------------------- mesh helpers
def faces_of(verts):
    return list({f for v in verts for f in v.link_faces})


def add_ellipsoid(bm, c, r, basis=None, seg=20, rings=12):
    rot = basis.to_4x4() if basis is not None else Matrix()
    m = Matrix.Translation(Vector(c)) @ rot @ Matrix.Diagonal((r[0], r[1], r[2], 1))
    return faces_of(bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=m)["verts"])


def add_capsule(bm, a, b, ra, rb, seg=18, caps=True):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
    out = faces_of(bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=ra, radius2=rb, depth=d.length, matrix=m)["verts"])
    if caps:
        out += add_ellipsoid(bm, a, (ra, ra, ra), seg=seg, rings=10)
        out += add_ellipsoid(bm, b, (rb, rb, rb), seg=seg, rings=10)
    return out


def add_loft(bm, sections, seg=24, power=2.4):
    """Closed body of superellipse rings: (z, rx, ry, y offset), bottom to top."""
    rings = []
    for z, rx, ry, yo in sections:
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            ca, sa = math.cos(a), math.sin(a)
            ring.append(bm.verts.new((rx * math.copysign(abs(ca) ** (2 / power), ca),
                                      ry * math.copysign(abs(sa) ** (2 / power), sa) + yo, z)))
        rings.append(ring)
    out = [bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
           for i in range(len(rings) - 1) for k in range(seg)]
    out.append(bm.faces.new(rings[0][::-1]))
    out.append(bm.faces.new(rings[-1]))
    return out


def add_tube(bm, pts, r, sides=6):
    pts = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(a).normalized()
        v = t.cross(u)
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r)
                      for k in range(sides)])
    out = [bm.faces.new((rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
           for i in range(len(rings) - 1) for k in range(sides)]
    out.append(bm.faces.new(rings[0][::-1]))
    out.append(bm.faces.new(rings[-1]))
    return out


def add_grid(bm, point, nu, nv):
    vs = [[bm.verts.new(point(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    return [bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1])) for i in range(nu) for j in range(nv)]


class Piece:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.reg = self.bm.faces.layers.int.new("region")

    def tag(self, faces, region):
        for f in faces:
            f[self.reg] = R[region]
        return faces

    def to_object(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, me)
        coll().objects.link(obj)
        return obj


def set_weights(obj, fn):
    groups = {}
    for v in obj.data.vertices:
        for b, w in fn(obj.matrix_world @ v.co).items():
            if w <= 0:
                continue
            g = groups.get(b) or obj.vertex_groups.get(b) or obj.vertex_groups.new(name=b)
            groups[b] = g
            g.add([v.index], w, 'REPLACE')


def rigid(obj, bone):
    set_weights(obj, lambda co: {bone: 1.0})
    return obj


def solidify(obj, thickness, offset=-1.0, rim=True):
    m = obj.modifiers.new("solid", 'SOLIDIFY')
    m.thickness, m.offset, m.use_even_offset, m.use_rim = thickness, offset, True, rim
    apply_mod(obj, m)


def join(objs, name):
    activate(objs[0], *objs[1:])
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    o.name = o.data.name = name
    return o


def bone_frame(arm, name):
    m = arm.data.bones[name].matrix_local
    return m.to_3x3(), m.to_translation()


# ---------------------------------------------------------------- body
def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length, t


def add_limb(bm, a, b, prof, seg=16, front=Vector((0, -1, 0))):
    """Tapered limb lofted from a to b. prof: (t, half width, half depth[, forward bulge]),
    depth measured along `front` (the limb's front, -Y by default)."""
    a, b = Vector(a), Vector(b)
    ax = (b - a).normalized()
    f = (front - ax * front.dot(ax)).normalized()
    sd = ax.cross(f)
    rows = []
    for row in prof:
        t, rx, ry = row[:3]
        fo = row[3] if len(row) > 3 else 0.0
        c = a.lerp(b, t) + f * fo
        rows.append([bm.verts.new(c + sd * (rx * math.cos(2 * math.pi * k / seg)) + f * (ry * math.sin(2 * math.pi * k / seg)))
                     for k in range(seg)])
    out = [bm.faces.new((rows[i][k], rows[i][(k + 1) % seg], rows[i + 1][(k + 1) % seg], rows[i + 1][k]))
           for i in range(len(rows) - 1) for k in range(seg)]
    out.append(bm.faces.new(rows[0][::-1]))
    out.append(bm.faces.new(rows[-1]))
    r0, r1 = prof[0][1:3], prof[-1][1:3]
    out += add_ellipsoid(bm, a, (min(r0), min(r0), min(r0)), seg=seg, rings=8)
    out += add_ellipsoid(bm, b, (min(r1), min(r1), min(r1)), seg=seg, rings=8)
    return out


def voxel_skin(obj, voxel, smooth_iter, target_tris):
    m = obj.modifiers.new("remesh", 'REMESH')
    m.mode, m.voxel_size, m.adaptivity = 'VOXEL', voxel, 0.0
    apply_mod(obj, m)
    m = obj.modifiers.new("smooth", 'SMOOTH')
    m.factor, m.iterations = 0.5, smooth_iter
    apply_mod(obj, m)
    m = obj.modifiers.new("dec", 'DECIMATE')
    m.ratio = min(1.0, target_tris / max(1, tris(obj)))
    apply_mod(obj, m)


# ---------------------------------------------------------------- kit: shirt and trousers
# The kit is real cloth: separate shells that sit off the skin, with straight hems, a
# stand collar and loose sleeves. The skin they cover is deleted, so it never pokes
# through, and each shell takes its skin weights from the body it was fitted to.
SLEEVE_T = 0.62                    # short sleeve ends this far down the upper arm
HEM_Z = 0.865                      # shirt worn untucked, hem over the trouser waist
COLLAR_Z = 1.532                   # top of the stand collar at the side of the neck
CLOTH = 0.013                      # how far the cloth stands off the skin
# the shirt hangs straight from the chest instead of following the waist
DRAPE = [(0.845, 0.198, 0.138, 0.014), (0.96, 0.198, 0.136, 0.010), (1.08, 0.184, 0.124, 0.002),
         (1.20, 0.182, 0.122, -0.006), (1.32, 0.188, 0.126, -0.010), (1.40, 0.184, 0.117, -0.004),
         (1.462, 0.154, 0.096, 0.006), (1.495, 0.082, 0.072, 0.010)]


def set_regions(obj, values):
    a = obj.data.attributes.get("region")
    if a is None:
        a = obj.data.attributes.new("region", 'INT', 'FACE')
    a.data.foreach_set("value", values)


def _arm_cut(S, t=SLEEVE_T):
    a, b = J["shoulder_" + S], J["elbow_" + S]
    return a.lerp(b, t), (b - a).normalized()


def _interp(prof, t):
    for (t0, *a), (t1, *b) in zip(prof, prof[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            return [x + (y - x) * k for x, y in zip(a, b)]
    return list(prof[-1][1:])


def remesh(obj, voxel, smooth_iter):
    m = obj.modifiers.new("remesh", 'REMESH')
    m.mode, m.voxel_size, m.adaptivity = 'VOXEL', voxel, 0.0
    apply_mod(obj, m)
    if smooth_iter:
        m = obj.modifiers.new("smooth", 'SMOOTH')
        m.factor, m.iterations = 0.5, smooth_iter
        apply_mod(obj, m)


def decimate(obj, target):
    m = obj.modifiers.new("dec", 'DECIMATE')
    m.ratio = min(1.0, target / max(1, tris(obj)))
    apply_mod(obj, m)


def displace(obj, fn):
    """Push each vertex along its normal by fn(co, normal) metres (folds, sockets)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    moves = [(v, v.normal.copy() * fn(v.co.copy(), v.normal.copy())) for v in bm.verts]
    for v, d in moves:
        v.co += d
    bm.to_mesh(obj.data)
    bm.free()


def contour_cut(obj, fn):
    """Split the mesh along the zero line of fn(co), so a colour border follows a smooth
    curve (a hairline) instead of stepping along the triangles."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    val = {v: fn(v.co) for v in bm.verts}
    new = set()
    for e in list(bm.edges):
        a, b = e.verts
        fa, fb = val[a], val[b]
        if (fa > 0) != (fb > 0) and abs(fa - fb) > 1e-9:
            t = fa / (fa - fb)
            if 0.02 < t < 0.98:
                _, v = bmesh.utils.edge_split(e, a, t)
                val[v] = 0.0
                new.add(v)
            else:
                new.add(a if t <= 0.02 else b)
    for f in list(bm.faces):
        vs = [v for v in f.verts if v in new]
        if len(vs) == 2 and not any(e for e in f.edges if vs[0] in e.verts and vs[1] in e.verts):
            try:
                bmesh.utils.face_split(f, vs[0], vs[1])
            except ValueError:
                pass
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(obj.data)
    bm.free()


def tailor(obj, cuts, bands, base, panels=()):
    """Cut a garment's openings and colour bands along planes, so hems are straight.
    cuts: (point, normal, keep) - faces beyond the plane (along normal) are removed;
    bands: (point, normal, keep, depth, region) - a strip just inside a plane is recoloured;
    panels: (point, normal, keep, region) - everything beyond a plane is recoloured, in
    order (a later panel paints over an earlier one; the bands go on top of them all)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)

    def bisect(co, no, keep, touch=False):
        test = any if touch else all              # panels cut every face that reaches into them
        faces = [f for f in bm.faces if test(keep(v.co) for v in f.verts)]
        geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)
    for co, no, keep in cuts:
        bisect(co, no, keep)
        gone = [f for f in bm.faces if (f.calc_center_median() - co).dot(no) > 0 and keep(f.calc_center_median())]
        bmesh.ops.delete(bm, geom=gone, context='FACES')
    for co, no, keep, depth, reg in bands:
        bisect(co - no * depth, no, keep)
    for co, no, keep, reg in panels:
        bisect(co, no, keep, touch=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    # drop slivers left hanging by the cuts
    loose = [f for f in bm.faces if all(len(e.link_faces) < 2 for e in f.edges)]
    bmesh.ops.delete(bm, geom=loose, context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
    regions = []
    for poly in obj.data.polygons:
        c, reg = poly.center, base
        for co, no, keep, r in panels:
            if (c - co).dot(no) > 0 and keep(c):
                reg = r
        for co, no, keep, depth, r in bands:
            if -depth < (c - co).dot(no) <= 0.0005 and keep(c):
                reg = r
        regions.append(R[reg])
    set_regions(obj, regions)


def fit_weights(dst, src, allow, sided=False, smooth_repeat=3):
    """Copy skin weights from the body to a garment, keep only the bones in `allow`
    (and, if sided, only the leg of the side each vertex is on), then smooth them so
    loose cloth moves softly instead of creasing where the body does."""
    m = dst.modifiers.new("fit", 'DATA_TRANSFER')
    m.object, m.use_vert_data = src, True
    m.data_types_verts = {'VGROUP_WEIGHTS'}
    m.vert_mapping = 'POLYINTERP_NEAREST'
    activate(dst)
    bpy.ops.object.datalayout_transfer(modifier=m.name)
    apply_mod(dst, m)
    me = dst.data
    groups = list(dst.vertex_groups)
    nv, ng = len(me.vertices), len(groups)
    Wt = np.zeros((nv, ng), dtype=np.float64)
    for v in me.vertices:
        for ge in v.groups:
            Wt[v.index, ge.group] = ge.weight
    xs = np.array([v.co.x for v in me.vertices])
    for gi, g in enumerate(groups):
        n = g.name
        if not any(n.startswith(a) for a in allow):
            Wt[:, gi] = 0
        elif sided and n[-2:] in ("_L", "_R"):
            Wt[(xs > 0) if n[-1] == "R" else (xs <= 0), gi] = 0
    ed = np.array([e.vertices[:] for e in me.edges], dtype=np.int64)
    deg = np.bincount(ed.ravel(), minlength=nv).astype(np.float64)[:, None]

    def norm(A):
        s = A.sum(1, keepdims=True)
        return np.where(s > 1e-9, A / np.maximum(s, 1e-9), A)
    Wt = norm(Wt)
    for _ in range(smooth_repeat):
        acc = np.zeros_like(Wt)
        np.add.at(acc, ed[:, 0], Wt[ed[:, 1]])
        np.add.at(acc, ed[:, 1], Wt[ed[:, 0]])
        Wt = norm(np.where(deg > 0, 0.5 * Wt + 0.5 * acc / np.maximum(deg, 1), Wt))
    # four influences per vertex at most
    if ng > 4:
        cut = np.sort(Wt, 1)[:, -4][:, None]
        Wt = norm(np.where(Wt >= cut, Wt, 0))
    for gi, g in enumerate(groups):
        g.remove(list(range(nv)))
        idx = np.nonzero(Wt[:, gi] > 1e-4)[0]
        for i in idx:
            g.add([int(i)], float(Wt[i, gi]), 'REPLACE')


def anchor_to(obj, bone, prefixes, amount):
    """Move amount(co) of the weight held by bones starting with `prefixes` onto `bone`:
    a waistband rides on the pelvis even where the body's skin follows the thigh."""
    names = {g.index: g.name for g in obj.vertex_groups}
    tgt = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
    for v in obj.data.vertices:
        f = amount(v.co)
        if f <= 0:
            continue
        moved, keep = 0.0, 0.0
        for ge in v.groups:
            if names.get(ge.group, "").startswith(prefixes):
                moved += ge.weight * f
                ge.weight *= (1 - f)
            elif ge.group == tgt.index:
                keep = ge.weight
        if moved:
            tgt.add([v.index], keep + moved, 'REPLACE')


def follow_layer(dst, under, amount):
    """Blend dst's weights towards those of the garment beneath it by amount(co) (0..1),
    so where two layers overlap (shirt hem over trouser waist) they move together."""
    tmp = dst.copy()
    tmp.data = dst.data.copy()
    coll().objects.link(tmp)
    for g in list(tmp.vertex_groups):
        tmp.vertex_groups.remove(g)
    fit_weights(tmp, under, ("",), smooth_repeat=1)
    def table(o):
        names = {g.index: g.name for g in o.vertex_groups}
        return [{names[ge.group]: ge.weight for ge in v.groups} for v in o.data.vertices]
    wa, wb = table(dst), table(tmp)
    for v, A, B in zip(dst.data.vertices, wa, wb):
        f = amount(v.co)
        if f <= 0:
            continue
        mix = {n: A.get(n, 0) * (1 - f) + B.get(n, 0) * f for n in set(A) | set(B)}
        top = sorted(mix.items(), key=lambda kv: -kv[1])[:4]
        tot = sum(w for _, w in top) or 1
        for n in A:
            dst.vertex_groups[n].remove([v.index])
        for n, w in top:
            g = dst.vertex_groups.get(n) or dst.vertex_groups.new(name=n)
            g.add([v.index], w / tot, 'REPLACE')
    bpy.data.objects.remove(tmp)


def build_shirt(body, target_tris=1000):
    p = Piece("shirt")
    bm, inf = p.bm, CLOTH
    add_loft(bm, DRAPE, seg=28)
    for sx in (1, -1):
        add_capsule(bm, (0.05 * sx, 0.012, 1.495), (0.165 * sx, 0.008, 1.477), 0.046, 0.048)      # over the trapezius
    add_capsule(bm, (0, 0.012, 1.40), (0, 0.006, 1.57), PR.NECK_R[0] + 0.011, PR.NECK_R[0] + 0.011, seg=24)   # stand collar
    for S, sx in (("L", 1), ("R", -1)):
        sh, el = J["shoulder_" + S], J["elbow_" + S]
        u = (el - sh).normalized()
        add_ellipsoid(bm, sh + u * 0.018 + Vector((-0.006 * sx, 0, 0.008)), (0.060 + inf, 0.062 + inf, 0.060 + inf),
                      basis=Matrix.Rotation(rad(-45 * sx), 3, 'Y'))
        end = SLEEVE_T + 0.12
        prof = []
        for t in (0.0, 0.3, 0.55, 0.8, 1.0):
            rx, ry = _interp(PR.UPPER_ARM, t * end)
            flare = 0.011 * t                       # the sleeve opens a little towards the hem
            prof.append((t, rx + inf + flare, ry + inf + flare))
        add_limb(bm, sh, sh.lerp(el, end), prof)
    obj = p.to_object()
    remesh(obj, 0.0065, 5)

    def folds(co, no):
        th = math.atan2(co.x, co.y)
        d = 0.0035 * math.sin(th * 9 + 0.6) * smooth(1.06 - co.z, 0.0, 0.16)         # soft ripples falling to the hem
        d += (0.0025 * math.sin(co.z * 140) * smooth(abs(co.x), 0.16, 0.2)              # drag folds under the arms
              * smooth(1.33 - co.z, 0, 0.06) * (1 - smooth(1.20 - co.z, 0, 0.08)))
        return d
    displace(obj, folds)
    decimate(obj, target_tris)
    neck = lambda c: (c.x / 0.095) ** 2 + ((c.y - 0.008) / 0.095) ** 2 < 1 and c.z > 1.40
    collar_no = Vector((0, -0.25, 1)).normalized()
    cuts = [(Vector((0, 0, HEM_Z)), -Vector((0, 0.12, 1)).normalized(), lambda c: True),
            (Vector((0, 0, COLLAR_Z)), collar_no, neck)]
    collar = lambda c: (c.x / 0.088) ** 2 + ((c.y - 0.008) / 0.088) ** 2 < 1 and c.z > 1.44
    bands = [(Vector((0, 0, COLLAR_Z)), collar_no, collar, 0.020, "trim")]
    for S, sx in (("L", 1), ("R", -1)):
        co, no = _arm_cut(S)
        arm_side = lambda c, sx=sx: c.x * sx > PR.X["shoulder"] + 0.03
        cuts.append((co, no, arm_side))
        bands.append((co, no, arm_side, 0.016, "trim"))
    # a modern one-day shirt: sleeves and a yoke over the shoulders in a second tone,
    # panels down both flanks, and a sponsor's band across the chest
    front = lambda c: c.y < -0.04
    torso = lambda c: c.z < 1.34 and abs(c.x) < 0.2
    panels = [(Vector((0, 0, 1.425)), Vector((0, 0.18, 1)).normalized(), lambda c: True, "panel")]
    for S, sx in (("L", 1), ("R", -1)):
        sh, el = J["shoulder_" + S], J["elbow_" + S]
        u = (el - sh).normalized()
        panels.append((sh + u * 0.02, u, lambda c, sx=sx: c.x * sx > 0.10, "panel"))
        panels.append((Vector((0.118 * sx, 0, 0)), Vector((sx, 0, 0.12)).normalized(), lambda c, sx=sx: torso(c) and c.x * sx > 0.08, "panel"))
    sz0, sz1, sx1 = 1.185, 1.255, 0.098
    chest = lambda c: front(c) and abs(c.x) < 0.13 and 1.15 < c.z < 1.30
    panels += [(Vector((0, 0, sz0)), Vector((0, 0, 1)), chest, "sponsor"),
               (Vector((0, 0, sz1)), Vector((0, 0, 1)), chest, "shirt"),
               (Vector((sx1, 0, 0)), Vector((1, 0, 0)), chest, "shirt"),
               (Vector((-sx1, 0, 0)), Vector((-1, 0, 0)), chest, "shirt")]
    tailor(obj, cuts, bands, "shirt", panels)
    solidify(obj, 0.0045)
    fit_weights(obj, body, ("hips", "spine", "chest", "neck", "shoulder", "upper_arm", "thigh"), sided=True)
    return obj


def build_trousers(body, target_tris=850):
    p = Piece("trousers")
    bm, inf = p.bm, CLOTH
    w = 0.006                                        # snug at the waist, under the shirt
    add_loft(bm, [(z, rx + w, ry + w, yo) for z, rx, ry, yo in PR.TORSO if z <= 1.09], seg=28)
    for sx in (1, -1):
        add_ellipsoid(bm, (0.078 * sx, 0.055, 0.905), (0.088 + w, 0.065 + w, 0.095 + w))
    for S, sx in (("L", 1), ("R", -1)):
        hip, knee, ankle = J["hip_" + S], J["knee_" + S], J["ankle_" + S]
        out = Vector((0.008 * sx, 0, 0))             # widen to the outside, keep the crotch up
        add_limb(bm, hip + Vector((0, 0.005, 0.02)) + out, knee + out,
                 [(t, rx + inf * min(1.0, t / 0.3), ry + inf) for t, rx, ry in PR.THIGH[:-1]] + [(1.0, 0.074, 0.076)])
        # below the knee the leg falls straight instead of following the calf
        add_limb(bm, knee + out, ankle + out + Vector((0, 0, -0.03)), [(0.0, 0.074, 0.076), (0.4, 0.072, 0.077), (1.0, 0.068, 0.074)])
    obj = p.to_object()
    remesh(obj, 0.0065, 5)
    kz = J["knee_L"].z

    def folds(co, no):
        th = math.atan2(abs(co.x) - 0.1, co.y)
        d = 0.003 * math.sin(co.z * 160) * math.exp(-((co.z - kz - 0.02) / 0.05) ** 2) * smooth(no.y, -0.2, 0.6)     # behind the knee
        d += 0.004 * math.sin(co.z * 120 + th * 2) * smooth(0.20 - co.z, 0, 0.08)                           # the break over the shoe
        return d
    displace(obj, folds)
    decimate(obj, target_tris)
    cuts = [(Vector((0, 0, 0.975)), Vector((0, 0, 1)), lambda c: True)]
    for S, sx in (("L", 1), ("R", -1)):
        ya = J["ankle_" + S].y
        cuts.append((Vector((0, ya, 0.068)), -Vector((0, 0.22, 1)).normalized(), lambda c, sx=sx: c.x * sx > 0 and c.z < 0.3))
    tailor(obj, cuts, [], "trousers")
    solidify(obj, 0.0045)
    fit_weights(obj, body, ("hips", "spine", "thigh", "shin", "foot"), sided=True, smooth_repeat=4)
    return obj


def strip_covered(body):
    """Delete the skin the kit covers (it would only poke through), keeping a margin
    inside every opening so no gap shows when the cloth moves."""
    arms = []
    for S in ("L", "R"):
        arms += [(S, "upper", J["shoulder_" + S], J["elbow_" + S]), (S, "fore", J["elbow_" + S], J["wrist_" + S])]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z > 1.505:                      # the head piece takes over above here
            gone.append(f)
            continue
        if c.z < 0.15:
            continue
        on_arm = None
        if abs(c.x) > PR.X["shoulder"] - 0.01:
            for S, part, a, b in arms:
                d, t = seg_dist(c, a, b)
                if d < 0.085:
                    on_arm = (part, t)
        if on_arm:
            if on_arm[0] == "upper" and on_arm[1] < SLEEVE_T - 0.16:
                gone.append(f)
            continue
        if c.z < 1.455 or (c.x ** 2 + (c.y - 0.01) ** 2) ** 0.5 > 0.07:     # only the neck inside the collar stays
            gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(body.data)
    bm.free()
    regions = []
    for poly in body.data.polygons:
        c = poly.center
        regions.append(R["trousers"] if c.z < 0.2 else (R["sleeve"] if abs(c.x) > PR.X["shoulder"] else R["skin"]))
    set_regions(body, regions)


def build_body(arm, target_tris=4200):
    p = Piece("body")
    bm = p.bm
    add_loft(bm, PR.TORSO, seg=28)
    # chest, shoulder blades and seat give the torso its shape
    for sx in (1, -1):
        add_ellipsoid(bm, (0.072 * sx, -0.062, 1.318), (0.088, 0.05, 0.07))           # pecs
        add_ellipsoid(bm, (0.085 * sx, 0.052, 1.34), (0.085, 0.05, 0.10))            # shoulder blades / lats
        add_ellipsoid(bm, (0.078 * sx, 0.055, 0.905), (0.088, 0.065, 0.095))         # glutes
        add_capsule(bm, (0.035 * sx, 0.012, 1.52), (0.16 * sx, 0.008, 1.477), 0.042, 0.04)   # trapezius slope
    add_capsule(bm, (0, 0.012, 1.43), (0, 0.006, PR.Z["chin"] + 0.02), PR.NECK_R[0], PR.NECK_R[0] * 0.96)
    for S, sx in (("L", 1), ("R", -1)):
        sh, el, wr = J["shoulder_" + S], J["elbow_" + S], J["wrist_" + S]
        u = (el - sh).normalized()
        add_ellipsoid(bm, sh + u * 0.018 + Vector((-0.006 * sx, 0, 0.006)), (0.060, 0.062, 0.060), basis=Matrix.Rotation(rad(-45 * sx), 3, 'Y'))   # deltoid
        add_limb(bm, sh, el, PR.UPPER_ARM)
        add_limb(bm, el, wr, PR.FOREARM)
        add_limb(bm, J["hip_" + S] + Vector((0, 0.005, 0.02)), J["knee_" + S], PR.THIGH)
        add_ellipsoid(bm, J["knee_" + S] + Vector((0, -0.012, 0.0)), (0.054, 0.052, 0.06))
        add_limb(bm, J["knee_" + S], J["ankle_" + S], PR.SHIN)
        add_capsule(bm, J["ankle_" + S], J["ball_" + S], 0.038, 0.032)
    body = p.to_object()
    voxel_skin(body, 0.0075, 6, target_tris)
    # heat weights for the skin only; bones that carry no flesh are switched off meanwhile
    off = ["bat", "root", "prop_L", "prop_R", "index_L", "index_R", "fingers_L", "fingers_R", "jaw"]
    saved = {n: arm.data.bones[n].use_deform for n in off}
    for n in off:
        arm.data.bones[n].use_deform = False
    activate(arm, body)
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for n, v in saved.items():
        arm.data.bones[n].use_deform = v
    shirt = build_shirt(body)
    trousers = build_trousers(body)
    anchor_to(trousers, "hips", ("thigh",), lambda co: 0.75 * smooth(co.z, 0.80, 0.93))
    follow_layer(shirt, trousers, lambda co: smooth(1.09 - co.z, 0.0, 0.07))
    strip_covered(body)
    head = build_head()
    # the hair is not part of the body: each style (and beard) is a piece of its own
    HAIR_PIECES.clear()
    HAIR_PIECES.update(build_hair_pieces(head))         # from the head in canon space, before it is fitted
    face = [head] + build_face(head)
    fit_to_head(face + list(HAIR_PIECES.values()))
    parts = [body, shirt, trousers] + face + build_shoes()
    return join(parts, "body")


# ---------------------------------------------------------------- head
# A simple, clean stylised head: a smooth cranium and a rounded lower face with a
# small nose and ears, no modelled brow, cheekbones or jaw planes. The features
# (eyes, brows, mouth) are pressed onto it. The lower face rides on the jaw bone,
# so the mouth opens and closes (game/rig.js setMouth).
EYE = (0.031, 1.689)
MOUTH_Z = 1.6135                 # the mouth line, canon space
JAW_PIVOT = (0.0, 0.006, 1.648)  # the hinge, just in front of and below the ear
JAW_TIP = (0.0, -0.074, 1.586)   # the point of the chin


def hairline(c):
    """Height of the hairline at the direction of point c around the head (front = 0 deg)."""
    th = abs(math.degrees(math.atan2(c.x, -(c.y - 0.012))))
    pts = [(0, 1.758), (26, 1.762), (46, 1.743), (60, 1.705), (70, 1.676), (79, 1.678), (88, 1.706), (100, 1.690),
           (112, 1.655), (135, 1.625), (180, 1.612)]
    for (a0, z0), (a1, z1) in zip(pts, pts[1:]):
        if th <= a1:
            return z0 + (z1 - z0) * (th - a0) / (a1 - a0)
    return pts[-1][1]


def jaw_weight(co):
    """How much of a point (canon space) the jaw carries: the lower lip, chin and
    jaw line. The edge is tight at the mouth and slants down to the jaw angle
    under the ear, so opening the mouth never stretches the cheeks; it fades out
    under the chin into the throat, which stays with the head and neck."""
    ax = abs(co.x)
    side = smooth(ax, 0.018, 0.060)
    edge = MOUTH_Z + 0.0012 - 0.030 * side            # the line the jaw hangs from
    width = 0.0045 + 0.016 * side                     # how soft that line is
    below = smooth(edge - co.z, 0.0, width)
    front = smooth(0.030 - co.y, 0.0, 0.040)          # nothing behind the hinge
    throat = smooth(co.z, 1.535, 1.580)
    return below * front * throat


def jaw_weights(co):
    w = jaw_weight(co)
    return {"head": 1.0 - w, "jaw": w}


HEAD_O = np.array([0.0, 0.006, 1.672])      # every ray of the head surface starts here


def _sd_ell(P, c, r):
    q = (P - c) / r
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / r, axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def _sd_cap(P, a, b, ra, rb):
    ab = b - a
    t = np.clip(((P - a) @ ab) / ab.dot(ab), 0, 1)
    return np.linalg.norm(P - (a + t[..., None] * ab), axis=-1) - (ra + (rb - ra) * t)


def _smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def head_field(P):
    """Signed distance (roughly) to the head: an egg of a cranium, a rounded lower
    face with a soft chin, a small nose and ears, blended wide so nothing reads as
    a plane or a ridge."""
    A = np.array
    d = _sd_ell(P, A([0, 0.012, 1.705]), A([0.076, 0.096, 0.095]))                       # cranium
    parts = [(_sd_ell(P, A([0, -0.026, 1.630]), A([0.061, 0.068, 0.062])), 0.045),        # lower face and jaw, one round form
             (_sd_ell(P, A([0, -0.060, 1.592]), A([0.027, 0.024, 0.021])), 0.025),         # soft chin
             (_sd_ell(P, A([0, -0.093, 1.662]), A([0.0115, 0.0150, 0.0185])), 0.014)]      # nose
    for sx in (1, -1):
        parts += [(_sd_ell(P, A([0.077 * sx, 0.014, 1.670]), A([0.009, 0.019, 0.028])), 0.006)]       # ear
    for di, k in parts:
        d = _smin(d, di, k)
    return d


def build_head(target_tris=2000):
    """One smooth surface: a dense sphere whose vertices are pushed out along their rays
    to where the head field crosses zero (the outermost crossing, so the nose counts)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1.0)
    dirs = np.array([v.co[:] for v in bm.verts])
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    ts = np.linspace(0.0, 0.17, 341)
    P = HEAD_O[None, None, :] + dirs[:, None, :] * ts[None, :, None]
    F = head_field(P.reshape(-1, 3)).reshape(len(dirs), len(ts))
    inside = F < 0
    last = len(ts) - 1 - np.argmax(inside[:, ::-1], axis=1)
    last = np.minimum(last, len(ts) - 2)
    f0, f1 = F[np.arange(len(dirs)), last], F[np.arange(len(dirs)), last + 1]
    t = ts[last] + (ts[1] - ts[0]) * np.clip(f0 / np.where(f0 - f1 == 0, -1e-9, f0 - f1), 0, 1)
    for v, d, tt in zip(bm.verts, dirs, t):
        v.co = Vector(HEAD_O + d * tt)
    me = bpy.data.meshes.new("head")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("head", me)
    coll().objects.link(obj)
    decimate(obj, target_tris)
    # even out the triangles the decimation leaves (they shaded as blotches)
    m = obj.modifiers.new("relax", 'LAPLACIANSMOOTH')
    m.lambda_factor, m.iterations, m.use_volume_preserve = 0.5, 5, True
    apply_mod(obj, m)
    contour_cut(obj, lambda co: co.z - hairline(co))
    # a thin ring of edges round the mouth line, so the lips part cleanly
    contour_cut(obj, lambda co: (co.x / 0.026) ** 2 + ((co.z - MOUTH_Z) / 0.0016) ** 2 - 1 + 50 * max(0.0, co.y + 0.05))
    set_regions(obj, [R["hair"] if poly.center.z > hairline(poly.center) else R["skin"] for poly in obj.data.polygons])
    set_weights(obj, jaw_weights)
    # the neck: a plain column rising into the head behind the jaw
    q = Piece("neck")
    q.tag(add_capsule(q.bm, (0, 0.012, 1.485), (0, 0.008, 1.63), PR.NECK_R[0] - 0.004, PR.NECK_R[0] - 0.006, seg=20), "skin")
    neck = q.to_object()
    set_weights(neck, lambda co: {"head": smooth(co.z, 1.53, 1.60), "neck": 1 - smooth(co.z, 1.53, 1.60)})
    return join([obj, neck], "head")


def _shell(head, name, keep, thick, relax=6, weights=None):
    """A shell lifted off part of the head: keep(face center, region) picks the
    faces, thick(co, normal, boundary) how far each vertex stands off. Relaxed a
    little so its edge is a smooth line, not the triangles' zig-zag."""
    bm = bmesh.new()
    bm.from_mesh(head.data)
    reg = bm.faces.layers.int.get("region")
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median(), f[reg])], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    # the thickness, blurred over the surface (edge fixed), so it ramps up smoothly
    # from the hairline instead of jumping between neighbouring vertices
    d = {v: thick(v.co.copy(), v.normal.copy(), v.is_boundary) for v in bm.verts}
    for _ in range(5):
        d = {v: d[v] if v.is_boundary else 0.5 * d[v] + 0.5 * sum(d[e.other_vert(v)] for e in v.link_edges) / max(1, len(v.link_edges))
             for v in bm.verts}
    moves = [(v, v.normal * d[v]) for v in bm.verts]
    for v, dv in moves:
        v.co += dv
    for _ in range(relax):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if v.is_boundary], factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    coll().objects.link(obj)
    obj.data.shade_smooth()
    set_regions(obj, [R["hair"]] * len(me.polygons))
    obj.vertex_groups.clear()
    if weights:
        set_weights(obj, weights)
        return obj
    return rigid(obj, "head")


def _rise(co):
    """0 at the hairline, 1 a couple of centimetres above it: volume grows away from the edge."""
    return smooth(co.z - hairline(co), 0.0, 0.028)


def _bumps(co, f=180):
    return math.sin(co.x * f) * math.sin(co.y * f + 1.3) * math.sin(co.z * f + 0.7)


# Every style has its own silhouette, so players tell apart at a distance:
# from skin-close to a big round afro, one side swept, tall on top, long at the back.
HAIR_STYLES = {
    # close crop, the only style worn under a helmet, cap or hat
    "crop": lambda co, n, b: 0.0025 if b else 0.0045,
    # clipped right down and receding at the temples (HAIR_KEEP)
    "buzz": lambda co, n, b: 0.0010 if b else 0.0019,
    # a quiff: lifted at the front of the crown, short at the sides
    "quiff": lambda co, n, b: 0.0025 if b else 0.004 + 0.034 * _rise(co) * smooth(co.z, 1.70, 1.77) * smooth(-co.y, -0.04, 0.06),
    # swept back: fuller all over, most on top
    "swept": lambda co, n, b: 0.0025 if b else 0.004 + _rise(co) * (0.012 + 0.020 * smooth(co.z, 1.69, 1.78) + 0.010 * smooth(co.y, 0.0, 0.08)),
    # side parting: heavy on one side, falling over, thin on the other
    "parted": lambda co, n, b: 0.0025 if b else 0.004 + _rise(co) * (0.004 + 0.030 * smooth(co.x, -0.035, 0.045) * smooth(co.z, 1.67, 1.77)),
    # tight curls: a full, rounded mop with a bumpy surface
    "curly": lambda co, n, b: 0.003 if b else 0.004 + _rise(co) * (0.030 + 0.009 * _bumps(co, 150)),
    # an afro: a big round crown, the widest silhouette of all
    "afro": lambda co, n, b: 0.003 if b else 0.004 + _rise(co) * (0.062 + 0.018 * smooth(co.z, 1.70, 1.80) + 0.005 * _bumps(co, 140))
            * (0.55 + 0.45 * smooth(co.y + 0.04, 0.0, 0.05)),
    # high top: short at the sides, a tall flat block on top
    "hightop": lambda co, n, b: 0.0025 if b else 0.003 + 0.052 * smooth(co.z, 1.735, 1.785) * (0.4 + 0.6 * _rise(co)),
    # long: swept on top, the back mass hangs to the collar (_HAIR_EXTRA)
    "long": lambda co, n, b: 0.0025 if b else 0.004 + _rise(co) * (0.012 + 0.010 * smooth(co.z, 1.69, 1.78)),
    # a bun: pulled back flat, tied on the back of the crown (_HAIR_EXTRA)
    "bun": lambda co, n, b: 0.0025 if b else 0.0050 + 0.004 * _rise(co),
    # shoulder length: full on top with a side parting, falling past the jaw on both
    # sides of the face and down the back (_HAIR_EXTRA). Story cast only, never a player
    "shoulder": lambda co, n, b: 0.003 if b else 0.005 + _rise(co) * (0.010 + 0.012 * smooth(co.z, 1.70, 1.79)
                                                                       + 0.006 * smooth(co.x, -0.02, 0.05)),
    # a bob: full and rounded, cut level with the jaw all round (_HAIR_EXTRA). Story cast only
    "bob": lambda co, n, b: 0.003 if b else 0.006 + _rise(co) * (0.016 + 0.010 * smooth(co.z, 1.70, 1.79)),
    # long fall: sleek with a centre parting, down past the shoulders (_HAIR_EXTRA). Story cast only
    "longfall": lambda co, n, b: 0.003 if b else 0.004 + _rise(co) * (0.008 + 0.008 * smooth(co.z, 1.71, 1.79)),
}
# which of the head's hair faces a style covers (default: all of them)
HAIR_KEEP = {"buzz": lambda c: c.z > hairline(c) + 0.006 + 0.016 * smooth(abs(c.x), 0.015, 0.05) * smooth(-c.y, -0.02, 0.05)}
# extra volume joined to a style's shell: (centre, radii) ellipsoids, canon space
_HAIR_EXTRA = {
    "long": [((0, 0.040, 1.668), (0.087, 0.074, 0.104))],
    "bun": [((0, 0.103, 1.742), (0.029, 0.026, 0.027))],
    # the back fall, then a curtain each side over the ear, down past the jaw
    "shoulder": [((0, 0.030, 1.650), (0.097, 0.078, 0.122)),
                 ((0.074, -0.006, 1.622), (0.024, 0.046, 0.118)),
                 ((-0.074, -0.006, 1.622), (0.024, 0.046, 0.118))],
    "bob": [((0, 0.030, 1.668), (0.100, 0.082, 0.100)),
            ((0.076, -0.004, 1.668), (0.025, 0.062, 0.102)),
            ((-0.076, -0.004, 1.668), (0.025, 0.062, 0.102))],
    "longfall": [((0, 0.036, 1.600), (0.094, 0.074, 0.168)),
                 ((0.073, -0.004, 1.590), (0.022, 0.046, 0.158)),
                 ((-0.073, -0.004, 1.590), (0.022, 0.046, 0.158))],
}


def _beard_zone(c, kind):
    """full: jaw, chin, lower cheeks and moustache, into the sideburns.
    goatee: the chin. moustache: over the lip only. The lips stay
    clear, and the neck (part of the head mesh, below and behind the jaw) is never covered."""
    if c.z < 1.568 or (c.z < 1.60 and c.y > -0.045):
        return False
    mouth = (c.x / 0.024) ** 2 + ((c.z - MOUTH_Z) / 0.0095) ** 2
    if mouth < 1.0 and c.y < -0.06:
        return False
    ax = abs(c.x)
    if kind == "full":
        top = 1.637 + 0.028 * smooth(ax, 0.035, 0.062)        # rises into the sideburns
        return c.z < top and c.y < 0.03
    if kind == "moustache":
        return 1.619 < c.z < 1.643 and ax < 0.034 - (c.z - 1.619) * 0.6 and c.y < -0.062
    return c.z < 1.605 and ax < 0.028 + (1.605 - c.z) * 0.5 and c.y < -0.045      # goatee: the chin


BEARDS = {
    "goatee": lambda co, n, b: 0.001 if b else 0.0032,
    "full": lambda co, n, b: 0.001 if b else 0.0022 + 0.0045 * smooth(1.62 - co.z, 0.0, 0.03),
    "moustache": lambda co, n, b: 0.0015 if b else 0.0048,
}


def build_hair_pieces(head):
    """Every hairstyle and beard as its own piece (the game shows one of each).
    Bald is simply no hair piece."""
    out = {}
    for style, fn in HAIR_STYLES.items():
        k = HAIR_KEEP.get(style, lambda c: True)
        o = _shell(head, "hair_" + style, lambda c, r, k=k: r == R["hair"] and k(c), fn)
        if style in _HAIR_EXTRA:
            p = Piece("hair_x")
            for c, r in _HAIR_EXTRA[style]:
                p.tag(add_ellipsoid(p.bm, c, r, seg=18, rings=10), "hair")
            x = p.to_object()
            x.data.shade_smooth()
            o = join([o, rigid(x, "head")], "hair_" + style)
        out["hair_" + style] = o
    for kind, fn in BEARDS.items():
        out["beard_" + kind] = _shell(head, "beard_" + kind, lambda c, r, k=kind: r == R["skin"] and _beard_zone(c, k), fn,
                                      weights=jaw_weights)
    # every player wears one of these (or is bald), so the scalp under it is skin: the
    # hairline is the hair piece's smoothed edge, not the staircase of painted triangles
    set_regions(head, [R["skin"]] * len(head.data.polygons))
    return out


HAIR_PIECES = {}                 # filled by build_body: name -> object, fitted to the head


def build_hair(head):
    """Short crop (kept for the head tests)."""
    return _shell(head, "hair", lambda c, r: r == R["hair"], HAIR_STYLES["crop"])


def build_face(head):
    """Simple features pressed onto the head: dark oval eyes with a catchlight,
    brows, and a mouth that opens: its top edge stays with the head, its bottom
    edge and the lower lip go with the jaw."""
    deps = bpy.context.evaluated_depsgraph_get()

    def on_face(x, z, sink=0.003):
        ok, loc, no, _ = head.ray_cast(Vector((x, -0.5, z)), Vector((0, 1, 0)), depsgraph=deps)
        return (loc - no * sink) if ok else Vector((x, -0.09, z))
    p = Piece("face")
    for sx in (1, -1):
        e = on_face(EYE[0] * sx, EYE[1], 0.0030)
        p.tag(add_ellipsoid(p.bm, e, (0.0088, 0.0050, 0.0110), seg=12, rings=6), "dark")
        p.tag(add_ellipsoid(p.bm, e + Vector((0.0028 * sx, -0.0042, 0.0038)), (0.0024, 0.0012, 0.0024), seg=6, rings=3), "white")
        b = on_face(0.032 * sx, 1.713, 0.0016)
        p.tag(add_ellipsoid(p.bm, b, (0.0175, 0.0055, 0.0042), basis=Matrix.Rotation(rad(-7 * sx), 3, 'Y'), seg=10, rings=4), "hair")
    # the mouth: a dark opening, closed to a line at rest, and a soft lower lip
    p.tag(add_ellipsoid(p.bm, on_face(0, MOUTH_Z, 0.0030), (0.0200, 0.0050, 0.0032), seg=14, rings=6), "dark")
    p.tag(add_ellipsoid(p.bm, on_face(0, MOUTH_Z - 0.0072, 0.0038), (0.0150, 0.0055, 0.0038), seg=12, rings=5), "skin")
    face = p.to_object()
    set_weights(face, lambda co: jaw_weights(co) if co.z < MOUTH_Z + 0.006 else {"head": 1.0})
    return [face]


FINGER_OFF = (0.0265, 0.0088, -0.0088, -0.0255)      # index .. little finger, across the knuckles


def build_hands(arm, target_tris=2000):
    """Bare hands, relaxed and slightly curled. A separate piece so gloved roles drop them."""
    out = []
    for S, sx in (("L", 1), ("R", -1)):
        rot, wrist = bone_frame(arm, "hand_" + S)
        X, Y, Zh = rot.col[0], rot.col[1], rot.col[2]
        radial = -X * sx
        p = Piece("hand_" + S)
        bm = p.bm
        add_capsule(bm, wrist - Y * 0.02, wrist + Y * 0.02, 0.027, 0.029, seg=12)
        add_ellipsoid(bm, wrist + Y * 0.055 + Zh * 0.002, (0.041, 0.054, 0.016), basis=rot, seg=16, rings=10)
        # four fingers, curled a little towards the palm, with clear gaps between them
        # (they used to overlap, and the remesh fused them into a mitten)
        for i, off in enumerate(FINGER_OFF):
            base = wrist + Y * 0.094 + radial * off
            ln = (0.042, 0.048, 0.045, 0.036)[i]
            mid = base + (Y + radial * off * 2.0).normalized() * ln * 0.55 + Zh * 0.010
            tip = mid + (Y * 0.9 + Zh * 0.42 + radial * off * 1.5).normalized() * ln * 0.55
            add_capsule(bm, base, mid, 0.0080, 0.0074, seg=8)
            add_capsule(bm, mid, tip, 0.0074, 0.0064, seg=8)
        tb = wrist + Y * 0.025 + radial * 0.030 + Zh * 0.010
        tm = tb + (Y * 0.6 + radial * 0.7 + Zh * 0.45).normalized() * 0.040
        add_capsule(bm, tb, tm, 0.013, 0.0095, seg=8)
        add_capsule(bm, tm, tm + (Y * 0.8 + radial * 0.2 + Zh * 0.5).normalized() * 0.028, 0.0095, 0.0078, seg=8)
        obj = p.to_object()
        voxel_skin(obj, 0.0026, 1, target_tris // 2)
        obj.data.attributes.new("region", 'INT', 'FACE').data.foreach_set("value", [R["skin"]] * len(obj.data.polygons))

        # past the knuckles the fingers follow their bones: the index on its own,
        # the other three together; the thumb (well to the radial side) stays on the hand
        def w(co, S=S, wrist=wrist, Y=Y, radial=radial):
            r = co - wrist
            along, side = r.dot(Y), r.dot(radial)
            t = smooth(along, 0.084, 0.098)
            if t <= 0 or side > 0.05:
                return {"hand_" + S: 1.0}
            finger = "index_" + S if side > 0.0177 else "fingers_" + S
            return {"hand_" + S: 1 - t, finger: t}
        set_weights(obj, w)
        out.append(obj)
    return join(out, "hands")


SHOE = [(0.088, 0.034, 0.070), (0.070, 0.043, 0.102), (0.030, 0.047, 0.112), (-0.020, 0.048, 0.092),
        (-0.080, 0.052, 0.068), (-0.130, 0.051, 0.054), (-0.172, 0.045, 0.043), (-0.198, 0.032, 0.034), (-0.210, 0.012, 0.026)]


def build_shoes():
    """Low-cut cricket shoes lofted heel to toe: (y, half width, top) per section."""
    out = []
    for S, sx in (("L", 1), ("R", -1)):
        p = Piece("shoe_" + S)
        bm = p.bm
        x0, seg = 0.117 * sx, 16
        rows = []
        for y, rx, top in SHOE:
            ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                ca, sa = math.cos(a), math.sin(a)
                ex = math.copysign(abs(ca) ** (2 / 2.6), ca)
                ez = math.copysign(abs(sa) ** (2 / (3.2 if sa < 0 else 2.2)), sa)
                ring.append(bm.verts.new((x0 + rx * ex - 0.004 * sx * (y < -0.1), y, max(0.003, top / 2 + top / 2 * ez))))
            rows.append(ring)
        for i in range(len(rows) - 1):
            for k in range(seg):
                bm.faces.new((rows[i][k], rows[i][(k + 1) % seg], rows[i + 1][(k + 1) % seg], rows[i + 1][k]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
        for f in bm.faces:
            c = f.calc_center_median()
            f[p.reg] = R["sole"] if c.z < 0.016 else (R["trim"] if 0.07 < c.z and c.y > 0.05 else R["shoe"])
        obj = p.to_object()

        def w(co, S=S):
            t = smooth(-co.y, 0.08, 0.13)
            return {"foot_" + S: 1 - t, "toe_" + S: t}
        set_weights(obj, w)
        out.append(obj)
    return out


# ---------------------------------------------------------------- outfit pieces
HEAD_C = Vector((0, 0.005, 1.69))
# The head is modelled at the canon size, then grown 5% about the crown and set 8 mm lower:
# a slightly larger head reads better at broadcast distance and gives a shorter neck.
CROWN = Vector((0, 0.01, PR.Z["head_top"]))
HEAD_XF = Matrix.Translation(CROWN + Vector((0, 0, -0.008))) @ Matrix.Scale(1.05, 4) @ Matrix.Translation(-CROWN)


def fit_to_head(objs):
    """Move head-attached meshes (built in canon head space) onto the final head."""
    for o in objs:
        o.data.transform(HEAD_XF)
        o.data.update()
    return objs


def head_shell(p, radii, cut, region, seg=22, rings=14):
    add_ellipsoid(p.bm, HEAD_C, radii, seg=seg, rings=rings)
    bmesh.ops.delete(p.bm, geom=[v for v in p.bm.verts if v.co.z < cut(v.co.y)], context='VERTS')
    p.tag(list(p.bm.faces), region)


def brim(p, z, rx, ry, span, length, droop, region, seg=14):
    k = math.sqrt(max(0.0, 1 - ((z - HEAD_C.z) / 0.125) ** 2))

    def pt(u, v):
        a = rad(-span + 2 * span * u)
        inner = Vector((rx * k * math.sin(a), HEAD_C.y - ry * k * math.cos(a), z))
        L = length(a) * v
        return inner + Vector((math.sin(a), -math.cos(a), 0)) * L + Vector((0, 0, -droop * L))
    return p.tag(add_grid(p.bm, pt, seg, 2), region)


HELMET_C, HELMET_R = Vector((0, 0.014, 1.700)), (0.111, 0.131, 0.117)
# lower edge of the shell by direction round the head (0 = front): just under the peak at
# the front, dropping steeply where the grille mounts, down over the ears as ear flaps,
# and over the occiput at the back
HELMET_EDGE = [(0, 1.732), (30, 1.726), (48, 1.690), (60, 1.640), (75, 1.612), (100, 1.612), (125, 1.632), (180, 1.640)]
GRILLE_RY = 0.168                  # the grille stands about 4 cm off the nose


def _edge_z(th):
    th = abs(th)
    for (a0, z0), (a1, z1) in zip(HELMET_EDGE, HELMET_EDGE[1:]):
        if th <= a1:
            return z0 + (z1 - z0) * (th - a0) / (a1 - a0)
    return HELMET_EDGE[-1][1]


def helmet_point(th, z, grow=0.0):
    """Point on the outside of the shell at direction th (degrees, 0 = front) and height z.
    Above the centre the shell is an ellipsoid; below it the sides tuck in only a little,
    like ear flaps."""
    rx, ry, rz = HELMET_R
    s = max(-1.0, min(1.0, (z - HELMET_C.z) / rz))
    k = math.sqrt(1 - s * s) if s >= 0 else 1 - 0.13 * (s / 0.75) ** 2
    a = rad(th)
    return Vector((math.sin(a) * (rx * k + grow), HELMET_C.y - math.cos(a) * (ry * k + grow), z))


def build_helmet():
    """Modern batting helmet: deep shell with ear flaps and vents, a peak, a steel grille
    tucked close under the peak, neck guards at the back and a chin strap."""
    p = Piece("helmet_shell")
    bm = p.bm
    seg, rows = 28, 9
    rz = HELMET_R[2]
    grid = []
    for i in range(seg):
        th = -180 + 360 * i / seg
        z0 = _edge_z(th)
        ring = []
        for j in range(rows):
            v = j / rows
            phi0 = math.asin(max(-1, min(1, (z0 - HELMET_C.z) / rz)))
            phi = phi0 + (rad(86) - phi0) * (v ** 0.9)
            ring.append(bm.verts.new(helmet_point(th, HELMET_C.z + rz * math.sin(phi))))
        grid.append(ring)
    top = bm.verts.new(HELMET_C + Vector((0, 0, rz)))
    for i in range(seg):
        a, b = grid[i], grid[(i + 1) % seg]
        for j in range(rows - 1):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new((a[-1], b[-1], top))
    p.tag(list(bm.faces), "helmet")
    shell = p.to_object()
    solidify(shell, 0.011)
    # padding: the inside of the shell and its rim are dark
    reg = []
    for poly in shell.data.polygons:
        inward = poly.normal.dot(poly.center - HELMET_C) < 0
        rim = poly.center.z < _edge_z(math.degrees(math.atan2(poly.center.x, -(poly.center.y - HELMET_C.y)))) + 0.004
        reg.append(R["dark"] if inward or rim else R["helmet"])
    set_regions(shell, reg)

    q = Piece("helmet_parts")
    qb = q.bm
    # peak: a stiff visor round the front, dipping slightly, longest at the centre
    zp = 1.733

    def peak(u, v):
        th = -78 + 156 * u
        root = helmet_point(th, zp, -0.002)
        a = rad(th)
        out = Vector((math.sin(a), -math.cos(a), 0))
        length = 0.066 * max(0.0, math.cos(a)) ** 0.7
        return root + out * (length * v) + Vector((0, 0, -0.22 * length * v * v))
    q.tag(add_grid(qb, peak, 16, 3), "helmet")
    peak_obj = q.to_object()
    solidify(peak_obj, 0.007, 0.0)

    g = Piece("grille")
    gb = g.bm
    mount = 64                                           # degrees: where the grille meets the ear flaps

    def gp(th, z, ry=GRILLE_RY, rx=0.120):
        a = rad(th)
        return Vector((rx * math.sin(a), HELMET_C.y - ry * math.cos(a), z))
    span = range(-mount, mount + 1, 16)
    bars = [(1.716, GRILLE_RY - 0.008), (1.668, GRILLE_RY), (1.626, GRILLE_RY - 0.004)]
    for z, ry in bars:
        g.tag(add_tube(gb, [gp(a, z, ry) for a in span], 0.0034, 6), "steel")
    # chin bar: dips under the chin and comes in closer to the face
    chin = [gp(a, 1.588 - 0.012 * math.cos(rad(a)) ** 2, GRILLE_RY - 0.030 * math.cos(rad(a)) ** 2, 0.112) for a in span]
    g.tag(add_tube(gb, chin, 0.0036, 6), "steel")
    # uprights: a centre bar and two either side below the eye line, side struts to the mounts
    for a in (0, -24, 24):
        z_top = 1.668
        pts = [gp(a, z_top), gp(a, 1.626, GRILLE_RY - 0.004), chin[(a + mount) // 16]]
        g.tag(add_tube(gb, pts, 0.0032, 6), "steel")
    for a in (-mount, mount):
        g.tag(add_tube(gb, [gp(a, 1.722, GRILLE_RY - 0.008), gp(a, 1.668), gp(a, 1.626), chin[0 if a < 0 else -1]], 0.0038, 6), "steel")
        # mounting clip where the grille bolts to the shell
        m = helmet_point(a, 1.672, 0.004)
        g.tag(add_ellipsoid(gb, m.lerp(gp(a, 1.672), 0.5), (0.006, 0.010, 0.013),
                            basis=Matrix.Rotation(rad(-a), 3, 'Z'), seg=8, rings=4), "steel")
    grille = g.to_object()

    d = Piece("helmet_details")
    db = d.bm
    # vents on the crown, badge on the front, ear holes in the flaps
    for th, z in ((-22, 1.795), (22, 1.795), (-40, 1.772), (40, 1.772), (180, 1.79), (160, 1.775), (-160, 1.775)):
        c = helmet_point(th, z, 0.0015)
        n = (c - HELMET_C).normalized()
        basis = Matrix((n.cross(Vector((0, 0, 1))).normalized(), n.cross(n.cross(Vector((0, 0, 1)))).normalized() * -1, n)).transposed()
        d.tag(add_ellipsoid(db, c, (0.006, 0.017, 0.0018), basis=basis, seg=8, rings=3), "dark")
    c = helmet_point(0, 1.778, 0.0)
    nb = (c - HELMET_C).normalized()
    d.tag(add_ellipsoid(db, c, (0.017, 0.0025, 0.019), basis=Matrix.Rotation(-math.asin(nb.z), 3, 'X'), seg=10, rings=4), "badge")
    for sx in (1, -1):
        c = helmet_point(90 * sx, 1.664, 0.001)
        for dy, dz in ((0, 0.009), (0.009, -0.006), (-0.009, -0.006)):
            d.tag(add_ellipsoid(db, c + Vector((0, dy, dz)), (0.0018, 0.0045, 0.0045), seg=6, rings=3), "dark")
        # chin strap from the flap round under the chin
        d.tag(add_tube(db, [helmet_point(96 * sx, 1.622, -0.012), Vector((0.062 * sx, -0.020, 1.575)),
                            Vector((0.032 * sx, -0.058, 1.552)), Vector((0, -0.066, 1.548))], 0.0042, 5), "dark")
    # neck guards: two padded plates hanging from the back rim behind the neck
    for c0 in (165, 195):
        def plate(u, v, c0=c0):
            th = c0 - 12 + 24 * u
            a = rad(th)
            z = 1.642 - 0.066 * v
            r = 0.080 - 0.008 * v
            return Vector((r * math.sin(a) * 0.95, 0.012 - r * math.cos(a), z))
        d.tag(add_grid(db, plate, 4, 4), "dark")
    details = d.to_object()
    solidify(details, 0.004)
    parts = [rigid(o, "head") for o in (shell, peak_obj, grille, details)]
    return fit_to_head([join(parts, "helmet")])[0]


def build_cap():
    p = Piece("cap")
    head_shell(p, (0.093, 0.112, 0.122), lambda y: 1.70 - 0.22 * y, "cap", seg=18, rings=12)
    for f in p.bm.faces:
        fc = f.calc_center_median()
        if 1.74 < fc.z < 1.78 and fc.y < HEAD_C.y - 0.085 and abs(fc.x) < 0.025:
            f[p.reg] = R["badge"]
    shell = p.to_object()
    solidify(shell, 0.006)
    q = Piece("cap_brim")
    brim(q, 1.722, 0.093, 0.112, 70, lambda a: 0.075 * math.cos(a) ** 0.5, 0.25, "cap", seg=12)
    b = q.to_object()
    solidify(b, 0.005)
    return fit_to_head([join([rigid(shell, "head"), rigid(b, "head")], "cap")])[0]


def build_umpire_hat():
    p = Piece("hat")
    secs = [(1.695, 0.100, 0.118, 0.005), (1.75, 0.098, 0.115, 0.005), (1.81, 0.094, 0.110, 0.005),
            (1.845, 0.085, 0.100, 0.005), (1.855, 0.05, 0.06, 0.005)]
    faces = add_loft(p.bm, secs, seg=20, power=2.0)
    p.tag(faces, "hat")
    for f in faces:
        if f.calc_center_median().z < 1.72:
            f[p.reg] = R["dark"]

    def ring(u, v):
        a = 2 * math.pi * u
        r = 1 + v * 0.75
        return Vector((0.100 * r * math.cos(a), 0.118 * r * math.sin(a) + 0.005, 1.70 - 0.035 * v * v))
    p.tag(add_grid(p.bm, ring, 24, 3), "hat")
    obj = p.to_object()
    solidify(obj, 0.005)
    obj.name = obj.data.name = "umpire_hat"
    obj.data.transform(Matrix.Translation((0, 0, 0.018)))      # sits on the crown, brim clear of the brow
    return fit_to_head([rigid(obj, "head")])[0]


def build_pads(style="bat"):
    keeper = style == "keeper"
    region = "kpad" if keeper else "white"
    top = 0.56 if keeper else 0.64
    out = []
    for S, sx in (("L", 1), ("R", -1)):
        p = Piece("pad_" + S)
        knee, ankle, hip = J["knee_" + S], J["ankle_" + S], J["hip_" + S]

        def axis(z):
            if z <= knee.z:
                return ankle.lerp(knee, (z - ankle.z) / (knee.z - ankle.z))
            return knee.lerp(hip, (z - knee.z) / (hip.z - knee.z))

        def rad_at(a, z, extra=0.0):
            return 0.073 + 0.008 * math.cos(a) + extra - max(0, z - 0.56) * 0.12

        def shell(u, v):
            a = rad(-105 + 210 * u)
            z = 0.10 + (top - 0.10) * v
            c = axis(z)
            r = rad_at(a, z)
            return Vector((c.x + r * math.sin(a), c.y - r * math.cos(a), z))
        p.tag(add_grid(p.bm, shell, 12, 10), region)
        obj = p.to_object()
        solidify(obj, 0.014, 1.0)
        q = Piece("pad_parts_" + S)
        for a in ((-30, 30) if keeper else (-38, 0, 38)):
            pts = []
            for i in range(9):
                z = 0.12 + (top - 0.18) * i / 8
                c = axis(z)
                r = rad_at(rad(a), z, 0.012)
                pts.append((c.x + r * math.sin(rad(a)), c.y - r * math.cos(rad(a)), z))
            q.tag(add_tube(q.bm, pts, 0.015 if keeper else 0.017, 6), region)
        c = axis(0.535)
        q.tag(add_tube(q.bm, [(c.x + 0.09 * math.sin(rad(a)), c.y - 0.09 * math.cos(rad(a)), 0.535) for a in range(-95, 96, 15)],
                       0.022, 6), region)
        for z in (0.22, 0.40):
            c = axis(z)
            q.tag(add_tube(q.bm, [(c.x + 0.068 * math.sin(rad(a)), c.y - 0.068 * math.cos(rad(a)), z) for a in range(100, 261, 20)],
                           0.006, 4), "strap")
        parts = q.to_object()

        def w(co, S=S):
            t = smooth(co.z, 0.50, 0.58)
            return {"shin_" + S: 1 - t, "thigh_" + S: t}
        for o in (obj, parts):
            set_weights(o, w)
        out += [obj, parts]
    return join(out, "keeper_pads" if keeper else "bat_pads")


def grip_axes(rot, sx):
    """Hand-bone axes (X, Y, Zh), the thumb side, the grip point offset and the handle
    direction (pointing from the little finger to the thumb, i.e. towards the blade)."""
    X, Y, Zh = rot.col[0], rot.col[1], rot.col[2]
    radial = -X * sx
    h = (radial * math.cos(GRIP_ANGLE) + Y * math.sin(GRIP_ANGLE)).normalized()
    return X, Y, Zh, radial, h


def build_gloves(arm, style="bat"):
    keeper = style == "keeper"
    out = []
    for S, sx in (("L", 1), ("R", -1)):
        rot, wrist = bone_frame(arm, "hand_" + S)
        X, Y, Zh, radial, h = grip_axes(rot, sx)
        p = Piece("glove_" + S)
        bm = p.bm
        if keeper:
            p.tag(add_ellipsoid(bm, wrist + Y * 0.085 + Zh * 0.006, (0.07, 0.115, 0.045), basis=rot, seg=16, rings=10), "kglove")
            p.tag(add_ellipsoid(bm, wrist + Y * 0.06 + radial * 0.06 + Zh * 0.012, (0.03, 0.06, 0.03), basis=rot, seg=10, rings=6), "kglove")
            p.tag(add_ellipsoid(bm, wrist + Y * 0.075 + radial * 0.042 + Zh * 0.036, (0.036, 0.05, 0.006), basis=rot, seg=8, rings=4), "kweb")
            p.tag(add_capsule(bm, wrist - Y * 0.085, wrist + Y * 0.01, 0.054, 0.058, seg=14, caps=False), "kglove")
        else:
            # A closed fist round the handle. The handle runs along h through `grip`; the
            # fingers wrap it from the knuckles, over the far side, into the palm.
            grip = wrist + Y * GRIP_Y + Zh * GRIP_Z
            u1 = (Y - h * Y.dot(h)).normalized()           # from the handle towards the knuckles' far side
            u2 = h.cross(u1)
            if u2.dot(Zh) < 0:
                u2 = -u2                                   # u2 points to the palm
            # back of the hand and palm, flattened along the palm normal
            p.tag(add_ellipsoid(bm, wrist + Y * 0.040 - Zh * 0.004, (0.046, 0.052, 0.030), basis=rot, seg=14, rings=8), "white")
            # fingers: four padded rolls, index (thumb side) to little finger
            # fingers: four padded rolls wrapping the handle, index (thumb side) to little
            # finger. Wide enough to touch, so they merge into one smooth wrap; the finger
            # grooves are pressed in afterwards.
            for off, rr, k0 in ((0.031, 0.0128, -58), (0.010, 0.0134, -60), (-0.011, 0.0130, -60), (-0.030, 0.0118, -54)):
                c0 = grip + h * off
                ring = 0.0175 + rr + 0.002
                pts = [c0 + (u1 * math.cos(rad(a)) + u2 * math.sin(rad(a))) * ring for a in range(k0 - 25, 131, 13)]
                # first point runs back to the knuckle, sitting on the back of the hand
                pts[0] = c0 - u2 * 0.02 - u1 * 0.004
                p.tag(add_tube(bm, pts, rr, 10), "white")
            # thumb: from the heel of the hand round the handle, pressing over the fingers
            t0 = wrist + Y * 0.025 + radial * 0.034 + Zh * 0.014
            t1 = grip + h * 0.046 + u2 * 0.022 + u1 * -0.002
            t2 = grip + h * 0.030 + u2 * 0.034 + u1 * 0.016
            p.tag(add_capsule(bm, t0, t1, 0.017, 0.0135, seg=8), "white")
            p.tag(add_capsule(bm, t1, t2, 0.0135, 0.012, seg=8), "white")
            # side bar protecting the thumb-side of the hand
            p.tag(add_capsule(bm, wrist + Y * 0.01 + radial * 0.035, wrist + Y * 0.06 + radial * 0.044 - Zh * 0.006, 0.014, 0.013, seg=8), "white")
            p.tag(add_capsule(bm, wrist - Y * 0.075, wrist + Y * 0.012, 0.045, 0.047, seg=12, caps=False), "white")      # cuff
            p.tag(add_ellipsoid(bm, wrist - Y * 0.075, (0.045, 0.045, 0.008), basis=rot, seg=12, rings=4), "white")
        shell = p.to_object()
        if keeper:
            voxel_skin(shell, 0.0038, 2, 900)
        else:
            # melt the rolls into one clean rounded fist, then press the finger
            # grooves and the seams across the padding back in (crisp, even lines
            # instead of the crumpled lumps the overlapping tubes left)
            remesh(shell, 0.0032, 6)
            def grooves(co, n, grip=grip, h=h, u1=u1, u2=u2, wrist=wrist, Y=Y):
                r = co - grip
                s = r.dot(h)
                rad_ = (r - h * s).length
                if rad_ > 0.05 or (co - wrist).dot(Y) < 0.045:
                    return 0.0
                d = sum(math.exp(-((s - g) / 0.0028) ** 2) for g in (0.0205, -0.0005, -0.0205))
                # seams across the rolls, as on a real glove's finger padding
                ang = math.atan2(r.dot(u2), r.dot(u1))
                seam = sum(math.exp(-((ang - a) / 0.09) ** 2) for a in (rad(-25), rad(30), rad(85)))
                return -0.0026 * min(1.0, d) - 0.0014 * min(1.0, seam) * (abs(s) < 0.042)
            displace(shell, grooves)
            decimate(shell, 1700)
        shell.data.attributes.new("region", 'INT', 'FACE').data.foreach_set(
            "value", [R["kglove" if keeper else "white"]] * len(shell.data.polygons))
        if keeper:      # the web between thumb and finger stays dark
            reg = shell.data.attributes["region"]
            web = wrist + Y * 0.075 + radial * 0.042 + Zh * 0.036
            for poly in shell.data.polygons:
                if (poly.center - web).length < 0.03 and poly.normal.dot(Zh) > 0.3:
                    reg.data[poly.index].value = R["kweb"]
        q = Piece("strap_" + S)
        rs = 0.059 if keeper else 0.049
        q.tag(add_tube(q.bm, [wrist - Y * 0.03 + (X * math.cos(rad(a)) - Zh * math.sin(rad(a))) * rs for a in range(0, 181, 30)],
                       0.006, 4), "strap")
        out += [rigid(shell, "hand_" + S), rigid(q.to_object(), "hand_" + S)]
    return join(out, "keeper_gloves" if keeper else "bat_gloves")


# share of its triangles the head keeps at each LOD (the body gives up the rest)
HEAD_LOD = [1.0, 0.55, 0.2]


def _decimate(o, ratio):
    if ratio < 1.0 and len(o.data.polygons):
        m = o.modifiers.new("dec", 'DECIMATE')
        m.ratio = ratio
        apply_mod(o, m)


def _split_head(o):
    """Two copies of o: the faces carried wholly by the head bone, and the rest."""
    g = o.vertex_groups.get("head")
    parts = []
    for keep_head in (True, False):
        c = o.copy()
        c.data = o.data.copy()
        coll().objects.link(c)
        bm = bmesh.new()
        bm.from_mesh(c.data)
        dl = bm.verts.layers.deform.active
        gj = o.vertex_groups.get("jaw")
        on_head = lambda v: v[dl].get(g.index, 0.0) + (v[dl].get(gj.index, 0.0) if gj else 0.0)
        is_head = lambda f: all(on_head(v) >= 0.5 for v in f.verts)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if is_head(f) != keep_head], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(c.data)
        bm.free()
        parts.append(c)
    return parts


def make_lods(obj, ratios, keep_source=False):
    lods = []
    for i, ratio in enumerate(ratios):
        name = "%s_LOD%d" % (obj.name, i)
        if ratio < 1.0 and obj.vertex_groups.get("head"):
            # the face is what people look at: the head (eyes, brows, mouth) keeps
            # far more of its triangles, the shirt and trousers give up the rest,
            # and the LOD's total stays on budget
            head, rest = _split_head(obj)
            total = tris(obj) * ratio
            hr = HEAD_LOD[min(i, len(HEAD_LOD) - 1)]
            keep = tris(head) * hr
            _decimate(head, hr)
            _decimate(rest, max(0.04, (total - keep) / max(1, tris(rest))))
            o = join([rest, head], name)
        else:
            o = obj.copy()
            o.data = obj.data.copy()
            o.name = o.data.name = name
            coll().objects.link(o)
            _decimate(o, ratio)
        lods.append(o)
    if not keep_source:
        bpy.data.objects.remove(obj)
    return lods


# ---------------------------------------------------------------- baked shading
AO_DISTANCE = 0.12      # metres: creases and straps, not whole-body shade
AO_STRENGTH = 0.7       # 0 bakes nothing, 1 the full Cycles occlusion
AO_FLOOR = 0.42         # the darkest a vertex may go (inside the helmet)


def bake_ao(lods, body="body", samples=48):
    """Bake ambient occlusion into each LOD's colour attribute 'ao' (exported as
    COLOR_0, multiplied into the palette colour by game/rig.js).

    The body is baked alone: its own creases (armpits, collar, between the legs,
    fingers). Every other piece is baked with the body of the same LOD beside it,
    so the inside of the helmet, the pad straps and the inside of the gloves
    darken against the head, legs and hands. Pieces never shade one another or
    the body: they are worn in different outfits (a fielder's face must not keep
    the helmet's shade). Baked in the rest pose, per vertex."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.device = 'CPU'
    if sc.world is None:
        sc.world = bpy.data.worlds.new("bake")
    sc.world.light_settings.distance = AO_DISTANCE
    saved = {o.name: o.hide_render for o in bpy.context.scene.objects}
    for name, objs in lods.items():
        for i, o in enumerate(objs):
            for other in bpy.context.scene.objects:
                if other.type == 'MESH':
                    other.hide_render = True
            o.hide_render = False
            if name != body:
                lods[body][i].hide_render = False
            me = o.data
            if me.color_attributes.get("ao"):
                me.color_attributes.remove(me.color_attributes["ao"])
            attr = me.color_attributes.new("ao", 'FLOAT_COLOR', 'POINT')
            me.color_attributes.active_color = attr
            activate(o)
            bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
            # occlusion 1 = open; soften it and keep a floor, so creases shade rather than go black
            col = np.zeros(len(me.vertices) * 4, dtype=np.float32)
            attr.data.foreach_get("color", col)
            col = col.reshape(-1, 4)
            ao = col[:, :3].mean(axis=1)
            ao = np.maximum(AO_FLOOR, 1 - AO_STRENGTH * (1 - ao))
            col[:, 0] = col[:, 1] = col[:, 2] = ao
            col[:, 3] = 1
            attr.data.foreach_set("color", col.ravel())
    for o in bpy.context.scene.objects:
        if o.name in saved:
            o.hide_render = saved[o.name]
    return {name: round(float(np.mean([_mean_ao(o) for o in objs])), 3) for name, objs in lods.items()}


def _mean_ao(o):
    a = o.data.color_attributes["ao"]
    col = np.zeros(len(a.data) * 4, dtype=np.float32)
    a.data.foreach_get("color", col)
    return col.reshape(-1, 4)[:, 0].mean()


# ---------------------------------------------------------------- props
# Bat (standard men's size, Laws limits): 965 mm overall, blade 108 mm wide.
BAT = dict(toe=0.0, blade_top=0.555, shoulder_top=0.625, handle_top=0.958, width=0.106,
           face=-0.028, edge=0.038, spine=0.061, spine_at=0.22, handle_r=0.0165)


def _bat_section(z):
    """Blade cross-section at height z: closed loop of (x, y, part), face towards -Y.
    part: "face", "edge" or "back", for where the stickers go."""
    b = BAT
    w = b["width"] / 2
    edge = b["edge"] - 0.006 * smooth(z, 0.30, 0.55) - 0.004 * (1 - smooth(z, 0.0, 0.06))
    spine = b["edge"] + (b["spine"] - b["edge"]) * math.exp(-((z - b["spine_at"]) / 0.17) ** 2)
    spine = max(spine, edge + 0.008)
    yf = b["face"]
    pts = []
    for t in (-1.0, -0.75, -0.5, -0.25, 0.0, 0.25, 0.5, 0.75, 1.0):   # face, slightly bowed
        pts.append((t * w * 0.95, yf - 0.0022 * (1 - t * t), "face"))
    # right edge: rounded corners, the edge itself a gentle curve
    pts += [(w * 0.99, yf + 0.004, "edge"), (w, yf + edge * 0.5, "edge"), (w * 0.99, yf + edge - 0.004, "edge"), (w * 0.94, yf + edge, "edge")]
    for t in (0.75, 0.5, 0.25, 0.0, -0.25, -0.5, -0.75):    # the back: a ridge rising to the spine
        k = 1 - abs(t)
        pts.append((t * w * 0.94, yf + edge + (spine - edge) * (k ** 0.8), "back"))
    pts += [(-w * 0.94, yf + edge, "edge"), (-w * 0.99, yf + edge - 0.004, "edge"), (-w, yf + edge * 0.5, "edge"), (-w * 0.99, yf + 0.004, "edge")]
    return pts


def _bat_region(part, x, z):
    """Palette region for a blade face: wood with a maker's stickers. Face: a logo band
    under the shoulders and a small one near the toe; back: the big logo panel with gold
    lines; edges: a strip each side."""
    w = BAT["width"] / 2
    if z < 0.014:
        return R["dark"]                                       # rubber toe guard
    if part == "face":
        if 0.474 < z < 0.506 and abs(x) < w * 0.66:           # maker's name under the shoulders
            return R["sticker"]
        if (0.466 < z < 0.472 or 0.508 < z < 0.514) and abs(x) < w * 0.66:
            return R["trim"]
        if 0.075 < z < 0.10 and abs(x) < w * 0.3:             # and a small one above the toe
            return R["sticker"]
    elif part == "back":
        if 0.22 < z < 0.42 and abs(x) < w * 0.42:             # the big logo panel up the spine
            return R["sticker"]
        if (0.21 < z < 0.22 or 0.42 < z < 0.43) and abs(x) < w * 0.42:
            return R["trim"]
    elif part == "edge" and 0.30 < z < 0.42:
        return R["sticker"]
    return R["wood"]


def build_bat_mesh():
    p = Piece("bat")
    bm = p.bm
    b = BAT
    zs = [0.0, 0.004, 0.009, 0.014, 0.03, 0.075, 0.10, 0.17, 0.21, 0.22, 0.26, 0.30, 0.36, 0.42, 0.43, 0.466,
          0.472, 0.474, 0.49, 0.506, 0.508, 0.514, b["blade_top"]]
    rows, parts = [], None
    for z in zs:
        sec = _bat_section(z)
        parts = [q[2] for q in sec]
        toe = 0.96 + 0.04 * smooth(z, 0.0, 0.012)           # toe corners slightly rounded
        rows.append([bm.verts.new((X_BAT + x * toe, y * (0.93 + 0.07 * smooth(z, 0.0, 0.012)), z)) for x, y, _ in sec])
    # shoulders: the blade narrows in a long curve into the handle
    top = _bat_section(b["blade_top"])
    cy = b["face"] + 0.027
    st = b["shoulder_top"]
    for z, k in ((0.570, 0.86), (0.585, 0.68), (0.598, 0.50), (0.610, 0.34), (st, 0.22)):
        rows.append([bm.verts.new((X_BAT + x * k, cy + (y - cy) * (0.35 + 0.65 * k), z)) for x, y, _ in top])
    n = len(rows[0])
    for i in range(len(rows) - 1):
        z = (rows[i][0].co.z + rows[i + 1][0].co.z) / 2
        for k in range(n):
            f = bm.faces.new((rows[i][k], rows[i][(k + 1) % n], rows[i + 1][(k + 1) % n], rows[i + 1][k]))
            x = (rows[i][k].co.x + rows[i][(k + 1) % n].co.x) / 2 - X_BAT
            part = parts[k] if parts[k] == parts[(k + 1) % n] else "edge"
            f[p.reg] = _bat_region(part, x, z) if z < b["blade_top"] else R["wood"]
    bm.faces.new(rows[0][::-1])[p.reg] = R["dark"]
    bm.faces.new(rows[-1])[p.reg] = R["wood"]
    # handle: cane under a rubber grip, a little thicker towards the top
    hy = cy
    p.tag(add_capsule(bm, (X_BAT, hy, st - 0.03), (X_BAT, hy, 0.67), 0.0152, 0.0152, seg=12, caps=False), "wood")
    pts = [(X_BAT, hy, z) for z in (0.665, 0.70, 0.80, 0.90, b["handle_top"] - 0.006)]
    p.tag(add_tube(bm, pts, b["handle_r"], 14), "grip")
    p.tag(add_ellipsoid(bm, (X_BAT, hy, b["handle_top"] - 0.006), (b["handle_r"], b["handle_r"], 0.008), seg=14, rings=4), "grip")
    for z in (0.668, 0.952):                                   # grip ends
        p.tag(add_tube(bm, [(X_BAT, hy, z - 0.004), (X_BAT, hy, z + 0.004)], b["handle_r"] + 0.0012, 14), "dark")
    for z in (0.71, 0.75, 0.79, 0.83, 0.87, 0.91):              # the grip's ribs
        p.tag(add_tube(bm, [(X_BAT, hy, z - 0.0018), (X_BAT, hy, z + 0.0018)], b["handle_r"] + 0.0007, 14), "dark")
    obj = p.to_object()
    obj.data.shade_smooth()
    return obj


def build_ball_mesh():
    p = Piece("ball")
    r = 0.036
    faces = add_ellipsoid(p.bm, (0, 0, 0), (r, r, r), seg=20, rings=12)
    p.tag(faces, "ball")
    for f in faces:
        if abs(f.calc_center_median().x) < r * 0.12:
            f[p.reg] = R["seam"]
    return p.to_object()


STUMP_X = (-0.0857, 0.0, 0.0857)


def build_stump_mesh(name, x):
    p = Piece(name)
    # rings at the logo band's edges, so only that band on the front carries the logo
    p.tag(add_tube(p.bm, [(x, 0, z) for z in (0.0, 0.30, 0.45, 0.711)], 0.0175, 10), "stump")
    p.tag(add_ellipsoid(p.bm, (x, 0, 0.711), (0.0175, 0.0175, 0.006), seg=10, rings=4), "stump")
    for f in p.bm.faces:
        c = f.calc_center_median()
        if 0.30 < c.z < 0.45 and c.y < -0.008 and abs(f.normal.z) < 0.5:
            f[p.reg] = R["logo"]
    return p.to_object()


def build_bail_mesh(name, x0, x1):
    p = Piece(name)
    z = 0.711 + 0.008
    a, b = Vector((x0, 0, z)), Vector((x1, 0, z))
    p.tag(add_capsule(p.bm, a, b, 0.006, 0.006, seg=8, caps=False), "bail")
    p.tag(add_capsule(p.bm, a.lerp(b, 0.25), a.lerp(b, 0.75), 0.0085, 0.0085, seg=8, caps=False), "bail")
    return p.to_object()


def export_glb(path, objs, animations=False, extra=None):
    activate(objs[0], *objs[1:])
    opts = dict(filepath=path, export_format='GLB', use_selection=True, export_animations=animations,
                export_skins=True, export_morph=False, export_yup=True, export_apply=False,
                export_materials='EXPORT')
    if animations:
        # one animation per NLA track, so each pack holds only the tracks set up for it
        opts.update(export_animation_mode='NLA_TRACKS', export_anim_slide_to_zero=True,
                    export_force_sampling=True, export_def_bones=False)
    opts.update(extra or {})
    bpy.ops.export_scene.gltf(**opts)
    return round(os.path.getsize(path) / 1024, 1)


# ---------------------------------------------------------------- animation rig
class AnimRig:
    """IK rig on the shared skeleton. Clips give world-space targets per frame;
    Blender solves the limbs, and each clip is baked to plain bone keys."""

    def __init__(self, arm):
        self.arm = arm
        pb = self.pb = arm.pose.bones
        self.rest = {n: b.matrix_local.copy() for n, b in arm.data.bones.items()}
        self.ctrl = {}
        for n in ("bat_ctrl", "hand_tgt_L", "hand_tgt_R", "elbow_pole_L", "elbow_pole_R",
                  "foot_tgt_L", "foot_tgt_R", "knee_pole_L", "knee_pole_R", "look"):
            e = bpy.data.objects.new(n, None)
            e.rotation_mode = 'QUATERNION'
            coll().objects.link(e)
            self.ctrl[n] = e
        self.iks, self.grip = {}, {}
        for S in ("L", "R"):
            c = pb["forearm_" + S].constraints.new('IK')
            c.target, c.pole_target, c.chain_count = self.ctrl["hand_tgt_" + S], self.ctrl["elbow_pole_" + S], 2
            self.iks["arm_" + S] = (c, "forearm_" + S, self.ctrl["elbow_pole_" + S])
            c = pb["hand_" + S].constraints.new('COPY_ROTATION')
            c.target = self.ctrl["hand_tgt_" + S]
            self.grip[S] = c
            c = pb["shin_" + S].constraints.new('IK')
            c.target, c.pole_target, c.chain_count = self.ctrl["foot_tgt_" + S], self.ctrl["knee_pole_" + S], 2
            self.iks["leg_" + S] = (c, "shin_" + S, self.ctrl["knee_pole_" + S])
            c = pb["foot_" + S].constraints.new('COPY_ROTATION')
            c.target = self.ctrl["foot_tgt_" + S]
        pb["bat"].constraints.new('COPY_TRANSFORMS').target = self.ctrl["bat_ctrl"]
        for bone, inf in (("neck", 0.35), ("head", 0.85)):
            c = pb[bone].constraints.new('DAMPED_TRACK')
            c.target, c.track_axis, c.influence = self.ctrl["look"], 'TRACK_Z', inf
        arm.animation_data_create()
        self._prevq = {}
        self._gth = {}
        self.len_ua = {S: arm.data.bones["upper_arm_" + S].length for S in ("L", "R")}
        self.len_fa = {S: arm.data.bones["forearm_" + S].length for S in ("L", "R")}

    def _key(self, obj, m, f):
        obj.matrix_world = m
        q = obj.rotation_quaternion.copy()
        p = self._prevq.get(obj.name)
        if p is not None and p.dot(q) < 0:
            obj.rotation_quaternion = -q
        self._prevq[obj.name] = obj.rotation_quaternion.copy()
        obj.keyframe_insert("location", frame=f)
        obj.keyframe_insert("rotation_quaternion", frame=f)

    @staticmethod
    def _frame(X, Y, Zc, pos):
        m = Matrix((X, Y, Zc)).transposed().to_4x4()
        m.translation = pos
        return m

    def key(self, f, P):
        pb, scene = self.pb, bpy.context.scene
        if f <= getattr(self, "_gth_f", -1) or not (P.get("bat") or P.get("bat1")):
            self._gth = {}                       # a new clip (or hands off the bat): the grip starts afresh
        self._gth_f = f
        w = P["hips"] - J["pelvis"]
        pb["hips"].location = (w.x, w.z, -w.y)
        pb["hips"].rotation_quaternion = (Quaternion((0, 1, 0), rad(P["yaw"])) @ Quaternion((1, 0, 0), rad(P["pitch"]))
                                          @ Quaternion((0, 0, 1), rad(P.get("roll", 0))))
        for n in ("spine", "chest"):
            pt, yw, rl = P[n]
            pb[n].rotation_quaternion = Quaternion((0, 1, 0), rad(yw)) @ Quaternion((1, 0, 0), rad(pt)) @ Quaternion((0, 0, 1), rad(rl))
        pb["hips"].keyframe_insert("location", frame=f)
        for n in ("hips", "spine", "chest"):
            pb[n].keyframe_insert("rotation_quaternion", frame=f)
        scene.frame_set(f)
        shoulders = {S: self.arm.matrix_world @ pb["upper_arm_" + S].head for S in ("L", "R")}

        grips = {}
        bat = P.get("bat") or P.get("bat1")
        if bat:
            G, d, fa = (v.copy() for v in bat)
            # one-handed in the right hand (resting, running), he keeps his bottom-hand
            # grip, so a shot fading into it does not slide the hand up the handle
            one = P.get("bat_hand", "R")
            offs = (("L", 0.0), ("R", PR.HAND_GAP)) if P.get("bat") else ((one, PR.HAND_GAP if one == "R" else 0.0),)
            if P.get("bat_hand") == "none":      # bat placed on its own (tucked under an arm), hands free
                offs = ()
            for _ in range(6):
                for S, off in offs:
                    v = G + d * off - shoulders[S]
                    if v.length > REACH:
                        G -= v.normalized() * (v.length - REACH)
                    elif v.length < MIN_REACH:
                        G += v.normalized() * (MIN_REACH - v.length)
            e3 = d.cross(fa)
            F = Matrix((d, fa, e3)).transposed()
            F0 = Matrix((Vector((0, 0, -1)), Vector((0, -1, 0)), Vector((-1, 0, 0)))).transposed()
            T = Matrix.Translation(G) @ (F @ F0.transposed()).to_4x4() @ Matrix.Translation(-G0)
            self._key(self.ctrl["bat_ctrl"], T @ self.rest["bat"], f)
            for S, off in offs:
                grips[S] = G + d * off
        else:
            self._key(self.ctrl["bat_ctrl"], self.rest["bat"], f)
            d = e3 = None

        def hand_at(S, th):
            """Fist round the handle, turned th degrees about it: (X, Y, Zh, wrist)."""
            b1 = e3.normalized()
            b2 = d.cross(b1)
            Yp = b1 * math.cos(rad(th)) + b2 * math.sin(rad(th))
            Y = Yp * math.cos(GRIP_ANGLE) + d * math.sin(GRIP_ANGLE)
            radial = (d - Y * Y.dot(d)).normalized()
            X = -radial if S == "L" else radial
            Zh = X.cross(Y)
            return X, Y, Zh, grips[S] - Y * GRIP_Y - Zh * GRIP_Z

        def elbow_at(S, W, psi):
            """Two-bone solve: elbow towards the keyed pole, swivelled psi degrees about
            the shoulder-wrist line. Returns (elbow, overreach, pole point)."""
            sh, pole = shoulders[S], P["poles"][S]
            a, b = self.len_ua[S], self.len_fa[S]
            v = W - sh
            dist = min(v.length, a + b - 1e-4)
            u = v.normalized()
            x = (a * a - b * b + dist * dist) / (2 * dist)
            r = math.sqrt(max(0.0, a * a - x * x))
            pv = (pole - sh) - u * (pole - sh).dot(u)
            pv = Matrix.Rotation(rad(psi), 3, u) @ pv.normalized()
            return sh + u * x + pv * r, v.length - (a + b), sh + u * x + pv * 0.6

        def grip_frame(S):
            """Turn the fist about the handle, and swivel the elbow a little off its pole,
            until the wrist is as straight as it can be. Returns (hand frame, pole point)."""
            def cost(th, psi):
                X, Y, Zh, W = hand_at(S, th)
                E, over, _ = elbow_at(S, W, psi)
                return (W - E).angle(Y) + max(0.0, over) * 20 + abs(rad(psi)) * 0.35
            # A batter's grip does not turn on the handle: with both hands on the bat
            # the fist stays at its stance angle to the face (a little give at the
            # wrist), and from frame to frame it only drifts. Before, the best angle
            # was searched afresh every frame and the hands spun round the handle,
            # up to 180 degrees between frames.
            prev = self._gth.get(S)               # (th, psi) last frame, in this clip
            two = bool(P.get("bat"))
            # the right hand alone on the bat keeps near its two-handed grip too
            win = 24 if two else 60 if (S == "R" and P.get("bat_hand", "R") == "R") else None

            def total(th, psi):
                c = cost(th, psi)
                if win:
                    c += abs(((th - GRIP_TH[S] + 180) % 360) - 180) * 0.004
                return c
            if prev is None:
                ths = range(GRIP_TH[S] - win, GRIP_TH[S] + win + 1, 4) if win else range(0, 360, 8)
                best = min(((th, psi) for th in ths for psi in range(-45, 46, 15)), key=lambda q: total(*q))
                best = min(((th, psi) for th in range(best[0] - 4, best[0] + 5, 1) for psi in range(best[1] - 12, best[1] + 13, 4)),
                           key=lambda q: total(*q))
            else:
                # from frame to frame the fist turns at most 5 degrees and the elbow
                # swivels at most 8 (before, the elbow flipped side to side)
                lo, hi = (GRIP_TH[S] - win, GRIP_TH[S] + win) if win else (-10 ** 6, 10 ** 6)
                ths = [th for th in range(prev[0] - 5, prev[0] + 6) if lo <= th <= hi] or [prev[0]]
                psis = [q for q in range(prev[1] - 8, prev[1] + 9, 2) if -57 <= q <= 57] or [prev[1]]
                best = min(((th, psi) for th in ths for psi in psis), key=lambda q: total(*q))
            self._gth[S] = best
            if os.environ.get("PRINT_TH"):
                print("GRIP_TH", f, S, best[0] % 360, best[1])
            X, Y, Zh, W = hand_at(S, best[0])
            return self._frame(X, Y, Zh, W), elbow_at(S, W, best[1])[2]

        for S in ("L", "R"):
            if S in grips:
                m, pole = grip_frame(S)
                self.grip[S].influence = 1.0
            else:
                wrist = P["hands"][S].copy()
                gap = (wrist - shoulders[S]).length - ARM_FREE
                if gap > 0:
                    wrist += (shoulders[S] - wrist).normalized() * gap
                m = Matrix.Translation(wrist)
                pole = P["poles"][S]
                self.grip[S].influence = 0.0
            self._key(self.ctrl["hand_tgt_" + S], m, f)
            pb["hand_" + S].constraints[self.grip[S].name].keyframe_insert("influence", frame=f)
            self._key(self.ctrl["elbow_pole_" + S], Matrix.Translation(pole), f)

        for S in ("L", "R"):
            ball, yaw, heel = P["feet"][S]
            rrest = self.rest["foot_" + S].to_3x3()
            rot = Matrix.Rotation(rad(yaw), 3, 'Z') @ Matrix.Rotation(rad(-heel), 3, rrest.col[0])
            bpos = Vector((ball.x, ball.y, J["ball_" + S].z + ball.z))
            ankle = bpos + rot @ (J["ankle_" + S] - J["ball_" + S])
            m = (rot @ rrest).to_4x4()
            m.translation = ankle
            self._key(self.ctrl["foot_tgt_" + S], m, f)
            toes = Matrix.Rotation(rad(yaw), 3, 'Z') @ Vector((0, -1, 0))
            self._key(self.ctrl["knee_pole_" + S], Matrix.Translation(ankle + Z * 0.45 + toes * 0.7), f)
        self._key(self.ctrl["look"], Matrix.Translation(P["look"]), f)
        # fingers: degrees of curl about the knuckle (+ into the palm, - straighter)
        for S in ("L", "R"):
            ix, rest = P.get("fingers", {}).get(S, (0.0, 0.0))
            for n, a in (("index_" + S, ix), ("fingers_" + S, rest)):
                if n in pb:
                    pb[n].rotation_mode = 'QUATERNION'
                    pb[n].rotation_quaternion = Quaternion((1, 0, 0), rad(a))
                    pb[n].keyframe_insert("rotation_quaternion", frame=f)

    def calibrate(self, frame):
        bpy.context.scene.frame_set(frame)
        res = {}
        for key, (c, mid, pole) in self.iks.items():
            best = None
            for step in (15, 3, 1):
                centre = 0 if best is None else best[1]
                span = 180 if best is None else step * 5
                for a in np.arange(centre - span, centre + span + 0.01, step):
                    c.pole_angle = rad(a)
                    bpy.context.view_layer.update()
                    dist = (self.arm.matrix_world @ self.pb[mid].head - pole.matrix_world.translation).length
                    if best is None or dist < best[0]:
                        best = (dist, float(a))
            c.pole_angle = rad(best[1])
            res[key] = best[1]
        return res

    def bake(self, name, f0, f1):
        controls = self.arm.animation_data.action
        # a free hand (grip influence 0) keeps its local pose; clear what the previous
        # bake left there, or one clip's grip leaks into the next clip's free hand
        for b in self.pb:
            if b.name not in ("hips", "spine", "chest"):
                b.location = (0, 0, 0)
                b.rotation_quaternion = (1, 0, 0, 0)
        activate(self.arm)
        bpy.ops.object.mode_set(mode='POSE')
        bpy.ops.nla.bake(frame_start=f0, frame_end=f1, step=1, only_selected=False, visual_keying=True,
                         clear_constraints=False, clear_parents=False, use_current_action=False, bake_types={'POSE'})
        act = self.arm.animation_data.action
        act.name = name
        act.use_fake_user = True
        bpy.ops.object.mode_set(mode='OBJECT')
        self.arm.animation_data.action = controls
        return act

    def cleanup(self):
        controls = self.arm.animation_data.action
        for b in self.pb:
            for c in list(b.constraints):
                b.constraints.remove(c)
            b.location = (0, 0, 0)
            b.rotation_quaternion = (1, 0, 0, 0)
        for e in self.ctrl.values():
            bpy.data.objects.remove(e)
        self.arm.animation_data.action = None
        if controls:
            bpy.data.actions.remove(controls)


# ---------------------------------------------------------------- previews
def preview_setup(w=240, h=300):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light, sh.color_type = 'STUDIO', 'TEXTURE'
    sh.show_cavity = True
    sh.show_object_outline = True
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.world = bpy.data.worlds.new("w")
    gm = bpy.data.materials.new("ground")
    gm.diffuse_color = (0.42, 0.55, 0.32, 1)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.001))
    ground = bpy.context.object
    ground.data.materials.append(gm)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 45
    coll().objects.link(cam)
    scene.camera = cam
    return cam, ground


def aim(cam, pos, target):
    cam.location = pos
    cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()


def contact_sheet(paths, cols, out):
    ims = []
    for pth in paths:
        im = bpy.data.images.load(pth)
        w, h = im.size
        ims.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4))
        bpy.data.images.remove(im)
    h, w = ims[0].shape[:2]
    rows = (len(ims) + cols - 1) // cols
    sheet = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, a in enumerate(ims):
        r, c = rows - 1 - i // cols, i % cols
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = a
    img = bpy.data.images.new("sheet", cols * w, rows * h)
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw = out
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
