# 5 人目（ワンピース 2）の首のラインをなめらかにする（custom-neck-line。Blender の中で exec する。何度流してもよい）。
#   首の前の筋のふくらみ・鎖骨の上のへこみ・うなじのくびれで、首の輪郭がでこぼこしていた。
#   あごの下から肩の付け根まで（目の骨から 9〜20cm 下）の首の帯を、縮まないならし方（Taubin）でならす。服の下（肩・胸）は動かさない
import bpy
import numpy as np
ITER = globals().get("ITER", 60)
ob = bpy.data.objects["Girl_Body"]; me = ob.data; kb = me.shape_keys.key_blocks; rig = bpy.data.objects["Girl_Rig"]
def ss(t): t = np.clip(t, 0, 1); return t*t*(3-2*t)
def body_world():
    mods = [m for m in ob.modifiers if m.type in ("SUBSURF", "MASK")]; st = [m.show_viewport for m in mods]
    for m in mods: m.show_viewport = False
    pp = rig.data.pose_position; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get("co", a); e.to_mesh_clear()
    for m_, s in zip(mods, st): m_.show_viewport = s
    rig.data.pose_position = pp; bpy.context.view_layer.update()
    M = np.array(ob.matrix_world); return a.reshape(-1, 3)@M[:3, :3].T+M[:3, 3]
k = kb.get("custom-neck-line") or ob.shape_key_add(name="custom-neck-line", from_mix=False)
k.value = 0.0; ob.data.update(); B = body_world(); n = len(B)
EZ = rig.data.bones["leftEye"].head_local.z
gb = ob.vertex_groups["body"].index
body = np.array([any(x.group == gb and x.weight > 0 for x in v.groups) for v in me.vertices])
z = B[:, 2]; r = np.hypot(B[:, 0], B[:, 1]+0.04)
w = ss((z-(EZ-0.205))/0.025)*ss(((EZ-0.075)-z)/0.02)*ss((0.075-r)/0.015)*body
E = np.zeros((len(me.edges), 2), int); me.edges.foreach_get("vertices", E.ravel())
deg = np.bincount(E.ravel(), minlength=n).astype(float)
def lap(P):
    S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); return S/np.maximum(deg, 1)[:, None]-P
P = B.copy()
for _ in range(ITER):
    P += 0.5*w[:, None]*lap(P); P -= 0.53*w[:, None]*lap(P)
bas = np.zeros(n*3); kb["Basis"].data.foreach_set if False else kb["Basis"].data.foreach_get("co", bas)
k.data.foreach_set("co", (bas.reshape(-1, 3)+P-B).ravel()); k.value = 1.0; ob.data.update()
print("neck smoothed", int((w > 0.01).sum()), "verts, max move mm", round(float(np.abs(P-B).max())*1000, 2))
