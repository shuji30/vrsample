# 5 人目（ワンピース 2）を小顔・10 代の顔立ちにする（custom-small-face。Blender の中で exec する。何度流してもよい）。
#   VRM で見ると、顔の下半分（鼻〜口〜あご）が長く、えらとあごも広くて、大人（老けた顔）に見えた。目から上はそのままにして、
#   目の下 EYE_GAP より下を、縦に SZ 倍・横に SX 倍に縮める（あごが上がり、えらが細くなる）。目が顔に対して大きく見え、若く見える。
#   目・眉・まつ毛は動かさない。顔の前だけ（耳から後ろ・首は動かさない。なめらかにつなぐ）。
#   口の中の歯（Girl_Teeth）と口の中の袋（Girl_MouthBag）も同じだけ動かす（表情のキーも）
import bpy
import numpy as np

SZ = globals().get("SZ", 0.88); SX = globals().get("SX", 0.92); EYE_GAP = globals().get("EYE_GAP", 0.008)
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

eye = rig.data.bones["leftEye"].head_local; EZ = eye.z
Z0 = EZ-EYE_GAP                                            # ここから下を縮める
ZC = EZ-0.115                                              # あご先のあたり
def disp(P):
    """点 P（ワールド。今の形）の動き"""
    x = P[:, 0]; y = P[:, 1]; z = P[:, 2]
    down = ss((Z0-z)/0.012)                                # 目の下からなめらかに効かせる
    front = ss((-0.065-y)/0.03)                            # 顔の前だけ（耳から後ろは動かさない）
    neck = ss((z-(ZC-0.045))/0.035)                        # 首は動かさない
    w = down*front*neck
    d = np.zeros_like(P)
    d[:, 2] = (Z0+(z-Z0)*SZ-z)*w
    d[:, 0] = (x*SX-x)*w
    return d

k = kb.get("custom-small-face") or ob.shape_key_add(name="custom-small-face", from_mix=False)
k.value = 0.0; ob.data.update()
P = body_world(); D = disp(P)
n = len(me.vertices); bas = np.zeros(n*3); kb["Basis"].data.foreach_get("co", bas)
k.data.foreach_set("co", (bas.reshape(-1, 3)+D).ravel()); k.value = 1.0; ob.data.update()

# 歯と口の中の袋：基本の形と表情のキーを、同じだけ動かす（元の形は "_pre_small" に一度だけ保管し、何度流しても元から計算する）
for name in ("Girl_Teeth", "Girl_MouthBag"):
    o = bpy.data.objects[name]; om = o.data; nv = len(om.vertices)
    M = np.array(o.matrix_world); Mi = np.linalg.inv(M)[:3, :3]
    if "_pre_small" not in o:
        if om.shape_keys:
            o["_pre_small"] = {kk.name: [c for v in kk.data for c in v.co] for kk in om.shape_keys.key_blocks}
        else:
            o["_pre_small"] = {"_mesh": [c for v in om.vertices for c in v.co]}
    pre = o["_pre_small"]
    if om.shape_keys:
        base = np.array(pre["Basis"]).reshape(-1, 3); W = base@M[:3, :3].T+M[:3, 3]; d = disp(W)@Mi.T
        for kk in om.shape_keys.key_blocks:
            src = np.array(pre[kk.name]).reshape(-1, 3) if kk.name in pre else base
            kk.data.foreach_set("co", (src+d).ravel())
    else:
        base = np.array(pre["_mesh"]).reshape(-1, 3); W = base@M[:3, :3].T+M[:3, 3]
        om.vertices.foreach_set("co", (base+disp(W)@Mi.T).ravel())
    om.update()
print("small face set. SZ", SZ, "SX", SX)
