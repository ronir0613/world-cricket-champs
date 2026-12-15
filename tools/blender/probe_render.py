"""Quick workbench renders of an imported model from the six axis directions.

    MODEL=bat|ball|helmet blender --background --factory-startup --python tools/blender/probe_render.py
Writes E:\\blender\\previews\\probe_<model>_<view>.png
"""
import bpy, os, math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("IMPORTANT_ASSETS", r"E:\blender\important assets")
IMP = os.environ.get("IMPORTS", r"E:\blender\imports")
OUT = os.path.join(os.environ.get("WORK", r"E:\blender"), "previews")
os.makedirs(OUT, exist_ok=True)
model = os.environ.get("MODEL", "bat")

bpy.ops.wm.read_factory_settings(use_empty=True)
if model.endswith(".glb"):
    bpy.ops.import_scene.gltf(filepath=model)
elif model == "bat":
    bpy.ops.wm.stl_import(filepath=os.path.join(SRC, "BAT", "BAT_assembly.STL"))
elif model == "ball":
    bpy.ops.wm.open_mainfile(filepath=os.path.join(IMP, "ball", "Blend", "Blend", "cricketBall.blend"))
else:
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, "HELMET", "helmet.blend"))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.name != "shrey":
            bpy.data.objects.remove(o)
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'):
        bpy.data.objects.remove(o)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
centre, size = (lo + hi) / 2, (hi - lo).length

scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.color_type = 'MATERIAL'
scene.render.resolution_x = scene.render.resolution_y = 480
cam_data = bpy.data.cameras.new("cam")
cam_data.type = 'ORTHO'
cam_data.ortho_scale = size * 1.05
cam_data.clip_end = size * 10
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
for name, d in {"px": (1, 0, 0), "nx": (-1, 0, 0), "py": (0, 1, 0), "ny": (0, -1, 0), "pz": (0, 0, 1)}.items():
    d = Vector(d)
    cam.location = centre + d * size * 2
    up = Vector((0, 1, 0)) if name == "pz" else Vector((0, 0, 1))
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler() if name != "pz" else (0, 0, 0)
    scene.render.filepath = os.path.join(OUT, "probe_%s_%s.png" % (os.path.basename(model).replace(".", "_"), name))
    bpy.ops.render.render(write_still=True)
print("PROBE bounds", tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi))
