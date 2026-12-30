# ニットの子を実写寄りにする画像（色・凹凸・つや）を作る。girl-knit-real.blend を開いて、Blender の中で exec する（何度流してもよい）。
#   肌：色むら・血色・肌理を材質のノードに足し、色・法線・粗さを焼く / 目：虹彩の筋を足し、大きく焼く / 髪：毛の筋を UV に沿って計算で描く
# 出力は export/real/ の PNG。元の girl-knit.blend は変えない。
import bpy, bmesh, os
import numpy as np
OUT = "C:\\Users\\shuji\\vrsample\\blender\\girl-knit\\export\\real\\"; os.makedirs(OUT, exist_ok=True)
assert "girl-knit-real" in bpy.data.filepath, "写し（girl-knit-real.blend）で流すこと"
sc = bpy.context.scene; rig = bpy.data.objects["Girl_Rig"]

# ── 1) 肌のノード ──
nt = bpy.data.materials["Skin"].node_tree; N, L = nt.nodes, nt.links
for x in [x for x in N if x.name.startswith("Real")]: N.remove(x)
bsdf = next(x for x in N if x.type == "BSDF_PRINCIPLED")
base = N["MkLowMix"].outputs["Result"] if "Result" in N["MkLowMix"].outputs else N["MkLowMix"].outputs[0]
base = next(s for s in N["MkLowMix"].outputs if s.enabled)
pos = N["MkRestPos"].outputs["Vector"]
def new(t, name, **kw):
    x = N.new(t); x.name = "Real"+name
    for k, v in kw.items(): setattr(x, k, v)
    return x
def noise(name, scale, detail=3.0):
    x = new("ShaderNodeTexNoise", name); L.new(pos, x.inputs["Vector"]); x.inputs["Scale"].default_value = scale; x.inputs["Detail"].default_value = detail
    return x.outputs[0]
def rng(name, src, a, b, c, d):
    x = new("ShaderNodeMapRange", name); L.new(src, x.inputs[0])
    for i, v in enumerate((a, b, c, d)): x.inputs[i+1].default_value = v
    return x.outputs[0]
def math(name, op, a, b):
    x = new("ShaderNodeMath", name, operation=op)
    for i, v in enumerate((a, b)):
        if hasattr(v, "is_linked"): L.new(v, x.inputs[i])
        else: x.inputs[i].default_value = v
    return x.outputs[0]
def mult(name, col, fac, tint):
    x = new("ShaderNodeMix", name, data_type='RGBA', blend_type='MULTIPLY')
    si = [s for s in x.inputs if s.enabled]
    if hasattr(fac, "is_linked"): L.new(fac, si[0])
    else: si[0].default_value = fac
    L.new(col, si[1]); si[2].default_value = (*tint, 1)
    return next(s for s in x.outputs if s.enabled)
def blob(name, c, r):                      # 左右対称の、ふちがぼけた丸（0〜1）
    ab = new("ShaderNodeVectorMath", name+"Abs", operation='ABSOLUTE'); L.new(pos, ab.inputs[0])
    sx = new("ShaderNodeSeparateXYZ", name+"S"); L.new(ab.outputs[0], sx.inputs[0]); s2 = new("ShaderNodeSeparateXYZ", name+"S2"); L.new(pos, s2.inputs[0])
    co = new("ShaderNodeCombineXYZ", name+"C"); L.new(sx.outputs[0], co.inputs[0]); L.new(s2.outputs[1], co.inputs[1]); L.new(s2.outputs[2], co.inputs[2])
    sb = new("ShaderNodeVectorMath", name+"Sub", operation='SUBTRACT'); L.new(co.outputs[0], sb.inputs[0]); sb.inputs[1].default_value = c
    dv = new("ShaderNodeVectorMath", name+"Div", operation='DIVIDE'); L.new(sb.outputs[0], dv.inputs[0]); dv.inputs[1].default_value = r
    ln = new("ShaderNodeVectorMath", name+"Len", operation='LENGTH'); L.new(dv.outputs[0], ln.inputs[0])
    x = new("ShaderNodeMapRange", name+"R", interpolation_type='SMOOTHSTEP'); L.new(ln.outputs["Value"], x.inputs[0])
    for i, v in enumerate((0, 1, 1, 0)): x.inputs[i+1].default_value = v
    return x.outputs[0]
c = mult("Warm", base, 1.0, (0.96, 0.91, 0.87))                                                   # 白すぎる肌を、少し落ち着いた色へ
c = mult("Mottle", c, rng("MottleR", noise("MottleN", 38), 0.38, 0.66, 0.0, 0.45), (0.95, 0.84, 0.81))   # ゆるい赤みのむら
c = mult("Blotch", c, rng("BlotchR", noise("BlotchN", 190), 0.45, 0.68, 0.0, 0.30), (0.94, 0.86, 0.83))
c = mult("Pore", c, rng("PoreR", noise("PoreN", 900, 1.0), 0.50, 0.70, 0.0, 0.30), (0.90, 0.83, 0.79))
for nm, ce, r, tint in (("Cheek", (0.040, -0.128, 1.513), (0.030, 0.045, 0.024), (0.99, 0.87, 0.85)),
                        ("Nose", (0.0, -0.166, 1.516), (0.013, 0.016, 0.012), (0.98, 0.90, 0.88)),
                        ("Chin", (0.0, -0.145, 1.462), (0.018, 0.022, 0.013), (0.99, 0.94, 0.92)),
                        ("UnderEye", (0.029, -0.136, 1.530), (0.020, 0.022, 0.007), (0.93, 0.84, 0.84))):
    c = mult(nm+"Mix", c, blob(nm, ce, r), tint)
L.new(c, bsdf.inputs["Base Color"])
for nm in ("MkShadowMix", "MkShadow2Mix"):                                                       # 青紫のアイシャドウを、肌になじむ茶へ
    [s for s in N[nm].inputs if s.enabled][2].default_value = (0.56, 0.36, 0.29, 1) if nm == "MkShadowMix" else (0.40, 0.23, 0.18, 1)
tz = math("TZone", 'MAXIMUM', blob("TNose", (0, -0.155, 1.522), (0.014, 0.03, 0.026)), blob("TFore", (0, -0.13, 1.585), (0.045, 0.05, 0.03)))
rough = math("Rough", 'SUBTRACT', rng("RoughR", noise("RoughN", 260), 0.35, 0.65, 0.46, 0.60), math("TZoneK", 'MULTIPLY', tz, 0.10))
L.new(rough, bsdf.inputs["Roughness"])
hgt = math("Hgt", 'ADD', math("HgtA", 'MULTIPLY', noise("HgtFine", 1100, 2.0), 0.6), math("HgtB", 'MULTIPLY', noise("HgtMid", 320, 2.0), 0.9))
bp = new("ShaderNodeBump", "Bump"); bp.inputs["Strength"].default_value = 1.0; bp.inputs["Distance"].default_value = 0.00013; L.new(hgt, bp.inputs["Height"]); L.new(bp.outputs[0], bsdf.inputs["Normal"])

# ── 2) 目のノード：虹彩の筋 ──
et = bpy.data.materials["Eye"].node_tree
for x in [x for x in et.nodes if x.name.startswith("Real")]: et.nodes.remove(x)
hl = et.nodes["HlMix"]; a_in = [s for s in hl.inputs if s.enabled][1]; ramp = et.nodes["IrisRamp"].outputs["Color"]
d = et.nodes["Vector Math"].outputs["Vector"]                       # 目の中心から見た向き
def en(t, n, **kw):
    x = et.nodes.new(t); x.name = "Real"+n
    for k, v in kw.items(): setattr(x, k, v)
    return x
s = en("ShaderNodeSeparateXYZ", "S"); et.links.new(d, s.inputs[0])
at = en("ShaderNodeMath", "Ang", operation='ARCTAN2'); et.links.new(s.outputs[0], at.inputs[0]); et.links.new(s.outputs[2], at.inputs[1])
no = en("ShaderNodeTexNoise", "Fib", noise_dimensions='1D'); et.links.new(at.outputs[0], no.inputs["W"]); no.inputs["Scale"].default_value = 11; no.inputs["Detail"].default_value = 3
mr = en("ShaderNodeMapRange", "FibR"); et.links.new(no.outputs[0], mr.inputs[0])
for i, v in enumerate((0.35, 0.65, 0.55, 1.5)): mr.inputs[i+1].default_value = v
sat = en("ShaderNodeSeparateColor", "Sat", mode='HSV'); et.links.new(ramp, sat.inputs[0])      # 色のある所（虹彩）だけに効かせる
k = en("ShaderNodeMapRange", "SatR"); et.links.new(sat.outputs[1], k.inputs[0])
for i, v in enumerate((0.15, 0.4, 0, 1)): k.inputs[i+1].default_value = v
mm = en("ShaderNodeMix", "Mul", data_type='RGBA', blend_type='MULTIPLY'); q = [z for z in mm.inputs if z.enabled]
et.links.new(k.outputs[0], q[0]); et.links.new(ramp, q[1]); et.links.new(mr.outputs[0], q[2]); et.links.new(next(z for z in mm.outputs if z.enabled), a_in)

# ── 3) 体の写しを作って焼く（書き出しと同じ形・同じ UV） ──
old = (rig.data.pose_position, sc.render.engine)
rig.data.pose_position = 'REST'; bpy.context.view_layer.update()
src = bpy.data.objects["Girl_Body"]
o = bpy.data.objects.get("X_RealBake")
if o: bpy.data.objects.remove(o, do_unlink=True)
o = src.copy(); o.data = src.data.copy(); o.name = "X_RealBake"; sc.collection.objects.link(o); o.hide_viewport = o.hide_render = False
for m in [m for m in o.modifiers if m.type != 'ARMATURE']: o.modifiers.remove(m)
gi = o.vertex_groups["body"].index
bm = bmesh.new(); bm.from_mesh(o.data); dl = bm.verts.layers.deform.verify()
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[dl].get(gi, 0.0) <= 0.5], context='VERTS'); bm.to_mesh(o.data); bm.free()
kbs = o.data.shape_keys.key_blocks
for kb in kbs:
    if kb.name.startswith("exp-"): kb.driver_remove("value"); kb.value = 0
bpy.context.view_layer.update()
e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); co = np.zeros(len(m.vertices)*3); m.vertices.foreach_get("co", co); e.to_mesh_clear()
o.shape_key_clear(); o.data.vertices.foreach_set("co", co); o.data.update()
names = [s.name for s in o.material_slots]
uvd = o.data.uv_layers.active.data
idx = names.index("Eye"); ls = [l for p in o.data.polygons if p.material_index == idx for l in p.loop_indices]
U = np.array([uvd[l].uv[:] for l in ls]); lo, hi = U.min(0), U.max(0)
for l, u in zip(ls, U): uvd[l].uv = 0.04+0.92*(u-lo)/(hi-lo)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
def img(name, w, h, data=False):
    i = bpy.data.images.get(name)
    if i: bpy.data.images.remove(i)
    i = bpy.data.images.new(name, w, h, alpha=False)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i
def save(i, name): i.filepath_raw = OUT+name+".png"; i.file_format = 'PNG'; i.save()
dummy = img("real_dummy", 16, 16)
SK = ("Skin", "Lips", "MouthInner", "Teeth", "Tongue")
def bake(targets, **kw):
    tmp = []
    for s_ in o.material_slots:
        t = s_.material.node_tree; x = t.nodes.new("ShaderNodeTexImage"); x.image = targets.get(s_.material.name, dummy); t.nodes.active = x; tmp.append((t, x))
    for z in bpy.context.view_layer.objects: z.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(margin=12, use_clear=True, **kw)
    for t, x in tmp: t.nodes.remove(x)
sk = img("real_skin", 2048, 2048); ey = img("real_eye", 1024, 1024); bake({**{n_: sk for n_ in SK}, "Eye": ey}, type='DIFFUSE', pass_filter={'COLOR'}); save(sk, "skin"); save(ey, "eye")
nm = img("real_skin_n", 2048, 2048, True); bake({n_: nm for n_ in SK}, type='NORMAL'); save(nm, "skin_n")
ro = img("real_skin_r", 2048, 2048, True); bake({n_: ro for n_ in SK}, type='ROUGHNESS'); ro.scale(1024, 1024); save(ro, "skin_r")
bpy.data.objects.remove(o, do_unlink=True)
rig.data.pose_position, sc.render.engine = old

# ── 4) 髪：UV は横が頭のまわり（約 70cm）、縦が毛の流れ ──
W, H = 2048, 1024; R = np.random.default_rng(7)
def n1(cells):                             # つなぎ目のない 1 次元のむら
    a = R.random(cells); x = np.arange(W*2)/(W*2)*cells; i = x.astype(int); f = x-i; f = f*f*(3-2*f); return a[i % cells]*(1-f)+a[(i+1) % cells]*f
u, v = np.meshgrid(np.arange(W)/W, np.arange(H)/H)
def lines(cells, amp, ph):
    w = u+amp*np.sin(v*7+ph)+amp*0.5*np.sin(v*17+u*40+ph); t = n1(cells); return t[(np.floor((w % 1)*W*2)).astype(int) % (W*2)]
h = 0.45*lines(60, .002, 0)+0.35*lines(190, .0015, 1)+0.30*lines(480, .001, 2)+0.18*lines(900, .0006, 3); h = (h-h.mean())/h.std()
fine = lines(700, .001, 4)
g = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*0.5
nx = np.clip(-g*0.38, -0.6, 0.6); nz = np.sqrt(1-nx*nx)
def arr(name, a, data=False):
    i = img(name, a.shape[1], a.shape[0], data); q_ = np.ones((*a.shape[:2], 4), np.float32); q_[..., :a.shape[2]] = a; i.pixels.foreach_set(q_.ravel()); save(i, name.replace("real_", ""))
arr("real_hair_n", np.dstack((nx*.5+.5, np.full_like(nx, .5), nz*.5+.5)), True)
k_ = np.clip(0.85+0.22*h+0.25*(fine-.5), 0.35, 1.7)[..., None]
arr("real_hair", np.clip(np.array((0.130, 0.108, 0.100))*k_, 0, 1))
arr("real_hair_r", np.repeat(np.clip(0.54-0.05*h+0.10*(fine-.5), 0.40, 0.72)[..., None], 3, 2), True)

# ── 5) ゲームの素材の並び（目・まつ毛・歯・口／髪・眉）にまとめる ──
E = os.path.dirname(OUT.rstrip("\\"))+"\\"
def rd(p, size=None):
    i = bpy.data.images.load(p, check_existing=False); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'CHANNEL_PACKED'
    if size: i.scale(*size)
    w, h_ = i.size; a = np.empty(w*h_*4, np.float32); i.pixels.foreach_get(a); bpy.data.images.remove(i); return a.reshape(h_, w, 4)
def wr(a, name, alpha=False):
    i = bpy.data.images.new("tmp_"+name, a.shape[1], a.shape[0], alpha=alpha); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'CHANNEL_PACKED'
    i.pixels.foreach_set(a.astype(np.float32).ravel()); i.filepath_raw = OUT+name+".png"; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)
A = rd(E+"X_EyeLash.png", (4096, 2048)); A[:, 2048:, :3] = (0.075, 0.06, 0.055); A[1434:, 2048:, 3] = 0; A[:1024, :1024] = rd(OUT+"eye.png"); A[:1024, :1024, 3] = 1; wr(A, "a_eyelash", True)
r = np.ones((256, 512, 4), np.float32); r[..., :3] = 0.8; r[:128, :128, :3] = 0.07; r[128:, :128, :3] = 0.3; wr(r, "a_eyelash_r")
O = rd(E+"X_HairBrows.png", (4096, 1024)); O[:, :2048, :3] = rd(OUT+"hair.png")[..., :3]
g3 = np.random.default_rng(3); step = lambda c_: g3.random(c_+1)[np.linspace(0, c_, 2048, endpoint=False).astype(int)]
cut = 0.632+0.020*(0.55*step(230)+0.45*step(700))**1.6                     # 前髪の先を、毛束ごとに不ぞろいに
O[:, :2048, 3][(np.arange(2048)[None, :]/2048 < 100/360) & (((np.arange(1024)+.5)/1024)[:, None] < cut[None, :])] = 0; O[:16, :2048, 3] = 0          # 毛先の下のふちに残る不透明な線（横向きの細い線に見える）を消す
wr(O, "a_hair", True)
n_ = np.ones((1024, 4096, 4), np.float32); n_[..., :3] = (.5, .5, 1); n_[:, :2048] = rd(OUT+"hair_n.png"); wr(n_, "a_hair_n")
q2 = np.ones((1024, 4096, 4), np.float32); q2[..., :3] = .75; q2[:, :2048] = rd(OUT+"hair_r.png"); wr(q2, "a_hair_r")
print("done", sorted(os.listdir(OUT)))
