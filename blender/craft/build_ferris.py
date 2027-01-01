# 観覧車（ゴンドラ・車輪・脚・乗り場）を、何もない所から組み立てて models/ferris.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_ferris.py -- models/ferris.glb [確認用の.blend]
# 実在の施設の形・名前は使わない。画像も配布データも使わない（形と材質だけ）。
# 座標はゲームと同じ（+X が東・+Y が上・-Z が北、m）。src/ferriswheel.js と合わせる所：
#   Gondola・Door：原点は床の真ん中。吊る軸は高さ 2.55。座面の上 0.45・前の縁 z ±0.29・北の手すり (y 0.62, z -0.67)・戸は東（幅 0.8）
#   Wheel：原点は車輪の中心（半径 13、2 枚は x ±1.5）。ゴンドラの通り道（縁の内側 2.7m まで、2 枚のあいだ）には横の棒を渡さない
#   Body：脚 (±2.6, 0, ±6.5)・乗り場の板（x 1.0〜4.4、z ±1.6、高さ 0.07）
# ゴンドラの塗装（材質 Paint）の色は、ferriswheel.js が 1 台ずつ変える。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('Paint', (0.8, 0.8, 0.8), 0.28)
mat('Inner', (0.72, 0.70, 0.65), 0.6)
mat('Trim', (0.80, 0.80, 0.78), 0.35)
mat('Gum', (0.02, 0.02, 0.022), 0.85)
mat('Cushion', (0.13, 0.055, 0.035), 0.6)
mat('Floor', (0.10, 0.105, 0.11), 0.85)
mat('Steel', (0.66, 0.67, 0.69), 0.3, 1.0)
mat('White', (0.80, 0.81, 0.83), 0.38)
mat('Navy', (0.03, 0.07, 0.17), 0.4)
mat('Concrete', (0.36, 0.35, 0.33), 0.95)
mat('Plank', (0.27, 0.155, 0.075), 0.8)
mat('PlankB', (0.22, 0.125, 0.06), 0.85)
mat('Lamp', (0.9, 0.86, 0.75), 0.3, emit=(1, 0.9, 0.7))
mat('GlassClear', (0.72, 0.86, 0.93), 0.04, alpha=0.12, two=True)
lin = lambda a, b, n: list(np.linspace(a, b, n))

# ======== ゴンドラ ========
G = 'Gondola'; HW, HD, RC, DZ = 0.95, 0.75, 0.20, 0.40
def path(dz=DZ, step=0.17):
    P = [(HW, dz)] + rrect(HW, HD, RC, 4) + [(HW, -dz)]; out = []
    for a, b in zip(P, P[1:]):
        n = max(1, int(math.dist(a, b) / step)); out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return out + [P[-1]]
PT = path(); NP = len(PT)
def normal(P, i):
    a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]; d = Vector((b[1] - a[1], 0, a[0] - b[0])).normalized(); return d if d.x * P[i][0] + d.z * P[i][1] > 0 else -d
def sill(z): t = min(1, max(0, (-z - 0.50) / 0.22)); return 0.745 - 0.185 * t * t * (3 - 2 * t)      # 北の窓だけ低い（海が見える）
bulge = curve({0: -0.125, 0.10: -0.045, 0.30: 0.004, 0.60: 0.018, 1: 0.0})
def wall(P, v, off): return [Vector((x, -0.085 + (sill(z) + 0.085) * v, z)) + normal(P, i) * (bulge(v) + off) for i, (x, z) in enumerate(P)]
VS = [0, 0.05, 0.13, 0.25, 0.45, 0.70, 1]
def shell(P, group):
    """腰から下の壁：外（塗装）・内（内張り）・切り口"""
    O = [wall(P, v, 0) for v in VS]; I = [wall(P, v, -0.036) for v in (0.13, 0.45, 1)]; m = len(P); out = Vector(normal(P, m // 2))
    def side_(rows, material, sign):
        o = weld(add([p for r in rows for p in r], grid_faces(len(rows), m), material, group), 1e-5, 50); c = Vector((0, 0.4, 0)); s = 0
        for p in o.data.polygons: q = Vector((p.center.x, 0, -p.center.y)); s += p.area * (Vector((p.normal.x, 0, -p.normal.y)).dot(q if m > 20 else Vector((1, 0, 0))))
        if s * sign < 0: o.data.flip_normals()
    side_(O, 'Paint', 1); side_(I, 'Inner', -1)
    tube([(a + b) / 2 + Vector((0, 0.004, 0)) for a, b in zip(O[-1], I[-1])], 0.024, 'Trim', seg=6, group=group, squash=((0, 1, 0), 0.7))
    for e in (0, -1): tube([(O[1][e] + I[0][e]) / 2, (O[3][e] + I[1][e]) / 2, (O[-1][e] + I[-1][e]) / 2], 0.019, 'Trim', seg=6, group=group)
    return O
O = shell(PT, G)
b0 = [p for p in O[0]]; add([Vector((0, -0.085, 0))] + b0, [(0, i + 1, i + 2) for i in range(len(b0) - 1)] + [(0, len(b0), 1)], 'Gum', G, smooth=False, flip=True)      # 底
for v0, v1, m_ in ((0.235, 0.262, 'Trim'), (0.285, 0.300, 'Trim')):
    R = [wall(PT, v, 0.0025) for v in (v0, v1)]; o = add([p for r in R for p in r], grid_faces(2, NP), m_, G)
    if sum(p.area * (p.normal.x * p.center.x + p.normal.y * p.center.y) for p in o.data.polygons) < 0: o.data.flip_normals()
FP = [Vector((x, 0.0, z)) - normal(PT, i) * 0.05 for i, (x, z) in enumerate(PT)]; facing_to(add([Vector((0, 0, 0))] + FP, [(0, i + 1, i + 2) for i in range(NP - 1)] + [(0, NP, 1)], 'Floor', G, smooth=False), (0, 1, 0))
for z in lin(-0.24, 0.24, 9): rbox((1.5, 0.006, 0.014), 0.002, 'Gum', (0, 0.003, z), n=(1, 1, 1), arc=1, group=G)
rbox((0.10, 0.012, 0.80), 0.004, 'Steel', (0.90, 0.004, 0), n=(1, 1, 1), arc=1, group=G)
# 柱・窓わく・ガラス（東西の窓は、上の 35cm が開いている）
TOP = 1.90; CR = [(HW - RC * 0.293) * 0.995, (HD - RC * 0.293) * 0.995]
for sx in (-1, 1):
    for sz in (-1, 1): tube([(sx * CR[0], sill(sz * 0.62), sz * CR[1]), (sx * CR[0], TOP, sz * CR[1])], 0.026, 'Trim', seg=8, group=G)
    tube([(sx * 0.95, 1.56, -0.56), (sx * 0.95, 1.56, 0.56)], 0.014, 'Trim', seg=6, group=G)
for sz in (-1, 1): tube([(0.935, 0.74, sz * 0.425), (0.935, TOP, sz * 0.425)], 0.017, 'Trim', seg=8, group=G); tube([(0.0, sill(sz * 0.75), sz * 0.735), (0.0, TOP, sz * 0.735)], 0.012, 'Trim', seg=6, group=G)
tube([(-0.935, 0.74, 0), (-0.935, 1.56, 0)], 0.012, 'Trim', seg=6, group=G)
def pane(pts, top_, group=G): add([Vector((x, sill(z), z)) for x, z in pts] + [Vector((x, top_, z)) for x, z in pts], grid_faces(2, len(pts)), 'GlassClear', group)
def span(f): return [p for p in PT if f(*p)]
for sz in (-1, 1): pane([(x, sz * 0.745) for x in lin(-0.78, 0.78, 4)], TOP); pane([(0.935, sz * z) for z in (0.43, 0.60)], 1.555)
pane([(-0.935, z) for z in (-0.60, 0, 0.60)], 1.555)
# 屋根（二重。上は塗装の丸い屋根、下は天井）
RR = rrect(HW, HD, RC, 4); RP = dense([(x, 0, z) for x, z in RR], 0.24); nr = len(RP)
def rr(s, y): return [Vector((p.x * s, y, p.z * (s + (1 - s) * 0.12))) for p in RP]
weld(add([p for s, y in ((0.985, 1.885), (1.045, 1.885), (1.055, 1.905), (1.045, 1.930), (1.015, 1.942)) for p in rr(s, y)], grid_faces(5, nr, True), 'Trim', G), sharp=45)
weld(add([p for s, y in ((1.015, 1.940), (0.985, 1.990), (0.90, 2.055), (0.74, 2.115), (0.50, 2.160), (0.24, 2.182), (0.02, 2.188)) for p in rr(s, y)], grid_faces(7, nr, True), 'Paint', G), sharp=60)
facing_to(weld(add([p for s in (0.985, 0.5, 0.02) for p in rr(s, 1.886)], grid_faces(3, nr, True), 'Inner', G)), (0, -1, 0))
lathe([(0, 0.13), (0.012, 0.13), (0.035, 0.10), (0.045, 0.0)], 'Lamp', (0, 1.886, 0), (0, -1, 0), 20, G); lathe([(-0.001, 0.15), (0.016, 0.145), (0.016, 0.13)], 'Trim', (0, 1.886, 0), (0, -1, 0), 20, G)
# 吊り具と軸
for s in (-1, 1):
    tube(soft([(s * 0.62, 2.08, 0), (s * 0.50, 2.28, 0), (s * 0.30, 2.50, 0), (s * 0.20, 2.55, 0)], k=2), 0.036, 'White', seg=8, group=G); rbox((0.18, 0.03, 0.22), 0.01, 'White', (s * 0.60, 2.105, 0), (0, 0, -s * 0.35), (1, 1, 1), arc=1, group=G)
    lathe([(-0.06, 0.07), (-0.05, 0.085), (0.05, 0.085), (0.06, 0.07)], 'Navy', (s * 1.28, 2.55, 0), (1, 0, 0), 14, G)
tube([(-1.44, 2.55, 0), (1.44, 2.55, 0)], 0.040, 'Steel', seg=12, group=G); lathe([(-0.10, 0.06), (-0.09, 0.075), (0.09, 0.075), (0.10, 0.06)], 'Navy', (0, 2.55, 0), (1, 0, 0), 14, G); tube([(0, 2.17, 0), (0, 2.52, 0)], 0.022, 'White', seg=8, group=G)
# 腰かけ（向かい合わせ）・背もたれ・手すり
def soften(p, e): return Vector((p.x, p.y + (0.010 * (1 - (p.x / 0.8) ** 4) * (1 - (p.z / 0.21) ** 2) - 0.010 if e.y > 0.5 else 0) - (0.005 if e.y > 0.5 and abs(abs(p.x) - 0.0) < 0.012 else 0), p.z))
for s in (-1, 1):
    rbox((1.60, 0.075, 0.42), 0.026, 'Cushion', (0, 0.4125, s * 0.50), n=(10, 1, 3), arc=2, fn=soften, group=G); rbox((1.62, 0.028, 0.40), 0.006, 'Trim', (0, 0.362, s * 0.505), n=(1, 1, 1), arc=1, group=G)
    rbox((1.58, 0.35, 0.30), 0.02, 'Inner', (0, 0.175, s * 0.555), n=(1, 1, 1), arc=1, group=G)
    h = 0.24 if s > 0 else 0.065; rbox((1.50, h, 0.045), 0.02, 'Cushion', (0, 0.465 + h / 2, s * 0.700), n=(4, 1, 1), arc=2, group=G)
    for x in (-0.55, 0.0, 0.55): lathe([(0, 0.020), (0.003, 0.018), (0.003, 0)], 'Gum', (x, 0.18, s * 0.4045), (0, 0, -s), 10, G)
tube([(-0.85, 0.62, -0.67), (0.85, 0.62, -0.67)], 0.018, 'Steel', seg=10, group=G)
for x in (-0.84, 0, 0.84): tube([(x, 0.62, -0.67), (x, 0.60, -0.715)], 0.010, 'Steel', seg=6, group=G)
for sz in (-1, 1): tube(soft([(0.905, 1.00, sz * 0.47), (0.865, 1.01, sz * 0.47), (0.865, 1.29, sz * 0.47), (0.905, 1.30, sz * 0.47)], k=2), 0.011, 'Steel', seg=8, group=G)
rbox((0.006, 0.16, 0.24), 0.002, 'Trim', (-0.905, 0.60, 0.30), n=(1, 1, 1), arc=1, group=G)
for k in range(4): rbox((0.004, 0.008, 0.17 - 0.03 * (k % 2)), 0.001, 'Navy', (-0.9005, 0.645 - 0.027 * k, 0.30), n=(1, 1, 1), arc=1, group=G)

# ---- 戸（外側へ少しふくらむ。窓つき。北へ滑る） ----
DP = [(HW, z) for z in lin(0.40, -0.40, 7)]; D = 'Door'; off = Vector((0.045, 0, 0)); DO = [[p + off for p in wall(DP, v, 0)] for v in VS]; n0 = len(PARTS.get(D, []))
facing_to(weld(add([p for r in DO for p in r], grid_faces(len(VS), 7), 'Paint', D), 1e-5, 50), (1, 0, 0)); facing_to(add([p - Vector((0.03, 0, 0)) for r in (DO[2], DO[4], DO[6]) for p in r], grid_faces(3, 7), 'Inner', D), (-1, 0, 0))
X = HW + 0.030; tube(soft([(X - 0.02, 0.0, 0.39), (X + 0.012, 0.30, 0.39), (X, 0.75, 0.39), (X, 1.52, 0.39), (X, 1.55, 0.36), (X, 1.55, -0.36), (X, 1.52, -0.39), (X, 0.75, -0.39), (X + 0.012, 0.30, -0.39), (X - 0.02, 0.0, -0.39)], k=1), 0.019, 'Trim', seg=8, group=D); tube([(X, 0.755, 0.38), (X, 0.755, -0.38)], 0.017, 'Trim', seg=6, group=D)
add([(X, 0.76, 0.38), (X, 0.76, -0.38), (X, 1.545, -0.38), (X, 1.545, 0.38)], [(0, 1, 2, 3)], 'GlassClear', D, smooth=False)
for s in (1, -1): tube(soft([(X + s * 0.02, 0.56, 0.30), (X + s * 0.055, 0.56, 0.30), (X + s * 0.055, 0.70, 0.30), (X + s * 0.02, 0.70, 0.30)], k=2), 0.009, 'Steel', seg=8, group=D)
for v0, v1 in ((0.235, 0.262), (0.285, 0.300)): facing_to(add([p + off + Vector((0.0025, 0, 0)) for v in (v0, v1) for p in wall(DP, v, 0)], grid_faces(2, 7), 'Trim', D), (1, 0, 0))
tube([(X + 0.005, 1.585, -1.12 + 0.02), (X + 0.005, 1.585, 0.40)], 0.012, 'Steel', seg=6, group=G)

# ======== 車輪 ========
W = 'Wheel'; RAD = 13.0; GON = 16
pol = lambda x, r, a: Vector((x, r * math.sin(a), r * math.cos(a)))
for s in (-1, 1):
    x = s * 1.5
    for r, t, n in ((RAD + 0.10, 0.075, 128), (RAD - 0.62, 0.060, 128), (RAD * 0.55, 0.060, 80), (RAD * 0.55 - 0.40, 0.045, 80)): tube([pol(x, r, TAU * k / n) for k in range(n)], t, 'White', True, 8, W)
    for r0, r1, n in ((RAD + 0.10, RAD - 0.62, 96), (RAD * 0.55, RAD * 0.55 - 0.40, 64)):
        for k in range(n): a = TAU * k / n; b = TAU * (k + 0.5) / n; c = TAU * (k + 1) / n; tube([pol(x, r1, a), pol(x, r0, b)], 0.026, 'White', seg=5, group=W, caps=False); tube([pol(x, r0, b), pol(x, r1, c)], 0.026, 'White', seg=5, group=W, caps=False)
    for k in range(GON):
        a = TAU * k / GON; tube([pol(s * 1.72, 0.85, a), pol(x, RAD - 0.62, a)], 0.055, 'White', seg=8, group=W)
        for d in (-1, 1): tube([pol(s * 1.84, 0.80, a + d * 0.17), pol(x, RAD - 0.62, a + d * TAU / GON / 2)], 0.014, 'Steel', seg=5, group=W)      # 張り線
        rbox((0.07, 0.50, 0.34), 0.03, 'Navy', pol(x, RAD - 0.06, a), (-a + math.pi / 2, 0, 0), (1, 1, 1), arc=1, group=W); lathe([(-0.02, 0.10), (0.05, 0.10), (0.07, 0.07), (0.07, 0)], 'Steel', pol(x + s * 0.03, RAD, a), (s, 0, 0), 12, W)
    lathe([(-0.06, 0.55), (-0.06, 1.05), (0.06, 1.05), (0.09, 0.92), (0.09, 0.70), (0.28, 0.62), (0.30, 0.55), (0.30, 0)], 'White', (s * 1.72, 0, 0), (s, 0, 0), 40, W)
    for k in range(24): a = TAU * k / 24; lathe([(0, 0.032), (0.03, 0.032), (0.035, 0.02), (0.035, 0)], 'Steel', pol(s * 1.81, 0.81, a), (s, 0, 0), 6, W)
for k in range(GON):
    a = TAU * k / GON; r = RAD * 0.55 - 0.20; tube([pol(-1.5, r, a), pol(1.5, r, a)], 0.045, 'White', seg=6, group=W); b = TAU * (k + 1) / GON; tube([pol(-1.5, r, a), pol(1.5, r, b)], 0.016, 'Steel', seg=5, group=W)
tube([(-1.75, 0, 0), (1.75, 0, 0)], 0.42, 'White', seg=28, group=W)
for k in range(5): lathe([(-0.03, 0.42), (-0.03, 0.47), (0.03, 0.47), (0.03, 0.42)], 'Navy', (-1.2 + 0.6 * k, 0, 0), (1, 0, 0), 28, W)

# ======== 脚・軸受け・乗り場 ========
HUB = 15.62
for sx in (-1, 1):
    T = Vector((sx * 2.25, HUB, 0))
    for sz in (-1, 1):
        a = Vector((sx * 2.6, 0.10, sz * 6.5)); tube([a, a.lerp(T, 0.5), a.lerp(T, 0.985)], lambda t: 0.30 - 0.10 * t, 'White', seg=20)
        lathe([(0, 0.62), (0.06, 0.62), (0.10, 0.52)], 'Concrete', (sx * 2.6, 0, sz * 6.5), (0, 1, 0), 24); lathe([(0.0, 0.46), (0.04, 0.46), (0.05, 0.42), (0.05, 0.30)], 'Steel', (sx * 2.6, 0.10, sz * 6.5), (0, 1, 0), 24)
        for k in range(8): q = TAU * k / 8; lathe([(0, 0.035), (0.05, 0.035), (0.06, 0.02), (0.06, 0)], 'Steel', (sx * 2.6 + 0.385 * math.cos(q), 0.14, sz * 6.5 + 0.385 * math.sin(q)), (0, 1, 0), 6)
        for t in (0.25, 0.5, 0.75): p = a.lerp(T, t); d = (T - a).normalized(); lathe([(-0.05, 0.30 - 0.10 * t), (-0.05, 0.37 - 0.10 * t), (0.05, 0.37 - 0.10 * t), (0.05, 0.30 - 0.10 * t)], 'White', p, d, 20)
    L = lambda y, sz: Vector((sx * 2.6, 0.10, sz * 6.5)).lerp(T, (y - 0.10) / (HUB - 0.10))
    for y in (5.0, 9.2, 12.6): tube([L(y, -1), L(y, 1)], 0.085, 'White', seg=10)
    for y0, y1 in ((5.0, 9.2), (9.2, 12.6)):
        for s in (-1, 1): tube([L(y0, s), L(y1, -s)], 0.022, 'Steel', seg=6)
    rbox((0.46, 1.05, 1.25), 0.10, 'Navy', T + Vector((sx * 0.06, 0, 0)), n=(1, 1, 1)); lathe([(0, 0.44), (0.05, 0.44), (0.09, 0.36), (0.10, 0)], 'Steel', T + Vector((sx * 0.29, 0, 0)), (sx, 0, 0), 30); tube([T - Vector((sx * 0.45, 0, 0)), T], 0.30, 'Steel', seg=24)
    # はしご（南の脚の内側）
    U = (T - Vector((sx * 2.6, 0.10, 6.5))).normalized()
    for dx in (-0.17, 0.17): tube([L(2.6, 1) + Vector((dx, 0.10, 0.46)), L(14.6, 1) + Vector((dx, 0.10, 0.40))], 0.018, 'Steel', seg=6)
    for y in np.arange(2.7, 14.6, 0.33): p = L(y, 1) + Vector((0, 0.10, 0.46 - 0.06 * (y - 2.6) / 12)); tube([p - Vector((0.17, 0, 0)), p + Vector((0.17, 0, 0))], 0.011, 'Steel', seg=5)
# 乗り場：板張り・鉄のふち・短い手すり・滑り止めの黄色い線
mat('Yellow', (0.75, 0.48, 0.03), 0.7)
for k in range(24): z = -1.6 + 3.2 * (k + 0.5) / 24; rbox((3.36, 0.034, 3.2 / 24 - 0.008), 0.004, 'Plank' if k * 7 % 3 else 'PlankB', (2.70, 0.053, z), n=(1, 1, 1), arc=1)
rbox((3.40, 0.05, 3.2), 0.01, 'Gum', (2.70, 0.026, 0), n=(1, 1, 1), arc=1)
for z in (-1.61, 1.61): rbox((3.44, 0.072, 0.03), 0.006, 'Steel', (2.70, 0.035, z), n=(1, 1, 1), arc=1)
for x in (0.99, 4.41): rbox((0.03, 0.072, 3.24), 0.006, 'Steel', (x, 0.035, 0), n=(1, 1, 1), arc=1)
rbox((0.10, 0.003, 3.10), 0.001, 'Yellow', (1.12, 0.0712, 0), n=(1, 1, 1), arc=1)
for sz in (-1, 1):
    z = sz * 1.58; tube(soft([(1.10, 0.07, z), (1.10, 0.98, z), (1.18, 1.05, z), (2.52, 1.05, z), (2.60, 0.98, z), (2.60, 0.07, z)], k=2), 0.024, 'Steel', seg=10); tube([(1.10, 0.55, z), (2.60, 0.55, z)], 0.015, 'Steel', seg=8); tube([(1.85, 0.07, z), (1.85, 1.05, z)], 0.018, 'Steel', seg=8)
    for x in (1.10, 1.85, 2.60): lathe([(0, 0.055), (0.008, 0.055), (0.012, 0.03)], 'Steel', (x, 0.07, z), (0, 1, 0), 14)

PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Steel', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
finish(PARTS['Body'][0], {'Wheel': Vector((0, 0, 0))}, (1, 0, 0))
