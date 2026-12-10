"""Fast loop for faces: build the head, every hairstyle and beard, and render a sheet
of styles (front and three-quarter) plus the mouth closed and open on the jaw bone.

    blender --background --factory-startup --python tools/blender/face_test.py -- E:/blender/dev/faces.png
"""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
from mathutils import Vector, Quaternion

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
L.reset()
mat = L.make_material(os.path.dirname(out))
arm = L.build_armature()
head = L.build_head()
pieces = L.build_hair_pieces(head)
face = L.build_face(head)
L.fit_to_head([head] + face + list(pieces.values()))
for o in [head] + face + list(pieces.values()):
    L.apply_palette(o, mat)
    o.parent = arm
    o.modifiers.new("Armature", 'ARMATURE').object = arm
print("FACETRIS head", L.tris(head), "face", sum(L.tris(o) for o in face), {k: L.tris(o) for k, o in pieces.items()})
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
sc.render.resolution_x, sc.render.resolution_y = 300, 340
tgt = Vector((0, 0, 1.68))
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
jaw = arm.pose.bones["jaw"]
jaw.rotation_mode = 'QUATERNION'
shots = [(None, None, 0, (0, -1.4, 0.05)), (None, None, -7, (0, -1.4, 0.05)), (None, None, -12, (0, -1.4, 0.05)), (None, "full", -10, (-0.95, -1.0, 0.1)), ("crop", "goatee", -10, (0, -1.4, 0.05)), (None, None, -12, (-1.4, 0, 0.05))]
shots += [(k[5:], None, 0, (-0.95, -1.0, 0.1)) for k in pieces if k.startswith("hair_")]
shots += [(k[5:], None, 0, (0.9, 0.9, 0.2)) for k in ("hair_long", "hair_bun", "hair_afro", "hair_shoulder")]
shots += [("shoulder", None, 0, (0, -1.4, 0.05)), ("bob", None, 0, (0, -1.4, 0.05)), ("bob", None, 0, (-1.4, 0, 0.05)), ("longfall", None, 0, (0, -1.4, 0.05)), ("longfall", None, 0, (-1.4, 0, 0.05)), ("bob", None, 0, (-0.95, -1.0, 0.1))]
shots += [("crop", k[6:], 0, (0, -1.4, 0.05)) for k in pieces if k.startswith("beard_")]
paths = []
for i, (hair, beard, open_deg, off) in enumerate(shots):
    for k, o in pieces.items():
        o.hide_render = k not in ("hair_" + str(hair), "beard_" + str(beard))
    jaw.rotation_quaternion = Quaternion((1, 0, 0), math.radians(open_deg))
    bpy.context.view_layer.update()
    L.aim(cam, tgt + Vector(off), tgt)
    p = os.path.join(tmp, "face_%02d.png" % i)
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)
L.contact_sheet(paths, 6, out)
print("FACESHEET", out)
