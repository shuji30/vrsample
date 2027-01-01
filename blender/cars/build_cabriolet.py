# ガレージのカブリオレ（オリジナルの車）を、何もない所から組み立てて models/cabriolet.glb に書き出す。
#   blender -b --factory-startup --python blender/cars/build_cabriolet.py -- models/cabriolet.glb [確認用の.blend]
# 実在の車の形・名前・マークは使わない。配布データも画像も使わない（形と材質だけ）。
# 座標はゲームと同じ（+X が左・+Y が上・+Z が前、原点は車の真ん中の地面、m）。書き出す直前に Blender の向きへ直す。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from carkit import *

# ---- 車体の外側：前後に並べた断面をつなぐ ----
Z0, Z1 = -2.17, 2.25
width = curve({-2.17: 0.865, -1.4: 0.94, -0.35: 0.895, 0.5: 0.89, 1.42: 0.93, 2.25: 0.87})
centre = curve({-2.17: 0.79, -1.5: 0.885, -1.0: 0.915, 0.0: 0.915, 0.75: 0.90, 1.4: 0.835, 2.25: 0.70})
crest = curve({-2.17: 0.70, -1.9: 0.83, -1.42: 0.945, -0.5: 0.865, 0.4: 0.87, 1.35: 0.905, 1.75: 0.835, 2.0: 0.735, 2.25: 0.62})
floor_ = curve({-2.17: 0.30, -1.3: 0.19, 0: 0.165, 1.3: 0.18, 2.25: 0.24})
def ends(z):
    """端へ向かって断面をすぼめる割合（幅, 高さ）と、すぼまる先の高さ"""
    if z > 1.45: u, n, h, y = (z - 1.45) / (Z1 - 1.45), 2.5, 2.9, 0.50
    elif z < -1.5: u, n, h, y = (-1.5 - z) / (-1.5 - Z0), 2.9, 3.0, 0.60
    else: return 1, 1, 0.5
    u = min(u, 1); return (1 - u ** n) ** (1 / n), (1 - u ** h) ** (1 / h), y
def section(z, count=96):
    fw, fh, ye = ends(z); w, yc, ys, yb = width(z), centre(z), crest(z), floor_(z)
    h = lambda y: ye + (y - ye) * fh
    C = [(0, yb), (0.5 * w, yb), (0.90 * w, yb), (0.985 * w, yb + 0.07), (1.03 * w, 0.36), (1.04 * w, 0.58), (1.0 * w, ys - 0.13), (0.925 * w, ys + 0.015), (0.72 * w, ys + 0.03), (0.45 * w, yc + 0.012), (0.2 * w, yc + 0.012), (0, yc + 0.012)]
    C = [(x * fw, h(y)) for x, y in C]; C = C + [(-x, y) for x, y in reversed(C[1:-1])]; m = len(C); out = []
    for k in range(count):
        t = k * m / count; i = int(t); s = t - i
        B = [(1 - s) ** 3 / 6, (3 * s ** 3 - 6 * s * s + 4) / 6, (-3 * s ** 3 + 3 * s * s + 3 * s + 1) / 6, s ** 3 / 6]
        out.append(Vector((sum(b * C[(i - 1 + j) % m][0] for j, b in enumerate(B)), sum(b * C[(i - 1 + j) % m][1] for j, b in enumerate(B)), z)))
    return out
phi = np.linspace(0, math.pi / 2 * 0.9985, 22)[1:]
zs = [(-1.5) - (-1.5 - Z0) * math.sin(a) ** 0.72 for a in reversed(phi)] + list(np.linspace(-1.5, 1.45, 50)) + [1.45 + (Z1 - 1.45) * math.sin(a) ** 0.72 for a in phi]
N = 96
rings = [section(z, N) for z in zs]
# 前と後ろの端の、わずかな折れをならす
G = np.array([[tuple(v) for v in r] for r in rings])
k_ = np.clip((np.abs(G[:, :, 2] - 0.0) - 1.2) / 0.4, 0, 1)[:, :, None]
for _ in range(60):
    S = G.copy(); S[1:-1] = (G[2:] + G[:-2]) / 2; S = (S + (np.roll(G, 1, 1) + np.roll(G, -1, 1)) / 2) / 2
    G = G + (S - G) * 0.5 * k_; G[0] = G[0].mean(0) + (G[0] - G[0].mean(0)); 
bv = [Vector(v) for r in G for v in r]
bf = grid_faces(len(rings), N, True) + [tuple(range(N)), tuple(reversed(range((len(rings) - 1) * N, len(rings) * N)))]
body = weld(add(bv, bf, 'Paint', name='Shell'), 1e-5)
set_ref(bv, bf)

# ---- くり抜く所（タイヤハウス・車室・足もと・前の空気口・ライト） ----
WZ = {'F': 1.42, 'R': -1.40}; WR = 0.34; WX = 0.80; ARCH = 0.385
for s in (-1, 1):
    for k in 'FR':
        prism([(WZ[k] + ARCH * math.cos(TAU * i / 56), WR + 0.015 + ARCH * math.sin(TAU * i / 56)) for i in range(56)], s * 0.55, s * 1.2, 'x', 'Dark')
CAB = [(x, z - 0.17) for x, z in rrect(0.715, 0.79, 0.2, 8)]   # 車室の口（上から見た x, z）：z -0.96〜0.62
prism(CAB, 0.27, 1.3, 'y', 'Carpet')
prism([(x, y + 0.50) for x, y in rrect(0.69, 0.22, 0.05, 3)], 0.4, 1.0, 'z', 'Carpet')
GRILLE = [(x, y + 0.405) for x, y in rrect(0.44, 0.075, 0.074, 9)]
prism(GRILLE, 2.02, 2.6, 'z', 'Dark')
LAMP = (0.625, 0.615, 0.098)
circle = lambda s, r, c=40: [(s * LAMP[0] + r * math.cos(TAU * i / c), LAMP[1] + r * math.sin(TAU * i / c)) for i in range(c)]
for s in (-1, 1): prism(circle(s, LAMP[2]), 1.86, 2.6, 'z', 'Chrome')
apply_cuts(body, bv, bf)

# ---- 車体の線と飾り ----
seam = lambda pts, closed=False: tube(pts, 0.0032, 'Dark', closed, 5)
for s in (-1, 1):
    # ドア
    seam([side(s, z, y) for z, y in soft([(0.50, 0.855), (0.515, 0.6), (0.49, 0.36), (0.42, 0.285), (-0.50, 0.285), (-0.60, 0.34), (-0.665, 0.5), (-0.69, 0.68), (-0.69, 0.845)])])
    tube([side(s, z, 0.735, 0.022) for z in np.linspace(-0.60, -0.44, 9)], 0.009, 'Chrome', seg=8, squash=((0, 1, 0), 1.3))
    for z in (-0.60, -0.44): tube([side(s, z, 0.735), side(s, z, 0.735, 0.022)], 0.009, 'Chrome', seg=8)
    # 裾のクロームの線
    tube([side(s, z, 0.235, 0.004) for z in np.linspace(-0.97, 0.99, 50)], 0.009, 'Chrome', seg=6, squash=((0, 1, 0), 1.5))
    # タイヤハウスのふち
    for k in 'FR':
        pts = []
        for a in np.linspace(-0.42, math.pi + 0.42, 46):
            y = WR + 0.015 + ARCH * math.sin(a)
            if y > floor_(WZ[k] + ARCH * math.cos(a)) + 0.075: pts.append(side(s, WZ[k] + ARCH * math.cos(a), y, -0.002))
        tube(pts, 0.011, 'Paint', seg=8)
# ボンネットとトランクの合わせ目
seam([top(x, z) for x, z in soft([(0.60, 0.86), (0.62, 1.2), (0.56, 1.62), (0.47, 1.86), (0.3, 1.955), (-0.3, 1.955), (-0.47, 1.86), (-0.56, 1.62), (-0.62, 1.2), (-0.60, 0.86)])])
seam([top(x, z) for x, z in soft([(0.58, -1.36), (0.60, -1.7), (0.52, -1.9), (0.3, -1.985), (-0.3, -1.985), (-0.52, -1.9), (-0.60, -1.7), (-0.58, -1.36)], True)], True)
# ボンネットの真ん中の細いクロームの線
tube([top(0, z, 0.002) for z in np.linspace(0.92, 2.0, 30)], lambda t: 0.005, 'Chrome', seg=6)
# 車室の口のふち（革の縁取り）
tube([top(x, z, 0.004) for x, z in dense(CAB, 0.04) if z < 0.52], 0.013, 'LeatherDark', seg=8)
# 前の空気口：クロームの輪と横の桟
tube([front(x, y, 0.002) for x, y in dense(GRILLE, 0.03)], 0.010, 'Chrome', True, 8)
for y in (0.365, 0.392, 0.419, 0.446):
    hw = 0.425 if 0.38 < y < 0.43 else 0.40
    tube(even([front(x, y, -0.022) for x in np.linspace(-hw, hw, 30)]), 0.0042, 'Chrome', seg=6)
# ライト：奥の反射板と電球、車体の面に沿った透明のふた、クロームの輪
for s in (-1, 1):
    zl = front(s * LAMP[0], LAMP[1]).z - 0.045
    o = (s * LAMP[0], LAMP[1], zl)
    lathe([(-0.07, 0.0), (-0.066, 0.03), (-0.045, 0.06), (-0.01, 0.08), (0.0, 0.086), (0.004, 0.092), (-0.02, 0.097)], 'Chrome', o, (0, 0, 1), 40)
    lathe([(-0.03, 0.074), (-0.012, 0.066), (0.0, 0.045), (0.008, 0.02), (0.01, 0.0)], 'CabHead', o, (0, 0, 1), 40)
    R = [0, 0.03, 0.055, 0.078, 0.097]; C = 40
    lid = [front(s * LAMP[0] + r * math.cos(TAU * i / C), LAMP[1] + r * math.sin(TAU * i / C), 0.001) for r in R[1:] for i in range(C)]
    add(lid, grid_faces(4, C, True) + [tuple(reversed(range(C)))], 'GlassClear')
    tube([front(x, y, 0.001) for x, y in circle(s, LAMP[2], 48)], 0.008, 'Chrome', True, 8)
    # 前の方向指示
    pat = [(s * 0.655 + 0.055 * math.cos(TAU * i / 28), 0.455 + 0.018 * math.sin(TAU * i / 28)) for i in range(28)]
    P = [front(x, y, 0.001) for x, y in pat]; c = front(s * 0.655, 0.455, 0.009)
    weld(add(P + [c], [(i, (i + 1) % 28, 28) for i in range(28)], 'Amber')); tube(P, 0.004, 'Chrome', True, 6)
    # 後ろのライト（横長のだ円）
    def oval(a, b, c=44): return [(s * 0.58 + a * math.cos(TAU * i / c), 0.685 + b * math.sin(TAU * i / c)) for i in range(c)]
    L = [rear(x, y, d) for a, b, d in ((0.135, 0.043, 0.0), (0.126, 0.036, 0.011), (0.09, 0.024, 0.016), (0.045, 0.011, 0.018)) for x, y in oval(a, b)]
    weld(add(L, grid_faces(4, 44, True) + [tuple(range(3 * 44, 4 * 44))], 'CabTail')); tube([rear(x, y, 0.002) for x, y in oval(0.137, 0.045)], 0.0065, 'Chrome', True, 8)
# 細いクロームのバンパー（前は空気口の下、後ろはナンバーの下）
tube(even([front(x, 0.302, 0.02) for x in np.linspace(-0.66, 0.66, 40)]), lambda t: 0.014 * min(1, 0.4 + 12 * min(t, 1 - t)), 'Chrome', seg=10, squash=((0, 1, 0), 1.5))
tube(even([rear(x, 0.455, 0.022) for x in np.linspace(-0.74, 0.74, 44)]), lambda t: 0.016 * min(1, 0.4 + 12 * min(t, 1 - t)), 'Chrome', seg=10, squash=((0, 1, 0), 1.6))
# ナンバーの板（前・後ろ）と、後ろの車名（架空の名前）
pr = rear(0, 0.575, 0.008)
rbox((0.34, 0.1, 0.012), 0.005, 'GaugeFace', (0, 0.57, pr.z - 0.004), n=(1, 1, 1), arc=2); text('UMI-2027', 0.062, (0, 0.57, pr.z - 0.0115), math.pi, 'Trim', 0.0008)
rn = rear(0, 0.72, 0.004); nn = hit((0, 0.72, -4), (0, 0, 1))[1]
text('Umikaze', 0.07, rn, math.pi, 'Chrome', 0.003, -math.asin(max(-1, min(1, nn.y))))
# 排気管
for s in (-1, 1):
    for dx in (0.44, 0.53): lathe([(0.20, 0.027), (0.0, 0.029), (-0.005, 0.027), (0.0, 0.024), (0.12, 0.022), (0.12, 0.0)], 'Chrome', (s * dx, 0.27, -2.12), (0, 0, 1), 20)
rbox((1.25, 0.15, 0.34), 0.06, 'Dark', (0, 0.285, -1.80), n=(1, 1, 1))   # 消音器
# 床下の板
rbox((1.5, 0.05, 2.2), 0.02, 'Dark', (0, 0.17, 0), n=(1, 1, 1), arc=1)

# ---- フロントガラスと枠 ----
def ws(u, v):
    """u：-1〜1（右〜左）、v：0（下）〜1（上）"""
    bx, tx = 0.775 * u, 0.625 * u
    b = top(bx, 0.80 - 0.27 * abs(u) ** 2.2, -0.004); t = Vector((tx, 1.275 - 0.022 * u * u, 0.185 - 0.115 * abs(u) ** 2.2))
    return b.lerp(t, v) + Vector((0, 0.35, 1)).normalized() * 0.028 * math.sin(math.pi * v) * (1 - 0.5 * u * u)
NU, NV = 33, 9
add([ws(u, v) for v in np.linspace(0, 1, NV) for u in np.linspace(-1, 1, NU)], grid_faces(NV, NU), 'GlassClear')
tube([ws(-1, v) for v in np.linspace(0, 1, 9)] + [ws(u, 1) for u in np.linspace(-1, 1, 33)[1:-1]] + [ws(1, v) for v in np.linspace(1, 0, 9)], 0.0135, 'Chrome', seg=10)
tube([ws(u, 0.0) + Vector((0, 0.004, 0)) for u in np.linspace(-1, 1, 41)], 0.009, 'Trim', seg=6)
# ワイパー
for x0, x1 in ((0.50, -0.06), (-0.12, -0.62)):
    a = [ws(x / 0.775, 0.045) + Vector((0, 0.008, 0.012)) for x in np.linspace(x0, x1, 10)]
    tube(a, 0.005, 'Trim', seg=5); b = top(x0 - 0.02, 0.86, 0.006); tube([b, a[0].lerp(a[4], 0.9)], 0.0055, 'Trim', seg=5)
# 日よけ（サンバイザー）
for s in (-1, 1): rbox((0.40, 0.012, 0.10), 0.005, 'LeatherDark', (s * 0.33, 1.258, 0.11), (0.15, 0, 0), (1, 1, 1), arc=2)

# ---- ルームミラーとドアミラー ----
EYE = Vector((0.38, 1.12, -0.35))
# 鏡は、運転席の目と後ろの窓のあいだを向く（目のほうを向けるのは carmodel.js の鏡の作りに合わせる）
MIR = (0.0, 1.2, 0.17)
plate(MIR, EYE, 0.108, 0.029, 0.0285, 'Mirror', True, 'Chrome', 0.045, 10)   # ドアミラーとそろえた、両端の丸い銀縁
tube(soft([(0, 1.266, 0.17), (0, 1.245, 0.215), (-0.008, 1.208, 0.212)], False, 2), 0.0065, 'Chrome', seg=10)
for s in (-1, 1):
    at = Vector((s * 0.955, 0.965, 0.40)); plate(at, EYE + Vector((s * 0.9, -0.02, -1.6)), 0.085, 0.052, 0.045, 'Mirror', True, 'Chrome', 0.075, 8)
    tube([top(s * 0.84, 0.43, -0.01), Vector((s * 0.875, 0.915, 0.43)), at + Vector((-s * 0.02, -0.03, 0.045))], 0.011, 'Chrome', seg=8)

# ---- たたんだ幌 ----
def hood(p, e):
    f = max(0, e.y); p = Vector(p)
    p.y += f * 0.011 * math.cos((p.z + 0.02) * TAU / 0.085) - 0.05 * (abs(p.x) / 0.7) ** 3
    p.z += 0.13 * (abs(p.x) / 0.7) ** 2.4
    return p
rbox((1.40, 0.15, 0.36), 0.06, 'Canvas', (0, 0.925, -1.13), n=(20, 1, 20), fn=hood)
for x in (-0.38, 0.38): rbox((0.03, 0.012, 0.3), 0.005, 'LeatherDark', (x, 1.0, -1.12), n=(1, 1, 8), arc=2, fn=lambda p, e: p)

# ---- 室内 ----
SX = 0.38
def flute(x, pitch, a): return a * (abs(math.cos(math.pi * x / pitch)) ** 0.6 - 1)
def base(p, e):
    p = Vector(p); i = max(0, 1 - (abs(p.x) / 0.185) ** 8) if abs(p.x) < 0.185 else 0
    if e.y > 0.5 and abs(p.z) < 0.2: p.y += i * flute(p.x, 0.053, 0.011)
    p.y += 0.032 * max(0, (abs(p.x) - 0.16) / 0.09) ** 1.5 * (1 if e.y > 0 else 0)
    return p
def back(p, e):
    p = Vector(p); t = (p.y + 0.3) / 0.6; i = max(0, 1 - (abs(p.x) / 0.17) ** 8) if abs(p.x) < 0.17 else 0
    if e.z > 0.5 and -0.24 < p.y < 0.2: p.z += i * flute(p.x, 0.053, 0.011)
    if e.z > 0: p.z += 0.05 * max(0, (abs(p.x) - 0.14) / 0.1) ** 1.5 * (1 - 0.6 * t)
    p.x *= 1 - 0.17 * max(0, t) ** 2.2
    return p
for s in (-1, 1):
    rbox((0.50, 0.15, 0.50), 0.05, 'Leather', (s * SX, 0.345, -0.235), (-0.10, 0, 0), (38, 2, 8), base)
    rbox((0.48, 0.60, 0.13), 0.05, 'Leather', (s * SX, 0.665, -0.585), (-0.24, 0, 0), (38, 12, 2), back)
    rbox((0.25, 0.15, 0.085), 0.038, 'Leather', (s * SX, 1.015, -0.685), (-0.16, 0, 0), (6, 3, 2))
    for dx in (-0.05, 0.05): tube([(s * SX + dx, 0.9, -0.655), (s * SX + dx, 0.99, -0.68)], 0.006, 'Chrome', seg=8)
    rbox((0.44, 0.08, 0.42), 0.02, 'Trim', (s * SX, 0.285, -0.25), n=(1, 1, 1), arc=2)
    # ドアの内張り：革の板・木の帯・肘かけ・取っ手
    rbox((0.03, 0.46, 1.06), 0.013, 'Leather', (s * 0.708, 0.60, -0.09), n=(1, 4, 8), arc=2)
    rbox((0.02, 0.055, 0.96), 0.008, 'Wood', (s * 0.692, 0.765, -0.09), n=(1, 1, 4), arc=2)
    rbox((0.065, 0.045, 0.40), 0.02, 'LeatherDark', (s * 0.675, 0.625, -0.17), n=(1, 1, 3))
    tube([(s * 0.683, 0.70, 0.19), (s * 0.66, 0.70, 0.18), (s * 0.66, 0.70, 0.08), (s * 0.683, 0.70, 0.07)], 0.007, 'Chrome', seg=8)
    lathe([(0, 0.07), (0.006, 0.07), (0.009, 0.062), (0.006, 0.055), (0.007, 0.0)], 'Trim', (s * 0.694, 0.47, 0.28), (-s, 0, 0), 28)
    rbox((0.5, 0.012, 0.5), 0.005, 'LeatherDark', (s * 0.38, 0.283, 0.30), n=(1, 1, 1), arc=1)
# 真ん中の台（シフト・サイドブレーキ）
rbox((0.20, 0.19, 1.38), 0.04, 'Leather', (0, 0.35, -0.15), n=(2, 1, 6))
rbox((0.125, 0.012, 0.34), 0.005, 'Wood', (0, 0.447, 0.16), n=(1, 1, 1), arc=2)
lathe([(0, 0.048), (0.012, 0.045), (0.03, 0.03), (0.05, 0.014), (0.055, 0.0)], 'LeatherDark', (0, 0.45, 0.16), (0, 1, 0), 24)
tube([(0, 0.49, 0.16), (0, 0.57, 0.145)], 0.006, 'Chrome', seg=8); lathe([(-0.026, 0.0), (-0.02, 0.015), (0, 0.024), (0.018, 0.018), (0.026, 0.0)], 'Wood', (0, 0.59, 0.141), (0, 1, 0), 20, sharp=80)
tube([(0.045, 0.45, -0.12), (0.045, 0.475, -0.09), (0.045, 0.50, 0.03)], 0.010, 'Chrome', seg=8); tube([(0.045, 0.488, -0.03), (0.045, 0.502, 0.04)], 0.0145, 'LeatherDark', seg=10)
rbox((0.15, 0.05, 0.34), 0.022, 'Leather', (0, 0.462, -0.32), n=(2, 1, 3))
# ダッシュボード：革の上面・木の面
extrude(smooth([(0.70, 0.922), (0.44, 0.932), (0.375, 0.905), (0.385, 0.865), (0.42, 0.855), (0.70, 0.85)]), 0.708, 'LeatherDark', 0.02, far=lambda x: 0.745 - 0.27 * abs(x / 0.775) ** 2.2)   # 前の端はガラスの内側に収める
extrude(smooth([(0.66, 0.87), (0.405, 0.87), (0.415, 0.74), (0.66, 0.74)], 1), 0.700, 'Wood', 0.02)
extrude(smooth([(0.66, 0.755), (0.40, 0.755), (0.42, 0.66), (0.55, 0.625), (0.66, 0.63)]), 0.700, 'LeatherDark', 0.02)
tube([(x, 0.752, 0.398 - 0.02 * (x / 0.7) ** 2) for x in np.linspace(-0.69, 0.69, 20)], 0.004, 'Chrome', seg=6)
def dial(x, y, r, needle=0.8):
    z = 0.408 - 0.02 * (x / 0.7) ** 2
    lathe([(-0.01, r * 1.12), (0.006, r * 1.12), (0.009, r * 1.05), (0.006, r * 0.97), (0.001, r * 0.95)], 'Chrome', (x, y, z), (0, 0, -1), 32)
    lathe([(0.001, r * 0.96), (0.0015, 0.0)], 'GaugeFace', (x, y, z), (0, 0, -1), 32)
    for i in range(9):
        a = math.radians(-130 + i * 32.5) ; d = Vector((-math.sin(a), math.cos(a), 0)); c = Vector((x, y, z - 0.003)); tube([c + d * r * 0.72, c + d * r * 0.88], 0.0011, 'Trim', seg=4)
    d = Vector((-math.sin(needle), math.cos(needle), 0)); c = Vector((x, y, z - 0.004)); tube([c - d * r * 0.15, c + d * r * 0.75], 0.0014, 'CabTailNeedle' if 'CabTailNeedle' in MATS else 'Amber', seg=4)
for i, x in enumerate((0.085, 0.0, -0.085)): dial(x, 0.808, 0.032, (-0.9, 0.3, 0.9)[i])
# 吹き出し口（丸）と、助手席の小物入れのふた
for x in (0.62, -0.20, -0.62):
    z = 0.408 - 0.02 * (x / 0.7) ** 2
    lathe([(-0.01, 0.036), (0.007, 0.036), (0.009, 0.032), (0.003, 0.028), (-0.0, 0.027)], 'Chrome', (x, 0.808, z), (0, 0, -1), 28); lathe([(0.0005, 0.028), (0.001, 0)], 'Dark', (x, 0.808, z), (0, 0, -1), 28)
    for dy in (-0.012, 0, 0.012): tube([(x - 0.024, 0.808 + dy, z - 0.004), (x + 0.024, 0.808 + dy, z - 0.004)], 0.0022, 'Alloy', seg=5)
tube([(x - 0.41, y + 0.806, 0.401 - 0.02 * ((x - 0.41) / 0.7) ** 2) for x, y in dense(rrect(0.14, 0.045, 0.012, 3), 0.03)], 0.0018, 'Dark', True, 4)
rbox((0.035, 0.01, 0.012), 0.004, 'Chrome', (-0.41, 0.845, 0.396), n=(1, 1, 1), arc=2)
# ラジオ・つまみ
rbox((0.17, 0.045, 0.02), 0.006, 'Trim', (0, 0.70, 0.405), (-0.15, 0, 0), (1, 1, 1), arc=2)
for x in (-0.068, 0.068): lathe([(0, 0.012), (0.014, 0.011), (0.016, 0.0)], 'Chrome', (x, 0.70, 0.394), (0, 0, -1), 18)
# メーターの庇（数字の画面は gt3.js が描いて、この面に重ねる）
rbox((0.33, 0.135, 0.22), 0.045, 'LeatherDark', (SX, 0.895, 0.505), n=(4, 2, 3))
rbox((0.285, 0.10, 0.02), 0.008, 'Trim', (SX, 0.893, 0.397), (-0.2, 0, 0), (1, 1, 1), arc=2)
# 足もとの板とペダル
for s in (-1, 1): rbox((0.5, 0.02, 0.3), 0.008, 'Carpet', (s * 0.38, 0.40, 0.90), (-0.9, 0, 0), (1, 1, 1), arc=1)
for x, h in ((0.28, 0.13), (0.38, 0.07), (0.48, 0.07)): rbox((0.055, h, 0.012), 0.005, 'Alloy', (x, 0.40, 0.72), (0.5, 0, 0), (1, 1, 1), arc=2); tube([(x, 0.42, 0.73), (x, 0.60, 0.80)], 0.006, 'Trim', seg=6)
# シートベルトの受け
for s in (-1, 1): rbox((0.03, 0.06, 0.02), 0.006, 'Trim', (s * 0.115, 0.48, -0.42), n=(1, 1, 1), arc=2)

# ---- ハンドル ----
ST = Vector((SX, 0.82, 0.155)); AX = Vector((0, 0.40, -0.9165)).normalized(); SU = Vector((0, -AX.z, AX.y))
sp = lambda a, r, d=0.0: ST + (Vector((1, 0, 0)) * math.cos(a) + SU * math.sin(a)) * r + AX * d
tube([sp(TAU * i / 56, 0.178) for i in range(56)], 0.0125, 'LeatherDark', True, 10, 'Steer')
for a in (math.radians(8), math.radians(172), math.radians(270)):
    for o in (-0.011, 0.011):
        t = Vector((-math.sin(a), 0, 0)) + SU * math.cos(a)
        tube([sp(a, 0.045, -0.02) + t * o, sp(a, 0.11, -0.012) + t * o, sp(a, 0.170, 0.0) + t * o], 0.0042, 'Chrome', seg=8, group='Steer')
lathe([(-0.06, 0.03), (-0.03, 0.05), (-0.012, 0.052), (0.0, 0.046), (0.006, 0.03), (0.007, 0.0)], 'LeatherDark', ST, AX, 32, 'Steer')
lathe([(0.005, 0.034), (0.0085, 0.032), (0.0085, 0.029), (0.0065, 0.028)], 'Chrome', ST, AX, 32, 'Steer')
tube([ST - AX * 0.04, ST - AX * 0.30], 0.022, 'Trim', seg=12)
for s in (-1, 1): tube([ST - AX * 0.075, ST - AX * 0.07 + Vector((s * 0.13, 0.01, 0))], 0.005, 'Trim', seg=8)

# ---- 車輪・ブレーキ ----
TW = 0.108
tread = [(-TW * 0.72, 0.335)]
for g in (-0.045, -0.015, 0.015, 0.045): tread += [(g - 0.005, WR), (g - 0.004, WR - 0.007), (g + 0.004, WR - 0.007), (g + 0.005, WR)]
tread += [(TW * 0.72, 0.335)]
for name, s, z in (('LF', 1, WZ['F']), ('RF', -1, WZ['F']), ('LR', 1, WZ['R']), ('RR', -1, WZ['R'])):
    g = 'Wheel_' + name; o = (s * WX, WR, z); ax = (s, 0, 0)
    lathe([(-0.09, 0.232), (-TW, 0.25), (-TW * 1.04, 0.285), (-TW * 0.95, 0.318)] + tread + [(TW * 0.95, 0.318), (TW * 1.04, 0.285), (TW, 0.25), (0.09, 0.232)], 'Tire', o, ax, 56, g, 40)
    lathe([(-0.09, 0.235), (-0.07, 0.215), (0.0, 0.205), (0.055, 0.212), (0.082, 0.226), (0.094, 0.236), (0.099, 0.233), (0.096, 0.222), (0.078, 0.212), (0.060, 0.202), (0.0, 0.195), (-0.07, 0.205)], 'Alloy', o, ax, 48, g, 50)
    C = Vector(o); A = Vector(ax)
    for i in range(12):
        a = TAU * i / 12; d = Vector((0, math.cos(a), math.sin(a))); t = A.cross(d); V = []
        for r, w, x, th in ((0.030, 0.0085, 0.062, 0.022), (0.08, 0.0085, 0.066, 0.02), (0.15, 0.009, 0.072, 0.018), (0.212, 0.015, 0.072, 0.018)):
            V += [C + d * r + t * w + A * (x - th), C + d * r + t * w * 0.75 + A * x, C + d * r - t * w * 0.75 + A * x, C + d * r - t * w + A * (x - th)]
        weld(add(V, [(j * 4 + k, j * 4 + (k + 1) % 4, j * 4 + 4 + (k + 1) % 4, j * 4 + 4 + k) for j in range(3) for k in range(4)], 'Alloy', g), sharp=35)
    lathe([(0.03, 0.052), (0.058, 0.05), (0.068, 0.042), (0.072, 0.030), (0.083, 0.027), (0.086, 0.02), (0.087, 0.0)], 'Chrome', o, ax, 28, g, 40)
    lathe([(-0.01, 0.06), (-0.01, 0.160), (0.008, 0.160), (0.008, 0.06)], 'Alloy', o, ax, 40, g, 30)
    lathe([(-0.085, 0.215), (-0.084, 0.0)], 'Dark', o, ax, 24, g)
    ca = Vector((0, 0.25, -0.97 if 'F' == name[1] else 0.97)).normalized()
    V = []
    for i in range(9):
        a = -0.42 + 0.84 * i / 8; d = Vector((0, ca.y * math.cos(a) - ca.z * math.sin(a), ca.z * math.cos(a) + ca.y * math.sin(a)))
        for x, r in ((-0.03, 0.10), (-0.03, 0.176), (0.028, 0.176), (0.034, 0.168), (0.034, 0.106), (0.028, 0.10)): V.append(C + d * r + A * x)
    weld(add(V, grid_faces(9, 6, True) + [tuple(range(6)), tuple(range(48, 54))], 'Leather', 'Caliper_' + name), sharp=35)

# ---- まとめる ----
ORIGIN = {'Steer': ST}
for name, s, z in (('LF', 1, WZ['F']), ('RF', -1, WZ['F']), ('LR', 1, WZ['R']), ('RR', -1, WZ['R'])):
    ORIGIN['Wheel_' + name] = ORIGIN['Caliper_' + name] = Vector((s * WX, WR, z))
finish(body, ORIGIN, AX)
