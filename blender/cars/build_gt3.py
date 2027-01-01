# サーキットの GT3 風レースカー（架空の車）を、何もない所から組み立てて models/gt3.glb に書き出す。
#   blender -b --factory-startup --python blender/cars/build_gt3.py -- models/gt3.glb [確認用の.blend]
# エンジンが前の、長いボンネットのクーペ。実在の車の形・名前・マークは使わない。配布データも画像も使わない。
# 塗装（Paint）は白で書き出し、ゲームがプレイヤーの車は青、女の子の車はピンクに塗る（src/carmodel.js）。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import carkit
from carkit import *

mat('Paint', (0.8, 0.8, 0.8), 0.2, 0.1)
mat('Stripe', (0.86, 0.86, 0.84), 0.25)
mat('Carbon', (0.022, 0.023, 0.026), 0.34, 0.2)
mat('Suede', (0.035, 0.035, 0.04), 0.95)
mat('Seat', (0.045, 0.046, 0.052), 0.8)
mat('Belt', (0.55, 0.02, 0.02), 0.7)
mat('Cage', (0.30, 0.31, 0.33), 0.4, 0.3)
mat('GlassDark', (0.02, 0.025, 0.03), 0.05)
mat('GlassClear2', (0.35, 0.45, 0.5), 0.04, 0.0, alpha=0.2, two=True)

# ---- 下の車体 ----
Z0, Z1 = -2.20, 2.32
width = curve({-2.20: 0.96, -1.42: 1.005, -0.95: 0.975, -0.4: 0.925, 0.45: 0.915, 0.9: 0.955, 1.42: 1.0, 2.32: 0.95})
centre = curve({-2.20: 0.90, -1.5: 0.935, -0.9: 0.93, 0.2: 0.91, 0.9: 0.885, 1.4: 0.815, 1.9: 0.72, 2.32: 0.60})
crest = curve({-2.20: 0.85, -1.9: 0.915, -1.42: 0.965, -0.9: 0.915, -0.3: 0.875, 0.5: 0.875, 1.0: 0.90, 1.42: 0.905, 1.75: 0.83, 2.0: 0.71, 2.32: 0.54})
floor_ = curve({-2.20: 0.27, -1.5: 0.15, 0: 0.13, 1.5: 0.13, 2.32: 0.155})
def ends(z):
    if z > 1.70: u, n, h, y = (z - 1.70) / (Z1 - 1.70), 2.9, 3.0, 0.40
    elif z < -1.85: u, n, h, y = (-1.85 - z) / (-1.85 - Z0), 3.6, 3.6, 0.60
    else: return 1, 1, 0.5
    u = min(u, 1); return (1 - u ** n) ** (1 / n), (1 - u ** h) ** (1 / h), y
def bspline(C, count):
    m = len(C); out = []
    for k in range(count):
        t = k * m / count; i = int(t); s = t - i
        B = [(1 - s) ** 3 / 6, (3 * s ** 3 - 6 * s * s + 4) / 6, (-3 * s ** 3 + 3 * s * s + 3 * s + 1) / 6, s ** 3 / 6]
        out.append(tuple(sum(b * C[(i - 1 + j) % m][a] for j, b in enumerate(B)) for a in (0, 1)))
    return out
def section(z, count):
    fw, fh, ye = ends(z); w, yc, ys, yb = width(z), centre(z), crest(z), floor_(z); h = lambda y: ye + (y - ye) * fh
    C = [(0, yb), (0.5 * w, yb), (0.92 * w, yb), (0.995 * w, yb + 0.05), (1.01 * w, 0.33), (1.025 * w, 0.56), (1.01 * w, ys - 0.13), (0.945 * w, ys + 0.01), (0.77 * w, ys + 0.025), (0.5 * w, yc + 0.01), (0.22 * w, yc + 0.012), (0, yc + 0.012)]
    C = [(x * fw, h(y)) for x, y in C]; return [Vector((x, y, z)) for x, y in bspline(C + [(-x, y) for x, y in reversed(C[1:-1])], count)]
def loft(sec, zs, N, k0, rounds=60):
    """断面をつなぎ、k0(z) の強さで、わずかな折れをならす"""
    G = np.array([[tuple(v) for v in sec(z, N)] for z in zs]); K = np.array([k0(z) for z in zs])[:, None, None]
    for _ in range(rounds):
        S = G.copy(); S[1:-1] = (G[2:] + G[:-2]) / 2; S = (S + (np.roll(G, 1, 1) + np.roll(G, -1, 1)) / 2) / 2; G = G + (S - G) * 0.5 * K
    return [Vector(v) for r in G for v in r], grid_faces(len(zs), N, True) + [tuple(range(N)), tuple(reversed(range((len(zs) - 1) * N, len(zs) * N)))]
phi = np.linspace(0, math.pi / 2 * 0.9985, 20)[1:]
zs = [(-1.85) - (-1.85 - Z0) * math.sin(a) ** 0.72 for a in reversed(phi)] + list(np.linspace(-1.85, 1.70, 58)) + [1.70 + (Z1 - 1.70) * math.sin(a) ** 0.72 for a in phi]
bv, bf = loft(section, zs, 96, lambda z: max(0, min(1, (abs(z) - 1.35) / 0.4)))
body = weld(add(bv, bf, 'Paint', name='Shell'), 1e-5)
set_ref(bv, bf)

WZ = {'F': 1.42, 'R': -1.42}; WR = 0.345; WX = 0.835; ARCH = 0.395; SX = 0.38
for s in (-1, 1):
    for k in 'FR': prism([(WZ[k] + ARCH * math.cos(TAU * i / 60), WR + 0.015 + ARCH * math.sin(TAU * i / 60)) for i in range(60)], s * 0.58, s * 1.3, 'x', 'Dark')
CAB = [(x, z - 0.14) for x, z in rrect(0.725, 0.84, 0.2, 8)]
prism(CAB, 0.22, 1.4, 'y', 'Carbon')
prism([(x, y + 0.48) for x, y in rrect(0.70, 0.22, 0.05, 3)], 0.5, 1.0, 'z', 'Carbon')
# 前の大きな空気口と、両わきの縦の空気口
def rpoly(P, r, k=5):
    """角を半径 r ほど丸めた多角形（辺はまっすぐのまま）"""
    out = []; n = len(P)
    for i in range(n):
        a, b, c = (Vector((*P[j % n], 0)) for j in (i - 1, i, i + 1)); u_, v_ = a - b, c - b; p = b + u_ * min(r / u_.length, 0.45); q = b + v_ * min(r / v_.length, 0.45)
        out += [tuple((p * (1 - t) ** 2 + b * 2 * t * (1 - t) + q * t * t)[:2]) for t in np.linspace(0, 1, k)]
    return out
MOUTH = rpoly([(0.60, 0.225), (0.50, 0.425), (-0.50, 0.425), (-0.60, 0.225)], 0.04)
prism(MOUTH, 1.98, 2.7, 'z', 'Dark')
CHEEK = lambda s: rpoly([(s * 0.68, 0.235), (s * 0.60, 0.415), (s * 0.80, 0.475), (s * 0.84, 0.28)], 0.035)
for s in (-1, 1): prism(CHEEK(s), 1.9, 2.7, 'z', 'Dark')
# ヘッドライト（細いつり目の形）
EYE_L = lambda s: rpoly([(s * 0.49, 0.545), (s * 0.80, 0.69), (s * 0.865, 0.665), (s * 0.80, 0.575), (s * 0.60, 0.535)], 0.03)
for s in (-1, 1): prism(EYE_L(s), 1.7, 2.7, 'z', 'Dark')
# ボンネットの熱の出口・フェンダーの上のすき間
VENT = lambda s: rpoly([(s * 0.17, 1.20), (s * 0.21, 1.46), (s * 0.47, 1.40), (s * 0.45, 1.15)], 0.03)
for s in (-1, 1):
    prism(VENT(s), 0.62, 1.2, 'y', 'Dark')
    for i in range(4): prism([(s * 0.78 + x, 1.27 + i * 0.075 + z) for x, z in rrect(0.075, 0.016, 0.014, 3)], 0.6, 1.2, 'y', 'Dark')
    # 後ろのタイヤの前の空気口、前のタイヤの後ろの抜け
    prism(rpoly([(-0.84, 0.44), (-0.965, 0.78), (-0.76, 0.755), (-0.69, 0.52)], 0.04), s * 0.84, s * 1.3, 'x', 'Dark')
    prism(rpoly([(0.955, 0.24), (0.955, 0.64), (0.86, 0.60), (0.70, 0.27)], 0.03), s * 0.86, s * 1.3, 'x', 'Dark')
# 後ろ：ライトの帯の段、下の大きな空気の抜け
TAILBAND = rpoly([(0.77, 0.075), (-0.77, 0.075), (-0.70, -0.06), (0.70, -0.06)], 0.03); prism([(x, y + 0.755) for x, y in TAILBAND], -2.7, -2.03, 'z', 'Dark')
DIFF = rpoly([(0.76, 0.20), (0.64, 0.465), (-0.64, 0.465), (-0.76, 0.20)], 0.05); prism(DIFF, -2.7, -1.84, 'z', 'Dark')
apply_cuts(body, bv, bf)

# ---- 線と飾り（下の車体の面に沿わせる物） ----
seam = lambda pts, closed=False: tube(pts, 0.0032, 'Dark', closed, 5)
for s in (-1, 1):
    seam([side(s, z, y) for z, y in soft([(0.56, 0.85), (0.60, 0.6), (0.60, 0.34), (0.52, 0.255), (-0.50, 0.255), (-0.60, 0.33), (-0.64, 0.55), (-0.62, 0.86)])])
    rbox((0.012, 0.026, 0.13), 0.005, 'Carbon', side(s, -0.50, 0.76, 0.002), n=(1, 1, 1), arc=2)
    for k in 'FR':
        pts = [side(s, WZ[k] + ARCH * math.cos(a), WR + 0.015 + ARCH * math.sin(a), -0.002) for a in np.linspace(-0.45, math.pi + 0.45, 50) if WR + 0.015 + ARCH * math.sin(a) > floor_(WZ[k] + ARCH * math.cos(a)) + 0.075]
        tube(pts, 0.011, 'Paint', seg=8)
    # サイドスカート（黒い板）
    V = []
    for z in np.linspace(-0.98, 0.98, 24):
        e = side(s, z, 0.215); o = 0.075 * min(1, 0.25 + 3 * (z + 0.98) / 1.96 * 1.0) if z < 0 else 0.075 * min(1, 0.25 + 5 * (0.98 - z))
        V += [(e.x - s * 0.03, 0.155, z), (e.x + s * o, 0.118, z), (e.x + s * o, 0.106, z), (e.x - s * 0.03, 0.10, z)]
    weld(add(V, grid_faces(24, 4, True) + [(0, 1, 2, 3), tuple(23 * 4 + i for i in (3, 2, 1, 0))], 'Carbon'), sharp=35)
    # 前の小さな羽根（カナード）2 段
    for y, L in ((0.50, 0.20), (0.37, 0.25)):
        V = []
        for i, z in enumerate(np.linspace(2.06, 2.06 - L, 9)):
            e = side(s, z, y + 0.035 * i / 8); w_ = 0.085 * math.sin(math.pi * (0.25 + 0.7 * i / 8)); yy = y + 0.055 * i / 8
            V += [(e.x - s * 0.02, yy, z), (e.x + s * w_, yy + 0.012, z), (e.x + s * w_, yy + 0.006, z), (e.x - s * 0.02, yy - 0.006, z)]
        weld(add(V, grid_faces(9, 4, True) + [(0, 1, 2, 3), (35, 34, 33, 32)], 'Carbon'), sharp=35)
    # ライト：透明のふた・光の線・丸い電球・縁
    E = EYE_L(s); c = Vector((sum(p[0] for p in E) / len(E), sum(p[1] for p in E) / len(E))); m = len(E)
    add([front(c.x + (x - c.x) * k, c.y + (y - c.y) * k, 0.001) for k in (1.0, 0.66, 0.33) for x, y in E] + [front(c.x, c.y, 0.001)], grid_faces(3, m, True) + [(2 * m + i, 2 * m + (i + 1) % m, 3 * m) for i in range(m)], 'GlassClear2')
    tube([front(x, y, 0.0) for x, y in E], 0.005, 'Carbon', True, 6)
    tube([front(s * (0.53 + 0.27 * t), 0.573 + 0.088 * t, -0.022) for t in np.linspace(0, 1, 14)], 0.0075, 'CabHead', seg=8)
    for t in (0.34, 0.62, 0.88):
        p = front(s * (0.555 + 0.25 * t), 0.558 + 0.070 * t, -0.055); lathe([(-0.02, 0.022), (0.004, 0.021), (0.004, 0.017)], 'Chrome', p, (0, 0, 1), 18); lathe([(0.0, 0.017), (0.007, 0.011), (0.009, 0.0)], 'CabHead', p, (0, 0, 1), 18)
# ボンネット・前の継ぎ目、留め金、けん引の輪
seam([top(x, z) for x, z in soft([(0.66, 1.0), (0.64, 1.3), (0.56, 1.72), (0.40, 1.92), (-0.40, 1.92), (-0.56, 1.72), (-0.64, 1.3), (-0.66, 1.0)])])
for s in (-1, 1):
    p, n = hit((s * 0.40, 3, 1.80), (0, -1, 0)); lathe([(0, 0.022), (0.003, 0.021), (0.004, 0.014), (0.010, 0.006), (0.011, 0.0)], 'Alloy', p, n, 18)
    VT = VENT(s)
    for i in range(4):
        z = 1.225 + i * 0.058; xs = [p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) for p, q in zip(VT, VT[1:] + VT[:1]) if (p[1] - z) * (q[1] - z) < 0]; a, b = min(xs, key=abs), max(xs, key=abs); pa, pb = top(a, z, -0.012), top(b, z, -0.012)
        L = (pb - pa).length; rbox((L, 0.004, 0.05), 0.0015, 'Carbon', (pa + pb) / 2, (-0.5, 0, math.atan2((pb - pa).y, (pb - pa).x) if s > 0 else math.atan2((pa - pb).y, (pa - pb).x)), (1, 1, 1), arc=1)
tube([(0.36, 0.34, 2.17), (0.36, 0.33, 2.30)], 0.008, 'Belt', seg=8); tube([(0.36, 0.33 + 0.026 * math.cos(a), 2.325 + 0.026 * math.sin(a)) for a in np.linspace(0, TAU, 20)[:-1]], 0.007, 'Belt', True, 8)
# 前の空気口の網と、縁
tube([front(x, y, 0.001) for x, y in MOUTH], 0.006, 'Carbon', True, 6)
for y in (0.262, 0.298, 0.334, 0.370, 0.402):
    hw = 0.545 - (y - 0.225) * 0.43; tube(even([front(x, y, -0.05) for x in np.linspace(-hw, hw, 24)]), 0.0038, 'Trim', seg=5)
for s in (-1, 1): tube([front(x, y, 0.001) for x, y in CHEEK(s)], 0.005, 'Carbon', True, 6)
# 前の床の板（スプリッター）
xs = np.linspace(-0.97, 0.97, 41); V = []
fz = lambda x: 2.375 - 0.34 * abs(x / 0.97) ** 3.4
for x in xs: V += [(x, 0.118, fz(x)), (x, 0.104, fz(x) - 0.006), (x, 0.10, 1.84), (x, 0.126, 1.84)]
weld(add(V, grid_faces(41, 4, True) + [(0, 1, 2, 3), (163, 162, 161, 160)], 'Carbon'), sharp=35)
weld(add([(x, y, z) for x in xs for y, z in ((0.122, fz(x) - 0.10), (0.20, fz(x) - 0.135), (0.20, 1.9), (0.122, 1.9))], grid_faces(41, 4, True) + [(0, 1, 2, 3), (163, 162, 161, 160)], 'Carbon'), sharp=35)
for s in (-1, 1): tube([(s * 0.62, 0.11, fz(0.62) - 0.02), front(s * 0.60, 0.215, -0.005)], 0.005, 'Alloy', seg=6)

# 後ろのライトの帯、下の板、排気管
dz = -2.085   # 帯の奥より手前。横の端は車体の丸みに合わせて前へ回り込ませる
back_ = lambda x: dz + 0.085 * abs(x / 0.72) ** 4
tube([(x, 0.79 - 0.012 * abs(x / 0.72) ** 3, back_(x) - 0.012) for x in np.linspace(-0.715, 0.715, 40)], 0.0085, 'CabTail', seg=8)
for s in (-1, 1):
    for i in range(3): rbox((0.085, 0.024, 0.016), 0.006, 'CabTail', (s * (0.635 - i * 0.105), 0.738, back_(0.635 - i * 0.105) - 0.008), n=(1, 1, 1), arc=2)
tube([rear(x, y + 0.755, 0.001) for x, y in dense(TAILBAND, 0.03)], 0.005, 'Carbon', True, 6)
tube([rear(x, y, 0.001) for x, y in DIFF], 0.006, 'Carbon', True, 6)
V = []
for i, (z, y) in enumerate(((-1.55, 0.115), (-1.8, 0.14), (-2.0, 0.20), (-2.20, 0.285))): V += [(0.70, y, z), (-0.70, y, z), (-0.70, y + 0.012, z), (0.70, y + 0.012, z)]
weld(add(V, grid_faces(4, 4, True) + [(0, 1, 2, 3), (15, 14, 13, 12)], 'Carbon'), sharp=35)
def slab(outline, x, t, material):
    """(z, y) の輪郭の板。x の所に厚さ t で立てる"""
    n = len(outline); V = [(x + d, p[1], p[0]) for d in (-t / 2, t / 2) for p in outline]
    return weld(add(V, [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], material), sharp=35)
for x in (-0.60, -0.36, -0.13, 0.13, 0.36, 0.60): slab([(-1.62, 0.125), (-2.0, 0.205), (-2.235, 0.29), (-2.235, 0.20), (-2.10, 0.125), (-1.8, 0.10)], x, 0.010, 'Carbon')
for s in (-1, 1): lathe([(0.24, 0.046), (0.0, 0.05), (-0.006, 0.047), (0.0, 0.042), (0.16, 0.040), (0.16, 0.0)], 'Chrome', (s * 0.075, 0.385, -2.15), (0, 0, 1), 28)
rbox((0.07, 0.04, 0.02), 0.008, 'CabTail', (0, 0.31, -2.16), n=(1, 1, 1), arc=2)

# ---- 屋根と窓の部分（下の車体に載せる、別のなめらかな面） ----
ytop = curve({-2.02: 0.82, -1.75: 0.955, -1.35: 1.115, -0.95: 1.235, -0.55: 1.298, -0.25: 1.308, 0.0: 1.288, 0.3: 1.19, 0.7: 1.025, 0.93: 0.915, 1.12: 0.70})   # 前の端は急に下げて、ボンネットの面とすれすれに重ならないように
wide = curve({-2.02: 0.60, -1.6: 0.70, -1.0: 0.815, -0.3: 0.845, 0.4: 0.845, 0.8: 0.80, 1.12: 0.72})
def canopy(z, count, d=0.0):
    yt, w = ytop(z) - d, wide(z) - d; lean = 0.50 * max(0, yt - 0.86); wt = w - lean; ym = (yt + 0.80) / 2; bot = 0.52 - d * 3
    C = [(0, bot), (0.6 * w, bot), (w, bot), (w * 1.005, min(0.72, yt - 0.10)), (w, min(0.84, yt - 0.055)), (w - lean * 0.48, min(ym + 0.02, yt - 0.03)), (wt + 0.035, yt - 0.055), (wt - 0.06, yt - 0.006), (wt * 0.62, yt + 0.006), (wt * 0.28, yt + 0.010), (0, yt + 0.010)]
    return [Vector((x, y, z)) for x, y in bspline(C + [(-x, y) for x, y in reversed(C[1:-1])], count)]
cz = list(np.linspace(-2.0, 1.10, 74)); SURF = carkit.REF
cv, cf = loft(canopy, cz, 96, lambda z: 0.6, 12)
shell = weld(add(cv, cf, 'Paint', name='Canopy'), 1e-5)
iv, if_ = loft(lambda z, n: canopy(z, n, 0.028), list(np.linspace(-1.93, 1.03, 50)), 64, lambda z: 0.6, 12)
inner = weld(add(iv, if_, 'Suede', keep=False), 1e-5); set_ref(cv, cf)
carkit.cuts.append(inner)
# 窓の形：前（正面から見た x, y）、横（z, y）、後ろ（上から見た x, z）
WS = rpoly([(0.735, 0.895), (0.555, 1.225), (0.38, 1.256), (-0.38, 1.256), (-0.555, 1.225), (-0.735, 0.895), (-0.4, 0.872), (0.4, 0.872)], 0.06)
SW = rpoly([(0.72, 0.925), (0.36, 1.085), (0.05, 1.200), (-0.16, 1.236), (-0.46, 1.238), (-0.665, 1.212), (-0.72, 0.93)], 0.05)
QW = rpoly([(-0.755, 1.195), (-0.98, 1.125), (-1.36, 0.960), (-0.81, 0.94)], 0.035)
RW = rpoly([(0.44, -0.97), (0.50, -1.66), (-0.50, -1.66), (-0.44, -0.97)], 0.07)
prism(WS, 0.02, 1.6, 'z', 'Trim')
for s in (-1, 1): prism(SW, s * 0.4, s * 1.2, 'x', 'Trim'); prism(QW, s * 0.4, s * 1.2, 'x', 'Trim')
prism(RW, 0.9, 1.5, 'y', 'Trim')
apply_cuts(shell, cv, cf)
roof_ = [v.co.z for v in shell.data.vertices]
assert max(roof_) > 1.28 and len(shell.data.polygons) > 3000, f'屋根のくり抜きに失敗 {len(shell.data.polygons)}'
def pane(outline, cast, material='GlassClear', rings=(1.0, 0.8, 0.6, 0.4, 0.2), step=0.05):
    """窓の形を、屋根の面に沿ったガラスにする"""
    O = [tuple(p) for p in dense([(a, b, 0) for a, b in outline], step)]; n = len(O); cx, cy = sum(p[0] for p in O) / n, sum(p[1] for p in O) / n
    V = [cast(cx + (p[0] - cx) * k, cy + (p[1] - cy) * k) for k in rings for p in O] + [cast(cx, cy)]
    add(V, grid_faces(len(rings), n, True) + [((len(rings) - 1) * n + i, (len(rings) - 1) * n + (i + 1) % n, len(rings) * n) for i in range(n)], material)
    tube([cast(p[0], p[1]) for p in O], 0.007, 'Trim', True, 6)
pane(WS, lambda x, y: front(x, y, -0.004))
for s in (-1, 1): pane(SW, lambda z, y: side(s, z, y, -0.004)); pane(QW, lambda z, y: side(s, z, y, -0.004))
pane(RW, lambda x, z: top(x, z, -0.004))
# 屋根の空気取り入れ口・アンテナ・ワイパー
roof = top
def scoop(p, e):
    p = Vector(p); t = (p.z + 0.17) / 0.34; p.y *= 0.25 + 0.75 * min(1, max(0, t)) ** 0.8; p.x *= 0.72 + 0.28 * min(1, max(0, t)); return p
rbox((0.30, 0.075, 0.34), 0.022, 'Carbon', roof(0, -0.38, 0.018), (0.03, 0, 0), (4, 2, 6), scoop)
rbox((0.245, 0.034, 0.01), 0.012, 'Dark', roof(0, -0.205, 0.022), n=(2, 1, 1), arc=2)
tube([roof(0.2, -0.82, 0), roof(0.2, -0.86, 0.13)], lambda t: 0.005 - 0.003 * t, 'Trim', seg=6)
tube([front(x, 0.905 + 0.02 * (1 - abs(x - 0.2) / 0.5), 0.010) for x in np.linspace(0.52, -0.12, 14)], 0.005, 'Trim', seg=5); tube([front(0.0, 0.885, 0.01), front(0.12, 0.91, 0.016)], 0.008, 'Trim', seg=6)
# 屋根と車体の合わせ目（黒いゴム）
CAN = carkit.REF; carkit.REF = SURF
# 塗り分けの帯（白）：ボンネット・屋根・後ろ
def band(x0, x1, za, zb, n, ref, lift=0.0012):
    carkit.REF = ref; V = [top(x, z, lift) for z in np.linspace(za, zb, n) for x in np.linspace(x0, x1, 5)]; add(V, grid_faces(n, 5), 'Stripe', flip=zb > za); carkit.REF = SURF
for x0, x1 in ((0.035, 0.135), (-0.135, -0.035)):
    band(x0, x1, 1.06, 2.12, 30, SURF); band(x0, x1, -0.96, -0.60, 10, CAN); band(x0, x1, -0.16, -0.02, 6, CAN); band(x0, x1, -2.06, -1.86, 8, SURF)
# 給油口
p, n = (lambda q: q)(hit((3, 0.82, -1.08), (-1, 0, 0))); lathe([(0, 0.05), (0.003, 0.049), (0.004, 0.042), (0.006, 0.036), (0.006, 0.0)], 'Alloy', p, n, 28)

# ---- 後ろの羽根 ----
WY, WZc = 1.315, -2.10
def foil(t):   # 断面（z 前後, y）。上が平らで、下がふくらむ
    c = 0.33; U = [(c * (0.5 - 0.5 * (1 - math.cos(a))), 0.0) for a in np.linspace(0, math.pi, 12)]
    thick = lambda s_: 0.060 * (1.4845 * math.sqrt(max(s_, 0)) - 0.63 * s_ - 1.758 * s_ ** 2 + 1.4215 * s_ ** 3 - 0.5075 * s_ ** 4)
    S = [0.5 - 0.5 * math.cos(a) for a in np.linspace(0, math.pi, 12)]
    up = [(c * (0.5 - s_), thick(s_) * 1.5) for s_ in S]; lo = [(c * (0.5 - s_), -thick(s_) * 3.2 - 0.02 * math.sin(math.pi * s_)) for s_ in reversed(S[1:-1])]
    a = 0.13; return [(z * math.cos(a) + y * math.sin(a), -z * math.sin(a) + y * math.cos(a)) for z, y in up + lo]
F = foil(0); nfo = len(F); hw = 0.93
V = [(x, WY + y - 0.03 * (x / hw) ** 4, WZc + z) for x in np.linspace(-hw, hw, 21) for z, y in F]
weld(add(V, grid_faces(21, nfo, True) + [tuple(range(nfo)), tuple(reversed(range(20 * nfo, 21 * nfo)))], 'Carbon'), sharp=45)
for s in (-1, 1):
    slab(rpoly([(WZc + 0.205, WY - 0.02), (WZc + 0.15, WY + 0.06), (WZc - 0.215, WY + 0.10), (WZc - 0.215, WY - 0.14), (WZc - 0.02, WY - 0.17), (WZc + 0.17, WY - 0.10)], 0.022), s * (hw + 0.004), 0.010, 'Paint')
    # 羽根を上からつる支え
    x = s * 0.36; b = top(x, -1.80, -0.02)
    path = [Vector((x, b.y, -1.76)), Vector((x, 1.10, -1.84)), Vector((x, 1.30, -1.90)), Vector((x, 1.385, -2.00)), Vector((x, 1.372, -2.10)), Vector((x, 1.325, -2.12))]
    path = soft(path, False, 2); nr = []
    for i, q in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); w_ = 0.055 * (1 - 0.55 * i / len(path)); d = Vector((0, t.z, -t.y)) * w_
        nr += [q + d + Vector((0.006, 0, 0)), q - d + Vector((0.006, 0, 0)), q - d - Vector((0.006, 0, 0)), q + d - Vector((0.006, 0, 0))]
    weld(add(nr, grid_faces(len(path), 4, True) + [(0, 1, 2, 3), tuple(len(nr) - 4 + i for i in (3, 2, 1, 0))], 'Carbon'), sharp=35)
    rbox((0.06, 0.012, 0.16), 0.005, 'Carbon', top(x, -1.80, 0.004), (-0.06, 0, 0), (1, 1, 1), arc=2)

# ---- 鏡 ----
EYE = Vector((0.38, 1.12, -0.35))
plate((0.0, 1.17, 0.09), EYE, 0.11, 0.025, 0.014, 'Mirror', True, 'Trim'); tube([(0, 1.255, 0.07), (0, 1.19, 0.115)], 0.006, 'Trim', seg=8)
for s in (-1, 1):
    at = Vector((s * 1.005, 0.965, 0.46)); plate(at, EYE + Vector((s * 0.9, -0.02, -1.6)), 0.085, 0.045, 0.03, 'Mirror', True, 'Paint', 0.085, 8)
    for dz_ in (0.0, 0.05): tube([side(s, 0.50 + dz_, 0.86, -0.01), at + Vector((-s * 0.05, -0.03, 0.035 + dz_ * 0.4))], 0.0085, 'Carbon', seg=8)

# ---- 室内（レースカーの、むき出しのカーボン） ----
def sbase(p, e):
    p = Vector(p); p.y += 0.07 * max(0, (abs(p.x) - 0.15) / 0.1) ** 1.6 * (1 if e.y > 0 else 0); return p
def sback(p, e):
    p = Vector(p); t = (p.y + 0.39) / 0.78
    if e.z > -0.5: p.z += 0.13 * max(0, (abs(p.x) - 0.13) / 0.12) ** 1.7 * (0.55 + 0.45 * math.cos(3 * math.pi * min(max(t, 0), 1)) ** 2)
    p.x *= 1 - 0.20 * max(0, t) ** 3; return p
rbox((0.50, 0.14, 0.50), 0.045, 'Seat', (SX, 0.345, -0.225), (-0.12, 0, 0), (20, 2, 6), sbase)
rbox((0.50, 0.80, 0.10), 0.042, 'Seat', (SX, 0.73, -0.615), (-0.22, 0, 0), (20, 16, 2), sback)
rbox((0.42, 0.12, 0.44), 0.02, 'Carbon', (SX, 0.27, -0.25), n=(1, 1, 1), arc=2)
for dx in (-0.085, 0.085): tube([Vector((SX + dx, 0.86, -0.585)), Vector((SX + dx, 0.70, -0.505)), Vector((SX + dx * 0.7, 0.50, -0.43)), Vector((SX + dx * 0.25, 0.435, -0.34))], 0.02, 'Belt', seg=8, squash=((0, 0.5, 1), 0.25))
lathe([(-0.008, 0.026), (0.01, 0.026), (0.014, 0.02), (0.014, 0.0)], 'Alloy', (SX, 0.45, -0.345), (0, 0.8, 0.6), 20)
rbox((0.20, 0.17, 1.30), 0.03, 'Carbon', (0, 0.31, -0.12), n=(1, 1, 4))
V = [(z, y) for z, y in ((0.94, 0.90), (0.50, 0.925), (0.385, 0.905), (0.375, 0.80), (0.46, 0.66), (0.94, 0.63))]
dash_ = extrude(smooth(V), 0.735, 'Suede', 0.03)
# 庇・スイッチの板・つまみ
rbox((0.27, 0.10, 0.16), 0.03, 'Suede', (SX, 0.90, 0.47), n=(3, 2, 2)); rbox((0.165, 0.085, 0.02), 0.008, 'Trim', (SX, 0.90, 0.388), (-0.2, 0, 0), (1, 1, 1), arc=2)
rbox((0.24, 0.20, 0.03), 0.012, 'Carbon', (0.0, 0.66, 0.37), (-0.5, 0, 0), (1, 1, 1), arc=2)
M = Matrix.Translation((0, 0.66, 0.37)) @ Matrix.Rotation(-0.5, 4, 'X')
for i in range(4):
    for j in range(3):
        q = M @ Vector((-0.078 + i * 0.052, 0.055 - j * 0.055, -0.016)); ax = (M.to_3x3() @ Vector((0, 0, -1)))
        if j == 2: lathe([(0, 0.014), (0.004, 0.013), (0.016, 0.011), (0.018, 0)], 'Alloy', q, ax, 16)
        else: lathe([(0, 0.011), (0.007, 0.010), (0.008, 0)], ('Belt', 'Amber', 'Alloy', 'Cage')[(i + j) % 4], q, ax, 14)
# 変速レバー（高い位置の、まっすぐな棒）と、ドアの内側の板・消火器
tube([(0.06, 0.40, 0.14), (0.06, 0.66, 0.12)], 0.009, 'Alloy', seg=10); lathe([(-0.045, 0.0), (-0.04, 0.014), (0, 0.018), (0.03, 0.018), (0.04, 0.0)], 'Suede', (0.06, 0.68, 0.118), (0, 1, 0), 18)
for s in (-1, 1): rbox((0.02, 0.48, 1.12), 0.008, 'Carbon', (s * 0.725, 0.60, -0.08), n=(1, 1, 1), arc=2); tube([(s * 0.71, 0.74, 0.12), (s * 0.685, 0.735, 0.08), (s * 0.685, 0.725, -0.10), (s * 0.71, 0.72, -0.14)], 0.008, 'Belt', seg=8)
tube([(-0.38, 0.32, -0.42), (-0.38, 0.32, 0.02)], 0.06, 'Belt', seg=20)
for x, h in ((0.30, 0.12), (0.42, 0.10)): rbox((0.07, h, 0.012), 0.005, 'Alloy', (x, 0.36, 0.78), (0.5, 0, 0), (1, 1, 1), arc=2); tube([(x, 0.33, 0.80), (x, 0.24, 0.84)], 0.007, 'Trim', seg=6)
# ロールケージ：屋根の内側に沿わせる
def inside(x, z, d=0.055): carkit.REF = CAN; p = top(x, z, -d); carkit.REF = SURF; return p
hoop = lambda z, x0=0.69: soft([(-x0, 0.30, z), (-x0, 0.85, z)] + [inside(x, z) for x in (-0.50, -0.25, 0, 0.25, 0.50)] + [(x0, 0.85, z), (x0, 0.30, z)], False, 2)
tube(hoop(-0.80), 0.019, 'Cage', seg=10)
for s in (-1, 1):
    tube(soft([inside(s * 0.49, -0.80), inside(s * 0.50, -0.3), inside(s * 0.52, 0.02), (s * 0.755, 0.93, 0.60), (s * 0.70, 0.66, 0.60), (s * 0.69, 0.30, 0.56)], False, 2), 0.019, 'Cage', seg=10)
    tube([inside(s * 0.40, -0.80), (s * 0.45, 0.70, -1.02)], 0.016, 'Cage', seg=8)
    tube([(s * 0.69, 0.34, 0.50), (s * 0.68, 0.62, -0.78)], 0.016, 'Cage', seg=8); tube([(s * 0.69, 0.62, 0.50), (s * 0.68, 0.34, -0.78)], 0.016, 'Cage', seg=8)
tube([(-0.66, 0.42, -0.80), (0.42, 1.10, -0.80)], 0.016, 'Cage', seg=8); tube([inside(-0.50, 0.03, 0.05), inside(0, 0.05, 0.045), inside(0.50, 0.03, 0.05)], 0.014, 'Cage', seg=8)
rbox((1.44, 0.5, 0.02), 0.008, 'Carbon', (0, 0.55, -0.975), (-0.12, 0, 0), (1, 1, 1), arc=1)
rbox((1.5, 0.05, 3.2), 0.02, 'Dark', (0, 0.125, -0.05), n=(1, 1, 1), arc=1)

# ---- ハンドル（四角いレース用。真ん中は盤とボタン） ----
ST = Vector((SX, 0.80, 0.165)); AX = Vector((0, 0.38, -0.925)).normalized(); SU = Vector((0, -AX.z, AX.y)); sq = lambda x, y, d=0.0: ST + Vector((-x, 0, 0)) + SU * y + AX * d
for s in (-1, 1): tube(soft([sq(s * 0.05, 0.075), sq(s * 0.125, 0.088), sq(s * 0.152, 0.03, 0.004), sq(s * 0.145, -0.05), sq(s * 0.10, -0.088), sq(s * 0.04, -0.075)], False, 3), 0.0145, 'Suede', seg=10, group='Steer')
pl = soft([(0.10, 0.072), (0.115, 0.0), (0.085, -0.078), (-0.085, -0.078), (-0.115, 0.0), (-0.10, 0.072)], True, 2); m = len(pl)
weld(add([sq(p.x, p.y, d) for d in (-0.018, 0.004) for p in pl], [tuple(range(m)), tuple(reversed(range(m, 2 * m)))] + [(i, m + i, m + (i + 1) % m, (i + 1) % m) for i in range(m)], 'Carbon', 'Steer'), sharp=35)
for i, (x, y) in enumerate(((0.075, 0.045), (-0.075, 0.045), (0.082, 0.005), (-0.082, 0.005), (0.065, -0.04), (-0.065, -0.04))): lathe([(0.003, 0.0125), (0.010, 0.0115), (0.011, 0.0)], ('Belt', 'Alloy', 'Amber', 'Cage', 'Alloy', 'Belt')[i], sq(x, y), AX, 16, 'Steer')
for i, x in enumerate((-0.028, 0.0, 0.028)): lathe([(0.003, 0.013), (0.016, 0.0105), (0.017, 0.0)], 'Trim', sq(x, -0.048), AX, 16, 'Steer')
rbox((0.10, 0.045, 0.004), 0.0015, 'GlassDark', (0, 0, 0), n=(1, 1, 1), arc=1, group='Steer')
o = PARTS['Steer'][-1]
R_ = Matrix(((-1, 0, 0), (0, SU.y, SU.z), (0, AX.y, AX.z))).transposed()
for v in o.data.vertices:
    q = R_ @ Vector((v.co.x, v.co.z, -v.co.y)); q = ST + q + SU * 0.018 + AX * 0.006; v.co = (q.x, -q.z, q.y)
tube([ST - AX * 0.015, ST - AX * 0.28], 0.024, 'Trim', seg=14)
for s in (-1, 1): slab_ = weld(add([sq(s * x, y, -0.035 + d) for d in (0, 0.004) for x, y in ((0.06, -0.02), (0.125, -0.035), (0.135, 0.045), (0.06, 0.03))], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'Alloy', 'Steer', smooth=False))

# ---- 車輪（溝のないレース用タイヤ、1 本ナットの 10 本スポーク） ----
TW = 0.15
CORNERS = (('LF', 1, WZ['F']), ('RF', -1, WZ['F']), ('LR', 1, WZ['R']), ('RR', -1, WZ['R'])); ORIGIN = {'Steer': ST}
for name, s, z in CORNERS:
    g = 'Wheel_' + name; o = (s * WX, WR, z); ax = (s, 0, 0); C = Vector(o); A = Vector(ax); ORIGIN[g] = ORIGIN['Caliper_' + name] = C
    lathe([(-0.13, 0.238), (-TW, 0.26), (-TW * 1.03, 0.295), (-TW * 0.96, 0.328), (-TW * 0.86, 0.342), (-TW * 0.5, WR), (TW * 0.5, WR), (TW * 0.86, 0.342), (TW * 0.96, 0.328), (TW * 1.03, 0.295), (TW, 0.26), (0.13, 0.238)], 'Tire', o, ax, 64, g, 40)
    lathe([(TW * 1.022, 0.283), (TW * 1.036, 0.289), (TW * 1.034, 0.296)], 'Stripe', o, ax, 64, g, 60)
    lathe([(-0.13, 0.242), (-0.10, 0.228), (0.0, 0.222), (0.10, 0.226), (0.128, 0.238), (0.134, 0.243), (0.138, 0.239), (0.132, 0.229), (0.112, 0.219), (0.0, 0.212), (-0.10, 0.218)], 'Alloy', o, ax, 56, g, 50)
    for i in range(10):
        a = TAU * i / 10; V = []
        for r, w, x, th, tw in ((0.040, 0.015, 0.070, 0.035, 0.0), (0.10, 0.012, 0.088, 0.028, 0.03), (0.17, 0.011, 0.106, 0.024, 0.06), (0.222, 0.020, 0.112, 0.024, 0.08)):
            d = Vector((0, math.cos(a + tw), math.sin(a + tw))); t = A.cross(d)
            V += [C + d * r + t * w + A * (x - th), C + d * r + t * w * 0.7 + A * x, C + d * r - t * w * 0.7 + A * x, C + d * r - t * w + A * (x - th)]
        weld(add(V, [(j * 4 + k, j * 4 + (k + 1) % 4, j * 4 + 4 + (k + 1) % 4, j * 4 + 4 + k) for j in range(3) for k in range(4)], 'Alloy', g), sharp=35)
    lathe([(0.03, 0.062), (0.066, 0.060), (0.076, 0.050), (0.078, 0.034)], 'Alloy', o, ax, 32, g, 40); lathe([(0.07, 0.034), (0.10, 0.032), (0.104, 0.027), (0.104, 0.014), (0.090, 0.012), (0.090, 0.0)], 'Belt', o, ax, 6, g, 30)
    lathe([(-0.01, 0.07), (-0.01, 0.185), (0.018, 0.185), (0.018, 0.07)], 'Cage', o, ax, 44, g, 30); lathe([(-0.125, 0.225), (-0.124, 0.0)], 'Dark', o, ax, 24, g)
    V = []; c0 = Vector((0, 0.25, -0.97 if name[1] == 'F' else 0.97)).normalized()
    for i in range(10):
        a = -0.50 + i / 9; d = Vector((0, c0.y * math.cos(a) - c0.z * math.sin(a), c0.z * math.cos(a) + c0.y * math.sin(a)))
        for x, r in ((-0.04, 0.11), (-0.04, 0.203), (0.044, 0.203), (0.052, 0.192), (0.052, 0.118), (0.044, 0.11)): V.append(C + d * r + A * x)
    weld(add(V, grid_faces(10, 6, True) + [tuple(range(6)), tuple(range(54, 60))], 'Belt', 'Caliper_' + name), sharp=35)
finish(body, ORIGIN, AX)
