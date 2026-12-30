# 5 人目（ワンピース 2）の眉（Girl_Brows）を、今の顔の肌に貼り直す（Blender の中で exec する。何度流してもよい）。
#   set_idol_face_onepiece2.py の眉の部分を取り出したもの（MPFB で顔を作り直したので、顔の手直しのキーを足す set_idol_face は流さない）。
#   UV の u（内 0 → 外 1）と v（下 0・上 1）から、高さ・太さ・長さを決めて、肌の上に貼る。高さは目の骨（leftEye）から。
#   眉の表情のキー（驚き・笑顔・まばたき・やすらぎ・怒り・悲しみ）も同じだけ動かす。眉は肌に描くものなので、影は落とさない
import bpy, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
BROW_DZ = globals().get("BROW_DZ", 0.0130)       # 0.045 では眉が高く、まぶたとのあいだが広すぎた（0.0185 でもまだ高かった）
BROW_ARCH = globals().get("BROW_ARCH", 0.0035)
BROW_TH = globals().get("BROW_TH", (0.0060, 0.0066, 0.0020)); BROW_LEN = globals().get("BROW_LEN", 1.38)   # 0.88・1.05・1.18 では短かった
BROW_X0 = globals().get("BROW_X0", 0.0080)       # 眉頭の位置（顔のまん中から。元は 11.5mm。まん中へ寄せる）
BROW_GAP = 0.0006                        # 肌から浮かせる量（1.8mm 浮かせたら、眉の下に影が出て、斜めから見ると眉尻が離れた）
ob = bpy.data.objects["Girl_Body"]; kb = ob.data.shape_keys.key_blocks
rig = bpy.data.objects["Girl_Rig"]
def body_world():
    """今のシェイプキーで混ぜた体の頂点（基本の姿勢・細分化なし・ワールド座標）"""
    mods = [m for m in ob.modifiers if m.type in ("SUBSURF", "MASK")]; st = [m.show_viewport for m in mods]
    for m in mods: m.show_viewport = False
    pp = rig.data.pose_position; rig.data.pose_position = "REST"; bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    a = np.zeros(len(m.vertices)*3); m.vertices.foreach_get("co", a); e.to_mesh_clear()
    for m_, s in zip(mods, st): m_.show_viewport = s
    rig.data.pose_position = pp; bpy.context.view_layer.update()
    M = np.array(ob.matrix_world); return a.reshape(-1, 3)@M[:3, :3].T+M[:3, 3]

def ss(t): t = np.clip(t, 0, 1); return t*t*(3-2*t)

# 目の玉（動かさない・まつ毛の追従にも使わない頂点）
EXCL = set()
for g in ("helper-l-eye", "helper-r-eye", "HelperGeometry"):
    vg = ob.vertex_groups.get(g)
    if vg:
        gi = vg.index; EXCL |= {v.index for v in ob.data.vertices if any(x.group == gi and x.weight > 0.5 for x in v.groups)}
# 見えている肌（体の MASK と同じ "body" の頂点）。補助メッシュ（まつ毛・髪・タイツ用の殻）は眉を貼る面に入れない
_gb = ob.vertex_groups["body"].index
SKIN = {v.index for v in ob.data.vertices if any(x.group == _gb and x.weight > 0 for x in v.groups)}-EXCL
_e = rig.data.bones["leftEye"].head_local; cz = _e.z
Bb = body_world()
# 4. 眉
#   肌だけに当てる（補助メッシュには頭を 1cm ほど外から包む殻や、まぶたの前に出るまつ毛用の面があり、それに当てると眉が浮いた）
bvh = BVHTree.FromPolygons([Vector(p) for p in Bb], [tuple(p.vertices) for p in ob.data.polygons if all(i in SKIN for i in p.vertices)])
br = bpy.data.objects["Girl_Brows"]; me = br.data; M = br.matrix_world; Mi = M.inverted().to_3x3()
uvl = me.uv_layers.active; uv = {}
for l in me.loops: uv[l.vertex_index] = uvl.data[l.index].uv.copy()
XO = [11.5, 14.2, 16.9, 21.3, 25.8, 30.3, 34.9, 39.4, 43.9, 48.5, 53.0]     # 元の眉の頂点の横位置（mm。u = 0, 0.1, … 1）
basis = me.shape_keys.key_blocks["Basis"]
Dv = []
for i, kd_ in enumerate(basis.data):
    p = M@kd_.co; s = 1 if p.x > 0 else -1
    u = uv[i].x; xo = np.interp(u, np.linspace(0, 1, 11), XO); t = (xo-11.5)/41.5
    xn = BROW_X0+(xo-11.5)*BROW_LEN/1000
    bot = cz+BROW_DZ+BROW_ARCH*math.sin(math.pi*t*0.85)-0.0015*float(ss((t-0.75)/0.25))     # 眉尻は少し下げる
    th = BROW_TH[0]+(BROW_TH[1]-BROW_TH[0])*float(ss(t/0.4))-(BROW_TH[1]-BROW_TH[2])*float(ss((t-0.45)/0.55))
    z = bot+(th if uv[i].y > 0.5 else 0.0)
    h = bvh.ray_cast(Vector((s*xn, -1, z)), Vector((0, 1, 0)))
    q = h[0]+h[1]*BROW_GAP if h[0] else Vector((s*xn, p.y, z))
    Dv.append(Mi@(q-p))
for kbk in me.shape_keys.key_blocks:               # 表情のキー（驚き・笑顔）も同じだけ動かす
    for i, d in enumerate(Dv): kbk.data[i].co += d
me.update(); br.visible_shadow = False
print("brows placed")
