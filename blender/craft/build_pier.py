# 砂浜から沖へ延びる木の桟橋と、その先の T 字の船着き場を、何もない所から組み立てて models/pier.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_pier.py -- models/pier.glb [確認用の.blend]
# 配布データも画像も使わない（形と材質だけ）。木目は、ゲームの木の模様（src/textures.js の timber・whitewood）を src/cruiser.js が貼る（UV は m、u が木目の向き）。
# 座標：+X 左（ゲームの東）・+Y 上・+Z 砂浜のほう（m）。原点は、桟橋のまん中の線（ゲームの x 28.1）・海面・ゲームの z -100。
# 板の上の高さ・幅・長さは src/cruiser.js の PIER と pierDeckY に合わせる（歩く高さ。変えるときは両方）。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *
import random
random.seed(11)

DECK = ['WoodA', 'WoodB', 'WoodC', 'WoodD']
for n, c in zip(DECK + ['WoodPost', 'WoodBeam', 'WoodPile', 'WoodWet', 'WoodWhite'], [(0.30, 0.25, 0.20), (0.26, 0.21, 0.165), (0.34, 0.29, 0.235), (0.28, 0.235, 0.20), (0.27, 0.215, 0.165), (0.19, 0.15, 0.115), (0.17, 0.13, 0.10), (0.045, 0.05, 0.034), (0.62, 0.60, 0.56)]): mat(n, c, 0.85)
mat('Steel', (0.52, 0.54, 0.55), 0.38, 1.0)
mat('Iron', (0.05, 0.052, 0.055), 0.55, 0.6)
mat('Rubber', (0.016, 0.016, 0.018), 0.82)
mat('Rope', (0.44, 0.35, 0.215), 0.95)
mat('Barnacle', (0.36, 0.35, 0.30), 0.95)
mat('BuoyRed', (0.72, 0.075, 0.03), 0.5)
mat('BuoyWhite', (0.80, 0.79, 0.75), 0.5)
mat('SignBlue', (0.018, 0.085, 0.20), 0.45)
mat('SignWhite', (0.85, 0.85, 0.82), 0.5)
mat('Lamp', (0.95, 0.88, 0.70), 0.3, emit=(1, 0.86, 0.55))

W2, TOP = 1.9 / 2, 1.45                    # 本体の半幅、板の上の高さ
ROOT, HEAD, TOE = 14.5, -12.1, -13.9        # 付け根・T 字の南の縁・北の縁
HX0, HX1 = 22.2 - 28.1, 33.8 - 28.1         # T 字の西・東の端
def dy(z): k = min(1, max(0, (ROOT - z) / 4)); return 1.05 + (TOP - 1.05) * k      # pierDeckY と同じ

# ---- 木の部材（UV 付き） ----
def timber(a, b, w, t, material, up=(0, 1, 0), bevel=0.006, seg=0.5, bow=0.0):
    """a から b への角材（幅 w・厚み t。a・b は断面の真ん中）。角を小さく落とす"""
    a, b = Vector(a), Vector(b); L = b - a; n = max(1, round(L.length / seg)); d = L.normalized(); s = d.cross(Vector(up)).normalized(); u = s.cross(d); e = min(bevel, w * 0.3, t * 0.3); h, k = w / 2, t / 2
    sec = [(h, -k + e), (h, k - e), (h - e, k), (-h + e, k), (-h, k - e), (-h, -k + e), (-h + e, -k), (h - e, -k)]; m = len(sec); V = []
    for i in range(n + 1):
        c = a + L * i / n - u * bow * math.sin(math.pi * i / n); V += [c + s * x + u * y for x, y in sec]
    F = grid_faces(n + 1, m, True) + [tuple(reversed(range(m))), tuple(range(n * m, n * m + m))]
    o = add(V, F, material, smooth=False); me = o.data
    import bmesh
    uv = me.uv_layers.new(name='UVMap'); u0, v0 = random.random(), random.random(); P = [0.0]
    for j in range(m): P.append(P[-1] + math.dist(sec[j], sec[(j + 1) % m]))
    for p in me.polygons:
        q = list(p.vertices); ends = len(q) == m
        js = [v % m for v in q]; wrap = 0 in js and (m - 1) in js and not ends
        for li, v in zip(p.loop_indices, q):
            i, j = divmod(v, m); uv.data[li].uv = (u0 + sec[j][0] * 0.3, v0 + sec[j][1]) if ends else (u0 + L.length * i / n, v0 + P[m if wrap and j == 0 else j])
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); return o
def log(x, z, y0, y1, r, material, seg=14, lean=0.0, wob=0.0):
    """立てた丸太。少し先細り"""
    n = max(2, int((y1 - y0) / 0.35)); a0 = random.random() * TAU; V = []; u0, v0 = random.random(), random.random()
    for i in range(n + 1):
        t = i / n; y = y0 + (y1 - y0) * t; rr = r * (1.05 - 0.10 * t); cx = x + lean * (y - TOP) ; V += [(cx + rr * (1 + wob * math.sin(3 * a + a0)) * math.cos(a), y, z + rr * (1 + wob * math.sin(3 * a + a0)) * math.sin(a)) for a in np.linspace(0, TAU, seg, endpoint=False)]
    o = add(V, grid_faces(n + 1, seg, True) + [tuple(range(n * seg, n * seg + seg))], material); me = o.data; uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        q = list(p.vertices); js = [v % seg for v in q]; wrap = len(q) == 4 and 0 in js and seg - 1 in js
        for li, v in zip(p.loop_indices, q):
            i, j = divmod(v, seg); uv.data[li].uv = (me.vertices[v].co.x * 2, me.vertices[v].co.y * 2) if len(q) != 4 else (u0 + (y1 - y0) * i / n, v0 + TAU * r * (seg if wrap and j == 0 else j) / seg)
        p.use_smooth = len(q) == 4
    return weld(o, 1e-6, 50)
SCREW = []
def screws(x, y, z): SCREW.append((x + random.uniform(-0.006, 0.006), y + 0.0012, z + random.uniform(-0.006, 0.006)))
tree = lambda: random.choices(DECK, (4, 3, 2, 3))[0]

# ---- 踏み板：本体は横向き、T 字は縦向き。1 枚ずつ、長さと高さと色をわずかに変える ----
BW, GAP, BT = 0.142, 0.009, 0.045
z = ROOT
while z - BW > HEAD:
    c = z - BW / 2; y = dy(c); tilt = (dy(c - 0.05) - dy(c + 0.05)) / 0.1; e0, e1 = random.uniform(0, 0.018), random.uniform(0, 0.018); dyy = random.uniform(-0.003, 0)
    up = Vector((0, 1, tilt)).normalized()
    timber((-W2 - e0, y - BT / 2 + dyy, c), (W2 + e1, y - BT / 2 + dyy + random.uniform(-0.002, 0.002), c + random.uniform(-0.003, 0.003)), BW, BT, tree(), up, 0.007, 0.65)
    for x in (-W2 + 0.11, 0, W2 - 0.11):
        for k in (-0.036, 0.036): screws(x, y + dyy, c + k)
    z -= BW + GAP
zs_end = z        # 本体と T 字のすき間を埋める 1 枚
if zs_end - HEAD > 0.03: timber((-W2, TOP - BT / 2, (zs_end + HEAD) / 2), (W2, TOP - BT / 2, (zs_end + HEAD) / 2), zs_end - HEAD - GAP, BT, 'WoodB', bevel=0.005)
x = HX0; nb = int((HX1 - HX0) / (BW + GAP)); bw = (HX1 - HX0) / nb - GAP
for i in range(nb):
    c = HX0 + (i + 0.5) * (bw + GAP); d = random.uniform(-0.003, 0)
    timber((c, TOP - BT / 2 + d, HEAD - random.uniform(0.002, 0.008)), (c + random.uniform(-0.002, 0.002), TOP - BT / 2 + d, TOE - random.uniform(0, 0.016)), bw, BT, tree(), bevel=0.007, seg=0.45)
    for z in (HEAD - 0.12, (HEAD + TOE) / 2, TOE + 0.12):
        for k in (-0.036, 0.036): screws(c + k, TOP + d, z)
V = []; F = []
for p in SCREW:
    b = len(V); V += [(p[0] + 0.0055 * math.cos(a), p[1], p[2] - 0.0055 * math.sin(a)) for a in np.linspace(0, TAU, 4, endpoint=False)]; F.append(tuple(range(b, b + 4)))
facing_to(add(V, F, 'Iron', smooth=False), (0, 1, 0))
# 付け根の踏み段（砂へ下りる 1 段）
timber((-W2, 0.93, ROOT + 0.16), (W2, 0.93, ROOT + 0.16), 0.28, 0.05, 'WoodC'); timber((-W2 + 0.03, 0.75, ROOT + 0.17), (W2 - 0.03, 0.75, ROOT + 0.17), 0.22, 0.30, 'WoodBeam'); timber((-W2, 0.90, ROOT + 0.016), (W2, 0.90, ROOT + 0.016), 0.03, 0.27, 'WoodBeam')

# ---- 下の骨組み：縦の桁・横の梁・杭 ----
for x in (-W2 + 0.10, 0, W2 - 0.10):
    P = [ROOT - 0.02, 10.5, 6.5, 2.5, -1.5, -5.5, -9.5, HEAD]
    for a, b in zip(P, P[1:]): timber((x, dy(a) - BT - 0.095, a), (x, dy(b) - BT - 0.095, b), 0.085, 0.19, 'WoodBeam', seg=1.0)
for z in (HEAD - 0.12, (HEAD + TOE) / 2, TOE + 0.12): timber((HX0 + 0.02, TOP - BT - 0.10, z), (HX1 - 0.02, TOP - BT - 0.10, z), 0.09, 0.20, 'WoodBeam', seg=1.2)
for s, z in ((1, HEAD - 0.018), (-1, TOE + 0.018)):       # 縁のふた板（本体とつながる所は空ける）
    for a, b in (((HX0, -W2 - 0.02), (W2 + 0.02, HX1)) if s > 0 else ((HX0, 0), (0, HX1))): timber((a, TOP - 0.145, z), (b, TOP - 0.145, z), 0.036, 0.20, 'WoodC', seg=1.2)
for x in (HX0 + 0.018, HX1 - 0.018): timber((x, TOP - 0.145, HEAD), (x, TOP - 0.145, TOE), 0.036, 0.20, 'WoodC', seg=0.9)
def bed(x, z): return -0.56 + 0.1 * (z) + 0.155 * x if z > -13 else -2.3 + 0.16 * x      # 海の底のおよその高さ（杭を底の下まで延ばすため）
def pile(x, z, top, r=0.135, cap=False):
    lo = min(bed(x, z) - 0.9, -1.2); w = 0.34 + random.uniform(-0.05, 0.05)       # 潮の跡の高さ
    if w > top: w = top - 0.3
    log(x, z, lo, w, r * 1.012, 'WoodWet', wob=0.02); log(x, z, w, top, r, 'WoodPile', wob=0.02)
    V, Fc = [], []      # ふじつぼ（潮の跡のあたりに、まばらに）
    for _ in range(16):
        a, y = random.random() * TAU, random.gauss(0.10, 0.13); q = random.uniform(0.006, 0.014); y = min(y, w - 0.02); n = Vector((math.cos(a), 0, math.sin(a))); t = Vector((-n.z, 0, n.x)); o = Vector((x, y, z)) + n * r * 1.04; b = len(V)
        V += [o + (t * math.cos(c) + Vector((0, 1, 0)) * math.sin(c)) * q - n * 0.006 for c in np.linspace(0, TAU, 5, endpoint=False)] + [o + n * q * 0.8]; Fc += [(b + k, b + (k + 1) % 5, b + 5) for k in range(5)]
    weld(add(V, Fc, 'Barnacle', smooth=False), 1e-7)
    if cap: lathe([(-0.05, r * 1.06), (0.0, r * 1.07), (0.008, r * 1.0), (0.07, 0.012), (0.072, 0)], 'Steel', (x, top, z), (0, 1, 0), 20)
def bolt(x, y, z, axis): lathe([(0, 0.022), (0.006, 0.022), (0.007, 0.013), (0.018, 0.012), (0.019, 0)], 'Steel', (x, y, z), axis, 8)
for z in (10.5, 6.5, 2.5, -1.5, -5.5, -9.5):
    y = dy(z) - BT - 0.19 - 0.10
    for s in (-1, 1): pile(s * (W2 - 0.16), z, y + 0.04)
    for k in (-1, 1): timber((-W2 - 0.06, y, z + k * 0.165), (W2 + 0.06, y, z + k * 0.165), 0.065, 0.19, 'WoodBeam', seg=0.7); [bolt(s * (W2 - 0.16), y, z + k * 0.198, (0, 0, k)) for s in (-1, 1)]
    if z < 7:      # すじかい
        for k, s in ((-1, 1), (1, -1)): timber((-s * (W2 - 0.16), y - 0.16, z + k * 0.155), (s * (W2 - 0.16), max(0.12, y - 0.78), z + k * 0.155), 0.05, 0.13, 'WoodBeam', seg=0.6)
HP = [HX0 + 0.22, HX0 + 2.55, -1.35, 1.35, HX1 - 2.55, HX1 - 0.22]
for x in HP:
    y = TOP - BT - 0.20 - 0.10; pile(x, TOE + 0.20, y + 0.04); pile(x, HEAD - 0.22, y + 0.04)
    for k in (-1, 1): timber((x + k * 0.165, y, TOE - 0.0), (x + k * 0.165, y, HEAD + 0.0), 0.065, 0.19, 'WoodBeam', seg=0.6)
# 角の高い杭（T 字の南の縁と、両端。つなぎ綱を掛ける。北の縁は船が着くので立てない）
for x, z in ((HX0 - 0.15, HEAD - 0.30), (HX1 + 0.15, HEAD - 0.30), (HX0 - 0.15, TOE + 0.45), (HX1 + 0.15, TOE + 0.45)):
    pile(x, z, TOP + 0.72, 0.15, True)
    for k in range(4): tube([(x + 0.158 * math.cos(a), TOP + 0.36 + k * 0.026 + 0.004 * math.sin(a), z + 0.158 * math.sin(a)) for a in np.linspace(0, TAU, 17)[:-1]], 0.0135, 'Rope', True, 5)

# ---- 手すり（本体の両わき）：柱・広い笠木・たるんだ 2 本の綱。ジェットスキーの横（西）は空ける ----
PZ = [10.5 - 2.0 * k for k in range(12)]     # 柱の z（10.5 〜 -11.5）
def post(x, z, h=0.90): timber((x, dy(z) - 0.30, z), (x, dy(z) + h, z), 0.088, 0.088, 'WoodPost', (1, 0, 0), 0.01, 0.4)
def handrail(s, zz):
    x = s * (W2 + 0.046 - 0.02)
    for z in zz: post(x, z); bolt(x + s * 0.044, dy(z) - 0.14, z, (s, 0, 0))
    a, b = zz[0] + 0.10, zz[-1] - 0.10; timber((x, TOP + 0.92, a), (x, TOP + 0.92, b), 0.145, 0.038, 'WoodWhite', bevel=0.010, seg=0.7); timber((x, TOP + 0.862, a + 0.02), (x, TOP + 0.862, b - 0.02), 0.04, 0.078, 'WoodPost', seg=1.0)
    for h in (0.28, 0.56):
        for p, q in zip(zz, zz[1:]):
            L = [Vector((x, TOP + h - 0.045 * (1 - (2 * t - 1) ** 2), p + (q - p) * t)) for t in np.linspace(0, 1, 12)]; tube(L, 0.0125, 'Rope', seg=7)
        for z in zz: tube([(x + 0.05 * math.cos(a) * 1.08, TOP + h, z + 0.05 * math.sin(a) * 1.08) for a in np.linspace(0, TAU, 11)[:-1]], 0.0135, 'Rope', True, 5)
handrail(1, PZ); handrail(-1, [z for z in PZ if z > -4]); handrail(-1, [-9.0, -10.5, -11.5])

# ---- T 字の縁の低い車止め（乗り口は空ける）と、南の縁の手すり ----
def curb(a, b):
    a, b = Vector(a), Vector(b); n = max(2, int((b - a).length / 0.9) + 1)
    for i in range(n): c = a.lerp(b, (i + 0.5) / n) if n > 2 else a.lerp(b, 0.12 + 0.76 * i); d = (b - a).normalized() * 0.09; timber(c - d + Vector((0, 0.022, 0)), c + d + Vector((0, 0.022, 0)), 0.09, 0.046, 'WoodBeam')
    timber(a + Vector((0, 0.09, 0)), b + Vector((0, 0.09, 0)), 0.115, 0.09, 'WoodPost', bevel=0.012, seg=0.6)
zN = TOE + 0.075; curb((HX0 + 0.05, TOP, zN), (-3.6, TOP, zN)); curb((3.6, TOP, zN), (HX1 - 0.05, TOP, zN))
curb((HX0 + 0.07, TOP, HEAD - 0.1), (HX0 + 0.07, TOP, TOE + 0.16)); curb((HX1 - 0.07, TOP, HEAD - 0.1), (HX1 - 0.07, TOP, TOE + 0.16))
def rail_x(a, b):
    z = HEAD - 0.06; X = list(np.linspace(a, b, 3)); [post(x, z) for x in X]
    timber((a - 0.08, TOP + 0.92, z), (b + 0.08, TOP + 0.92, z), 0.145, 0.038, 'WoodWhite', bevel=0.010, seg=0.7); timber((a, TOP + 0.862, z), (b, TOP + 0.862, z), 0.04, 0.078, 'WoodPost', seg=1.0)
    for h in (0.28, 0.56):
        for p, q in zip(X, X[1:]): tube([Vector((p + (q - p) * t, TOP + h - 0.045 * (1 - (2 * t - 1) ** 2), z)) for t in np.linspace(0, 1, 8)], 0.0125, 'Rope', seg=5)
        for x in X: tube([(x + 0.054 * math.cos(a_), TOP + h, z + 0.054 * math.sin(a_)) for a_ in np.linspace(0, TAU, 11)[:-1]], 0.0135, 'Rope', True, 5)
rail_x(HX0 + 0.30, -W2 - 0.16); rail_x(W2 + 0.16, HX1 - 0.30)

# ---- 船着きの道具：ゴムの当て物・綱の金具・巻いた綱・はしご ----
for x in (-4.6, -2.9, -0.9, 0.9, 2.9, 4.6):
    rbox((0.13, 0.62, 0.10), 0.045, 'Rubber', (x, TOP - 0.40, TOE - 0.065), n=(1, 3, 1)); [bolt(x, TOP - 0.40 + k, TOE - 0.114, (0, 0, -1)) for k in (-0.21, 0.21)]
def cleat(x, z, turn=0.0):
    q = lambda a, b, c: Vector((x + a * math.cos(turn) + c * math.sin(turn), TOP + b, z - a * math.sin(turn) + c * math.cos(turn)))
    rbox((0.24, 0.014, 0.08), 0.006, 'Iron', (x, TOP + 0.007, z), (0, turn, 0), (1, 1, 1), arc=2); [tube([q(d, 0.01, 0), q(d, 0.075, 0)], 0.017, 'Iron', seg=10) for d in (-0.05, 0.05)]
    tube([q(-0.17, 0.10, 0), q(-0.08, 0.082, 0), q(0.08, 0.082, 0), q(0.17, 0.10, 0)], lambda t: 0.02 - 0.009 * abs(2 * t - 1), 'Iron', seg=10)
for x in (-3.2, 3.2, -5.2, 5.2): cleat(x, TOE + 0.24)
cleat(-W2 + 0.14, -4.4, math.pi / 2); cleat(-W2 + 0.14, -7.6, math.pi / 2)
def coil(x, z, r0, turns, d=0.021):
    """平らに巻いた綱"""
    P = [Vector((x + (r0 + d * a / TAU) * math.cos(a), TOP + d * 0.5, z + (r0 + d * a / TAU) * math.sin(a))) for a in np.linspace(0, TAU * turns, int(15 * turns))]; tube(P, d * 0.5, 'Rope', seg=5); return P[-1]
for x in (-4.5, 4.45):
    e = coil(x, TOE + 0.62, 0.03, 8); c = Vector((math.copysign(3.2, x) + math.copysign(0.06, x), TOP + 0.05, TOE + 0.24)); tube(soft([e, e.lerp(c, 0.35) + Vector((0, -0.005, 0.10)), e.lerp(c, 0.75) + Vector((0, 0.0, 0.03)), c]), 0.0105, 'Rope', seg=6)
    for k in range(3): tube([(c.x - math.copysign(0.06, x) + 0.075 * math.cos(a), TOP + 0.035 + 0.02 * k, c.z + 0.034 * math.sin(a)) for a in np.linspace(0, TAU, 21)[:-1]], 0.0105, 'Rope', True, 6)
for s in (-1, 1): tube(soft([(HX1 - 0.25, TOP + 0.02, -13.05 + s * 0.2), (HX1 - 0.2, TOP + 0.75, -13.05 + s * 0.2), (HX1 + 0.10, TOP + 0.75, -13.05 + s * 0.2), (HX1 + 0.11, TOP + 0.2, -13.05 + s * 0.2), (HX1 + 0.11, -1.0, -13.05 + s * 0.2)], k=4), 0.019, 'Steel', seg=10)
for y in np.arange(-0.85, TOP, 0.28): tube([(HX1 + 0.11, y, -13.25), (HX1 + 0.11, y, -12.85)], 0.016, 'Steel', seg=8)

# ---- 浮き輪（T 字の南東の柱に掛ける）・足もとのあかり ----
BX, BZ = W2 + 1.15, HEAD - 0.06; cz = BZ - 0.10; cy = TOP + 0.52
timber((BX, TOP - 0.25, BZ), (BX, TOP + 1.30, BZ), 0.10, 0.10, 'WoodPost', (1, 0, 0), 0.01, 0.4); rbox((0.5, 0.06, 0.05), 0.012, 'WoodWhite', (BX, cy + 0.235, BZ - 0.06), n=(1, 1, 1), arc=2)
for k in range(8):
    a0, a1 = TAU * k / 8 + TAU / 16, TAU * (k + 1) / 8 + TAU / 16; tube([(BX + 0.285 * math.cos(a), cy + 0.285 * math.sin(a), cz - 0.03) for a in np.linspace(a0, a1, 9)], 0.062, 'BuoyWhite' if k % 2 else 'BuoyRed', seg=14, caps=False)
for k in range(4):
    a0 = TAU * k / 4 + TAU / 8; tube([(BX + (0.355 + 0.03 * math.sin(math.pi * t)) * math.cos(a0 + t * TAU / 4), cy + (0.355 + 0.03 * math.sin(math.pi * t)) * math.sin(a0 + t * TAU / 4), cz - 0.03) for t in np.linspace(0, 1, 12)], 0.007, 'Rope', seg=6)
def lamp(x, y, z):
    timber((x, y - 0.1, z), (x, y + 0.62, z), 0.105, 0.105, 'WoodPost', (1, 0, 0), 0.012, 0.4); lathe([(0, 0.05), (0.01, 0.052), (0.012, 0.042), (0.10, 0.042), (0.102, 0.0)], 'Lamp', (x, y + 0.62, z), (0, 1, 0), 18); lathe([(0.10, 0.075), (0.108, 0.078), (0.135, 0.045), (0.145, 0.0)], 'Iron', (x, y + 0.62, z), (0, 1, 0), 18)
    for k in range(4): a = TAU * k / 4; tube([(x + 0.05 * math.cos(a), y + 0.625, z + 0.05 * math.sin(a)), (x + 0.05 * math.cos(a), y + 0.725, z + 0.05 * math.sin(a))], 0.004, 'Iron', seg=5)
for x, z in ((HX0 + 0.20, TOE + 0.30), (HX1 - 0.20, TOE + 0.30), (HX0 + 0.20, HEAD - 0.34), (HX1 - 0.20, HEAD - 0.34)): lamp(x, TOP, z)
for s in (-1, 1): lamp(s * (W2 + 0.03), 1.02, ROOT - 0.35)

# ---- 看板（砂浜の側。両面） ----
SX, SZ = 1.75, ROOT + 0.6
for s in (-1, 1): timber((SX + s * 0.78, 0.35, SZ), (SX + s * 0.78, 2.98, SZ), 0.10, 0.10, 'WoodPost', (1, 0, 0), 0.012, 0.5); lathe([(0, 0.075), (0.012, 0.075), (0.04, 0.0)], 'Iron', (SX + s * 0.78, 2.98, SZ), (0, 1, 0), 4)
rbox((1.46, 0.62, 0.05), 0.012, 'SignBlue', (SX, 2.56, SZ), n=(2, 1, 1), arc=2)
for y in (2.90, 2.22): timber((SX - 0.73, y, SZ), (SX + 0.73, y, SZ), 0.085, 0.07, 'WoodWhite')
for s, yaw in ((1, 0.0), (-1, math.pi)): text('しまめぐり', 0.225, Vector((SX, 2.64, SZ + s * 0.0262)), yaw, 'SignWhite', 0.0015); text('クルーザー のりば', 0.118, Vector((SX, 2.40, SZ + s * 0.0262)), yaw, 'SignWhite', 0.0015)

PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Steel', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
for o in PARTS['Body']:
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
finish(PARTS['Body'][0], {}, (1, 0, 0))
