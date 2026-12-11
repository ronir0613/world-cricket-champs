"""Report what the imported prop models hold: objects, materials, triangles, bounds.

    blender --background --factory-startup --python tools/blender/probe_assets.py
"""
import bpy, os, sys
from mathutils import Vector

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "important assets")
IMP = os.environ.get("IMPORTS", r"E:\blender\imports")


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def report(tag):
    print("=== " + tag)
    for o in bpy.data.objects:
        if o.type != 'MESH':
            print("  %-28s %s" % (o.name, o.type))
            continue
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        mats = [m.name if m else "-" for m in o.data.materials]
        print("  %-28s tris=%-7d size=(%.3f %.3f %.3f) lo=(%.3f %.3f %.3f) mats=%s" % (
            o.name, tris, *(hi - lo), *lo, mats))


clear()
bpy.ops.wm.stl_import(filepath=os.path.join(SRC, "BAT", "BAT_assembly.STL"))
report("bat STL")
clear()
bpy.ops.wm.open_mainfile(filepath=os.path.join(IMP, "ball", "Blend", "Blend", "cricketBall.blend"))
report("ball blend")
clear()
bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, "HELMET", "helmet.blend"))
report("helmet blend")


def per_material(o):
    import collections
    acc = collections.defaultdict(lambda: [0, Vector((9e9,) * 3), Vector((-9e9,) * 3)])
    mw = o.matrix_world
    for p in o.data.polygons:
        m = o.data.materials[p.material_index].name if o.data.materials else "-"
        a = acc[m]
        a[0] += 1
        c = mw @ p.center
        for i in range(3):
            a[1][i] = min(a[1][i], c[i]); a[2][i] = max(a[2][i], c[i])
    for m, (n, lo, hi) in acc.items():
        print("    %-22s faces=%-6d lo=(%.3f %.3f %.3f) hi=(%.3f %.3f %.3f)" % (m, n, *lo, *hi))


if os.environ.get("DETAIL"):
    clear()
    bpy.ops.wm.open_mainfile(filepath=os.path.join(IMP, "ball", "Blend", "Blend", "cricketBall.blend"))
    print("=== ball materials"); per_material(bpy.data.objects["Sphere"])
    clear()
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, "HELMET", "helmet.blend"))
    for n in ("shrey", "single protection masuri"):
        print("=== helmet " + n); per_material(bpy.data.objects[n])
        o = bpy.data.objects[n]
        print("    rot", tuple(round(x, 3) for x in o.rotation_euler), "scale", tuple(o.scale), "parent", o.parent)
    clear()
    bpy.ops.wm.stl_import(filepath=os.path.join(SRC, "BAT", "BAT_assembly.STL"))
    o = bpy.data.objects[0]
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    for x0 in (20, 100, 300, 500, 700, 800, 900, 1000, 1100, 1170):
        sl = [v for v in vs if abs(v.x - x0) < 4]
        if not sl:
            continue
        ys = sorted(v.y for v in sl); zs = sorted(v.z for v in sl)
        flat_lo = sum(1 for y in ys if y < ys[0] + 1.0); flat_hi = sum(1 for y in ys if y > ys[-1] - 1.0)
        print("  bat x=%4d  y %.1f..%.1f  z %.1f..%.1f  n=%d nearYmin=%d nearYmax=%d" % (x0, ys[0], ys[-1], zs[0], zs[-1], len(sl), flat_lo, flat_hi))
