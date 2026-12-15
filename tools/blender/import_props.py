"""The bat, ball and helmet from the user's source models, fitted to the squad rig.

The sources live outside the repo, in E:\\blender\\important assets (set IMPORTANT_ASSETS to
another folder if they move). They are not part of the game; only this build reads them.

The source models are high-poly (bat 175k, ball 157k, helmet 12k-120k triangles). Each is
brought in, put into the rig's conventions, decimated, and given palette regions so a team
kit can repaint it like every other piece. The source files stay as they are.

    bat     BAT/BAT_assembly.STL (mm, toe at x = 0, face towards -Y). Laid along +Z with the
            toe at z = 0, the handle on the rig's bat line (x = X_BAT), scaled to the rig's
            bat length (0.958 m to the top of the handle) and to a 106 mm blade.
    ball    BALL/Blend.zip -> cricketBall.blend, object "Sphere". Radius 36 mm; the seam
            plane is turned to face +-X, as on the old procedural ball.
    helmet  HELMET/helmet.blend, object "shrey" (the lightest of the three). Fitted round the
            canon head; the makers' and boards' decals become the kit's badge and trim colours.

If a source is missing, the caller falls back to the procedural prop.
"""
import bpy, os, math, zipfile
from mathutils import Vector, Matrix
import cricket_lib as L

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("IMPORTANT_ASSETS", r"E:\blender\important assets")
WORK = os.environ.get("WORK", r"E:\blender")
R = L.R


def _append(blend, name):
    with bpy.data.libraries.load(blend, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n == name]
    obj = dst.objects[0]
    L.coll().objects.link(obj)
    # bake the object's own transform (non-uniform scale, offset) into the mesh
    obj.data = obj.data.copy()
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.parent = None
    # the palette is the only texture: drop the source UVs and colour layers
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    for a in [a.name for a in obj.data.color_attributes]:
        obj.data.color_attributes.remove(obj.data.color_attributes[a])
    return obj


def _regions_by_material(obj, table, default):
    names = [m.name if m else "" for m in obj.data.materials]
    vals = [R[table.get(names[p.material_index] if names else "", default)] for p in obj.data.polygons]
    L.set_regions(obj, vals)


def _bounds(obj, faces=None):
    mw = obj.matrix_world
    pts = [mw @ obj.data.vertices[i].co for p in (faces or obj.data.polygons) for i in p.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _decimate_to(obj, target):
    n = L.tris(obj)
    if n > target:
        m = obj.modifiers.new("dec", 'DECIMATE')
        m.ratio = target / n
        L.apply_mod(obj, m)


# ---------------------------------------------------------------- bat
def build_bat():
    path = os.path.join(SRC, "BAT", "BAT_assembly.STL")
    if not os.path.exists(path):
        return None
    before = set(bpy.data.objects)
    bpy.ops.wm.stl_import(filepath=path)
    obj = next(o for o in bpy.data.objects if o not in before)
    obj.name = obj.data.name = "bat"
    # the CAD export repeats every vertex per facet: weld (0.5 mm), then merge the flat
    # facets, so the collapse below has a clean surface to work on
    m = obj.modifiers.new("weld", 'WELD')
    m.merge_threshold = 0.5
    L.apply_mod(obj, m)
    m = obj.modifiers.new("planar", 'DECIMATE')
    m.decimate_type, m.angle_limit = 'DISSOLVE', math.radians(2)
    L.apply_mod(obj, m)
    L.apply_mod(obj, obj.modifiers.new("tri", 'TRIANGULATE'))
    lo, hi = _bounds(obj)
    # the handle's axis: centre of the slice near the top of the handle
    top = [v.co for v in obj.data.vertices if v.co.x > hi.x - 60]
    hy = sum(v.y for v in top) / len(top)
    hz = sum(v.z for v in top) / len(top)
    b = L.BAT
    s_len = b["handle_top"] / (hi.x - lo.x)                 # mm -> m along the bat
    s_x = b["width"] / (hi.z - lo.z)                        # blade width
    hy_rig = b["face"] + 0.027                              # the rig's handle line (see build_bat_mesh)
    # (x, y, z) mm -> rig: z' = length, x' = across the blade, y' = through it (face stays -Y)
    M = Matrix(((0, 0, -s_x, L.X_BAT + hz * s_x),
                (0, s_x, 0, hy_rig - hy * s_x),
                (s_len, 0, 0, -lo.x * s_len),
                (0, 0, 0, 1)))
    obj.data.transform(M)
    obj.data.update()
    # down to a game budget, the blade and the handle each with their own: the handle's
    # knurled grip holds most of the triangles, and one budget for both collapsed the
    # flat blade into a sliver to keep the knurling
    import bmesh
    split_z = b["blade_top"] + 0.02
    parts = []
    for keep_handle in (False, True):
        c = obj.copy()
        c.data = obj.data.copy()
        L.coll().objects.link(c)
        bm = bmesh.new()
        bm.from_mesh(c.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median().z > split_z) != keep_handle], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(c.data)
        bm.free()
        _decimate_to(c, int(os.environ.get("BAT_HANDLE_TRIS" if keep_handle else "BAT_BLADE_TRIS", "1400" if keep_handle else "1800")))
        parts.append(c)
    bpy.data.objects.remove(obj)
    obj = L.join(parts, "bat")
    # palette: wood, the maker's stickers where the procedural bat had them, the grip
    w = b["width"] / 2
    vals = []
    for p in obj.data.polygons:
        c, n = p.center, p.normal
        x, z = c.x - L.X_BAT, c.z
        if z > b["shoulder_top"] + 0.04:
            vals.append(R["grip"] if z > 0.665 else R["wood"])
            continue
        part = "face" if n.y < -0.6 else "back" if n.y > 0.35 else "edge"
        vals.append(L._bat_region(part, x, z))
    L.set_regions(obj, vals)
    obj.data.shade_smooth()
    return obj


# ---------------------------------------------------------------- ball
def _ball_blend():
    path = os.path.join(SRC, "BALL", "Blend.zip")
    if not os.path.exists(path):
        return None
    out = os.path.join(WORK, "imports", "ball")
    blend = os.path.join(out, "Blend", "cricketBall.blend")
    if not os.path.exists(blend):
        with zipfile.ZipFile(path) as z:
            z.extractall(out)
    return blend


def build_ball():
    blend = _ball_blend()
    if not blend:
        return None
    obj = _append(blend, "Sphere")
    obj.name = obj.data.name = "ball"
    # leather (Material.002), the seam band (Material.003), the stitching (Material.001)
    lo, hi = _bounds(obj)
    r = max(hi - lo) / 2
    c = (lo + hi) / 2
    obj.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Scale(L_BALL_R / r, 4) @ Matrix.Translation(-c))
    obj.data.update()
    # the rows of stitching are 28k separate little pieces that no decimation can thin
    # out and no camera in the game gets close enough to see: they go, and the raised
    # seam band between the two halves stays
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    stitch = next((i for i, m in enumerate(obj.data.materials) if m and m.name == "Material.001"), None)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == stitch], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    _regions_by_material(obj, {"Material.002": "ball", "Material.003": "seam"}, "ball")
    _decimate_to(obj, int(os.environ.get("BALL_TRIS", "1400")))
    obj.data.shade_smooth()
    return obj


L_BALL_R = 0.036


# ---------------------------------------------------------------- helmet
# The source's decals (board logo, flag, maker stickers) are flat rectangles over the shell. Painted
# as solid badge/trim colour they read as blocky patches, and the real logos can't ship anyway, so
# they take the shell colour. "shrey" is the pair of side clamps that hold the grille: dark plastic.
HELMET_MATS = {"INDIA BLUE HELMET": "helmet", "INDIA BLUE GRILL": "helmet", "Material": "steel", "masuri grill": "steel",
               "seam": "trim", "INIA flag": "helmet", "bcci": "helmet", "shrey": "dark", "masuri": "helmet",
               "air": "dark", "plastic": "dark"}
HELMET_DECALS = {"bcci", "INIA flag", "masuri"}
# the envelope the helmet is fitted into, canon head space (before HEAD_XF): outside of
# the shell across the temples, top of the crown, back of the shell, front of the grille
# and the bottom of the chin bar
HELMET_FIT = dict(width=0.242, top=1.823, back=0.152, front=-0.166, bottom=1.548)


def build_helmet():
    path = os.path.join(SRC, "HELMET", "helmet.blend")
    if not os.path.exists(path):
        return None
    obj = _append(path, os.environ.get("HELMET_MODEL", "shrey"))
    obj.name = obj.data.name = "helmet"
    # the logo decals are thin sheets floating just off the shell: even in the shell colour their
    # edges catch the light as rectangles, so they go
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    decals = {i for i, m in enumerate(obj.data.materials) if m and m.name in HELMET_DECALS}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in decals], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()
    _regions_by_material(obj, HELMET_MATS, "helmet")
    shell = [p for p in obj.data.polygons if obj.data.materials[p.material_index].name == "INDIA BLUE HELMET"]
    slo, shi = _bounds(obj, shell)
    lo, hi = _bounds(obj)
    F = HELMET_FIT
    sx = F["width"] / (shi.x - slo.x)
    sy = (F["back"] - F["front"]) / (hi.y - lo.y)
    sz = (F["top"] - F["bottom"]) / (hi.z - lo.z)
    cx = (slo.x + shi.x) / 2
    M = Matrix(((sx, 0, 0, -cx * sx),
                (0, sy, 0, F["back"] - hi.y * sy),
                (0, 0, sz, F["top"] - hi.z * sz),
                (0, 0, 0, 1)))
    obj.data.transform(M)
    obj.data.update()
    _decimate_to(obj, int(os.environ.get("HELMET_TRIS", "5000")))
    obj.data.shade_smooth()
    L.rigid(obj, "head")
    return L.fit_to_head([obj])[0]
