# モデルを Blender で開き、ファイルが新しくなるたびに自動で読み直す（見る向きはそのまま）。確認用で、モデルのファイルは書き換えない
#   blender.exe --python blender/common/watch_vrm.py -- models/girl-onepiece.vrm [記録ファイル]
#   読み直すのは、このスクリプトが読み込んだ物だけ。その物を画面で直しても、次の読み直しで消える
import bpy, sys, shutil, tempfile, time, traceback
from pathlib import Path
from mathutils import Vector, Quaternion
ARG = sys.argv[sys.argv.index("--")+1:]; SRC = Path(ARG[0]).resolve(); LOG = ARG[1] if len(ARG) > 1 else None; TAG = "watch_vrm"; st = {"done": None, "seen": None, "first": True}
def log(x):
    print(x)
    if LOG: open(LOG, "a", encoding="utf-8").write(str(x)+"\n")
def load():
    w = bpy.context.window_manager.windows[0]; area = next(a for a in w.screen.areas if a.type == "VIEW_3D"); reg = next(q for q in area.regions if q.type == "WINDOW"); sp = area.spaces.active
    glb = Path(tempfile.gettempdir())/(SRC.stem+"_watch.glb"); shutil.copyfile(SRC, glb); old = [o for o in bpy.data.objects if o.get(TAG)]; before = set(bpy.data.objects)
    with bpy.context.temp_override(window=w, area=area, region=reg): bpy.ops.import_scene.gltf(filepath=str(glb))
    new = [o for o in bpy.data.objects if o not in before]
    if st["first"]: old += [o for o in before if o.name in ("Cube", "Light", "Camera", "立方体", "ライト", "カメラ")]      # 起動時に置かれる物
    for o in old: bpy.data.objects.remove(o)
    bpy.data.orphans_purge(do_recursive=True)
    for o in new:
        o[TAG] = True; o.select_set(False)
        if o.type == "ARMATURE": o.hide_set(True)
        elif o.type == "MESH" and not o.data.polygons: o.hide_set(True); log("隠した（面がない） "+o.name)      # 描かないことにした部品の残り。Blender では黒い点に見える
    if st["first"]: sp.shading.type = "MATERIAL"; sp.overlay.show_relationship_lines = False; sp.clip_start = .01; v = sp.region_3d; v.view_perspective = "PERSP"; v.view_rotation = Quaternion((.7071068, .7071068, 0, 0)); v.view_location = Vector((0, 0, 1.45)); v.view_distance = 1.1
    st["first"] = False; msg = SRC.name+" を読み込みました "+time.strftime("%H:%M:%S"); w.workspace.status_text_set(msg); log("OK "+msg+" "+str([(o.name, len(o.data.vertices)) for o in new if o.type == "MESH"]))
def tick():
    try:
        k = (SRC.stat().st_mtime_ns, SRC.stat().st_size)
        if k != st["done"] and k == st["seen"] and bpy.context.mode == "OBJECT": st["done"] = k; load()      # 書き込みが終わって落ち着いてから、編集中でないときだけ
        st["seen"] = k
    except Exception: log(traceback.format_exc())
    return 1.5
bpy.app.timers.register(tick, first_interval=1.5)