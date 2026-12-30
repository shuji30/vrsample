# 女の子の VRM を、ゲームの仕様（docs/girl-blender.md の 4）に合わせるための共通の部品（Blender の中で exec して使う）。
#   各子の書き出しスクリプト（export_vrm_*.py）が、決まった所で呼ぶ：
#     1) 骨組みを編集できるうちに   add_skirt_bones(rig, ["Knit_Skirt"])        スカートの骨（揺れもの）を足す
#     2) 写し（X_*）を作ったあと    reweight_skirt(x, geo) / decimate(x, ratio) / join([...], "X_Outfit")
#     3) 色を焼いたあと             rebake_atlas(...)（まとめたメッシュの材質を 1 枚の画像へ） / tile_atlas(...)（画像を並べて 1 枚に）
#     4) VRM の設定のとき           setup_springs(rig, ...)                      髪とスカートの揺れもの・コライダー
#   使い方：exec(open(r"...\blender\common\vrm_light.py", encoding="utf-8").read(), globals())
import bpy, math
import numpy as np
from mathutils import Vector

# スカートの骨：前・横・後ろの左右 6 本。ゲーム（src/character.js）は名前で探す（skirt、根もとの前は front・横は side）
SKIRT_CHAINS = (("Front_L", 30), ("Front_R", -30), ("Side_L", 90), ("Side_R", -90), ("Back_L", 150), ("Back_R", -150))
SKIRT_T = (0.1, 0.4, 0.7, 1.0)      # 骨の節（スカートの上 0 〜 すそ 1）。上の 1 割は腰に付けたまま


def _ss(x):
    x = min(max(x, 0.0), 1.0); return x*x*(3-2*x)


def _edit_rig(rig, fn):
    vl = bpy.context.view_layer
    for o in vl.objects: o.select_set(False)
    hid = (rig.hide_viewport, rig.hide_get()); rig.hide_viewport = False; rig.hide_set(False)
    rig.select_set(True); vl.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    fn(rig.data.edit_bones)
    bpy.ops.object.mode_set(mode='OBJECT'); rig.hide_viewport = hid[0]; rig.hide_set(hid[1])


def skirt_geo(rig, skirt_names):
    """スカート（複数の物でもよい）の形：腰の中心・上とすその高さ・頂点の角度と半径"""
    objs = [bpy.data.objects[n] for n in skirt_names if n in bpy.data.objects and not bpy.data.objects[n].hide_viewport]
    if not objs: return None
    P = np.array([tuple(o.matrix_world @ v.co) for o in objs for v in o.data.vertices])
    h = rig.data.bones["hips"].head_local
    g = dict(cx=float(h.x), cy=float(h.y), ztop=float(P[:, 2].max()), zhem=float(P[:, 2].min()))
    g["ang"] = np.degrees(np.arctan2(P[:, 0]-g["cx"], -(P[:, 1]-g["cy"]))); g["rad"] = np.hypot(P[:, 0]-g["cx"], P[:, 1]-g["cy"]); g["P"] = P
    return g


def add_skirt_bones(rig, skirt_names, chains=SKIRT_CHAINS, ts=SKIRT_T):
    """スカートの外側の面に沿って、腰の骨の子のチェーンを作る（Skirt_<名前>_01..）。すでにあれば作らない。形（geo）を返す"""
    g = skirt_geo(rig, skirt_names)
    if g is None: return None
    def ring(a, t):
        z = g["ztop"]+(g["zhem"]-g["ztop"])*t
        m = (np.abs((g["ang"]-a+180) % 360-180) < 20) & (np.abs(g["P"][:, 2]-z) < 0.03)
        r = float(np.percentile(g["rad"][m], 80)) if m.any() else float(g["rad"].mean())
        return Vector((g["cx"]+r*math.sin(math.radians(a)), g["cy"]-r*math.cos(math.radians(a)), z))
    if "Skirt_%s_01" % chains[0][0] not in rig.data.bones:
        def mk(eb):
            for nm, a in chains:
                pts = [ring(a, t) for t in ts]; pts.append(pts[-1]+(pts[-1]-pts[-2]).normalized()*0.04)
                par = eb["hips"]
                for k in range(len(pts)-1):
                    b = eb.new("Skirt_%s_%02d" % (nm, k+1)); b.head = pts[k]; b.tail = pts[k+1]; b.parent = par; b.use_connect = k > 0; par = b
        _edit_rig(rig, mk)
    g["chains"] = chains; g["ts"] = ts
    return g


def reweight_skirt(xs, g, spring=0.3, thigh=0.96):
    """スカートの写しの重み：腰と左右の腿で分け合い（すそ側ほど腿。すそで thigh）、そこへスカートの骨を混ぜる（すそで spring）。
    腿の重みが大きいので、ゲームは座っても腰へ移さない（src/character.js の relaxSkirtWeights）"""
    chains, ts = g["chains"], g["ts"]; ca = [a for _, a in chains]
    for gr in list(xs.vertex_groups): xs.vertex_groups.remove(gr)
    G = {}
    def grp(nm): return G.setdefault(nm, xs.vertex_groups.new(name=nm))
    for v in xs.data.vertices:
        p = xs.matrix_world @ v.co
        t = min(max((g["ztop"]-p.z)/(g["ztop"]-g["zhem"]), 0.0), 1.0)
        a = math.degrees(math.atan2(p.x-g["cx"], -(p.y-g["cy"])))
        d = sorted(((abs((a-c+180) % 360-180), i) for i, c in enumerate(ca)))[:2]
        wa = d[1][0]/(d[0][0]+d[1][0]+1e-9)
        seg = min(len(ts)-2, max(0, int((t-ts[0])/(ts[-1]-ts[0])*(len(ts)-1))))
        s = spring*_ss((t-ts[0])/0.5); L = thigh*_ss(t); u = _ss((p.x-g["cx"]+0.05)/0.10)
        W = {"hips": (1-s)*(1-L), "leftUpperLeg": (1-s)*L*u, "rightUpperLeg": (1-s)*L*(1-u),
             "Skirt_%s_%02d" % (chains[d[0][1]][0], seg+1): s*wa, "Skirt_%s_%02d" % (chains[d[1][1]][0], seg+1): s*(1-wa)}
        top = sorted(W.items(), key=lambda kv: -kv[1])[:4]; tot = sum(w for _, w in top)
        for nm, w in top:
            if w > 1e-4: grp(nm).add([v.index], w/tot, 'REPLACE')
    print("skirt reweighted:", xs.name, len(xs.data.vertices), "verts")


def join(objs, name):
    """物をまとめる（最初の物のシェイプキーが残り、ほかは名前でそろう）"""
    vl = bpy.context.view_layer
    for o in vl.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    vl.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    j = vl.objects.active; j.name = name; j.data.name = name
    return j


def decimate(o, ratio):
    """三角形を ratio 倍に減らす（シェイプキーの無い物だけ。形の重みはそのまま残る）"""
    if ratio >= 1 or o.data.shape_keys: return
    n0 = len(o.data.polygons)
    m = o.modifiers.new("Dec", 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    vl = bpy.context.view_layer
    for x in vl.objects: x.select_set(False)
    o.select_set(True); vl.objects.active = o
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0); bpy.ops.object.modifier_apply(modifier=m.name)
    print("decimate:", o.name, n0, "->", len(o.data.polygons))


def _px(im):
    w, h = im.size; a = np.empty(w*h*4, dtype=np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, 4)


def _resize(a, w, h):
    """最近傍で拡大縮小（numpy だけで）"""
    H, W = a.shape[:2]; ys = (np.arange(h)*H/h).astype(int); xs = (np.arange(w)*W/w).astype(int)
    return a[ys][:, xs]


def new_image(name, arr, out_dir):
    h, w = arr.shape[:2]; im = bpy.data.images.get(name)
    if im: bpy.data.images.remove(im)
    im = bpy.data.images.new(name, w, h, alpha=True); im.pixels.foreach_set(arr.astype(np.float32).ravel())
    im.filepath_raw = out_dir+name+".png"; im.file_format = 'PNG'; im.save(); return im


def tile_atlas(obj, cells, size, name, out_dir, texmat, cutout=False):
    """1 つの物の、材質ごとに画像いっぱいに UV が広がっている面（目・まつ毛・唇など）を、1 枚の画像に並べてまとめる。
    cells：[(材質の名前の並び, 画像 or (r,g,b), (x0, y0, w, h)（画像の中の割合 0..1）)]。色だけの面は、その色の区画の真ん中の 1 点を指す。
    まとめた材質に置きかえ、使わなくなった材質の枠は消す。返り値は新しい材質"""
    W, H = size; A = np.zeros((H, W, 4), dtype=np.float32)
    uvl = obj.data.uv_layers.active or obj.data.uv_layers.new(name="UVMap"); uvd = uvl.data
    names = [s.material.name if s.material else "" for s in obj.material_slots]
    use = set()
    for mats, src, (x0, y0, w, h) in cells:
        X0, Y0, CW, CH = int(x0*W), int(y0*H), int(w*W), int(h*H)
        if isinstance(src, tuple): A[Y0:Y0+CH, X0:X0+CW] = (*src[:3], 1.0)
        else:
            a = _px(src)
            if a.shape[0] != CH or a.shape[1] != CW: a = _resize(a, CW, CH)
            A[Y0:Y0+CH, X0:X0+CW] = a
            if not cutout: A[Y0:Y0+CH, X0:X0+CW, 3] = 1.0
        idx = {k for k, nm in enumerate(names) if nm in mats}; use |= idx
        for p in obj.data.polygons:
            if p.material_index in idx:
                for l in p.loop_indices:
                    if isinstance(src, tuple): uvd[l].uv = (x0+w*0.5, y0+h*0.5)
                    else: uvd[l].uv = (x0+w*uvd[l].uv.x, y0+h*uvd[l].uv.y)
    im = new_image(name, A, out_dir); mt = texmat(name+"_M", im, cutout)
    first = min(use); keep = [k for k in range(len(names)) if k not in use or k == first]
    remap = {k: keep.index(k) for k in keep}
    for p in obj.data.polygons: p.material_index = remap[first] if p.material_index in use else remap[p.material_index]
    mats = [obj.material_slots[k].material for k in keep]; mats[remap[first]] = mt
    obj.data.materials.clear()
    for m in mats: obj.data.materials.append(m)
    return mt


def rebake_atlas(obj, size, name, out_dir, bake, image, texmat, merge, cutout=None, margin_uv=0.004):
    """まとめた物の材質（画像でも色だけでも）を、重ならない新しい UV に 1 枚の画像として焼き直す。
    元の UV は描画用（active_render）に残して画像を読ませ、焼く先は新しい UV。焼いたら新しい UV だけにする。
    cutout=None なら、透けを使っている材質があれば切りぬきにする"""
    me = obj.data
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    old = me.uv_layers.active; old.active_render = True
    for l in [l for l in me.uv_layers if l != old]: me.uv_layers.remove(l)
    old = me.uv_layers[0]; old.active_render = True
    atl = me.uv_layers.new(name="ATL"); me.uv_layers.active = atl
    vl = bpy.context.view_layer
    for x in vl.objects: x.select_set(False)
    obj.select_set(True); vl.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(island_margin=margin_uv*10); bpy.ops.object.mode_set(mode='OBJECT')
    mats = [s.name for s in obj.material_slots]
    def uses_alpha(mt):
        b = next((x for x in mt.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None) if mt and mt.use_nodes else None
        return bool(b and (b.inputs["Alpha"].is_linked or b.inputs["Alpha"].default_value < 0.999))
    if cutout is None: cutout = any(uses_alpha(s.material) for s in obj.material_slots)
    ci = image("bake_"+name, size); bake(obj, {nm: ci for nm in mats})
    ai = None
    if cutout: ai = image("bake_"+name+"_a", size, True); bake(obj, {nm: ai for nm in mats}, alpha=True)
    merge(ci, ai, out_dir+name+".png")
    # 新しい UV だけにする（UV を写してから古い層を消す）
    a = np.zeros(len(atl.data)*2, dtype=np.float32); atl.data.foreach_get("uv", a)
    old.data.foreach_set("uv", a); me.uv_layers.remove(me.uv_layers["ATL"]); me.uv_layers.active = me.uv_layers[0]
    mt = texmat(name+"_M", ci, cutout)
    me.materials.clear(); me.materials.append(mt)
    for p in me.polygons: p.material_index = 0
    print("rebaked:", obj.name, len(mats), "materials ->", name, "cutout" if cutout else "opaque")
    return mt


def setup_springs(rig, hair_bones=("hairSwing", "hairSwingEnd"), chains=SKIRT_CHAINS, skirt_stiff=1.2, skirt_grav=0.05):
    """揺れもの（髪 1 本・スカートのチェーン）とコライダー（腰・腿＝脚、胸・肩＝体）を作り直す。
    コライダーの位置は骨の向きで（骨の根もとが原点、骨の向きが +Y）"""
    arm = rig.data; sb = arm.vrm_addon_extension.spring_bone1; rn = rig.name
    while len(sb.springs): bpy.ops.vrm.remove_spring_bone1_spring(armature_object_name=rn, spring_index=0)
    while len(sb.collider_groups): bpy.ops.vrm.remove_spring_bone1_collider_group(armature_object_name=rn, collider_group_index=0)
    while len(sb.colliders): bpy.ops.vrm.remove_spring_bone1_collider(armature_object_name=rn, collider_index=0)
    def collider(bone, r, tail=None, off=(0, 0, 0)):
        bpy.ops.vrm.add_spring_bone1_collider(armature_object_name=rn); c = sb.colliders[-1]; c.node.bone_name = bone
        ids = [it.identifier for it in c.bl_rna.properties["shape_type"].enum_items]; pick = lambda w: next(i for i in ids if i.lower() == w)
        if tail is None: c.shape_type = pick("sphere"); c.shape.sphere.offset = off; c.shape.sphere.radius = r
        else: c.shape_type = pick("capsule"); c.shape.capsule.offset = off; c.shape.capsule.tail = tail; c.shape.capsule.radius = r
        return c
    def cgroup(name, cols):
        bpy.ops.vrm.add_spring_bone1_collider_group(armature_object_name=rn); g = sb.collider_groups[-1]; g.vrm_name = name
        for c in cols: g.colliders.add().collider_uuid = c.uuid
        return g
    g_legs = cgroup("legs", [collider("hips", 0.09)]+[collider(s+"UpperLeg", 0.065, tail=(0, arm.bones[s+"UpperLeg"].length*0.95, 0)) for s in ("left", "right")])
    ch = "upperChest" if "upperChest" in arm.bones else "chest"
    g_body = cgroup("body", [collider(ch, 0.10, off=(0, 0.04, 0))]+[collider(s+"Shoulder", 0.045, tail=(0, arm.bones[s+"Shoulder"].length, 0)) for s in ("left", "right")])
    def spring(name, bones, groups, stiff, grav, drag, radius):
        bpy.ops.vrm.add_spring_bone1_spring(armature_object_name=rn); i = len(sb.springs)-1; sp = sb.springs[i]; sp.vrm_name = name
        for bn in bones:
            bpy.ops.vrm.add_spring_bone1_spring_joint(armature_object_name=rn, spring_index=i, guess_properties=False)
            j = sp.joints[-1]; j.node.bone_name = bn; j.hit_radius = radius; j.stiffness = stiff; j.gravity_power = grav; j.gravity_dir = (0, 0, -1); j.drag_force = drag
        for g in groups: sp.collider_groups.add().collider_group_uuid = g.uuid
    if all(b in arm.bones for b in hair_bones): spring("hair", hair_bones, (g_body,), 0.8, 0.35, 0.45, 0.02)
    n = 0
    for nm, _ in chains:
        bs = sorted(b.name for b in arm.bones if b.name.startswith("Skirt_%s_" % nm))
        if bs: spring("skirt_"+nm, bs, (g_legs,), skirt_stiff, skirt_grav, 0.5, 0.03); n += 1
    print("springs: hair", all(b in arm.bones for b in hair_bones), "skirt chains", n)
