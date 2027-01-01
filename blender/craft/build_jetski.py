# 桟橋のジェットスキー（架空の 3 人乗りの水上バイク）を、何もない所から組み立てて models/jetski.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_jetski.py -- models/jetski.glb [確認用の.blend]
# 実在の機種の形・名前・マークは使わない。配布データも画像も使わない（形と材質だけ）。
# 座標はゲームと同じ（+X が左・+Y が上・+Z が前、y 0 がほぼ喫水線、m）。席の上 0.84・ハンドルの中心 (0, 1.02, 0.3) は src/jetski.js と合わせる。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('Paint', (0.62, 0.018, 0.016), 0.16)
mat('Gelcoat', (0.86, 0.87, 0.86), 0.2)
mat('Plastic', (0.022, 0.024, 0.028), 0.5)
mat('Rubber', (0.012, 0.012, 0.014), 0.8)
mat('FootMat', (0.045, 0.05, 0.058), 0.95)
mat('Vinyl', (0.028, 0.03, 0.034), 0.6)
mat('VinylRed', (0.42, 0.016, 0.014), 0.55)
mat('Steel', (0.72, 0.74, 0.76), 0.22, 1.0)
mat('Screen', (0.01, 0.014, 0.02), 0.15)
mat('GlassSmoke', (0.03, 0.04, 0.05), 0.05, alpha=0.55, two=True)

Z0, Z1 = -1.62, 1.68
w = curve({-1.62: 0.50, -1.3: 0.565, -0.4: 0.605, 0.4: 0.585, 0.9: 0.475, 1.25: 0.335, 1.5: 0.185, 1.62: 0.095, 1.68: 0.03})
rail = curve({-1.62: 0.30, -0.5: 0.315, 0.5: 0.36, 1.1: 0.44, 1.68: 0.55})

# ---- 船底（深い V・段・水を切る筋） ----
keel = curve({-1.62: -0.19, 0: -0.235, 0.7: -0.18, 1.1: -0.04, 1.4: 0.17, 1.6: 0.41, 1.68: 0.53})
chine = curve({-1.62: -0.03, 0: -0.035, 0.7: 0.04, 1.1: 0.17, 1.4: 0.335, 1.68: 0.545})
zs = list(np.linspace(Z0, 0.9, 46)) + list(np.linspace(0.9, Z1, 34))[1:]
def bottom(z):
    W, yk, yc, yr = w(z), keel(z), chine(z), rail(z); cx = 0.86 * W; P = [(0, yk)]
    for u in (0.34, 0.66):       # 筋
        y = yk + (yc - yk) * u; P += [(cx * u, y), (cx * u + 0.014 * min(1, W / 0.3), y - 0.012 * min(1, W / 0.3)), (cx * u + 0.02 * min(1, W / 0.3), y + 0.006)]
    P += [(cx, yc), (cx + 0.025 * min(1, W / 0.3), yc + 0.004), (W - 0.035 * min(1, W / 0.3), yc + (yr - yc) * 0.45), (W - 0.008 * min(1, W / 0.3), yr - 0.015), (W, yr)]
    return [Vector((x, y, z)) for x, y in P]
B = [mirrored(bottom(z)) for z in zs]
nb = len(B[0]); mid = (nb - 1) / 2
skin(B, 'Gelcoat', lambda i, j: 'Plastic' if abs(j + 0.5 - mid) < 8 else 'Gelcoat', 28)
add(B[0], [tuple(reversed(range(nb)))], 'Plastic', smooth=False)

# ---- 甲板：へり・足を置くくぼみ・席の台・前のカウルを、1 枚の面でつなぐ ----
ped = curve({-1.62: 0.415, -1.47: 0.42, -1.40: 0.62, -1.34: 0.70, 0.0: 0.69, 0.22: 0.75, 0.42: 0.86, 0.60: 0.905, 0.85: 0.86, 1.15: 0.76, 1.45: 0.65, 1.68: 0.57})
px = curve({-1.62: 0.24, -1.4: 0.20, 0.0: 0.185, 0.3: 0.225, 0.6: 0.30, 0.9: 0.27, 1.2: 0.18, 1.5: 0.085, 1.68: 0.012})
fl = curve({-1.62: 0.41, -1.45: 0.41, -1.25: 0.345, 0.3: 0.335, 0.5: 0.40, 0.72: 0.58, 0.95: 0.655, 1.2: 0.635, 1.45: 0.60, 1.68: 0.565})
lip = curve({-1.62: 0.07, -1.45: 0.085, -1.1: 0.13, 0.3: 0.14, 0.8: 0.10, 1.2: 0.07, 1.68: 0.02})
DN = 61
def deck(z):
    W, yr, yt, x, yf, l = w(z), rail(z), ped(z), px(z), fl(z), lip(z); k = min(1, W / 0.5)
    xo = W - 0.135 * k; xi = min(x + 0.075 * k, xo - 0.01)
    C = [(0, yt), (x * 0.45, yt), (x * 0.82, yt - 0.012), (x, yt - 0.06 * k - 0.15 * (yt - yf)), (x + 0.018 * k, yf + 0.25 * (yt - yf)), (xi, yf + 0.004), (xi + (xo - xi) * 0.5, yf), (xo, yf + 0.004), (W - 0.095 * k, max(yf, yr + l) * 0.5 + (yr + l) * 0.5), (W - 0.05 * k, yr + l + 0.005), (W - 0.014 * k, yr + l * 0.72), (W - 0.004, yr + l * 0.3), (W, yr)]
    return [p + Vector((0, 0, z)) for p in spline([(a, b, 0) for a, b in C], DN)]
dz = list(np.linspace(Z0, -1.5, 6)) + list(np.linspace(-1.5, -1.3, 14))[1:] + list(np.linspace(-1.3, 0.2, 40))[1:] + list(np.linspace(0.2, 1.3, 46))[1:] + list(np.linspace(1.3, Z1, 16))[1:]
D = [mirrored(deck(z)) for z in dz]
nd = len(D[0]); dm = (nd - 1) / 2
def deckmat(i, j):
    z = (dz[i] + dz[i + 1]) / 2; t = abs(j + 0.5 - dm) / (DN - 1) * 12      # t：断面の点の番号（0 真ん中 〜 12 へり）
    if z < 0.60 and 4.6 < t < 7.6: return 'FootMat'
    if z < -1.47 and t < 7.6: return 'FootMat'
    if t > 9.3: return 'Gelcoat'
    return 'Paint' if z > 0.16 or t > 7.6 else 'Plastic'
shell = facing_to(skin(D, 'Paint', deckmat), (0, 1, 0))
back = D[0]; c0 = Vector((0, 0.3, Z0)); add(back + [c0], [(i + 1, i, nd) for i in range(nd - 1)], 'Gelcoat', smooth=False)
DV = [v for r in D for v in r]; DF = grid_faces(len(D), nd)
set_ref(DV + [v for r in B for v in r], DF + [tuple(a + len(DV) for a in f) for f in grid_faces(len(B), nb)])
# へりのゴム（ぐるりと一周）
R = [Vector((w(z) + 0.004, rail(z), z)) for z in np.linspace(Z0 + 0.01, 1.665, 90)]
tube(R + [Vector((-p.x, p.y, p.z)) for p in reversed(R)], 0.021, 'Rubber', seg=10, squash=((0, 1, 0), 1.35))
tube([Vector((x, 0.30, Z0 - 0.004)) for x in np.linspace(-0.5, 0.5, 20)], 0.019, 'Rubber', seg=8, squash=((0, 1, 0), 1.35))
tube([p + Vector((0.019 if p.x > 0 else -0.019, 0.0, 0)) for p in R[3:-6]], 0.004, 'Steel', seg=6); tube([Vector((-p.x - 0.019, p.y, p.z)) for p in R[3:-6]], 0.004, 'Steel', seg=6)

# ---- 足もとの滑り止めの溝・後ろの台 ----
for s in (-1, 1):
    for z in np.arange(-1.22, 0.36, 0.055):
        W = w(z); a, b = px(z) + 0.10, W - 0.155
        if b - a > 0.04: tube([top(s * x, z + 0.02 * (x - a) / (b - a), 0.002) for x in np.linspace(a, b, 5)], 0.0045, 'Rubber', seg=5)
for z in np.arange(-1.60, -1.47, 0.03): tube([top(x, z, 0.002) for x in np.linspace(-0.36, 0.36, 14)], 0.004, 'Rubber', seg=5)

# ---- 席（前後に長い一本の席。前の人と後ろの人のあいだに小さな段） ----
st = curve({-1.42: 0.79, -1.34: 0.835, -1.25: 0.842, -0.72: 0.842, -0.60: 0.862, -0.50: 0.842, -0.1: 0.84, 0.08: 0.852, 0.24: 0.895, 0.34: 0.90})
sx = curve({-1.42: 0.17, -1.3: 0.225, -0.9: 0.235, -0.45: 0.215, 0.0: 0.175, 0.34: 0.165})
def seat(z, shrink=1.0):
    y, x = st(z), sx(z) * shrink; lo = 0.66 + 0.10 * max(0, z) / 0.34
    C = [(0, y), (x * 0.5, y), (x * 0.86, y - 0.004), (x * 1.03, y - 0.035), (x * 1.04, y - 0.08), (x * 0.98, lo), (x * 0.9, lo - 0.02)]
    return [p + Vector((0, 0, z)) for p in spline([(a, b, 0) for a, b in C], 25)]
szs = list(np.linspace(-1.42, 0.34, 72)); S = [mirrored(seat(z)) for z in szs]; ns = len(S[0]); sm = (ns - 1) / 2
skin(S, 'Vinyl', lambda i, j: 'VinylRed' if 9.0 < abs(j + 0.5 - sm) < 13.0 and -1.3 < szs[i] < 0.2 else 'Vinyl')
for r, f in ((S[0], True), (S[-1], False)): add(r, [tuple(range(ns)) if f else tuple(reversed(range(ns)))], 'Vinyl')
for s in (-1, 1):     # 縫い目
    for j in (9, 13): tube([S[i][int(sm) + s * j] + Vector((0, 0.0015, 0)) for i in range(5, 62)], 0.0028, 'Rubber', seg=5)
for z in (-1.1, -0.93, -0.76, -0.40, -0.25, -0.10):
    r = seat(z); tube([Vector((s_ * p.x, p.y + 0.001, p.z)) for s_, q in ((-1, list(reversed(r[1:10]))), (1, r[0:10])) for p in q], 0.0026, 'Rubber', seg=5)
tube([Vector((s_ * p.x * 1.02, p.y, p.z)) for s_, q in ((-1, list(reversed(seat(-0.60)[1:18]))), (1, seat(-0.60)[0:18])) for p in q], 0.006, 'VinylRed', seg=6)
# 後ろの持ち手・引っぱる環・折りたたみの踏み段
tube(soft([(-0.17, 0.74, -1.36), (-0.175, 0.80, -1.45), (-0.12, 0.825, -1.50), (0.12, 0.825, -1.50), (0.175, 0.80, -1.45), (0.17, 0.74, -1.36)]), 0.016, 'Plastic', seg=12)
tube(soft([(-0.045, 0.43, -1.565), (-0.045, 0.475, -1.59), (0.045, 0.475, -1.59), (0.045, 0.43, -1.565)]), 0.008, 'Steel', seg=8)
tube(soft([(-0.19, 0.27, -1.63), (-0.19, 0.11, -1.655), (0.19, 0.11, -1.655), (0.19, 0.27, -1.63)]), 0.012, 'Steel', seg=10)

# ---- 前のカウル：合わせ目・黒い中央の帯・空気口・風よけ ----
def strip(points, half, material, d=0.003, n=9, taper=True):
    """上の面に沿った帯。points は (x, z)"""
    V = []
    P = soft(points, k=3); m = len(P)
    for i, p in enumerate(P):
        t = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]; q = Vector((t.y, -t.x)).normalized(); h = half * (min(1, 5 * min(i, m - 1 - i) / m + 0.08) if taper else 1)
        V += [top(p.x + q.x * h * u, p.y + q.y * h * u, d * (1 - 0.6 * abs(u) ** 4)) for u in np.linspace(-1, 1, n)]
    facing_to(weld(add(V, grid_faces(m, n), material)), (0, 1, 0))
for s in (-1, 1):
    tube([top(s * x, z, 0.001) for x, z in soft([(0.27, 0.50), (0.285, 0.80), (0.21, 1.12), (0.10, 1.38), (0.0, 1.43)], k=4)], 0.0035, 'Rubber', seg=5)
    strip([(s * 0.345, 0.62), (s * 0.30, 0.95), (s * 0.17, 1.30)], 0.014, 'Gelcoat', 0.0025)
    strip([(s * 0.245, 0.66), (s * 0.20, 0.80), (s * 0.14, 0.92)], 0.036, 'Rubber', 0.003)      # 空気口
    for k in range(5): z = 0.68 + k * 0.05; x = 0.235 - k * 0.024; tube([top(s * (x - 0.032), z + 0.012, 0.004), top(s * (x + 0.032), z - 0.008, 0.004)], 0.0045, 'Plastic', seg=6)
strip([(0, 0.80), (0, 1.05), (0, 1.36)], 0.055, 'Plastic', 0.003)
# 風よけ（低い、煙色の板）
def visor(u, v):
    b = top(0.25 * u, 0.70 - 0.16 * abs(u) ** 2.2, -0.002); return b + Vector((-0.03 * u * v, 0.125 * v * (1 - 0.35 * u * u), -0.10 * v - 0.012 * math.sin(math.pi * v)))
VU = np.linspace(-1, 1, 29); add([visor(u, v) for v in np.linspace(0, 1, 7) for u in VU], grid_faces(7, 29), 'GlassSmoke')
tube([visor(-1, v) for v in np.linspace(0, 1, 6)] + [visor(u, 1) for u in VU[1:-1]] + [visor(1, v) for v in np.linspace(1, 0, 6)], 0.0045, 'Plastic', seg=6)
tube([visor(u, 0) + Vector((0, 0.002, 0)) for u in VU], 0.007, 'Rubber', seg=6)
# 計器（煙色の面。速さは src/craftmodel.js が重ねて描く）と、その台
rbox((0.25, 0.07, 0.17), 0.03, 'Plastic', (0, 0.915, 0.475), (-0.55, 0, 0), (3, 1, 2))
rbox((0.19, 0.012, 0.115), 0.005, 'Screen', (0, 0.951, 0.455), (-0.55, 0, 0), (1, 1, 1), arc=2)
for x in (-0.11, 0.11): lathe([(0, 0.011), (0.006, 0.0105), (0.008, 0.007), (0.008, 0)], 'Paint' if x > 0 else 'Rubber', (x, 0.946, 0.452), (0, 0.85, -0.52), 16)
# 鏡
for s in (-1, 1):
    at = Vector((s * 0.385, 0.985, 0.60)); plate(at, Vector((s * 0.15, 1.62, -0.9)), 0.066, 0.036, 0.03, 'Mirror', True, 'Plastic', 0.06, 8)
    tube(soft([top(s * 0.27, 0.66, -0.01), Vector((s * 0.31, 0.93, 0.65)), at + Vector((-s * 0.01, -0.01, 0.045))], k=2), lambda t: 0.019 - 0.007 * t, 'Plastic', seg=10)
# 船首の環、燃料のふた
tube(soft([(0, 0.44, 1.60), (0, 0.415, 1.66), (0, 0.45, 1.70), (0, 0.49, 1.665)]), 0.009, 'Steel', seg=8)
fc = top(0.30, 1.02, 0.0); nn = hit((0.30, 3, 1.02), (0, -1, 0))[1]; lathe([(-0.005, 0.047), (0.006, 0.046), (0.010, 0.040), (0.010, 0.016), (0.016, 0.014), (0.016, 0)], 'Plastic', fc, nn, 28)

# ---- 横腹：帯・名前・安定板 ----
for s in (-1, 1):
    band(s, lambda z: 0.10 + 0.10 * max(0, z), lambda z: 0.10 + 0.10 * max(0, z) + 0.155 * min(1, max(0.02, (1.0 - z) / 1.5)) , -1.5, 0.98, 'Paint')
    band(s, lambda z: 0.072 + 0.10 * max(0, z), lambda z: 0.088 + 0.10 * max(0, z), -1.5, 0.9, 'Plastic')
    letters(s, 'NAMIKAZE', 0.125, -0.72, 0.182, 'Gelcoat')
    rbox((0.055, 0.075, 0.62), 0.025, 'Plastic', (s * 0.565, 0.015, -1.17), (0.02, 0, s * 0.18), (1, 1, 6), fn=lambda p, e: Vector((p.x * (1 - 0.5 * max(0, p.z / 0.31) ** 2), p.y * (1 - 0.6 * max(0, p.z / 0.31) ** 2), p.z)))

# ---- 後ろ：噴き出し口・向きを変える筒・後進のふた ----
lathe([(0.10, 0.125), (0.0, 0.125), (-0.01, 0.115), (-0.03, 0.10), (-0.08, 0.088), (-0.085, 0.080), (0.0, 0.085), (0.08, 0.085)], 'Steel', (0, 0.0, -1.625), (0, 0, 1), 32)
lathe([(0.09, 0.098), (0.0, 0.092), (-0.07, 0.078), (-0.075, 0.070), (0.06, 0.08)], 'Plastic', (0, 0.0, -1.735), (0, 0, 1), 32)
lathe([(0.001, 0.084), (0.0, 0.0)], 'Dark', (0, 0.0, -1.64), (0, 0, 1), 20)
rbox((0.30, 0.03, 0.18), 0.012, 'Plastic', (0, 0.125, -1.71), (0.15, 0, 0), (4, 1, 3), fn=lambda p, e: Vector((p.x, p.y - 1.1 * p.x * p.x, p.z)))
for s in (-1, 1): rbox((0.014, 0.10, 0.12), 0.006, 'Plastic', (s * 0.115, 0.06, -1.70), n=(1, 1, 1), arc=2)
for s in (-1, 1): lathe([(0, 0.014), (-0.01, 0.014), (-0.012, 0.008), (-0.004, 0.0)], 'Steel', (s * 0.30, 0.04, Z0), (0, 0, 1), 14)   # 水抜き

# ---- ハンドル（握る所は src/jetski.js と同じ x ±0.3） ----
ST = Vector((0, 1.02, 0.3)); G = 'Steer'
tube(soft([(0.37, 1.02, 0.288), (0.22, 1.02, 0.305), (0.13, 1.03, 0.35), (-0.13, 1.03, 0.35), (-0.22, 1.02, 0.305), (-0.37, 1.02, 0.288)]), 0.0125, 'Steel', seg=12, group=G)
rbox((0.20, 0.075, 0.095), 0.035, 'Plastic', (0, 1.035, 0.352), (-0.35, 0, 0), (4, 2, 2), group=G)
rbox((0.10, 0.012, 0.05), 0.005, 'Paint', (0, 1.072, 0.335), (-0.35, 0, 0), (1, 1, 1), group=G, arc=2)
for s in (-1, 1):
    ax = Vector((s, 0, -0.10)).normalized(); o = Vector((s * 0.30, 1.02, 0.2965))
    prof = [(-0.072, 0.0), (-0.072, 0.026), (-0.066, 0.027)]
    for k in range(9): d = -0.06 + k * 0.0145; prof += [(d, 0.0195), (d + 0.004, 0.0215), (d + 0.009, 0.0215), (d + 0.0135, 0.0195)]
    lathe(prof + [(0.072, 0.0205), (0.077, 0.024), (0.085, 0.022), (0.088, 0.0)], 'Rubber', o, ax, 24, G, 50)
    rbox((0.055, 0.05, 0.05), 0.016, 'Plastic', (s * 0.195, 1.022, 0.315), (0, s * 0.15, 0), (1, 1, 1), group=G)
    for k, m in enumerate(('Paint', 'Gelcoat') if s > 0 else ('Gelcoat',)): lathe([(0, 0.007), (0.005, 0.0065), (0.006, 0)], m, (s * (0.182 + 0.024 * k), 1.032, 0.291), (0, 0.25, -1), 12, G)
    # 指で引くレバー
    tube(soft([(s * 0.20, 1.012, 0.34), (s * 0.235, 1.006, 0.362), (s * 0.30, 1.006, 0.352), (s * 0.355, 1.01, 0.338)]), lambda t: 0.0085 - 0.0025 * t, 'Steel' if s > 0 else 'Plastic', seg=8, group=G, squash=((0, 1, 0), 1.5))
# ハンドルの軸のじゃばら（動かない）
lathe([(0.0, 0.085), (0.02, 0.07), (0.03, 0.074), (0.045, 0.058), (0.055, 0.062), (0.07, 0.046), (0.08, 0.05), (0.13, 0.036), (0.16, 0.03)], 'Rubber', (0, 0.86, 0.385), (0, 1, -0.22), 24, sharp=60)

finish(shell, {'Steer': ST}, Vector((0, 1, 0)))