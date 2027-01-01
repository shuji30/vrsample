# メリーゴーランド（回転台・柱・屋根・木馬）を、何もない所から組み立てて models/carousel.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_carousel.py -- models/carousel.glb [確認用の.blend]
# 実在の施設の形・名前は使わない。画像も配布データも使わない。木馬の体つきは、自作の馬（models/horse.glb、blender/horse/make_horse.py）を
# 跳ねる姿勢にして写し、たてがみ・尾・馬具は彫り物ふうに作り直す。
# 座標はゲームと同じ（+X 左・+Y 上・+Z 前、m）。src/carousel.js と合わせる所：
#   Body（動かない土台）・Rotor（回る）：原点は真ん中の地面。床の高さ 0.25・半径 3.2・屋根のふち 3.15・電球は半径 3.54、高さ 2.98
#   Horse_A・Horse_B（1 頭ぶん。棒つき）：原点は、棒が床を通る所。馬は 0.62 倍で、0.3 上・0.3 後ろ。鞍の上は 0.3 + 1.52 × 0.62
# 木馬の色（材質 Coat・Hair・Saddle）は、carousel.js が 1 頭ずつ変える。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *
HERE = os.path.dirname(os.path.abspath(__file__)); lin = lambda a, b, n: list(np.linspace(a, b, n))

mat('Coat', (0.8, 0.8, 0.8), 0.28); mat('Hair', (0.8, 0.8, 0.8), 0.35); mat('Saddle', (0.8, 0.8, 0.8), 0.4)
mat('Gold', (0.80, 0.52, 0.16), 0.24, 1.0); mat('GoldPaint', (0.66, 0.40, 0.09), 0.34, 0.6); mat('Brass', (0.80, 0.56, 0.22), 0.18, 1.0)
mat('Red', (0.42, 0.018, 0.022), 0.45); mat('RedCloth', (0.45, 0.022, 0.026), 0.8, two=True); mat('CreamCloth', (0.80, 0.71, 0.55), 0.8, two=True)
mat('Cream', (0.80, 0.72, 0.57), 0.45); mat('Blue', (0.035, 0.10, 0.26), 0.45); mat('Eye', (0.012, 0.008, 0.006), 0.08); mat('Hoof', (0.05, 0.035, 0.025), 0.4)
mat('Board', (0.28, 0.15, 0.065), 0.55); mat('BoardB', (0.22, 0.112, 0.048), 0.55); mat('Under', (0.02, 0.014, 0.01), 0.9); mat('Stone', (0.33, 0.31, 0.29), 0.95)
mat('MirrorGlass', (0.78, 0.82, 0.86), 0.07, 1.0); mat('Lamp', (0.95, 0.86, 0.66), 0.3, emit=(1, 0.82, 0.5)); mat('Gem', (0.35, 0.01, 0.03), 0.1)
up = Vector((0, 1, 0)); pol = lambda r, a, y: Vector((r * math.cos(a), y, r * math.sin(a)))

# ======== 木馬 ========
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, '..', '..', 'models', 'horse.glb'))
HORSE = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Horse')]; RIG = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
if RIG.animation_data: RIG.animation_data_clear()
REST = {b.name: b.matrix_basis.copy() for b in RIG.pose.bones}
S = 0.62; OFF = Vector((0, 0.3, -0.3)); T = lambda p: Vector(p) * S + OFF
def pose(table):
    for b in RIG.pose.bones: b.matrix_basis = REST[b.name]
    for name, deg in table:      # 左右の軸のまわり。+ で後ろへ
        bpy.context.view_layer.update(); b = RIG.pose.bones[name]; h = RIG.matrix_world @ b.head
        M = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ Matrix.Translation(-h); b.matrix = RIG.matrix_world.inverted() @ M @ RIG.matrix_world @ b.matrix
    if table: RIG.pose.bones['tail'].scale = (0.22, 0.22, 0.22)      # 尾の芯は縮めて、彫り物の尾の付け根に隠す
    bpy.context.view_layer.update()
def posed(name):
    o = bpy.data.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get()); me = o.to_mesh(); W = o.matrix_world
    V = [W @ v.co for v in me.vertices]; F = [tuple(p.vertices) for p in me.polygons]; o.to_mesh_clear(); return [Vector((v.x, v.z, -v.y)) for v in V], F
def ease(V, F):
    # 後ろ脚を後ろへ引くと、尻の下の皮が折れ重なって黒いしわになるので、そこだけならす
    P = np.array([tuple(v) for v in V]); E = np.array(list({(min(a, b), max(a, b)) for f in F for a, b in zip(f, f[1:] + f[:1])})); ss = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    w = ss((-0.60 - P[:, 2]) / 0.12) * ss((P[:, 1] - 0.80) / 0.08) * ss((1.24 - P[:, 1]) / 0.14); n = np.bincount(E.ravel(), minlength=len(P))
    for _ in range(40):
        s = np.zeros_like(P); np.add.at(s, E[:, 0], P[E[:, 1]]); np.add.at(s, E[:, 1], P[E[:, 0]]); P += (w * 0.6)[:, None] * (s / np.maximum(n, 1)[:, None] - P)
    return [Vector(p) for p in P.tolist()]
def put(name, material, group, ratio=1.0, grow=0.0):
    import bmesh; V, F = posed(name); V = ease(V, F) if name == 'HorseBody' else V; V = [v + Vector((v.x, v.y - 1.12, 0)).normalized() * grow for v in V]; o = add([T(v) for v in V], F, material, group); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4); bm.to_mesh(o.data); bm.free()      # 面の表裏は、もとの馬のまま
    if ratio < 1:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier=m.name)
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    return o
def horse(g, table):
    pose(table); V, F = posed('HorseBody'); tree = BVHTree.FromPolygons(V, F)
    jt = lambda n: (lambda h: Vector((h.x, h.z, -h.y)))(RIG.matrix_world @ RIG.pose.bones[n].head)
    def cast(o, d):
        p = tree.ray_cast(Vector(o), Vector(d).normalized())[0]
        return p
    put('HorseBody', 'Coat', g, 0.22); put('HorseHooves', 'Hoof', g, 0.5); put('HorseEyes', 'Eye', g, 0.16); put('HorseLids', 'Coat', g, 0.16)
    tb = lambda pts, r, m, **k: tube([T(p) for p in pts], (lambda t: r(t) * S) if callable(r) else r * S, m, group=g, **k)
    # たてがみ：首の上の線から、左（外側）へ波打って流れる房
    a, b, c = jt('neck'), jt('neck2'), jt('head'); axis_ = spline([a - (b - a) * 0.15, a, b, c, c + (c - b) * 0.12], 40); crest = []
    for i in range(2, 38):
        t = (axis_[i + 1] - axis_[i - 1]).normalized(); n = Vector((0, t.z, -t.y)); n = n if n.y > 0 else -n; p = cast(axis_[i] + n * 0.9, -n)
        if p: crest.append((p, n, t))
    N = 24
    for k in range(N):
        p, n, t = crest[int(1 + (len(crest) - 3) * k / (N - 1))]; L = 0.40 + 0.08 * math.sin(k * 2.3); pts = [p - Vector((0.035, 0, 0)) - n * 0.02, p + n * 0.022 + Vector((0.01, 0, 0))]
        for j, f in enumerate((0.16, 0.36, 0.58, 0.80, 1.0)):
            q = p - n * L * f + t * (0.05 * math.sin(f * 5.5 + k) - 0.10 * f); h = cast(q + Vector((0.7, 0, 0)), (-1, 0, 0)); pts.append(Vector(((h.x if h and h.x > 0 else 0.10) + 0.016 + 0.022 * f * (1 + 0.6 * math.sin(k * 1.7)), q.y, q.z)))
        for d in (-1, 0, 1): tb(spline([q + t * 0.027 * d * (1 - 0.45 * i / 6) + Vector((0.006 * (1 - abs(d)), 0, 0)) for i, q in enumerate(pts)], 10), lambda u: 0.019 * (1 - u) ** 0.45 + 0.003, 'Hair', seg=5)
        tb(spline([p + Vector((-0.05, 0, 0)) - n * 0.03, p + n * 0.030, p + n * 0.040 + t * 0.03, p + Vector((0.05, 0, 0)) - n * 0.005 + t * 0.05], 6), lambda u: 0.026 - 0.012 * abs(u * 2 - 1), 'Hair', seg=5)
    p, n, t = crest[-1]
    for d in (-1, 0, 1):      # 前髪
        q = [p + Vector((d * 0.02, 0, 0))] + [Vector((d * (0.02 + 0.02 * f), p.y + 0.03 - 0.19 * f * f, p.z + 0.07 + 0.16 * f)) for f in (0.0, 0.35, 0.7, 1.0)]; r = []
        for w in q: h = cast(w + Vector((0, 0.35, 0.35)), (0, -1, -1)); r.append(h + Vector((0, 0.014, 0.014)) if h else w)
        tb(spline(r, 12), lambda u: 0.020 * (1 - u) ** 0.5 + 0.004, 'Hair', seg=6)
    # 尾：高く上げて、大きく波打たせる
    z = jt('tail'); tail = [z + Vector(p) for p in ((0, -0.02, 0.05), (0, 0.06, -0.06), (0, 0.03, -0.20), (0, -0.15, -0.31), (0, -0.38, -0.33), (0, -0.60, -0.33), (0, -0.82, -0.40), (0, -1.00, -0.50), (0, -1.12, -0.63))]
    for k in range(34):      # 細い毛束を重ねる。長さを少しずつ変えて、先をばらけさせる
        a = k * 2.39996; rr = ((k + 0.5) / 34) ** 0.5; cut = 1 - 0.30 * ((k * 0.618) % 1); w = (0.15, 0.35, 0.70, 1.0, 1.15, 1.15, 1.0, 0.85, 0.75)
        pts = spline([p + Vector((math.cos(a) * 0.070, math.sin(a) * 0.030, math.sin(a) * 0.062)) * rr * v + Vector((0.022 * math.sin(i * 1.1 + k * 1.7), 0, 0.016 * math.sin(i * 1.4 + k))) * v for i, (p, v) in enumerate(zip(tail, w))], 24)
        pts = pts[:max(6, int(len(pts) * cut))]; tb(pts, lambda u: 0.021 * min(1, 0.45 + u * 3) * (1 - u) ** 0.5 + 0.003, 'Hair', seg=5)
    # 鞍・敷物・馬具
    put('HorseSaddleSeat', 'Saddle', g, 0.6); put('HorseSaddlePad', 'Red', g, 0.4)
    for s in 'LR': put('HorseSaddleFlap' + s, 'Saddle', g, 0.4); put('HorseSaddleLeather' + s, 'GoldPaint', g); put('HorseSaddleIron' + s, 'Gold', g); put('HorseHalterCheek' + s, 'GoldPaint', g); put('HorseHalterRing' + s, 'Gold', g, 0.5)
    put('HorseSaddleGirth', 'GoldPaint', g, 0.5, 0.016); put('HorseHalterNose', 'GoldPaint', g); put('HorseHalterThroat', 'GoldPaint', g)
    def strap(pts, m='Red', w=0.030):
        R = []
        for i, (p, n) in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized(); u = n.cross(t).normalized(); R.append([T(p + u * w * x + n * (0.016 if abs(x) < 0.99 else 0.0)) for x in (-1, -0.97, -0.5, 0.5, 0.97, 1)])
        o = skin(R, m, lambda i, j: 'GoldPaint' if j in (0, 1, 3, 4) else m, 40, g); mid = pts[len(pts) // 2]; nn = Vector((mid[1].x, -mid[1].z, mid[1].y)); k = min(o.data.polygons, key=lambda f: (f.center - Vector((T(mid[0]).x, -T(mid[0]).z, T(mid[0]).y))).length)
        if k.normal.dot(nn) < 0: o.data.flip_normals()
    def around(y, z0, deg0, deg1, n):
        out = []
        for d in lin(deg0, deg1, n):
            a = math.radians(d); v = Vector((math.sin(a), 0, math.cos(a))); c = Vector((0, y(d), z0)); h, nn, _, _ = tree.ray_cast(c + v * 1.5, -v)
            if h: out.append((h, nn if nn.dot(v) > 0 else -nn))
        return out
    chest = around(lambda d: 1.19 + 0.14 * (d / 100) ** 2, 0.20, -96, 96, 41); strap(chest)
    for i in range(4, 37, 4):
        p, n = chest[i]; big = i == 20; r = 0.046 if big else 0.024; lathe([(0.012 * S, r * S), (0.020 * S, r * S), (0.028 * S, r * 0.75 * S), (0.030 * S, 0)], 'Gold', T(p), n, 14, g); lathe([(0.028 * S, r * 0.5 * S), (0.040 * S, r * 0.3 * S), (0.043 * S, 0)], 'Gem', T(p), n, 10, g)
    for d in lin(-0.10, 0.10, 7): p = chest[20][0]; tb([p + Vector((d * 0.3, -0.03, 0.02)), p + Vector((d, -0.12 + abs(d) * 0.3, 0.012))], lambda u: 0.006 + 0.005 * u, 'Gold', seg=5)
    back = []
    for z_ in lin(-0.36, -0.80, 12):
        h, nn, _, _ = tree.ray_cast(Vector((0, 2.2, z_)), Vector((0, -1, 0)))
        if h: back.append((h, nn if nn.y > 0 else -nn))
    strap(back)
    for s in (-1, 1):      # 尻の飾りひも
        row = []
        for f in lin(0, 1, 16):
            h, nn, _, _ = tree.ray_cast(Vector((s * 1.2, 1.44 - 0.30 * math.sin(f * math.pi * 0.5) , -0.30 - 0.52 * f)), Vector((-s, 0, 0)))
            if h: row.append((h, nn if nn.x * s > 0 else -nn))
        if len(row) > 6: strap(row, w=0.020)
    # 手綱：口の輪から鞍の前へ
    for s in (-1, 1):
        V2, _ = posed('HorseHalterRing' + ('L' if s > 0 else 'R')); r0 = sum(V2, Vector()) / len(V2); w = (jt('neck') + jt('neck2')) / 2; h = cast(Vector((s * 1, w.y - 0.02, w.z)), (-s, 0, 0)); x = abs(h.x) if h else 0.15
        tb(spline([r0, Vector((s * (x + 0.035), w.y + 0.10, w.z + 0.14)), Vector((s * (x + 0.05), w.y - 0.02, w.z)), Vector((s * 0.09, 1.66, 0.36)), Vector((0, 1.66, 0.28))], 20), 0.009, 'Red', seg=6)
    h = cast((0, 2.4, 0.0), (0, -1, 0)); print('鞍の下の背', g, round(h.y, 3)); V3, _ = posed('HorseSaddleSeat'); print('鞍の上', round(max(v.y for v in V3 if abs(v.x) < 0.03 and abs(v.z + 0.02) < 0.05), 3))
    # 棒（ねじり模様の真ちゅう）：馬といっしょに上下する。下は床の下、上は天井の上まで
    def sec(y): tw = y * 26; return [Vector((math.cos(q) * (0.0225 + 0.0045 * math.cos(3 * (q - tw))), y, math.sin(q) * (0.0225 + 0.0045 * math.cos(3 * (q - tw))))) for q in np.linspace(0, TAU, 10)[:-1]]
    loft([sec(y) for y in lin(-0.165, 3.08, 80)], 'Brass', g, None)
    for y in (0.3 + 0.62 * 1.58,): lathe([(-0.03, 0.028), (-0.02, 0.042), (0.0, 0.046), (0.02, 0.042), (0.03, 0.028)], 'Gold', (0, y, 0), (0, 1, 0), 18, g)
LEGS = lambda a, b: [(f'frontUpper{a}', -62), (f'frontLower{a}', 100), (f'frontHoof{a}', 35), (f'frontUpper{b}', -28), (f'frontLower{b}', 82), (f'frontHoof{b}', 30), (f'hindUpper{a}', 19), (f'hindShank{a}', 12), (f'hindLower{a}', -6), (f'hindHoof{a}', 38), (f'hindUpper{b}', -6), (f'hindShank{b}', 22), (f'hindLower{b}', -26), (f'hindHoof{b}', 30)]
TAIL = [('tail', 50)]      # 尾の芯を、高く上げた尾の毛の中へ
horse('Horse_A', TAIL + [('neck', -12), ('neck2', -2), ('head', 20)] + LEGS('L', 'R')); horse('Horse_B', TAIL + [('neck', 7), ('neck2', 4), ('head', 8)] + LEGS('R', 'L'))
for o in HORSE + [RIG] + [o for o in bpy.data.objects if o.name.startswith('Icosphere')]: bpy.data.objects.remove(o, do_unlink=True)

# ======== 土台 ========
lathe([(0, 3.42), (0.07, 3.42), (0.09, 3.40), (0.09, 3.10)], 'Stone', (0, 0, 0), (0, 1, 0), 96); lathe([(0.088, 3.27), (0.100, 3.27), (0.100, 3.22), (0.088, 3.22)], 'Brass', (0, 0, 0), (0, 1, 0), 96)
for k in range(24): a = TAU * (k + 0.5) / 24; tube([pol(3.405, a, 0.0), pol(3.405, a, 0.0905), pol(3.30, a, 0.0915)], 0.004, 'Under', seg=4)

# ======== 回転台 ========
R = 'Rotor'; Y = 0.25; RY = 3.15; N = 72
lathe([(Y - 0.008, 0.6), (Y - 0.008, 3.12)], 'Under', (0, 0, 0), (0, 1, 0), 72, R); lathe([(0.11, 2.9), (0.11, 3.17)], 'Under', (0, 0, 0), (0, 1, 0), 72, R)
for k in range(N):
    a0, a1 = TAU * (k + 0.018) / N, TAU * (k + 0.982) / N
    facing_to(add([pol(r, a, Y) for r in lin(0.80, 3.10, 9) for a in (a0, a1)], grid_faces(9, 2), 'Board' if k % 2 else 'BoardB', R, smooth=False), (0, 1, 0))
for r in (1.35, 1.92, 2.98): lathe([(Y, r - 0.018), (Y + 0.004, r - 0.016), (Y + 0.004, r + 0.016), (Y, r + 0.018)], 'Brass', (0, 0, 0), (0, 1, 0), 96, R)
lathe([(Y - 0.002, 3.09), (Y + 0.010, 3.11), (Y + 0.016, 3.16), (Y + 0.008, 3.20), (Y - 0.012, 3.215), (Y - 0.026, 3.20), (Y - 0.032, 3.185)], 'Gold', (0, 0, 0), (0, 1, 0), 96, R); lathe([(0.11, 3.185), (Y - 0.03, 3.185)], 'Red', (0, 0, 0), (0, 1, 0), 96, R); lathe([(0.108, 3.17), (0.112, 3.195), (0.124, 3.195), (0.128, 3.185)], 'Gold', (0, 0, 0), (0, 1, 0), 96, R)
for k in range(48): a = TAU * k / 48; n = pol(1, a, 0); lathe([(0, 0.020), (0.006, 0.019), (0.010, 0.010), (0.011, 0)], 'Gold', pol(3.186, a, 0.172), n, 12, R)

# ---- 真ん中の柱：12 面。下は赤い板、上は鏡、金のふち ----
RC = 0.72; M = 12
def face(k, u, y, d=0.0): a = TAU * (k + 0.5) / M; n = pol(1, a, 0); t = Vector((-n.z, 0, n.x)); return n * (RC * math.cos(math.pi / M) + d) + t * u + up * y
HWD = RC * math.sin(math.pi / M)
for k in range(M):
    a = TAU * (k + 0.5) / M; n = pol(1, a, 0); facing_to(add([face(k, u, y) for y in lin(Y, 3.12, 14) for u in (-HWD, 0, HWD)], grid_faces(14, 3), 'Cream', R, smooth=False), n)
    def panel(pts, m, d): facing_to(add([face(k, u, y, d) for u, y in pts], [tuple(range(len(pts)))], m, R, smooth=False), n)
    arch = [(-0.135, 1.05), (0.135, 1.05)] + [(0.135 * math.cos(q), 2.30 + 0.135 * math.sin(q)) for q in lin(0, math.pi, 15)]; panel(arch, 'MirrorGlass', 0.006)
    tube([face(k, u, y, 0.008) for u, y in dense([(u, y, 0) for u, y in arch], 0.12) for _ in (0,)] if False else [face(k, p.x, p.y, 0.008) for p in dense([(u, y, 0) for u, y in arch], 0.12)], 0.012, 'Gold', True, 8, R)
    low = rrect(0.135, 0.255, 0.05, 5); panel([(u, v + 0.66) for u, v in low], 'Red' if k % 2 else 'Blue', 0.005); tube([face(k, u, v + 0.66, 0.006) for u, v in low], 0.008, 'Gold', True, 6, R)
    for q in range(8): b = TAU * q / 8; lathe([(0, 0.026), (0.008, 0.020), (0.012, 0)], 'Gold', face(k, 0.045 * math.cos(b), 0.66 + 0.045 * math.sin(b), 0.006), n, 8, R)
    lathe([(0, 0.024), (0.012, 0.020), (0.020, 0)], 'Cream', face(k, 0, 0.66, 0.008), n, 12, R)
    for s in (-1, 1): tube(spline([face(k, 0, 2.56, 0.012), face(k, s * 0.05, 2.58, 0.016), face(k, s * 0.11, 2.53, 0.014), face(k, s * 0.125, 2.60, 0.012), face(k, s * 0.085, 2.625, 0.012), face(k, s * 0.07, 2.585, 0.012)], 16), lambda u: 0.013 * (1 - u * 0.6), 'Gold', seg=6, group=R)      # 唐草
    lathe([(0, 0.030), (0.012, 0.030), (0.016, 0.022)], 'Gold', face(k, 0, 2.72, 0.0), n, 16, R); lathe([(0.014, 0.022), (0.036, 0.025), (0.056, 0.016), (0.062, 0)], 'Lamp', face(k, 0, 2.72, 0.0), n, 14, R)
    c = pol(RC + 0.004, TAU * k / M, 0); tube([c + up * y for y in lin(Y, 3.10, 3)], 0.022, 'GoldPaint', seg=10, group=R)
for y, h, r in ((Y, 0.12, 0.80), (0.94, 0.05, 0.765), (2.86, 0.07, 0.79)): lathe([(y, RC), (y + 0.004, r - 0.015), (y + h * 0.35, r), (y + h * 0.7, r - 0.015), (y + h, RC + 0.01), (y + h + 0.002, RC - 0.05)], 'GoldPaint', (0, 0, 0), (0, 1, 0), 48, R)
lathe([(2.93, 0.72), (2.98, 0.76), (3.05, 0.90), (3.10, 1.02), (3.13, 1.05), (3.132, 0.72)], 'Cream', (0, 0, 0), (0, 1, 0), 60, R); lathe([(3.10, 1.03), (3.115, 1.065), (3.13, 1.06)], 'GoldPaint', (0, 0, 0), (0, 1, 0), 60, R)

# ---- 天井・梁・馬を上げ下げする腕 ----
for k in range(24):
    a0, a1 = TAU * k / 24, TAU * (k + 1) / 24; facing_to(add([pol(r, a, RY - 0.01) for r in lin(1.0, 3.46, 7) for a in lin(a0, a1, 4)], grid_faces(7, 4), 'CreamCloth' if k % 2 else 'Blue', R), (0, -1, 0))
for k in range(12):
    a = TAU * k / 12; u = pol(1, a, 0); t = Vector((-u.z, 0, u.x)); tube([u * 1.0 + up * 3.12, u * 3.44 + up * 3.12], 0.026, 'GoldPaint', seg=8, group=R, squash=((0, 1, 0), 1.3))
    if k % 2 == 0: tube([u * 0.80 + up * 3.02, u * 2.52 + up * 3.02], 0.020, 'Brass', seg=10, group=R); lathe([(-0.05, 0.030), (-0.04, 0.050), (0.04, 0.050), (0.05, 0.030)], 'Gold', u * 2.45 + up * 3.02, (0, 1, 0), 18, R)
    lathe([(0, 0.045), (0.02, 0.040), (0.03, 0.022)], 'Gold', u * 1.75 + up * 3.10, (0, -1, 0), 16, R); lathe([(0.026, 0.020), (0.05, 0.030), (0.078, 0.022), (0.088, 0)], 'Lamp', u * 1.75 + up * 3.10, (0, -1, 0), 14, R)
lathe([(3.08, 1.90), (3.07, 1.92), (3.08, 1.94)], 'GoldPaint', (0, 0, 0), (0, 1, 0), 72, R)

# ---- 屋根：24 枚の布。骨のあいだで少したるむ ----
G = 24; prof = curve({0.0: 4.44, 0.35: 4.17, 1.2: 3.76, 2.3: 3.42, 3.5: 3.20})
for k in range(G):
    rows = []
    for r in lin(0.10, 3.50, 16): rows.append([pol(r, TAU * (k + v) / G, prof(r) - 0.030 * r / 3.5 * 4 * v * (1 - v)) for v in lin(0, 1, 6)])
    facing_to(skin(rows, 'RedCloth' if k % 2 else 'CreamCloth', group=R), (0, 1, 0)); tube([pol(r, TAU * k / G, prof(r) + 0.004) for r in lin(0.10, 3.5, 14)], 0.008, 'GoldPaint', seg=5, group=R)
lathe([(4.36, 0.16), (4.42, 0.20), (4.46, 0.19), (4.50, 0.11), (4.55, 0.07), (4.60, 0.11), (4.67, 0.145), (4.74, 0.11), (4.79, 0.05), (4.86, 0.035), (4.92, 0.05), (4.97, 0.03), (5.12, 0.0)], 'Gold', (0, 0, 0), (0, 1, 0), 32, R)

# ---- 屋根のふち：絵のような飾り板・電球の帯・垂れ布 ----
rim = lambda y, d=0: [pol(3.50 + d, TAU * q / 144, y) for q in range(144)]
lathe([(2.90, 3.44), (2.90, 3.495), (3.08, 3.495), (3.08, 3.44)], 'Red', (0, 0, 0), (0, 1, 0), 144, R)
for y in (2.90, 3.075): tube(rim(y, 0.0), 0.016, 'Gold', True, 8, R)
for k in range(12):
    c = TAU * (k + 0.5) / 12; H = 0.34; W = 0.245
    top_ = lambda v: 3.10 + H * (0.62 + 0.38 * max(0, 1 - (abs(v) / 0.62) ** 2.2) ** 0.8 - 0.10 * math.exp(-((abs(v) - 0.78) / 0.13) ** 2))
    V = lin(-1, 1, 31); rows = [[pol(3.505 + 0.035 * f * (1 - v * v) + 0.01, c + v * W, 3.085 + (top_(v) - 3.085) * f) for v in V] for f in (0, 0.25, 0.5, 0.75, 1)]
    facing_to(skin(rows, 'Cream', group=R), pol(1, c, 0)); facing_to(add([p - pol(0.03, c, 0) for r in rows for p in r], grid_faces(5, 31), 'Under', R), -pol(1, c, 0)); tube(rows[-1], 0.020, 'Gold', seg=8, group=R)
    sh = lambda u, v, d=0.0: pol(3.515 + 0.035 * (1 - (u / W) ** 2) * 0.55 + d, c + u, v)
    oval = [(0.088 * math.cos(q), 3.235 + 0.088 * math.sin(q)) for q in lin(0, TAU, 33)[:-1]]; facing_to(add([sh(0, 3.235, 0.014)] + [sh(u, v, 0.010) for u, v in oval], [(0, i + 1, (i + 1) % 32 + 1) for i in range(32)], 'Blue' if k % 2 else 'Red', R), pol(1, c, 0)); tube([sh(u, v, 0.010) for u, v in oval], 0.011, 'Gold', True, 8, R)
    st = [(0.055 * (1 if q % 2 == 0 else 0.42) * math.cos(TAU * q / 10 + math.pi / 2) / 1.0, 3.235 + 0.055 * (1 if q % 2 == 0 else 0.42) * math.sin(TAU * q / 10 + math.pi / 2)) for q in range(10)]; facing_to(add([sh(0, 3.235, 0.030)] + [sh(u / 3.5 * 3.5, v, 0.016) for u, v in st], [(0, i + 1, (i + 1) % 10 + 1) for i in range(10)], 'Gold', R, smooth=False), pol(1, c, 0))
    for s in (-1, 1): tube(spline([sh(s * 0.05 * 2, 3.15, 0.006), sh(s * 0.14, 3.13, 0.008), sh(s * 0.20, 3.17, 0.006), sh(s * 0.205, 3.235, 0.004), sh(s * 0.165, 3.25, 0.006), sh(s * 0.150, 3.21, 0.008), sh(s * 0.170, 3.195, 0.008)], 22), lambda u: 0.013 * (1 - 0.55 * u), 'Gold', seg=6, group=R)
    b = TAU * k / 12; lathe([(0, 0.055), (0.015, 0.055), (0.030, 0.035), (0.035, 0)], 'Gold', pol(3.50, b, 3.16), pol(1, b, 0), 16, R)
Q = 48
for k in range(Q):
    a0 = TAU * k / Q; J = lin(0, 1, 7); low = [pol(3.485 + 0.012 * math.sin(v * math.pi), a0 + v * TAU / Q, 2.86 - 0.115 * math.sin(v * math.pi) ** 0.6) for v in J]; hi = [pol(3.485, a0 + v * TAU / Q, 2.90) for v in J]
    add(hi + low, grid_faces(2, 7), 'RedCloth' if k % 2 else 'CreamCloth', R); tube(low, 0.007, 'GoldPaint', seg=5, group=R, caps=False)
    p = pol(3.485, a0, 2.86); lathe([(0, 0.006), (0.012, 0.012), (0.022, 0.008), (0.060, 0.016), (0.062, 0)], 'Gold', p, (0, -1, 0), 8, R)

PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Gold', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
finish(PARTS['Body'][0], {}, (1, 0, 0))
