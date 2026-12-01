"""Fast loop for hairstyles and beards: one head, each look from the front three-quarter.

    blender --background --factory-startup --python tools/blender/hair_test.py -- E:/blender/dev/hair.png
"""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1:][0]
L.reset()
mat = L.make_material(os.path.dirname(out))
arm = L.build_armature()
head = L.build_head()
pieces = L.build_hair_pieces(head)
objs = L.fit_to_head([head] + L.build_face(head) + list(pieces.values()))
for o in objs:
    L.apply_palette(o, mat)
print("HAIRTRIS", {n: L.tris(o) for n, o in pieces.items()})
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
sc.render.resolution_x, sc.render.resolution_y = 360, 420
tgt = Vector((0, 0, 1.675))
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
looks = [("crop", None, (-0.95, -1.0, 0.1)), ("quiff", "beard_goatee", (-0.95, -1.0, 0.1)), ("swept", "beard_full", (-0.95, -1.0, 0.1)),
         ("curly", None, (-0.95, -1.0, 0.1)), ("swept", "beard_full", (-1.4, 0, 0.05)), ("quiff", None, (0.9, 1.0, 0.2))]
paths = []
for i, (hair, beard, off) in enumerate(looks):
    for n, o in pieces.items():
        o.hide_render = n not in ("hair_" + hair, beard)
    L.aim(cam, tgt + Vector(off), tgt)
    p = os.path.join(tmp, "hair_%d.png" % i)
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)
L.contact_sheet(paths, 3, out)
