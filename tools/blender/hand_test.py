"""Fast loop for hands and gloves: build them on the rest skeleton, render close-ups.

    blender --background --factory-startup --python tools/blender/hand_test.py -- E:/blender/dev/hands.png
"""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1:][0]
L.reset()
mat = L.make_material(os.path.dirname(out))
arm = L.build_armature()
hands = L.build_hands(arm)
gloves = L.build_gloves(arm, "bat")
for o in (hands, gloves):
    L.apply_palette(o, mat)
print("HANDTRIS", L.tris(hands), "GLOVETRIS", L.tris(gloves))
# gloves shown beside the bare hands
gloves.location.x += 0.0
hands.location.z += 0.0
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.world = bpy.data.worlds.new("w")
sc.world.use_nodes = True
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.42, 1)
for name, kind, loc, e in (("key", 'SUN', (-3, -4, 5), 3.2), ("fill", 'AREA', (3.5, -3.0, 1.5), 250)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = e
    if kind == 'AREA':
        ld.size = 3
    o = bpy.data.objects.new(name, ld)
    L.coll().objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 85
L.coll().objects.link(cam)
sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = 420, 420
_, wrist = L.bone_frame(arm, "hand_L")
tgt = wrist + Vector((0, 0, -0.06))
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
paths = []
for show in ("hands", "gloves"):
    hands.hide_render = show != "hands"
    gloves.hide_render = show != "gloves"
    for i, off in enumerate([(0.15, -0.55, 0.05), (0.55, 0.0, 0.05), (0.2, 0.5, 0.1)]):
        L.aim(cam, tgt + Vector(off), tgt)
        p = os.path.join(tmp, "hand_%s_%d.png" % (show, i))
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
L.contact_sheet(paths, 3, out)
