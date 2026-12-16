"""Dugout clutter from the Mint free 3D models catalog (CC0): a mini fridge, a drinks cooler, water
bottles, kit bags, a towel and some cricket kit (helmet, pads, bat, gloves).

    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --factory-startup --python tools/blender/build_dugout_props.py
    node tools/compress-models.mjs assets/props/dugout_props.glb

The sources live outside the repo (E:\\blender\\mint_accessories\\<slug>\\model.glb, see
import_accessories.py). Each is an AI-made model of about 19k triangles with its longest side about
1.9 m. Here each one is:
  - scaled to its real size (SIZES: one axis set to a length in metres),
  - stood on the ground with its origin at the middle of its footprint, front towards -Y
    (three.js +Z after export),
  - rebuilt as one clean shell (a voxel remesh, so cloth panels don't crack apart) and decimated,
  - coloured per face with the texture colour under it (vertex colours, no textures), so the
    world draws all of a dugout's props as one merged mesh.

Output: assets/props/dugout_props.glb, one node per prop named by its slug. game/world.js places them.
"""
import bpy, bmesh, os, sys
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cricket_lib as L
import import_accessories as A

PROJECT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(PROJECT, "assets", "props", "dugout_props.glb")

# slug: (axis, metres along that axis, triangle budget). Axes as Blender imports them (Z up); the
# catalog's dimensionsMeters are glTF order (Y up)
SIZES = {
    "mini-fridge": ("z", 0.82, 500),
    "sports-water-cooler": ("z", 0.48, 400),
    "sports-water-bottle": ("z", 0.24, 120),
    "plastic-water-bottle": ("z", 0.22, 120),
    "gym-duffel-bag": ("x", 0.62, 400),
    "tennis-racket-bag": ("x", 0.88, 400),
    "hard-cooler-box": ("x", 0.6, 300),
    "folded-bath-towel": ("x", 0.34, 120),
    "cricket-helmet": ("x", 0.23, 600),
    "cricket-pads": ("z", 0.8, 400),
    "cricket-bat": ("z", 0.96, 150),
    "cricket-batting-gloves": ("z", 0.3, 250),
}


def build(slug, axis, size, budget):
    obj, cols = A._load(slug)
    if obj is None:
        print("MISSING", slug)
        return None
    v = A._verts(obj)
    lo, hi = v.min(0), v.max(0)
    k = "xyz".index(axis)
    s = size / (hi[k] - lo[k])
    c = (lo + hi) / 2
    A._place(obj, Matrix.Scale(s, 4) @ Matrix.Translation((-c[0], -c[1], -lo[2])))
    # remember each original face's colour, rebuild the shell, and colour the new faces from the nearest old one
    src = obj.data.copy()
    m = obj.modifiers.new("remesh", 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', max(0.002, max(hi - lo) * s / 110)
    L.apply_mod(obj, m)
    A._decimate_to(obj, budget)
    bm = bmesh.new()
    bm.from_mesh(src)
    tree = BVHTree.FromBMesh(bm)
    me = obj.data
    attr = me.color_attributes.new("Col", 'BYTE_COLOR', 'CORNER')
    out = np.zeros((len(me.loops), 4), dtype=np.float32)
    out[:, 3] = 1
    for p in me.polygons:
        _, _, i, _ = tree.find_nearest(p.center)
        out[p.loop_start:p.loop_start + p.loop_total, :3] = cols[i] if i is not None else 0.5
    attr.data.foreach_set("color", out.ravel())
    me.color_attributes.active_color = attr
    bm.free()
    bpy.data.meshes.remove(src)
    me.materials.clear()
    me.materials.append(MAT)
    me.shade_smooth()
    obj.name = me.name = slug
    print("PROP", slug, L.tris(obj), "tris", tuple(round(float(x), 3) for x in obj.dimensions))
    return obj


L.reset()
MAT = bpy.data.materials.new("dugout_props")
MAT.use_nodes = True
nt = MAT.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
vc = nt.nodes.new("ShaderNodeVertexColor")
vc.layer_name = "Col"
nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.8
objs = [o for o in (build(s, *spec) for s, spec in SIZES.items()) if o is not None]
kb = L.export_glb(OUT, objs, extra=dict(export_skins=False, export_vertex_color='ACTIVE'))
print("DUGOUT_PROPS", OUT, kb, "KB")
