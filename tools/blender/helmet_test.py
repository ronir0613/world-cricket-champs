"""Fast loop for the imported helmet (import_props.build_helmet): head + crop hair + face + helmet,
four views (front, three-quarter, side, back), plus a line of stats.

    blender --background --factory-startup --python tools/blender/helmet_test.py -- E:/blender/dev/helmet.png [source]

With "source" it renders the untouched source helmet (HELMET/helmet.blend, object "shrey") with each
material in its own colour, to see which faces are which part.
"""
import bpy, sys, os, math, colorsys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
import import_props as I
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
mode = args[1] if len(args) > 1 else ""
L.reset()
mat = L.make_material(os.path.dirname(out))

if mode == "source":
    obj = I._append(os.path.join(I.SRC, "HELMET", "helmet.blend"), os.environ.get("HELMET_MODEL", "shrey"))
    names = [m.name if m else "" for m in obj.data.materials]
    counts = {}
    for p in obj.data.polygons:
        counts[names[p.material_index]] = counts.get(names[p.material_index], 0) + 1
    lo, hi = I._bounds(obj)
    print("SOURCE tris", L.tris(obj), "bounds", tuple(round(v, 3) for v in lo), tuple(round(v, 3) for v in hi))
    for i, n in enumerate(names):
        m = bpy.data.materials.new("dbg_%d" % i)
        m.diffuse_color = (*colorsys.hsv_to_rgb(i / max(1, len(names)), 0.75, 0.9), 1)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs[0].default_value = m.diffuse_color
        obj.data.materials[i] = m
        flo, fhi = I._bounds(obj, [p for p in obj.data.polygons if p.material_index == i] or None)
        print("  MAT %-20s faces %6d  colour hsv %.2f  x %.3f..%.3f y %.3f..%.3f z %.3f..%.3f" % (
            n, counts.get(n, 0), i / max(1, len(names)), flo.x, fhi.x, flo.y, fhi.y, flo.z, fhi.z))
    c = (lo + hi) / 2
    size = max((hi - lo).x, (hi - lo).y, (hi - lo).z)
    objs, tgt, dist = [obj], c, size * 3.2
else:
    arm = L.build_armature()
    head = L.build_head()
    objs = L.fit_to_head([head, L.build_hair(head)] + L.build_face(head))
    helmet = I.build_helmet()
    objs.append(helmet)
    for o in objs:
        L.apply_palette(o, mat)
    print("HELMET tris", L.tris(helmet))
    tgt, dist = Vector((0, 0, 1.70)), 1.45

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.world = bpy.data.worlds.new("w")
sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.42, 1)
for name, kind, loc, e in (("key", 'SUN', (-3, -4, 5), 3.2), ("rim", 'AREA', (2.5, 3.5, 3.0), 900), ("fill", 'AREA', (3.5, -3.0, 1.5), 250)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = e
    if kind == 'AREA':
        ld.size = 3
    o = bpy.data.objects.new(name, ld)
    L.coll().objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 85
L.coll().objects.link(cam)
sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = 400, 420
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
paths = []
# the character faces -Y: front, three-quarter, side, back
for i, (ax, ay, az) in enumerate([(0, -1, 0.04), (-0.68, -0.72, 0.1), (-1, 0, 0.04), (0.45, 0.88, 0.16)]):
    L.aim(cam, tgt + Vector((ax, ay, az)) * dist, tgt)
    p = os.path.join(tmp, "helmet_%d.png" % i)
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)
L.contact_sheet(paths, 4, out)
print("WROTE", out)
