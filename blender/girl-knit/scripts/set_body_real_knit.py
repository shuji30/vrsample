# ニットの子（実写寄り）の肩幅を狭め、胸の位置を上げる。girl-knit-real.blend で exec する（合計の量で決まるので、何度流してもよい）。
#   体（シェイプキー custom-real-shoulder）・ニット・インナー・腕の骨を、片側 S（m）ずつ内側へ寄せる。腕の長さ、腰・首は変えない。
#   胸は、体（custom-real-bust）と服を、同じ量 U（m）だけ上へ寄せる。続けて、前の線を整える（bowl）。
#   このあと fit_back_hair_real_knit.py → make_hair_strands_real_knit.py を流して、髪を肩に合わせ直す。
import bpy, numpy as np
assert "girl-knit-real" in bpy.data.filepath
S = globals().get("S", 0.018); U = globals().get("U", 0.022)
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
rig = bpy.data.objects["Girl_Rig"]; arm = rig.data; was = arm.pose_position; done = float(rig.get("real_shoulder", 0.0))
ARM = {b.name for b in arm.bones for s in ("left", "right") if b.name == s+"UpperArm" or s+"UpperArm" in [p.name for p in b.parent_recursive]}
arm.pose_position = 'REST'; bpy.context.view_layer.update()
def field(co, aw):                                                     # 内側へ寄せる割合（0〜1）：腕は全部、胴は肩先ほど多く
    ax = np.abs(co[:, 0]); r = ss((ax-0.045)/0.085)*ss((co[:, 2]-1.17)/0.10)
    return np.maximum(ss(aw/0.6), r)
def arm_w(o):
    g = {x.index for x in o.vertex_groups if x.name in ARM}
    return np.array([min(1.0, sum(q.weight for q in v.groups if q.group in g)) for v in o.data.vertices])
def width(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); c = [v.co for v in m.vertices if 1.27 < v.co.z < 1.31 and abs(v.co.x) < 0.26]; w = max(v.x for v in c)-min(v.x for v in c); e.to_mesh_clear(); return round(w*1000)
K = bpy.data.objects["Girl_Knit"]; print("前：肩先の幅 mm", width(K), "肩の関節の間 mm", round(arm.bones["leftUpperArm"].head_local.x*2000))
# 胸：いちばん前に出た高さを中心に、なだらかな山形で上へ寄せる（前側だけ）。中心は元のニットの形から決める
def base(o):
    q = len(o.data.vertices); c = np.zeros(q*3)
    if "orig_co" in o.data.attributes: o.data.attributes["orig_co"].data.foreach_get("vector", c)
    else: o.data.vertices.foreach_get("co", c)
    return c.reshape(-1, 3)
kc = base(K); f_ = kc[(np.abs(kc[:, 0]) > 0.03) & (np.abs(kc[:, 0]) < 0.12) & (kc[:, 2] > 1.10) & (kc[:, 2] < 1.36)]; AP = f_[np.argmin(f_[:, 1])]
def lift(co, aw):
    dz = co[:, 2]-AP[2]; w = np.where(dz > 0, 1-ss(dz/0.125), 1-ss(-dz/0.135))
    return U*w*ss((-0.045-co[:, 1])/0.055)*(1-ss((np.abs(co[:, 0])-0.115)/0.04))*(1-ss(aw/0.5))
# 胸の形：頂点を毛先のすぐ下（cz）に置き、首の付け根（zt）から頂点へも、頂点からおなか（zb）へも、ふくらませずまっすぐつなぐ。
#   まん中は布が渡るので筋を作らない。頂点の角だけ丸める
BOWL = dict(cx=0.050, cz=1.272, rout=0.082, depth=0.056, zt=1.400, zb=1.110)
BOWL.update(globals().get("BOWL_", {}))
def bowl_y(x, z):
    b = BOWL; ax = np.sqrt(x*x+0.016**2); u = np.maximum(ax-b["cx"], 0)/b["rout"]
    top = -0.1120+1.27*ax*ax-b["depth"]*np.clip(1-u*u, 0, None); low = -0.141+4.3*ax*ax; neck = -0.088+3.6*ax*ax
    r = 0.022; q = lambda d: np.sqrt(d*d+r*r)-r
    s = np.clip(q(np.maximum(b["cz"]-z, 0))/q(b["cz"]-b["zb"]), 0, 1); s2 = np.clip(q(np.maximum(z-b["cz"], 0))/q(b["zt"]-b["cz"]), 0, 1)
    return np.where(z < b["cz"], top*(1-s)+low*s, top*(1-s2)+neck*s2)
def bowl(co, aw, back=0.0):                                               # 前後の移動量（m）。back は服の内側に置く体の控え
    x, y, z = co.T; w = ss((-0.035-y)/0.04)*(1-ss((np.abs(x)-0.118)/0.034))*(1-ss(aw/0.5))*ss((z-1.095)/0.03)*(1-ss((z-1.365)/0.035))
    d = bowl_y(x, z)+back-y
    return w*(np.maximum(d, 0) if back else d)
print("胸のいちばん前の高さ mm", round(AP[2]*1000), "→", round((AP[2]+U)*1000))
# 体
B = bpy.data.objects["Girl_Body"]; kb = B.data.shape_keys.key_blocks; n = len(B.data.vertices)
for _n in ("custom-real-shoulder", "custom-real-bust"):
    if _n in kb: kb[_n].value = 0
mk = next(m for m in B.modifiers if m.type == 'MASK'); mk.show_viewport = False; bpy.context.view_layer.update()
e = B.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); c = np.zeros(n*3); m.vertices.foreach_get("co", c); e.to_mesh_clear(); c = c.reshape(-1, 3); mk.show_viewport = True
d = np.zeros_like(c); d[:, 0] = -np.sign(c[:, 0])*S*field(c, arm_w(B))
k = kb.get("custom-real-shoulder") or B.shape_key_add(name="custom-real-shoulder", from_mix=False)
b0 = np.zeros(n*3); kb["Basis"].data.foreach_get("co", b0)
kb_ = kb.get("custom-real-bust") or B.shape_key_add(name="custom-real-bust", from_mix=False); kb = B.data.shape_keys.key_blocks
d2 = np.zeros_like(c); d2[:, 2] = lift(c, arm_w(B)); d2[:, 1] = bowl(c+d+d2, arm_w(B), 0.008); kb_.data.foreach_set("co", b0+d2.ravel()); kb_.value = 1.0
k = kb["custom-real-shoulder"]; k.data.foreach_set("co", b0+d.ravel()); k.value = 1.0; B.data.update()
# 服（元の位置を覚えておく）
for nm in ("Girl_Knit", "Knit_Inner"):
    o = bpy.data.objects[nm]; me = o.data; q = len(me.vertices); assert not me.shape_keys, nm
    if "orig_co" not in me.attributes:
        a = me.attributes.new("orig_co", 'FLOAT_VECTOR', 'POINT'); c = np.zeros(q*3); me.vertices.foreach_get("co", c); a.data.foreach_set("vector", c)
    c = np.zeros(q*3); me.attributes["orig_co"].data.foreach_get("vector", c); c = c.reshape(-1, 3); aw = arm_w(o); z_ = lift(c, aw); c[:, 0] -= np.sign(c[:, 0])*S*field(c, aw); c[:, 2] += z_; c[:, 1] += bowl(c, aw)
    me.vertices.foreach_set("co", c.ravel()); me.update()
# 骨
if abs(S-done) > 1e-6:
    hid = (rig.hide_viewport, rig.hide_get()); rig.hide_viewport = False; rig.hide_set(False)
    for o in bpy.context.view_layer.objects: o.select_set(False)
    rig.select_set(True); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    mv = {}                                                              # つながった骨は端を共有するので、先に行き先を決めてから入れる
    for eb in arm.edit_bones:
        if eb.name in ARM: mv[eb.name] = tuple((p.x-np.sign(p.x)*(S-done), p.y, p.z) for p in (eb.head, eb.tail))
        elif eb.name in ("leftShoulder", "rightShoulder"): t = eb.tail; mv[eb.name] = (tuple(eb.head), (t.x-np.sign(t.x)*(S-done), t.y, t.z))
    roll = {x: arm.edit_bones[x].roll for x in mv}
    for x, (h, t) in mv.items(): arm.edit_bones[x].head = h; arm.edit_bones[x].tail = t
    for x in mv: arm.edit_bones[x].roll = roll[x]
    bpy.ops.object.mode_set(mode='OBJECT'); rig.hide_viewport = hid[0]; rig.hide_set(hid[1]); rig["real_shoulder"] = S
bpy.context.view_layer.update()
print("後：肩先の幅 mm", width(K), "肩の関節の間 mm", round(arm.bones["leftUpperArm"].head_local.x*2000), "上腕 mm", round(arm.bones["leftUpperArm"].length*1000), "前腕 mm", round(arm.bones["leftLowerArm"].length*1000))
arm.pose_position = was
