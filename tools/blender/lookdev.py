"""Look-development sheet: one player in a still pose, lit like a broadcast, from four
sides plus a head close-up. Used to judge the model (cloth, proportions, face, helmet).

    blender --background E:/blender/cricketer.blend --python tools/blender/lookdev.py -- batter field_idle 0 E:/blender/previews/look_batter.png

args: outfit (batter|bowler|fielder|keeper|umpire or pieces joined with +), clip, frame, output png
"""
import bpy, sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cricket_lib as L
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
outfit, clip, frame, out = args[0], args[1], int(args[2]), args[3]
OUTFITS = {"batter": ["body", "helmet", "bat_pads", "bat_gloves", "hair_crop"], "bowler": ["body", "hands", "hair_quiff"],
           "fielder": ["body", "hands", "cap", "hair_crop"],
           "keeper": ["body", "helmet", "keeper_pads", "keeper_gloves", "hair_crop"], "umpire": ["body", "hands", "umpire_hat", "hair_crop"],
           "bare": ["body", "hands", "hair_crop"]}
pieces = OUTFITS.get(outfit) or outfit.split("+")
sc = bpy.context.scene
arm = bpy.data.objects["Cricketer"]
if arm.animation_data:
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    act = bpy.data.actions.get(clip)
    arm.animation_data.action = act
    sc.frame_set(int(act.frame_range[0]) + frame if act else 0)
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.hide_render = not ("_LOD" in o.name and o.name.endswith("_LOD0") and o.name[:-5] in pieces)
for o in list(bpy.data.objects):
    if o.type in ('LIGHT',) or o.name in ("ground", "Plane"):
        bpy.data.objects.remove(o)

try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.render.film_transparent = False
sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.32, 0.36, 0.42, 1)
bg.inputs[1].default_value = 0.6


def light(name, kind, loc, energy, size, target=(0, 0, 1.1)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    if kind == 'AREA':
        ld.size = size
    o = bpy.data.objects.new(name, ld)
    L.coll().objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


light("key", 'SUN', (-3, -4, 5), 3.2, 0)
light("rim", 'AREA', (2.5, 3.5, 3.0), 900, 3)
light("fill", 'AREA', (3.5, -3.0, 1.5), 250, 4)
gm = bpy.data.materials.new("groundmat")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.28, 0.14, 1)
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.002))
bpy.context.object.data.materials.append(gm)

cam = sc.camera
if cam is None:
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    L.coll().objects.link(cam)
    sc.camera = cam
cam.data.lens = 85
pb = arm.pose.bones
hips = arm.matrix_world @ pb["hips"].head
head = arm.matrix_world @ ((pb["head"].head + pb["head"].tail) / 2)
W, H = (int(v) for v in os.environ.get("RES", "420x620").split("x"))
sc.render.resolution_x, sc.render.resolution_y = W, H
views = [((0.2, -7.0, 0.2), hips + Vector((0, 0, 0.0))), ((-4.8, -5.0, 0.4), hips), ((-7.0, 0.1, 0.2), hips), ((0.3, 7.0, 0.3), hips),
         ((-0.55, -1.25, 0.12), head + Vector((0, 0, -0.06)))]
if os.environ.get("FOCUS") == "hips":          # close-up of the shirt hem and trouser waist instead of the head
    views[-1] = ((-0.7, -1.3, 0.3), hips + Vector((0, 0, -0.05)))
tmp = os.path.join(os.path.dirname(out), "_tmp")
os.makedirs(tmp, exist_ok=True)
paths = []
for i, (off, tgt) in enumerate(views):
    tgt = Vector(tgt) + Vector((0, 0, 0.0 if i == 4 else 0.0))
    L.aim(cam, tgt + Vector(off), tgt)
    p = os.path.join(tmp, "look_%d.png" % i)
    sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)
L.contact_sheet(paths, 5, out)
print("LOOKDEV", out)
