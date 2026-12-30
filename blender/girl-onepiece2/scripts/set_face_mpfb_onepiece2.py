# 5 人目（ワンピース 2）の顔を MPFB で一から作り直す（Blender の中で exec する。何度流してもよい）。
#   2026-11-28：顔の手直しのキー（custom-* と MakeHuman の顔の部品）を 160 個以上重ねてきたが、キーどうしがぶつかって思った形に
#   ならず、ゲーム（VRM）で見ると老けて、鼻もかぎ鼻になった。Girl_Body は MPFB（MakeHuman）と同じ作りのメッシュ（頂点 19158）なので、
#   1. 顔の形を変えるキー（顔の前に動きが集まっているもの。FACE_EXTRA も）を全部 0 にする（元の値は Girl_Body["_face_pre_mpfb"] に一度だけ残す）
#      頭の大きさ・頭蓋（髪が合わせてある）・耳・首・体のキーは残す
#   2. MPFB の顔の部品（ターゲット。TARGETS）だけで顔を作る。無いものは MPFB のデータから読み込む
#   3. 目の玉が動いたぶん目の骨を動かし、まつ毛（補助メッシュに合わせて 1 本ずつ）・眉・歯・口の中の袋を顔の動きに合わせる
#   このあと set_crease（二重の線）・set_makeup（ほお紅）・make_expressions（表情）・make_expressions_extra を流し直す。
#   set_idol_face・set_small_face・set_lash_fit・set_blink_fit・transfer_face_mpfb は使わない（手直しのキーを足すため）
#   顔立ちは参考の写真（写実寄りの 10 代の女の子）の雰囲気に寄せる。特定の人に似せるのではない
import bpy, bmesh, os, math
import numpy as np
from mathutils import kdtree, Vector
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.locationservice import LocationService

TARGETS = globals().get("TARGETS", {
    # 輪郭：卵形で、あごは小さく少し前へ。えらを張らせない
    "head-oval": 0.4, "chin-width-decr": 0.35, "chin-prominent-incr": 0.2, "chin-bones-decr": 0.4, "cheek-bones-decr": 0.25,
    "cheek-volume-incr": 0.25,
    # 目：自然なアーモンド形を少し大きく
    "eye-scale-incr": 0.35, "eye-height2-incr": 0.25, "eye-corner2-up": 0.1,
    # 鼻：小さく、鼻すじは細め、鼻先は丸く少し上向き、小鼻は小さく
    "nose-scale-horiz-decr": 0.3, "nose-width1-decr": 0.25, "nose-point-width-decr": 0.25, "nose-point-up": 0.2,
    "nose-nostrils-width-decr": 0.3, "nose-hump-decr": 0.3,
    # 口：小さめで、下唇をふっくら、上唇の山を少し
    "mouth-scale-horiz-decr": 0.15, "mouth-lowerlip-volume-incr": 0.35, "mouth-upperlip-volume-incr": 0.15, "mouth-cupidsbow-incr": 0.3,
})
# 動きの集まり方では顔と判定されないが、顔の輪郭を変えるキー（あご・ほお・えら）
FACE_EXTRA = ("chin-bones-decr", "custom-jaw-slim", "custom-cheek-puff", "custom-face-narrow", "custom-jaw-smooth", "custom-cheekjaw-smooth",
              "custom-temple-cheek", "custom-jaw-angle", "custom-lower-cheek-puff", "custom-round-face", "custom-egg-face2", "custom-chin-round",
              "custom-underchin-smooth", "custom-mpfb-face")
KEEP = ("head-scale-depth-incr", "custom-neck-long", "custom-head-small", "custom-headsize", "custom-headsize2", "custom-size", "custom-height")
SIDED = ("eye-", "cheek-", "ear-")

ob = bpy.data.objects["Girl_Body"]; me = ob.data; kb = me.shape_keys.key_blocks; rig = bpy.data.objects["Girl_Rig"]; n = len(me.vertices)
td = LocationService.get_mpfb_data("targets")
def ss(t): t = np.clip(t, 0, 1); return t*t*(3-2*t)
def co(k): a = np.zeros(n*3); k.data.foreach_get("co", a); return a.reshape(-1, 3)
def world():
    mods = [m for m in ob.modifiers if m.type in ("SUBSURF", "MASK")]; st = [m.show_viewport for m in mods]
    for m in mods: m.show_viewport = False
    pp = rig.data.pose_position; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get("co", a); e.to_mesh_clear()
    for m_, s in zip(mods, st): m_.show_viewport = s
    rig.data.pose_position = pp; bpy.context.view_layer.update()
    M = np.array(ob.matrix_world); return a.reshape(-1, 3)@M[:3, :3].T+M[:3, 3]
gi = {g.name: g.index for g in ob.vertex_groups}
def grp(name): return np.array([any(x.group == gi[name] and x.weight > 0.5 for x in v.groups) for v in me.vertices]) if name in gi else np.zeros(n, bool)

B0 = world()
eye = rig.data.bones["leftEye"].head_local
# 1. 顔のキーを選ぶ（一度目だけ。次からは残した一覧を使う）
if "_face_pre_mpfb" not in ob:
    EZ, EY = eye.z, eye.y
    face = (B0[:, 1] < EY+0.025) & (B0[:, 2] > EZ-0.13) & (B0[:, 2] < EZ+0.05) & (np.abs(B0[:, 0]) < 0.075)
    Bas = co(kb["Basis"]); pre = {}
    for k in kb:
        if k.name == "Basis" or k.name.startswith(("$md", "exp-", "_")) or k.mute or k.name in KEEP: continue
        d = np.linalg.norm(co(k)-Bas, axis=1)
        if d.max() < 1e-6: continue
        if d[face].sum()/d.sum() > 0.55 or k.name in FACE_EXTRA: pre[k.name] = k.value
    pre_eye = {}
    for side, g in (("leftEye", "helper-l-eye"), ("rightEye", "helper-r-eye")):
        bn = rig.data.bones[side]; pre_eye[side] = list(bn.head_local)+list(bn.tail_local)+list(B0[grp(g)].mean(0))
    ob["_face_pre_mpfb"] = pre; ob["_eye_pre_mpfb"] = pre_eye
    _eyes = grp("helper-l-eye") | grp("helper-r-eye"); _body = grp("body")
    _m = _body & (np.abs(B0[:, 0]) < 0.004) & (B0[:, 1] < eye.y-0.02) & (B0[:, 2] < eye.z-0.06) & (B0[:, 2] > eye.z-0.16)
    _P = B0[_m]; _cz = float(_P[:, 2][np.argmin(np.where(_P[:, 1] < _P[:, 1].min()+0.02, _P[:, 2], 9))])
    ob["_lm_pre_mpfb"] = {"eye_z": float(B0[_eyes][:, 2].mean()), "chin_z": _cz}
pre = ob["_face_pre_mpfb"].to_dict()
for name in pre: kb[name].value = 0.0
# 2. MPFB の顔の部品
for k_, v in TARGETS.items():
    names = ["l-"+k_, "r-"+k_] if k_.startswith(SIDED) else [k_]
    for nm in names:
        if nm not in kb:
            path = None
            for root, _, files in os.walk(td):
                if nm+".target.gz" in files: path = os.path.join(root, nm+".target.gz"); break
            if path is None: print("no target", nm); continue
            TargetService.load_target(ob, path, weight=0.0, name=nm)
        kb[nm].value = v
ob["face_mpfb"] = {k_: float(v) for k_, v in TARGETS.items()}
ob.data.update()
# 顔の位置（custom-mpfb-place）：手直しのキーを 0 にすると、目が 3.7cm 上へずれて前髪の下に入った（目と顔を下げるキーで合わせていた）。
#   形は MPFB のまま、目の高さとあご先の高さだけを前の位置へ戻す。あご先〜目のあいだは比例で、目より上は頭のてっぺんへ、
#   あごより下は首へ、なめらかに戻す。顔の前ほど強く、頭の後ろは動かさない
kp = kb.get("custom-mpfb-place") or ob.shape_key_add(name="custom-mpfb-place", from_mix=False)
kp.value = 0.0; ob.data.update(); Bm = world()
lm = ob["_lm_pre_mpfb"].to_dict()
eyes = grp("helper-l-eye") | grp("helper-r-eye"); body = grp("body")
def chin_z(P):
    m = body & (np.abs(P[:, 0]) < 0.004) & (P[:, 1] < eye.y-0.02) & (P[:, 2] < eye.z-0.06) & (P[:, 2] > eye.z-0.16)
    Q = P[m]; return float(Q[:, 2][np.argmin(np.where(Q[:, 1] < Q[:, 1].min()+0.02, Q[:, 2], 9))])     # 顔のまん中の線で、前に出た所のいちばん下＝あご先
E_new = float(Bm[eyes][:, 2].mean()); C_new = chin_z(Bm); E_old = lm["eye_z"]; C_old = lm["chin_z"]
#   目〜あごの比率は MPFB のまま（前の位置へ目とあごの両方を合わせたら、下半分がつぶれて幼児の顔になった）。
#   顔全体を SHIFT だけ下げる（目を前の目より EYE_UP 上に置く）。目から上は頭のてっぺんへ、あごより下は首へなめらかに戻す
EYE_UP = globals().get("EYE_UP", 0.012)
SHIFT = (E_old+EYE_UP)-E_new
z = Bm[:, 2]
dz = SHIFT*(1-ss((z-E_new)/0.09))*(1-ss((C_new-0.005-z)/0.05))
front = ss((eye.y+0.07-Bm[:, 1])/0.05)
D = np.zeros((n, 3)); D[:, 2] = dz*front
Bas_ = co(kb["Basis"]); kp.data.foreach_set("co", (Bas_+D).ravel()); kp.value = 1.0; ob.data.update()
print("place: shift %.1fmm  eye-chin MPFB %.1fmm (before %.1fmm)" % (SHIFT*1000, (E_new-C_new)*1000, (E_old-C_old)*1000))
B1 = world()

# 3. 目の骨を新しい目の玉の中心へ（動かす前の位置から）
pe = ob["_eye_pre_mpfb"].to_dict()
act = bpy.context.view_layer.objects.active; hid = (rig.hide_viewport, rig.hide_get())
rig.hide_viewport = False; rig.hide_set(False); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for side, g in (("leftEye", "helper-l-eye"), ("rightEye", "helper-r-eye")):
    p = pe[side]; dv = Vector(B1[grp(g)].mean(0))-Vector(p[6:9])
    eb = rig.data.edit_bones[side]; eb.head = Vector(p[:3])+dv; eb.tail = Vector(p[3:6])+dv
bpy.ops.object.mode_set(mode="OBJECT")
rig.hide_viewport = hid[0]; rig.hide_set(hid[1]); bpy.context.view_layer.objects.active = act

# まつ毛・眉・歯・口の中の袋を、顔の動き（B1-B0）に合わせる
Dw = B1-B0
def follow(name, idx, per_strand=False):
    o = bpy.data.objects.get(name)
    if o is None or idx.sum() == 0: return
    ii = np.where(idx)[0]; kd = kdtree.KDTree(len(ii))
    for j, i in enumerate(ii): kd.insert(B0[i], j)
    kd.balance()
    om = o.data; nv = len(om.vertices); M = np.array(o.matrix_world); Mi = np.linalg.inv(M)[:3, :3]
    base = np.zeros(nv*3); (om.shape_keys.key_blocks[0].data if om.shape_keys else om.vertices).foreach_get("co", base); base = base.reshape(-1, 3)
    W = base@M[:3, :3].T+M[:3, 3]
    def dat(p):
        r = kd.find_n(p, 4); ww = np.array([1/(d+2e-4) for _, _, d in r]); return (np.array([Dw[ii[j]] for _, j, _ in r])*ww[:, None]).sum(0)/ww.sum()
    dl = np.zeros((nv, 3))
    if per_strand:
        bm = bmesh.new(); bm.from_mesh(om); bm.verts.ensure_lookup_table(); comp = -np.ones(nv, int); c = 0
        for v in bm.verts:
            if comp[v.index] >= 0: continue
            st = [v]; comp[v.index] = c
            while st:
                a = st.pop()
                for ed in a.link_edges:
                    b2 = ed.other_vert(a)
                    if comp[b2.index] < 0: comp[b2.index] = c; st.append(b2)
            c += 1
        bm.free()
        for ci in range(c):
            ids = np.where(comp == ci)[0]; root = min(ids, key=lambda i: kd.find(W[i])[2]); dl[ids] = dat(W[root])
    else:
        for i in range(nv): dl[i] = dat(W[i])
    dloc = dl@Mi.T
    if om.shape_keys:
        for kk in om.shape_keys.key_blocks:
            a = np.zeros(nv*3); kk.data.foreach_get("co", a); kk.data.foreach_set("co", (a.reshape(-1, 3)+dloc).ravel())
    else: om.vertices.foreach_set("co", (base+dloc).ravel())
    om.update(); print("followed", name, "max mm", round(float(np.abs(dl).max())*1000, 1))
lash = grp("helper-l-eyelashes-1") | grp("helper-l-eyelashes-2") | grp("helper-r-eyelashes-1") | grp("helper-r-eyelashes-2")
follow("Girl_LashStrands", lash, True); follow("Girl_LashLowerStrands", lash, True)
body = grp("body"); head = (B0[:, 2] > eye.z-0.14) & body
follow("Girl_Brows", head)
teeth = grp("helper-upper-teeth") | grp("helper-lower-teeth") | grp("helper-tongue")
follow("Girl_Teeth", teeth); follow("Girl_MouthBag", teeth | head)
for o in (bpy.data.objects.get("MP_Face"),):
    if o is not None: o.hide_viewport = True; o.hide_render = True
print("mpfb face set. face keys zeroed", len(pre))
