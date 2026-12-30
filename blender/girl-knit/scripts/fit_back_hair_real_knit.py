# ニットの子（実写寄り）の後ろ髪を、首から背中の線に沿わせる。girl-knit-real.blend で exec する（元の位置を覚えているので、何度流してもよい）。
#   もとの土台は背中から 4.5〜6cm 浮いていた。頭の後ろから首へ少し内へ落とし、肩甲骨のあたりからは背中のすぐ外側に置く。
#   このあと make_hair_strands_real_knit.py を流して、毛束を作り直す。
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
assert "girl-knit-real" in bpy.data.filepath
GAP = globals().get("GAP", 0.009); INWARD = globals().get("INWARD", 0.024); BANG = 52
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
rig = bpy.data.objects["Girl_Rig"]; was = rig.data.pose_position; rig.data.pose_position = 'REST'; bpy.context.view_layer.update()
# 髪に隠れる頭（後頭部・てっぺん・耳より後ろの横）を小さくする（custom-real-skull）。顔と耳は動かさない
SK = globals().get("SK", (0.08, 0.15, 0.09))                             # 横・前後・縦に縮める割合
B_ = bpy.data.objects["Girl_Body"]; kb = B_.data.shape_keys.key_blocks; nb_ = len(B_.data.vertices)
if "custom-real-skull" in kb: kb["custom-real-skull"].value = 0
_mk = next(m for m in B_.modifiers if m.type == 'MASK'); _mk.show_viewport = False; bpy.context.view_layer.update()
_e = B_.evaluated_get(bpy.context.evaluated_depsgraph_get()); _m = _e.to_mesh(); q_ = np.zeros(nb_*3); _m.vertices.foreach_get("co", q_); _e.to_mesh_clear(); q_ = q_.reshape(-1, 3); _mk.show_viewport = True
_eg = B_.vertex_groups["ears"].index; _bg = B_.vertex_groups["body"].index
ear = np.array([next((g.weight for g in v.groups if g.group == _eg), 0.0) for v in B_.data.vertices]); inb = np.array([any(g.group == _bg and g.weight > .5 for g in v.groups) for v in B_.data.vertices])
_ep = q_[(ear > .5) & inb]; _dist = np.array([np.min(np.linalg.norm(_ep-c, axis=1)) if c[2] > 1.42 else 1.0 for c in q_])
keep = ss(_dist/0.025)*(1-ear)*inb
hc = np.array([0, -0.048, 1.555]); wb = ss((q_[:, 1]+0.080)/0.055)*ss((q_[:, 2]-1.485)/0.055)*keep; wt = ss((q_[:, 2]-1.580)/0.045)*keep
dq = np.zeros_like(q_); dq[:, 0] = -(q_[:, 0])*SK[0]*wb; dq[:, 1] = -np.maximum(q_[:, 1]-hc[1], 0)*SK[1]*wb; dq[:, 2] = -(q_[:, 2]-hc[2])*SK[2]*wt
_k = kb.get("custom-real-skull") or B_.shape_key_add(name="custom-real-skull", from_mix=False)
_b0 = np.zeros(nb_*3); kb["Basis"].data.foreach_get("co", _b0); _k.data.foreach_set("co", _b0+dq.ravel()); _k.value = 1.0; B_.data.update(); bpy.context.view_layer.update()
print("頭を小さく：最大 mm", np.round(np.abs(dq).max(0)*1000, 1), "顔の前の動き mm", round(float(np.abs(dq[(q_[:, 1] < -0.10) & (q_[:, 2] < 1.57)]).max()*1000), 2))
dg = bpy.context.evaluated_depsgraph_get(); V, P = [], []
for n in ("Girl_Body", "Girl_Knit"):
    o = bpy.data.objects[n]; e = o.evaluated_get(dg); m = e.to_mesh(); b = len(V)
    V += [o.matrix_world @ v.co for v in m.vertices]; P += [tuple(b+i for i in p.vertices) for p in m.polygons]; e.to_mesh_clear()
bvh = BVHTree.FromPolygons(V, P)
H = bpy.data.objects["Girl_Hair"]; me = H.data; n = len(me.vertices)
if "orig_co" not in me.attributes:
    a = me.attributes.new("orig_co", 'FLOAT_VECTOR', 'POINT'); c = np.zeros(n*3); me.vertices.foreach_get("co", c); a.data.foreach_set("vector", c)
co = np.zeros(n*3); me.attributes["orig_co"].data.foreach_get("vector", co); co = co.reshape(-1, 3)
uvd = me.uv_layers["UVMap"].data; cols = {}
# 頭まわりを細く：土台は耳の上で 1.7〜2.5cm、額で 1.4cm 張り出し、ヘルメットのように見えた。頭の中心から見て、肌から SLIM だけ外へ寄せる
SLIM = globals().get("SLIM", 0.0070); SQ = globals().get("SQ", 0.09); HC = Vector((0, -0.048, 1.555)); ZE = 1.545
bang = {me.loops[l].vertex_index for p in me.polygons if sum(uvd[l].uv.x for l in p.loop_indices)/len(p.loop_indices) < 2*BANG/360 for l in p.loop_indices}
top = [i for i in range(n) if co[i][2] >= ZE-0.004 or i in bang]
def skull(v):                                                          # その向きの肌までの距離
    q = (v-HC).normalized(); h = bvh.ray_cast(HC+q*0.4, -q); return 0.4-h[3] if h[0] else None
R0 = {i: (Vector(co[i])-HC).length for i in top}; R1 = {}
for i in top:
    s = skull(Vector(co[i])); R1[i] = min(R0[i], s+SLIM) if s else R0[i]
nb = {i: set() for i in top}
for e in me.edges:
    a, b = e.vertices
    if a in nb and b in nb: nb[a].add(b); nb[b].add(a)
low = {i: R1[i]-0.0015 for i in top}
for _ in range(6): R1 = {i: max(low[i], 0.5*R1[i]+0.5*sum(R1[k] for k in nb[i])/len(nb[i])) if nb[i] else R1[i] for i in top}
for i in top: co[i] = (HC+(Vector(co[i])-HC)*(R1[i]/R0[i]))[:]
for p in me.polygons:
    us = [uvd[l].uv.x for l in p.loop_indices]
    if sum(us)/len(us) < 2*BANG/360: continue                      # 前髪は動かさない
    for l in p.loop_indices: u, v = uvd[l].uv; cols.setdefault(round(u, 4), {})[round((1-v)*27)] = me.loops[l].vertex_index
us = sorted(cols); rows = sorted(set.intersection(*[set(c) for c in cols.values()]))
I = np.array([[cols[u][r] for r in rows] for u in us])
o0 = np.zeros(n*3); me.attributes["orig_co"].data.foreach_get("vector", o0); o0 = o0.reshape(-1, 3)
_k = max(j for j in range(len(rows)) if all(int(q) in R0 for q in I[:, j]))       # 頭に沿わせた、いちばん下の行
for i in range(len(us)):                                              # 耳から下：頭で寄せたぶんを引き継ぎ、首へ向けてさらに細く。肩の手前で元の幅へ戻す
    dl = co[I[i, _k]]-o0[I[i, _k]]; ze = co[I[i, _k]][2]
    for j in range(_k+1, len(rows)):
        c = o0[I[i, j]].copy(); f = 1-ss((ze-c[2])/0.20); g_ = ss((ze-c[2])/0.07)*(1-ss((1.46-c[2])/0.10))
        c[:2] += dl[:2]*f; c[0] *= 1-SQ*g_; co[I[i, j]] = c
G = co[I].copy()          # [列, 行, xyz]
th = np.array(us)*360-BANG; ang = np.where(th < 180, th, 360-th); W = ss((ang-92)/34)[:, None]
def back(x, z):
    h = bvh.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0))); return h[0].y if h[0] else None
k0 = next(j for j, r in enumerate(rows) if r >= 9)                    # 頭のいちばん張った所（ここから下を動かす）
t_ = np.clip((np.arange(len(rows))-k0)/(len(rows)-1-k0), 0, 1)[None, :]; X0 = G[..., 0].copy()
G[..., 0] -= X0*0.10*ss(t_*1.3)*W                                      # 下へ向けて少し細く
G[..., 2] += 0.034*np.clip(np.abs(X0)/0.095, 0, 1)**2*ss(t_)*W          # すそは中央が長い、ゆるい丸み
Y = G[..., 1].copy(); LOW = np.full(Y.shape, -9.0)
for i in range(len(us)):
    if W[i, 0] <= 0: continue
    y0, z0 = G[i, k0, 1], G[i, k0, 2]
    for j in range(k0, len(rows)):
        b = back(G[i, j, 0], G[i, j, 2]); LOW[i, j] = b+GAP if b is not None else -9
        y = y0-INWARD*ss((z0-G[i, j, 2])/0.11)
        if j > k0 and G[i, j, 2] < 1.40: y = max(y, Y[i, j-1]-0.0015)      # 背中が引っ込む所では、まっすぐ垂れる
        Y[i, j] = max(y, LOW[i, j])
k1 = k0-3; LOW[:, k1:k0+1] = np.where(W > 0, Y[:, k1:k0+1]-0.0035, Y[:, k1:k0+1])      # 後頭部のいちばん張った所の角も丸める
for _ in range(12):                                                   # 縦と横になめらかに。背中より内へは入れない
    Q = Y.copy(); Q[:, k1+1:-1] = 0.5*Y[:, k1+1:-1]+0.25*(Y[:, k1:-2]+Y[:, k1+2:]); Q[1:-1, k0+1:] = 0.6*Q[1:-1, k0+1:]+0.2*(Q[:-2, k0+1:]+Q[2:, k0+1:]); Y = np.maximum(Q, LOW)
N = G.copy(); N[..., 1] = G[..., 1]*(1-W)+Y*W
# 前に垂れる髪：胸の丸みのすぐ外側に置く（服に埋もれて毛先だけ出るのを防ぐ）。縦になめらかにし、服より内へは入れない
FGAP = globals().get("FGAP", 0.009); fmax = 0.0
for i in range(len(us)):
    if W[i, 0] > 0.5: continue
    y0 = N[i, :, 1].copy(); lim = np.full(len(rows), 9.0)
    for j in range(k0, len(rows)):
        if N[i, j, 2] > 1.42: continue
        h = bvh.ray_cast(Vector((N[i, j, 0], -1, N[i, j, 2])), Vector((0, 1, 0)))
        if h[0] and y0[j]-(h[0].y-FGAP) < 0.05: lim[j] = h[0].y-FGAP
    y = np.minimum(y0, lim)
    for _ in range(10): q = y.copy(); q[k0+1:-1] = 0.5*y[k0+1:-1]+0.25*(y[k0:-2]+y[k0+2:]); y = np.minimum(np.minimum(q, y0), lim)
    N[i, :, 1] = y0+(y-y0)*(1-W[i, 0]); fmax = max(fmax, float(np.abs(y-y0).max()))
print("前の髪を外へ：最大 mm", round(fmax*1000))
fixed = 0
for _ in range(2):                                                    # 肩の上などで体に入った所を外へ出す
    for i in range(len(us)):
        for j in range(k0, len(rows)):
            loc, nor, _i, d = bvh.find_nearest(Vector(N[i, j]))
            if loc and ((Vector(N[i, j])-loc).dot(nor) < 0 or d < 0.006): 
                q = loc+nor*0.007
                if (q-Vector(N[i, j])).length < 0.015: N[i, j] = q[:]; fixed += 1      # 遠くへ飛ぶ点（耳やあごの裏を拾ったとき）は動かさない
co[I] = N; me.vertices.foreach_set("co", co.ravel()); me.update(); rig.data.pose_position = was
for x in (0.0, 0.06):
    i = min((i for i in range(len(us)) if W[i, 0] > .9), key=lambda i: abs(N[i, -4, 0]-x))
    print("背中との差 mm", x, [(round(float(N[i, j, 2]), 2), round((N[i, j, 1]-LOW[i, j]+GAP)*1000) if LOW[i, j] > -8 else None) for j in range(k0, len(rows), 2)])
print("pushed", fixed, "変更前からの最大移動 mm", round(float(np.abs(N-G).max()*1000)))

# 骨の重み：頭の骨だけに付けると、振り向いたり座ったりしたときに髪全体が板のように回り、背中や胸に入る。
#   肩より下は胸の骨に多く付けて体に沿わせ、首のあたりでつなぐ。残りは頭と揺れ骨（hairSwing）
CHEST = globals().get("CHEST", 0.88)
vg = {k: H.vertex_groups.get(k) or H.vertex_groups.new(name=k) for k in ("head", "hairSwing", "neck", "upperChest")}
for i in {int(q) for q in I.ravel()}:
    z = co[i][2]; c = CHEST*float(ss((1.465-z)/0.115)); nk = 0.65*float(ss((1.545-z)/0.11))*(1-c/CHEST); r = 1-c-nk; s_ = float(ss((1.58-z)/0.12))
    for k, w in (("head", r*(1-s_)), ("hairSwing", r*s_), ("neck", nk), ("upperChest", c)):
        vg[k].add([i], w, 'REPLACE') if w > 1e-4 else vg[k].remove([i])
