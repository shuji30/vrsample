# 5 人目（ワンピース 2）の顔を MPFB で一から作る（その 2：顔を移す。Blender の中で exec する。何度流してもよい）。
#   make_face_mpfb_onepiece2.py で作った MP_Face（Girl_Body と同じ作りのメッシュ。頂点 19158）の首から上の形を、
#   Girl_Body のシェイプキー custom-mpfb-face に入れる。体の手直しのキーはすべて残したまま、首から上だけを置きかえる。
#   1. 頭全体（耳は除く）の頂点どうしで、MP_Face を Girl_Body の今の頭に重ねる相似変換を求める（頭の大きさは今のまま）
#   2. MP_Face の形をその変換で運び、あご〜首のあいだでなめらかに今の形へ戻す（FADE_TOP〜FADE_BOT。目の骨からの高さ）
#   3. 目の玉が動いたぶん、目の骨（leftEye・rightEye）を新しい目の玉の中心へ動かす
#   4. 別のオブジェクトのまつ毛・眉・歯・口の中の袋を、近くの顔の動き（まつ毛は補助メッシュ）に合わせて動かす
#   顔の手直しのキー（set_idol_face 以降）はこのキーの前に流す。このスクリプトは顔の一連の最後に流す
import bpy, bmesh
import numpy as np
from mathutils import kdtree, Vector

SRC = globals().get("SRC", "MP_Face"); KEY = "custom-mpfb-face"
FADE_TOP = globals().get("FADE_TOP", -0.115); FADE_BOT = globals().get("FADE_BOT", -0.165)
ob = bpy.data.objects["Girl_Body"]; me = ob.data; kb = me.shape_keys.key_blocks; rig = bpy.data.objects["Girl_Rig"]; n = len(me.vertices)
src = bpy.data.objects[SRC]
def ss(t): t = np.clip(t, 0, 1); return t*t*(3-2*t)
def world(o):
    mods = [m for m in o.modifiers if m.type in ("SUBSURF", "MASK", "ARMATURE")]; st = [m.show_viewport for m in mods]
    for m in mods: m.show_viewport = False
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get("co", a); e.to_mesh_clear()
    for m_, s in zip(mods, st): m_.show_viewport = s
    bpy.context.view_layer.update()
    M = np.array(o.matrix_world); return a.reshape(-1, 3)@M[:3, :3].T+M[:3, 3]
def similarity(A, B):
    ma = A.mean(0); mb = B.mean(0); a = A-ma; b = B-mb
    U, S, Vt = np.linalg.svd(b.T@a/len(A)); d = np.sign(np.linalg.det(U@Vt)); Dm = np.diag([1, 1, d])
    R = U@Dm@Vt; s = np.trace(np.diag(S)@Dm)/((a**2).sum()/len(A)); return s, R, mb-s*R@ma

pp = rig.data.pose_position; rig.data.pose_position = "REST"
k = kb.get(KEY) or ob.shape_key_add(name=KEY, from_mix=False)
k.value = 0.0; ob.data.update()
B = world(ob); S = world(src)
assert len(S) == n
eyeL = rig.data.bones["leftEye"].head_local; EZ = eyeL.z; EY = eyeL.y
gi = {g.name: g.index for g in ob.vertex_groups}
def grp(name):
    return np.array([any(x.group == gi[name] and x.weight > 0.5 for x in v.groups) for v in me.vertices]) if name in gi else np.zeros(n, bool)
body = grp("body"); ears = grp("ears")
# 頭全体（顔も含む。耳は除く）で重ねる。頭の後ろだけで重ねたら、今の頭（手直しで額を短くしてある）と比べて顔が 2.5cm 上にずれた
ref = body & ~ears & (B[:, 2] > EZ-0.10) & (np.linalg.norm(B-np.array([0, EY+0.05, EZ]), axis=1) < 0.16)
s, R, t = similarity(S[ref], B[ref])
T = (s*(R@S.T)).T+t
res = np.linalg.norm(T[ref]-B[ref], axis=1)
print("fit: scale %.3f  ref %d  err mm mean %.1f max %.1f" % (s, ref.sum(), res.mean()*1000, res.max()*1000))
w = ss((B[:, 2]-(EZ+FADE_BOT))/(FADE_TOP-FADE_BOT))
# 頭から離れた補助メッシュ（タイツ・スカートの形など）は動かさない
w *= (np.linalg.norm(B-np.array([0, EY+0.05, EZ]), axis=1) < 0.25)
D = (T-B)*w[:, None]
bas = np.zeros(n*3); kb["Basis"].data.foreach_get("co", bas)
k.data.foreach_set("co", (bas.reshape(-1, 3)+D).ravel()); k.value = 1.0; ob.data.update()
B1 = world(ob)

# 3. 目の骨を新しい目の玉の中心へ
moved = {}
for side, g in (("leftEye", "helper-l-eye"), ("rightEye", "helper-r-eye")):
    m = grp(g)
    if m.any(): moved[side] = (B1[m].mean(0)-B[m].mean(0))
if moved:
    act = bpy.context.view_layer.objects.active; hid = (rig.hide_viewport, rig.hide_get())
    rig.hide_viewport = False; rig.hide_set(False); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for side, d in moved.items():                      # 動かす前の位置を一度だけ残し、そこからの位置にする（何度流しても同じ）
        eb = rig.data.edit_bones[side]
        if "_pre_mpfb_"+side not in rig: rig["_pre_mpfb_"+side] = list(eb.head)+list(eb.tail)
        p0 = rig["_pre_mpfb_"+side]; dv = Vector(d)
        eb.head = Vector(p0[:3])+dv; eb.tail = Vector(p0[3:])+dv
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.hide_viewport, _ = hid; rig.hide_set(hid[1]); bpy.context.view_layer.objects.active = act
    print("eye bones moved mm", {k_: np.round(v*1000, 1).tolist() for k_, v in moved.items()})

# 4. 別のオブジェクトを顔の動きに合わせる
Dw = B1-B
def follow(name, idx, per_strand=False):
    o = bpy.data.objects.get(name)
    if o is None or idx.sum() == 0: return
    kd = kdtree.KDTree(int(idx.sum())); ii = np.where(idx)[0]
    for j, i in enumerate(ii): kd.insert(B[i], j)
    kd.balance()
    om = o.data; nv = len(om.vertices); M = np.array(o.matrix_world); Mi = np.linalg.inv(M)[:3, :3]
    base = np.zeros(nv*3)
    (om.shape_keys.key_blocks[0].data if om.shape_keys else om.vertices).foreach_get("co", base); base = base.reshape(-1, 3)
    W = base@M[:3, :3].T+M[:3, 3]
    def dat(p):
        r = kd.find_n(p, 4); ww = np.array([1/(d+2e-4) for _, _, d in r]); return (np.array([Dw[ii[j]] for _, j, _ in r])*ww[:, None]).sum(0)/ww.sum()
    dl = np.zeros((nv, 3))
    if per_strand:
        bm = bmesh.new(); bm.from_mesh(om); bm.verts.ensure_lookup_table(); comp = -np.ones(nv, int); c = 0
        for v in bm.verts:
            if comp[v.index] >= 0: continue
            stck = [v]; comp[v.index] = c
            while stck:
                a = stck.pop()
                for ed in a.link_edges:
                    b2 = ed.other_vert(a)
                    if comp[b2.index] < 0: comp[b2.index] = c; stck.append(b2)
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
    else:
        om.vertices.foreach_set("co", (base+dloc).ravel())
    om.update(); print("followed", name, "max mm", round(float(np.abs(dl).max())*1000, 1))
lash = grp("helper-l-eyelashes-1") | grp("helper-l-eyelashes-2") | grp("helper-r-eyelashes-1") | grp("helper-r-eyelashes-2")
follow("Girl_LashStrands", lash, True); follow("Girl_LashLowerStrands", lash, True)
skin = body & (w > 0.5)
follow("Girl_Brows", skin)
teeth = grp("helper-upper-teeth") | grp("helper-lower-teeth") | grp("helper-tongue")
follow("Girl_Teeth", teeth); follow("Girl_MouthBag", teeth | skin)
rig.data.pose_position = pp; bpy.context.view_layer.update()
print("mpfb face transferred")
