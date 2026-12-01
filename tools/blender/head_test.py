"""Fast loop for the head: build only the head, hair and features, render four views.

    blender --background --factory-startup --python tools/blender/head_test.py -- E:/blender/dev/head.png [helmet|cap]
"""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
extra = args[1] if len(args) > 1 else ""
L.reset()
mat = L.make_material(os.path.dirname(out))
arm = L.build_armature()
head = L.build_head()
objs = L.fit_to_head([head, L.build_hair(head)] + L.build_face(head))
if extra == "helmet":
    objs.append(L.build_helmet())
elif extra == "cap":
    objs.append(L.build_cap())
for o in objs:
    L.apply_palette(o, mat)
print("HEADTRIS", L.tris(head), sum(L.tris(o) for o in objs))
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
sc.render.resolution_x, sc.render.resolution_y = 400, 460
tgt = Vector((0, 0, 1.675))
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
paths = []
for i, off in enumerate([(0, -1.4, 0.05), (-0.95, -1.0, 0.1), (-1.4, 0, 0.05), (0.7, 1.2, 0.2)]):
    L.aim(cam, tgt + Vector(off), tgt)
    p = os.path.join(tmp, "head_%d.png" % i)
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)
L.contact_sheet(paths, 4, out)
