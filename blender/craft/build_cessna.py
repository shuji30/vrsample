# 飛行場の軽飛行機（架空の、高翼・4 人乗り・固定脚）を、何もない所から組み立てて models/cessna.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_cessna.py -- models/cessna.glb [確認用の.blend]
# 実在の会社の塗装・マーク・登録記号は付けない。配布データも画像も使わない（形と材質だけ）。
# 座標はゲームと同じ（+X が左・+Y が上・+Z が前、原点は地面、m）。席の上 1.35・床 0.92・操縦かん (±0.28, 1.55, 0.72)・プロペラ (0, 1.4, 2.55) は src/cessna.js と合わせる。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('Paint', (0.84, 0.85, 0.85), 0.2)
mat('Gelcoat', (0.84, 0.85, 0.85), 0.22)
mat('Blue', (0.016, 0.07, 0.26), 0.2)
mat('Red', (0.55, 0.018, 0.016), 0.25)
mat('Interior', (0.42, 0.40, 0.37), 0.85)
mat('Carpet', (0.05, 0.052, 0.06), 0.95)
mat('Seat', (0.20, 0.085, 0.045), 0.55)
mat('SeatTrim', (0.33, 0.28, 0.22), 0.7)
mat('Panel', (0.022, 0.023, 0.026), 0.6)
mat('Steel', (0.7, 0.72, 0.74), 0.25, 1.0)
mat('White', (0.9, 0.9, 0.88), 0.5)
mat('GlassClear', (0.75, 0.86, 0.90), 0.04, alpha=0.13, two=True)
mat('GlassLamp', (0.9, 0.93, 0.95), 0.05, alpha=0.35, two=True)
mat('Rivet', (0.50, 0.51, 0.52), 0.4, 0.3)
mat('Seam', (0.10, 0.105, 0.11), 0.7)
mat('Grime', (0.045, 0.035, 0.028), 0.9, alpha=0.045)
mat('Belt', (0.030, 0.032, 0.038), 0.85)
mat('Piping', (0.44, 0.35, 0.25), 0.6)
mat('NavRed', (0.7, 0.01, 0.01), 0.15, emit=(1, 0.02, 0.02))
mat('NavGreen', (0.01, 0.5, 0.08), 0.15, emit=(0.02, 1, 0.1))

# ---- 胴体：角の丸い断面をつなぐ ----
Z0, Z1 = -5.15, 2.42
wd = curve({2.42: 0.43, 2.1: 0.50, 1.28: 0.575, 0.3: 0.59, -1.0: 0.585, -1.9: 0.49, -3.5: 0.275, -5.15: 0.07})
tp = curve({2.42: 1.68, 2.1: 1.755, 1.30: 1.825, 1.08: 1.94, 0.86: 2.085, 0.64: 2.22, 0.42: 2.33, -0.3: 2.36, -1.0: 2.345, -1.85: 2.12, -3.2: 2.02, -5.15: 1.93})
bt = curve({2.42: 1.12, 2.1: 1.02, 1.3: 0.90, -1.0: 0.90, -1.9: 1.02, -3.5: 1.37, -5.15: 1.70})
ex = curve({2.42: 2.5, 1.3: 3.0, 0.4: 4.0, -1.0: 4.0, -1.9: 3.0, -5.15: 2.1})
N = 88
def section(z, inset=(0, 0, 0), count=N):
    u = max(0, (z - 2.16) / (Z1 - 2.16)); k = 1 - 0.20 * (1 - math.sqrt(max(0, 1 - u * u)))
    w, t, b = wd(z) - inset[0], tp(z) - inset[1], bt(z) + inset[2]; e = 2 / ex(z); m, h = (t + b) / 2, (t - b) / 2; P = []
    for i in range(720):
        a = TAU * i / 720; s, c = math.sin(a), math.cos(a); P.append((w * k * math.copysign(abs(s) ** e, s), m + h * k * math.copysign(abs(c) ** e, c)))
    L = np.cumsum([0] + [math.dist(P[i], P[(i + 1) % 720]) for i in range(720)]); out = []; i = 0      # 長さの等しい間隔に取り直す
    for q in range(count):
        d = L[-1] * q / count
        while L[i + 1] < d: i += 1
        f = (d - L[i]) / (L[i + 1] - L[i]); a, b_ = P[i], P[(i + 1) % 720]; out.append(Vector((a[0] + (b_[0] - a[0]) * f, a[1] + (b_[1] - a[1]) * f, z)))
    return out
zs = list(np.linspace(Z0, -2.0, 26)) + list(np.linspace(-2.0, 1.4, 62))[1:] + list(np.linspace(1.4, 2.16, 10))[1:] + [2.16 + (Z1 - 2.16) * math.sin(a) for a in np.linspace(0, math.pi / 2, 12)[1:]]
rings = [section(z) for z in zs]; bv = [v for r in rings for v in r]
bf = grid_faces(len(rings), N, True) + [tuple(range(N)), tuple(reversed(range((len(rings) - 1) * N, len(rings) * N)))]
body = weld(add(bv, bf, 'Paint', name='Shell'), 1e-5); set_ref(bv, bf)

# ---- くり抜き：客室・風防・窓・空気口 ----
cz = list(np.linspace(-1.70, 1.262, 34)); cr = [section(z, (0.028, 0.032, 0.022), 120) for z in cz]
cuts.append(weld(add([v for r in cr for v in r], grid_faces(len(cr), 120, True) + [tuple(range(120)), tuple(reversed(range(33 * 120, 34 * 120)))], 'Interior', keep=False)))
WS = [(1.268, 1.842), (0.66, 1.74), (0.47, 2.305)]; RW = [(-1.13, 2.03), (-1.56, 2.01), (-1.66, 2.10)]
prism(WS + [(0.47, 2.7), (1.7, 2.7), (1.7, 1.87)], -1, 1, 'x', 'Panel')
prism(RW + [(-1.72, 2.7), (-1.13, 2.7)], -1, 1, 'x', 'Panel')
DOOR = corners([(0.545, 1.655), (0.36, 2.235), (-0.40, 2.235), (-0.40, 1.655)]); REARW = corners([(-0.49, 1.655), (-0.49, 2.235), (-0.90, 2.235), (-1.03, 1.70)])
for P in (DOOR, REARW): prism(P, -1, 1, 'x', 'Panel')
for s in (-1, 1): prism([(s * 0.245 + x, 1.475 + y) for x, y in rrect(0.105, 0.062, 0.055, 6)], 2.22, 3, 'z', 'Dark')
prism([(x, 1.205 + y) for x, y in rrect(0.09, 0.035, 0.03, 5)], 2.25, 3, 'z', 'Dark')
apply_cuts(body, bv, bf)
def wrap(line, zs_, m=21, d=-0.006):
    """line(z) の高さより上の、胴体に沿ったガラス（風防・後ろの窓）"""
    G = []
    for z in zs_:
        R = section(z, (0, 0, 0), 360)[:180]; y = line(z); i = max(1, next((i for i, p in enumerate(R) if p.y < y), 1)); f = (R[i - 1].y - y) / max(1e-6, R[i - 1].y - R[i].y); end = i - 1 + min(1, max(0, f)); row = []
        for u in np.linspace(-1, 1, m):
            q = abs(u) * end; j = int(q); p = R[j].lerp(R[j + 1], q - j); row.append(Vector((math.copysign(p.x + d, u) if abs(u) > 1e-6 else 0, p.y + d * 0.7, z)))
        G.append(row)
    add([p for r in G for p in r], grid_faces(len(G), m), 'GlassClear')
    rim = [r[0] for r in G] + G[-1][1:] + [r[-1] for r in reversed(G[:-1])] + list(reversed(G[0][1:-1])); tube([p + Vector((0, 0.003, 0)) for p in rim], 0.008, 'Panel', True, 6)
li = lambda P: (lambda z: float(np.interp(z, *zip(*sorted(P)))))
wrap(li(WS), np.linspace(0.475, 1.262, 22)); wrap(li(RW), np.linspace(-1.655, -1.135, 12))
for s in (-1, 1):
    for P in (DOOR, REARW):
        V = [side(s, z, y, -0.008) for z, y in P]; add(V, [tuple(range(len(V)))], 'GlassClear', smooth=False); tube([side(s, p[0], p[1], 0.001) for p in dense(P, 0.04)], 0.0065, 'Panel', True, 6)

# ---- 塗り分け・合わせ目・鋲 ----
mid = curve({2.1: 1.36, 1.2: 1.34, -1.0: 1.40, -2.5: 1.58, -5.0: 1.80}); hb = curve({2.1: 0.045, 1.0: 0.085, -1.0: 0.10, -3.0: 0.065, -5.0: 0.03})
def seam(s, P, closed=False): tube([side(s, p[0], p[1], 0.0) for p in dense(P, 0.03, closed)], 0.0028, 'Seam', closed, 5)
for s in (-1, 1):
    band(s, lambda z: mid(z) - hb(z), lambda z: mid(z) + hb(z), -5.0, 2.1, 'Blue', 0.003, 90, 7)
    band(s, lambda z: mid(z) - hb(z) * 1.55, lambda z: mid(z) - hb(z) * 1.28, -4.9, 2.0, 'Red', 0.003, 90, 3)
    band(s, lambda z: mid(z) + hb(z) * 1.25, lambda z: mid(z) + hb(z) * 1.36, -4.9, 2.0, 'Blue', 0.003, 90, 3)
    letters(s, 'SOYOKAZE', 0.13, -2.35, mid(-2.35) + 0.235, 'Blue', 0.003)
    seam(s, corners([(0.665, 1.10), (0.665, 1.62), (0.45, 2.29), (-0.445, 2.29), (-0.445, 1.02), (0.60, 1.02)]), True)      # ドア
    tube(soft([side(s, -0.36, 1.53, 0.0), side(s, -0.355, 1.53, 0.028), side(s, -0.24, 1.53, 0.028), side(s, -0.235, 1.53, 0.0)]), 0.008, 'Steel', seg=8)
    for y in (1.22, 1.52): rbox((0.018, 0.05, 0.03), 0.006, 'Steel', side(s, 0.665, y, 0.002), n=(1, 1, 1), arc=2)
    seam(s, [(1.33, 0.98), (1.33, 1.76)]); seam(s, [(-1.95, 1.10), (-1.95, 2.02)]); seam(s, [(-3.3, 1.42), (-3.3, 1.96)]); seam(s, [(1.33, 1.22), (2.12, 1.22)])
    for z0 in (-1.95, -3.3, 1.33):
        for y in np.arange(bt(z0) + 0.10, tp(z0) - 0.06, 0.06): lathe([(0, 0.0048), (0.0016, 0.0035), (0.002, 0)], 'Gelcoat', side(s, z0 - 0.02, y), (s, 0, 0), 7)
tube([top(x, 1.33, 0) for x in np.linspace(-0.45, 0.45, 20)], 0.0028, 'Dark', seg=5)

# ---- 主翼（上に付く。フラップ・補助翼は別の板） ----
B = (0, 0, -1); U = (0, 1, 0); HZ = 0.765
chord = lambda x: 1.5 if x < 2.7 else 1.5 - 0.42 * (x - 2.7) / 2.75
def wing(s, x, f0=0.0, f1=1.0, k=1.0, kt=1.0):
    c = chord(x); le = 0.85 - (1.5 - c) * 0.25
    return airfoil((s * x, 2.415 + 0.03 * x, le - c * (1 - k) * 0.4), c * k, B, kt, U, 0.12, 0.02, f0, f1, 22)
lin = lambda a, b, n: list(np.linspace(a, b, n))
for s in (-1, 1):
    AIL = 'Aileron_' + ('L' if s > 0 else 'R')
    loft([wing(s, x) for x in lin(0, 0.63, 4)], 'Gelcoat'); loft([wing(s, x, 0, 0.757) for x in lin(0.63, 2.7, 10) + lin(2.7, 5.2, 12)[1:]], 'Gelcoat')
    loft([wing(s, x, HZ) for x in lin(0.65, 2.56, 8)], 'Gelcoat'); loft([wing(s, x, HZ) for x in lin(2.60, 5.18, 10)], 'Gelcoat', AIL)
    loft([wing(s, x) for x in lin(5.2, 5.36, 3)], 'Gelcoat')
    loft([wing(s, 5.36 + 0.34 * math.sin(a), 0, 1, 0.35 + 0.65 * math.cos(a) ** 0.6, max(0.05, math.cos(a)) ** 0.5) for a in lin(0, math.pi / 2 * 0.985, 11)], 'Blue')
    for x in np.arange(0.85, 5.1, 0.13):       # フラップ・補助翼の筋
        if 2.5 < x < 2.68: continue
        q = wing(s, x, 0.80, 0.97); tube([q[0] + Vector((0, 0.001, 0)), q[22] + Vector((0, 0.001, 0))], 0.0035, 'Gelcoat', seg=5, group='Body' if x < 2.55 else AIL)
    for x in (0.63, 1.65, 2.7, 3.95, 5.2): tube(wing(s, x, 0, 0.757)[2:], 0.0022, 'Dark', seg=4)
    # 支柱（流線形）と付け根の覆い
    a, b = Vector((s * 0.565, 1.04, 0.28)), Vector((s * 2.45, 2.40, 0.42)); tube([a.lerp(b, t) for t in lin(0, 1, 8)], 0.02, 'Gelcoat', seg=16, squash=((0, 0, 1), 2.6))
    for p, q in ((a, b), (b, a)): d = (q - p).normalized(); tube([p - d * 0.03, p + d * 0.05, p + d * 0.11], lambda t: 0.034 - 0.010 * t, 'Gelcoat', seg=16, squash=((0, 0, 1), 2.3))
    # 翼端の灯・給油口
    lathe([(-0.06, 0.0), (-0.05, 0.02), (0, 0.032), (0.035, 0.026), (0.055, 0.0)], 'NavRed' if s > 0 else 'NavGreen', (s * 5.60, 2.585, 0.47), (0, 0, 1), 18)
    lathe([(-0.004, 0.04), (0.006, 0.038), (0.008, 0.01), (0.014, 0.008), (0.014, 0)], 'Steel', wing(s, 1.1, 0.25, 0.9)[21], (0, 1, 0), 24)
tube(soft([(1.9, 2.40, 0.55), (1.9, 2.30, 0.56), (1.9, 2.29, 0.66), (1.9, 2.29, 0.88)]), 0.009, 'Steel', seg=8)      # 速さを測る管

# ---- 尾翼 ----
HT = -4.85
def stab(x, f0=0.0, f1=1.0, k=1.0):
    c = (0.98 - 0.32 * abs(x) / 1.68) * k; return airfoil((x, 1.875, HT + 0.58 * c), c, B, 1, U, 0.095, 0, f0, f1, 16)
loft([stab(x, 0, 0.572) for x in lin(-1.62, 1.62, 13)], 'Gelcoat'); loft([stab(x, 0.585) for x in lin(-1.62, 1.62, 13)], 'Gelcoat', 'Elevator'); hinge('Elevator', (1, 0, 0))
for s in (-1, 1):
    loft([stab(s * (1.625 + 0.10 * math.sin(a)), 0, 0.572, max(0.3, math.cos(a) ** 0.5)) for a in lin(0, math.pi / 2 * 0.95, 7)], 'Blue')
    for x in np.arange(0.25, 1.6, 0.13): q = stab(s * x, 0.62, 0.97); tube([q[0] + Vector((0, 0.001, 0)), q[16] + Vector((0, 0.001, 0))], 0.003, 'Gelcoat', seg=5, group='Elevator')
FY0, FY1 = 1.90, 3.18
def fin(y, f0=0.0, f1=1.0, k=1.0):
    t = (y - FY0) / (FY1 - FY0); c = (1.12 - 0.48 * t) * k; h = -4.70 - 0.36 * t; return airfoil((0, y, h + 0.6 * c), c, B, 1, (1, 0, 0), 0.10, 0, f0, f1, 16)
loft([fin(y, 0, 0.59) for y in lin(FY0, 2.72, 7)], 'Gelcoat'); loft([fin(y, 0, 0.59) for y in lin(2.72, FY1, 6)], 'Blue')
loft([fin(FY1 + 0.07 * math.sin(a), 0, 0.59, max(0.3, math.cos(a) ** 0.5)) for a in lin(0, math.pi / 2 * 0.95, 7)], 'Blue')
loft([fin(y, 0.605) for y in lin(1.98, 2.72, 6)], 'Gelcoat', 'Rudder'); loft([fin(y, 0.605) for y in lin(2.72, FY1, 5)], 'Blue', 'Rudder'); hinge('Rudder', (0, FY1 - FY0, -0.36))
def dorsal(t):
    z = -3.05 - 1.15 * t; h = 0.40 * t ** 1.8 + 0.03 * min(1, t * 20)
    return [Vector((x * (0.6 + 0.4 * t) * 0.045, tp(z) - 0.03 + y * h, z)) for x, y in ((-1, 0), (-0.75, 0.5), (-0.3, 0.95), (0, 1), (0.3, 0.95), (0.75, 0.5), (1, 0))]
facing_to(skin([dorsal(t) for t in lin(0, 1, 14)], 'Gelcoat'), (0, 1, 0))
lathe([(0, 0.03), (0.03, 0.028), (0.055, 0.018), (0.065, 0)], 'NavRed', (0, 3.235, -4.90), (0, 1, 0), 18)
lathe([(-0.05, 0.0), (-0.04, 0.02), (0.0, 0.03), (0.05, 0.035)], 'White', (0, 1.81, -5.16), (0, 0, 1), 16)
for z, x, y0 in ((-0.15, 0.0, 2.50), (-0.80, 0.22, 2.33)): loft([airfoil((x, y0 + y, z - 0.10 * y), 0.13 - 0.10 * y, B, 1, (1, 0, 0), 0.16, 0, 0, 1, 8) for y in (0, 0.1, 0.22)], 'White')   # アンテナ

# ---- 脚と車輪 ----
def wheel(x, y, z, r, w_):
    lathe([(-w_ * 0.62, r * 0.5), (-w_ * 0.95, r * 0.62), (-w_, r * 0.8), (-w_ * 0.72, r * 0.95), (-w_ * 0.42, r), (-w_ * 0.40, r - 0.005), (-w_ * 0.32, r - 0.005), (-w_ * 0.30, r), (-w_ * 0.05, r), (-w_ * 0.04, r - 0.005), (w_ * 0.04, r - 0.005), (w_ * 0.05, r), (w_ * 0.30, r), (w_ * 0.32, r - 0.005), (w_ * 0.40, r - 0.005), (w_ * 0.42, r), (w_ * 0.72, r * 0.95), (w_, r * 0.8), (w_ * 0.95, r * 0.62), (w_ * 0.62, r * 0.5)], 'Tire', (x, y, z), (1, 0, 0), 40)
    lathe([(-w_ * 0.7, 0), (-w_ * 0.7, r * 0.3), (-w_ * 0.45, r * 0.42), (-w_ * 0.62, r * 0.52), (w_ * 0.62, r * 0.52), (w_ * 0.45, r * 0.42), (w_ * 0.7, r * 0.3), (w_ * 0.7, 0)], 'White', (x, y, z), (1, 0, 0), 28)
def pant(x, y, z, L, hw, hh):
    """車輪の覆い（しずく形。下は車輪が出る）"""
    S = []
    for t in lin(0.004, 0.996, 26):
        k = (math.sqrt(t) * (1 - t) ** 0.62) * 1.72; S.append([Vector((x + hw * k * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), max(y - hh * 0.42, y + 0.02 + hh * k * math.sin(a)) + 0.03 * t, z + L * (0.42 - t))) for a in np.linspace(0, TAU, 29)[:-1]])
    loft(S, 'Gelcoat', sharp=40)
    for q in (-1, 1): facing_to(add([S[i][j] + Vector((q * 0.003, 0, 0)) for i in range(3, 23) for j in ((1, 2, 3, 4) if q > 0 else (13, 12, 11, 10))], grid_faces(20, 4), 'Blue'), (q, 0, 0))
for s in (-1, 1):
    tube(soft([(s * 0.40, 0.95, -0.15), (s * 0.62, 0.845, -0.15), (s * 0.92, 0.57, -0.15), (s * 1.09, 0.28, -0.15)], k=3), lambda t: 0.021 - 0.006 * t, 'Gelcoat', seg=14, squash=((0, 0, 1), 3.2))
    wheel(s * 1.2, 0.215, -0.15, 0.215, 0.075); pant(s * 1.2, 0.285, -0.15, 1.00, 0.118, 0.235); tube([(s * 1.06, 0.24, -0.15), (s * 1.2, 0.215, -0.15)], 0.024, 'Steel', seg=12)
    tube(soft([(s * 0.01, 0.44, 1.94), (s * 0.085, 0.42, 1.945), (s * 0.09, 0.20, 1.98)]), 0.014, 'Gelcoat', seg=10)
    tube(soft([(s * 0.55, 1.0, 0.10), (s * 0.66, 0.84, 0.10), (s * 0.70, 0.80, 0.10)], k=2), 0.010, 'Steel', seg=8); rbox((0.12, 0.014, 0.09), 0.006, 'Panel', (s * 0.73, 0.795, 0.10), n=(1, 1, 1), arc=2)      # 足をかける段
wheel(0, 0.19, 1.98, 0.19, 0.065); pant(0, 0.255, 1.98, 0.84, 0.100, 0.205)
tube([(0, 1.12, 1.84), (0, 0.72, 1.90)], 0.038, 'Gelcoat', seg=18); tube([(0, 0.74, 1.90), (0, 0.44, 1.94)], 0.024, 'Chrome', seg=16)
lathe([(-0.016, 0.040), (-0.014, 0.044), (0.014, 0.044), (0.016, 0.040)], 'Steel', (0, 0.735, 1.898), (0, 1, -0.13), 20)
tube([(0, 0.70, 1.865), (0, 0.60, 1.80), (0, 0.49, 1.90)], 0.010, 'Steel', seg=8)

# ---- 機首：プロペラの付け根・灯・排気 ----
lathe([(0.0, 0.160), (0.02, 0.160), (0.07, 0.153), (0.14, 0.136), (0.22, 0.106), (0.29, 0.066), (0.335, 0.028), (0.345, 0.0)], 'Blue', (0, 1.4, 2.45), (0, 0, 1), 40, sharp=50)
for s in (-1, 1):
    for y in (-0.03, 0.0, 0.03): tube([(s * 0.245 - 0.085, 1.475 + y, 2.27), (s * 0.245 + 0.085, 1.475 + y, 2.27)], 0.006, 'Steel', seg=6)
    q = front(s * 0.22, 1.27, 0.002); lathe([(-0.01, 0.052), (0.004, 0.05), (0.006, 0.044), (-0.004, 0.04), (-0.006, 0.0)], 'Chrome', q, (0, 0, 1), 28); lathe([(0.004, 0.045), (0.009, 0.03), (0.011, 0)], 'GlassLamp', q, (0, 0, 1), 28)
    rbox((0.16, 0.012, 0.2), 0.005, 'Gelcoat', (s * 0.30, 0.925, 1.38), (-0.25, 0, 0), (1, 1, 1), arc=2)       # 冷却の出口のひれ
    for z in np.arange(1.45, 2.1, 0.13): lathe([(0, 0.011), (0.002, 0.010), (0.0025, 0)], 'Steel', top(s * 0.36, z, 0.0), hit((s * 0.36, 3, z), (0, -1, 0))[1], 12)
tube(soft([(-0.17, 1.06, 1.62), (-0.18, 0.93, 1.58), (-0.19, 0.89, 1.48), (-0.19, 0.885, 1.36)]), 0.030, 'Steel', seg=14)
lathe([(-0.045, 0.0), (-0.045, 0.150), (-0.040, 0.165), (-0.006, 0.168), (0.0, 0.160)], 'Steel', (0, 1.4, 2.45), (0, 0, 1), 40)
for k in range(10): a = TAU * (k + 0.5) / 10; lathe([(0, 0.006), (0.003, 0.005), (0.004, 0)], 'Steel', (0.158 * math.cos(a), 1.4 + 0.158 * math.sin(a), 2.474), (math.cos(a), math.sin(a), 0.1), 8)
# プロペラ（ねじれた 2 枚羽根）
for s in (-1, 1):
    S = []
    for r in lin(0.10, 0.95, 18):
        t = (r - 0.10) / 0.85; c = float(np.interp(t, [0, 0.35, 0.75, 0.95, 1], [0.085, 0.145, 0.125, 0.085, 0.035])); a = math.radians(float(np.interp(t, [0, 0.3, 1], [52, 36, 17]))); al = Vector((0, s * math.cos(a), -math.sin(a))); up = Vector((0, s * math.sin(a), math.cos(a)))
        S.append(airfoil(Vector((s * r, 1.4, 2.55)) - al * c * 0.45, c, al, 1, up, 0.22 - 0.13 * min(1, t * 2), 0.03, 0, 1, 9))
    loft(S[:16], 'Panel', 'Prop'); loft(S[15:], 'Amber', 'Prop')

# ---- 客室 ----
facing_to(skin([section(z, (0.034, 0.038, 0.027), 120)[43:78] for z in np.linspace(-1.66, 1.25, 30)], 'Carpet'), (0, 1, 0))      # 床は胴体の内側に沿わせる
SX = 0.28
def cush(p, e):
    p = Vector(p)
    if e.y > 0.4: p.y += 0.018 * max(0, (abs(p.x) - 0.15) / 0.08) ** 1.5 - 0.006 * (math.cos(p.z * TAU / 0.12) < -0.85)
    return p
def bk(p, e):
    p = Vector(p); t = (p.y + 0.3) / 0.6
    if e.z > 0.4: p.z += 0.03 * max(0, (abs(p.x) - 0.14) / 0.09) ** 1.5 - 0.006 * (math.cos(p.y * TAU / 0.13) < -0.85)
    p.x *= 1 - 0.16 * max(0, t) ** 2.5; return p
for s in (-1, 1):
    rbox((0.46, 0.13, 0.50), 0.045, 'Seat', (s * SX, 1.282, -0.19), (-0.06, 0, 0), (16, 2, 26), cush)
    rbox((0.46, 0.62, 0.11), 0.045, 'Seat', (s * SX, 1.625, -0.50), (-0.15, 0, 0), (16, 30, 2), bk)
    rbox((0.24, 0.14, 0.07), 0.033, 'Seat', (s * SX, 1.985, -0.575), (-0.10, 0, 0), (4, 2, 1))
    for x in (-0.05, 0.05): tube([(s * SX + x, 1.86, -0.54), (s * SX + x, 1.96, -0.57)], 0.006, 'Steel', seg=8)
    rbox((0.40, 0.10, 0.42), 0.02, 'SeatTrim', (s * SX, 1.18, -0.19), n=(1, 1, 1), arc=2)
    for x in (-0.15, 0.15):
        for z in (-0.02, -0.38): tube([(s * SX + x, 1.16, z), (s * SX + x, 0.95, z - 0.02)], 0.012, 'Steel', seg=8)
        rbox((0.025, 0.018, 0.66), 0.006, 'Steel', (s * SX + x, 0.944, -0.2), n=(1, 1, 1), arc=2)
    # ドアの内張り
    facing_to(weld(add([side(s, z, y, -0.036) for z in np.linspace(-0.41, 0.55, 16) for y in np.linspace(1.06, 1.60, 12)], grid_faces(16, 12), 'SeatTrim')), (-s, 0, 0)); rbox((0.05, 0.045, 0.38), 0.02, 'Seat', (s * 0.525, 1.50, -0.02), n=(1, 1, 2)); tube(soft([(s * 0.56, 1.58, 0.30), (s * 0.515, 1.58, 0.29), (s * 0.515, 1.58, 0.19), (s * 0.56, 1.58, 0.18)]), 0.007, 'Steel', seg=8)
    rbox((0.30, 0.012, 0.11), 0.006, 'SeatTrim', (s * 0.23, 2.284, 0.385), (0.10, 0, 0), (1, 1, 1), arc=2)       # 日よけ
    for q in (-0.06, 0.06): rbox((0.07, 0.11, 0.014), 0.006, 'Steel', (s * SX + q, 1.03, 1.03), (0.5, 0, 0), (1, 1, 1), arc=2); tube([(s * SX + q, 1.05, 1.04), (s * SX + q, 1.25, 1.12)], 0.007, 'Panel', seg=6)   # ペダル
    tube(soft([(s * 0.535, 1.86, 0.625), (s * 0.50, 1.88, 0.60), (s * 0.49, 2.02, 0.555), (s * 0.515, 2.05, 0.55)]), 0.010, 'Panel', seg=8)      # 柱の持ち手
rbox((0.98, 0.14, 0.44), 0.05, 'Seat', (0, 1.25, -1.12), (-0.06, 0, 0), (20, 2, 10)); rbox((0.94, 0.50, 0.10), 0.045, 'Seat', (0, 1.55, -1.40), (-0.18, 0, 0), (20, 12, 2)); rbox((0.66, 0.20, 0.30), 0.02, 'SeatTrim', (0, 1.085, -1.08), n=(1, 1, 1), arc=2)
# 計器盤（左の画面は src/cessna.js が描く。ここは縁だけ）
rbox((1.09, 0.44, 0.08), 0.02, 'Panel', (0, 1.525, 0.995), n=(1, 1, 1))
loft([[Vector((u * side(1, z, y, -0.034).x, y, z)) for z, y in smooth([(1.24, 1.795), (0.92, 1.772), (0.80, 1.752), (0.795, 1.728), (0.86, 1.722), (1.24, 1.74)], 2)] for u in np.linspace(-1, 1, 25)], 'Panel')      # 庇。胴体の丸みに合わせる
F = 0.955
tube([(0.26 + p[0], 1.56 + p[1], F - 0.012) for p in dense([(x, y, 0) for x, y in rrect(0.292, 0.152, 0.02, 4)], 0.05)], 0.011, 'Trim', True, 8)
def gauge(x, y, r, a=0.6, color='White'):
    lathe([(-0.01, r * 1.14), (0.009, r * 1.14), (0.012, r * 1.06), (0.006, r)], 'Trim', (x, y, F), (0, 0, -1), 28); lathe([(0.004, r * 1.01), (0.0045, 0)], 'Dark', (x, y, F), (0, 0, -1), 28)
    for i in range(11): t = math.radians(-140 + 28 * i); d = Vector((-math.sin(t), math.cos(t), 0)); c = Vector((x, y, F - 0.0065)); tube([c + d * r * (0.70 if i % 2 else 0.62), c + d * r * 0.90], 0.0010, 'White', seg=4)
    d = Vector((-math.sin(a), math.cos(a), 0)); c = Vector((x, y, F - 0.008)); tube([c - d * r * 0.18, c + d * r * 0.72], lambda t: 0.0020 * (1 - 0.6 * t), color, seg=4); lathe([(0.008, r * 0.10), (0.0105, r * 0.08), (0.011, 0)], 'Trim', (x, y, F), (0, 0, -1), 12)
for i, x in enumerate((-0.255, -0.35, -0.445)):
    gauge(x, 1.64, 0.037, (-1.2, 0.5, 1.4)[i], 'Amber' if i == 1 else 'White'); gauge(x, 1.545, 0.037, (0.2, -0.7, 2.0)[i])
for k, y in enumerate((1.665, 1.60, 1.535)):       # 無線
    rbox((0.155, 0.052, 0.016), 0.004, 'Trim', (-0.125, y, F - 0.004), n=(1, 1, 1), arc=2); rbox((0.085, 0.022, 0.004), 0.001, 'NavGreen' if k < 2 else 'Dark', (-0.125, y + 0.006, F - 0.0125), n=(1, 1, 1), arc=1)
    for x in (-0.187, -0.063): lathe([(0, 0.010), (0.014, 0.009), (0.016, 0)], 'Steel', (x, y, F - 0.012), (0, 0, -1), 14)
for x, m in ((0.05, 'Panel'), (-0.02, 'Red'), (-0.09, 'White')):      # エンジンのつまみ
    tube([(x, 1.37, F), (x, 1.37, F - 0.055)], 0.005, 'Steel', seg=8); lathe([(-0.008, 0.0), (-0.006, 0.012), (0.004, 0.017), (0.014, 0.014), (0.018, 0.0)], m, (x, 1.37, F - 0.06), (0, 0, -1), 20)
for i in range(7): rbox((0.011, 0.024, 0.012), 0.003, 'White' if i else 'Red', (0.50 - i * 0.022, 1.365, F - 0.006), (0.25, 0, 0), (1, 1, 1), arc=1)
rbox((0.13, 0.30, 0.12), 0.02, 'Panel', (0, 1.17, 0.96), n=(1, 1, 1)); lathe([(-0.008, 0.055), (0.008, 0.055), (0.012, 0.050), (0.012, 0)], 'Trim', (0, 1.19, 0.895), (1, 0, 0), 24)     # 昇降舵の調整輪
rbox((0.20, 0.035, 0.28), 0.015, 'SeatTrim', (0, 2.305, -0.10), n=(1, 1, 1)); lathe([(0, 0.03), (0.006, 0.027), (0.008, 0)], 'White', (0, 2.288, -0.10), (0, -1, 0), 20)

# ---- 外板の鋲・継ぎ目・点検口・金具 ----
RV, RF = [], []
def rivet(p, n, r=0.0046):
    """頭の丸い鋲（5 角の低い山。数が多いので、まとめて 1 つの物にする）"""
    n = Vector(n).normalized(); u = n.orthogonal().normalized(); v = n.cross(u); b = len(RV); p = Vector(p)
    RV.extend([p + (u * math.cos(TAU * k / 5) + v * math.sin(TAU * k / 5)) * r - n * 0.0004 for k in range(5)] + [p + n * r * 0.42]); RF.extend([(b + k, b + (k + 1) % 5, b + 5) for k in range(5)])
inwin = lambda z, y: (y > 1.60 and -1.09 < z < 0.72)      # 窓のまわりには打たない
def srow(P, step=0.055):
    for s in (-1, 1):
        for p in dense([(z, y, 0) for z, y in P], step, False):
            if inwin(p.x, p.y): continue
            q, n = hit((s * 3, p.y, p.x), (-s, 0, 0)); rivet(q, n)
# 胴体：枠の線と、前後に通る線
for z0 in (-1.45, -1.95, -2.60, -3.30, -3.95, -4.50):
    for d in ((-0.022, 0.022) if z0 in (-1.95, -3.30) else (0,)): srow([(z0 + d, bt(z0) + 0.05), (z0 + d, tp(z0) - 0.03)], 0.05)
for a, b, ya, yb in ((-1.1, -4.9, 2.01, 1.90), (-1.1, -4.6, 1.17, 1.72), (1.30, -1.1, 0.955, 0.955)): srow([(a, ya), (b, yb)], 0.06)
for z0 in (-2.60, -3.95):
    for s in (-1, 1): seam(s, [(z0, bt(z0) + 0.05), (z0, tp(z0) - 0.02)])
for z in np.arange(-3.0, -1.75, 0.07):
    q, n = hit((0.10, 3, z), (0, -1, 0)); rivet(q, n); q, n = hit((-0.10, 3, z), (0, -1, 0)); rivet(q, n)
# 機首の覆い：前の継ぎ目・上の継ぎ目・留めねじ・点検のふた・熱を逃がすすき間
tube(section(2.10, (0, 0, 0), 90), 0.0026, 'Seam', True, 5)
for s in (-1, 1):
    seam(s, [(1.36, 1.56), (2.10, 1.50)])
    for z in np.arange(1.42, 2.08, 0.11): q = side(s, z, 1.585 - (z - 1.36) * 0.08, 0.0); lathe([(0, 0.0095), (0.002, 0.009), (0.0028, 0.0)], 'Steel', q, (s, 0.15, 0), 10)
    for y in np.arange(1.02, 1.72, 0.10): q = side(s, 1.365, y, 0.0); lathe([(0, 0.0085), (0.002, 0.008), (0.0028, 0.0)], 'Steel', q, (s, 0, 0), 10)
    for k in range(5):      # すき間（暗い口と、上のひさし）
        z = 1.46 + k * 0.062; V_ = [side(s, z + a, y, 0.0016) for y in lin(1.075, 1.180, 8) for a in (-0.008, 0.016)]; facing_to(add(V_, grid_faces(8, 2), 'Dark'), (s, 0, 0)); tube([side(s, z + 0.019, y, 0.004) for y in lin(1.070, 1.185, 8)], 0.0070, 'Gelcoat', seg=6)
P = corners([(0.10, 1.52), (0.10, 1.72), (0.30, 1.72), (0.30, 1.52)], 0.02, 4); tube([top(x, z, 0.0) for x, z in [(p.x, p.y) for p in dense([(x, z, 0) for x, z in P], 0.02)]], 0.0024, 'Seam', True, 5); lathe([(0, 0.014), (0.003, 0.013), (0.004, 0)], 'Steel', top(0.20, 1.69), (0, 1, 0), 14)
# 空気口の縁
for s in (-1, 1): tube([front(s * 0.245 + x, 1.475 + y, -0.001) for x, y in rrect(0.110, 0.067, 0.058, 7)], 0.0095, 'Gelcoat', True, 8)
tube([front(x, 1.205 + y, -0.001) for x, y in rrect(0.094, 0.039, 0.032, 6)], 0.0075, 'Gelcoat', True, 8)
for x in lin(-0.075, 0.075, 7): tube([(x, 1.172, 2.285), (x, 1.238, 2.285)], 0.0022, 'Steel', seg=4)
for y in lin(1.185, 1.225, 3): tube([(-0.085, y, 2.285), (0.085, y, 2.285)], 0.0022, 'Steel', seg=4)
# 荷物室の戸（左）・静圧の口・注意書き
seam(1, corners([(-1.18, 1.10), (-1.18, 1.60), (-1.72, 1.60), (-1.72, 1.15)], 0.05, 5), True); rbox((0.012, 0.030, 0.060), 0.005, 'Steel', side(1, -1.66, 1.46, 0.002), n=(1, 1, 1), arc=2)
for z in (-1.26, -1.60): tube([side(1, z - 0.035, 1.598, 0.002), side(1, z + 0.035, 1.598, 0.002)], 0.006, 'Steel', seg=8)
for s in (-1, 1): lathe([(0, 0.022), (0.0015, 0.020), (0.002, 0.004), (0.0005, 0.003), (0.0005, 0)], 'Steel', side(s, 0.98, 1.20), (s, 0, 0), 18)
def words(s, body_, size, z0, y0, material='Seam'): letters(s, body_, size, z0, y0, material, 0.0018, 0.0)
words(1, 'NO STEP', 0.026, 0.02, 1.075); words(-1, 'NO STEP', 0.026, 0.02, 1.075); words(1, 'BAGGAGE  MAX 54 kg', 0.020, -1.45, 1.555); words(1, 'OPEN', 0.016, -0.30, 1.475); words(-1, 'OPEN', 0.016, -0.30, 1.475)
# 風防の押さえ（ねじ留めの帯）
for s in (-1, 1):
    for p in dense([(0.66, 1.715, 0), (1.25, 1.815, 0)], 0.065, False):
        q, n = hit((s * 3, p.y, p.x), (-s, 0, 0)); rivet(q, n, 0.0055)
# 主翼：小骨と桁の鋲・点検口・動翼の金具・つなぎ留めの輪・放電の針
for s in (-1, 1):
    for x in np.arange(0.78, 5.15, 0.395):
        q = wing(s, x, 0.02, 0.745); m_ = len(q) // 2
        for half, n_ in ((q[:m_], (0, 1, 0)), (q[m_ + 1:], (0, -1, 0))):
            for p in dense(half, 0.062, False)[1:-1]: rivet(p, n_, 0.0044)
    for f_ in (9, 15):      # 桁の線（上と下）
        for x in np.arange(0.70, 5.15, 0.075):
            for i in (f_, 44 - f_): rivet(wing(s, x)[i], (0, 1, 0) if i < 22 else (0, -1, 0), 0.0044)
    for x in (1.35, 2.15, 3.15, 3.95, 4.70):
        c = wing(s, x)[32]; lathe([(-0.002, 0.062), (0.0015, 0.061), (0.0025, 0.058), (0.0025, 0)], 'Gelcoat', c, (0, -1, 0.02), 28)
        for k in range(6): a = TAU * k / 6; rivet(c + Vector((0.050 * math.cos(a), -0.0025, 0.050 * math.sin(a))), (0, -1, 0), 0.0055)
    for x, g_ in ((0.95, 0), (1.62, 0), (2.28, 0), (2.95, 1), (3.90, 1), (4.85, 1)):
        q = wing(s, x, 0.70, 0.80); a_, b_ = q[-1], q[len(q) // 2]; c = (q[-1] + q[len(q) // 2 + 1]) / 2
        if not g_: loft([airfoil(c + Vector((dx, -0.050, 0.17)), 0.42, B, 1.0, U, 0.15, 0, 0, 1, 8) for dx in (-0.011, 0.011)], 'Gelcoat')      # フラップの案内の覆い
        else: rbox((0.014, 0.035, 0.09), 0.006, 'Steel', c + Vector((0, -0.018, 0.02)), n=(1, 1, 1), arc=2)
    c = Vector((s * 2.45, 2.40, 0.42)); tube([c + Vector((s * 0.10, 0.005, 0)) + Vector((0, 0.022 * math.cos(a) - 0.030, 0.022 * math.sin(a))) for a in lin(0, TAU, 17)[:-1]], 0.0045, 'Steel', True, 6)
    for x in (4.2, 4.6, 5.0): p = wing(s, x)[0]; tube([p, p + Vector((0, -0.006, -0.085))], 0.0016, 'Panel', seg=4)
    tube([p + Vector((0, 0.0, 0)) for p in wing(s, 0.605, 0.0, 0.757)[14:40]], 0.016, 'Gelcoat', seg=8)      # 翼と胴体のつなぎの丸み
    # 翼の下の空気抜き
    tube(soft([(s * 2.75, 2.42, 0.20), (s * 2.75, 2.37, 0.20), (s * 2.75, 2.35, 0.16)]), 0.007, 'Steel', seg=8)
# 尾翼：鋲・補助の板・アンテナ
for sgn in (-1, 1):
    for x in np.arange(0.12, 1.62, 0.25):
        q = stab(sgn * x, 0.06, 0.55); m = len(q) // 2
        for h_, n_ in ((q[:m], (0, 1, 0)), (q[m + 1:], (0, -1, 0))):
            for p in dense(h_, 0.06, False)[1:]: rivet(p, n_, 0.0042)
    for y in np.arange(2.05, 3.10, 0.21):
        q = fin(y, 0.06, 0.55); m = len(q) // 2
        for p in dense(q[:m] if sgn > 0 else q[m + 1:], 0.06, False)[1:]: rivet(p, (sgn, 0, 0), 0.0042)
    tube([Vector((sgn * 0.045, 3.02, -4.98)), Vector((sgn * 0.20, 3.03, -5.08)), Vector((sgn * 0.33, 3.03, -5.24))], 0.0055, 'White', seg=6)      # V 字の受信アンテナ
    for x in (0.7, 1.15, 1.55): p = stab(sgn * x)[0]; tube([p, p + Vector((0, -0.003, -0.07))], 0.0016, 'Panel', seg=4, group='Elevator')
tube([p + Vector((0, 0.001, 0)) for p in (stab(0.55, 0.86)[16], stab(1.20, 0.86)[16])], 0.0024, 'Seam', seg=4, group='Elevator')
add(RV, RF, 'Rivet')
# 腹：排気のすす・油のすじ・水抜き・通信のアンテナ
under = lambda x, z, d=0.0: (lambda q: q[0] + q[1] * d)(hit((x, -1, z), (0, 1, 0)))
for k in range(14):
    a_, b_ = 0.035 + 0.0075 * k, 0.16 + 0.048 * k; cz_ = 1.22 - b_ * 0.88; C = [(-0.19 + a_ * math.cos(a) * (1 + 0.25 * math.sin(a + math.pi)), cz_ + b_ * math.sin(a)) for a in lin(0, TAU, 33)[:-1]]
    rows = [[under(-0.19 + (x + 0.19) * r_, cz_ + (z - cz_) * r_, 0.0016 + 0.0002 * k) for x, z in C] for r_ in (1.0, 0.72, 0.42, 0.06)]; o_ = weld(add([p for r_ in rows for p in r_], grid_faces(4, 32, True) + [tuple(range(96, 128))], 'Grime'), 0.0); facing_to(o_, (0, -1, 0))
for x, l_ in ((0.10, 0.5), (0.02, 0.34), (0.16, 0.26)): facing_to(skin([[under(x - w_, 1.28 - l_ * t_, 0.0016), under(x + w_, 1.28 - l_ * t_, 0.0016)] for t_, w_ in ((0, 0.010), (0.3, 0.014), (0.7, 0.008), (1.0, 0.002))], 'Grime'), (0, -1, 0))
loft([airfoil(under(0.0, -2.2) + Vector((0, -y, -0.25 * y)), 0.15 - 0.20 * y, B, 1, (1, 0, 0), 0.14, 0, 0, 1, 8) for y in (-0.01, 0.10, 0.20)], 'White')
# 車輪：ブレーキの円盤と、管
for s in (-1, 1):
    lathe([(0, 0.105), (0.010, 0.105), (0.010, 0.05)], 'Steel', (s * 1.107, 0.215, -0.15), (-s, 0, 0), 32); rbox((0.050, 0.075, 0.060), 0.012, 'Panel', (s * 1.100, 0.300, -0.20), n=(1, 1, 1), arc=2)
    tube(soft([(s * 0.44, 0.93, -0.205), (s * 0.64, 0.82, -0.215), (s * 0.93, 0.54, -0.21), (s * 1.075, 0.33, -0.205)], k=3), 0.0055, 'Panel', seg=6)
    for k in range(6): a = TAU * k / 6; lathe([(0, 0.008), (0.008, 0.008), (0.008, 0)], 'Steel', (s * 1.245, 0.215 + 0.062 * math.sin(a), -0.15 + 0.062 * math.cos(a)), (s, 0, 0), 6)
tube([(0.045, 0.765, 1.895), (0.11, 0.765, 1.84), (0.02, 0.80, 1.78)], 0.012, 'Steel', seg=8)

# ---- 客室の仕上げ：内張り・ベルト・羅針盤・計器盤の小物 ----
def lining(z0, z1, y0, y1, material, d=-0.0305, n=22, m=12):
    for s in (-1, 1): facing_to(weld(add([side(s, z, y, d) for z in lin(z0, z1, n) for y in lin(y0, y1, m)], grid_faces(n, m), material)), (-s, 0, 0))
lining(0.565, 1.24, 1.02, 1.64, 'SeatTrim'); lining(-1.62, -0.425, 1.04, 1.63, 'SeatTrim')
for s in (-1, 1):
    tube([side(s, z, 1.635, -0.040) for z in lin(-1.60, 1.22, 40)], 0.009, 'Panel', seg=8)      # 窓の下の見切り
    tube([side(s, z, 1.335, -0.037) for z in lin(-0.40, 0.54, 20)], 0.0045, 'Piping', seg=6)
    facing_to(skin([[side(s, z, y, -0.046 - 0.016 * math.sin(math.pi * (z - 0.02) / 0.40)) for y in lin(1.11, 1.27, 6)] for z in lin(0.02, 0.42, 12)], 'SeatTrim'), (-s, 0, 0)); tube([side(s, z, 1.27, -0.047 - 0.016 * math.sin(math.pi * (z - 0.02) / 0.40)) for z in lin(0.02, 0.42, 12)], 0.005, 'Piping', seg=6)      # 戸の物入れ
    # 肩のベルト（使っていないときの、柱のわきに下がった形）
    Q_ = [(s * 0.515, 2.10, -0.452), (s * 0.525, 1.85, -0.452), (s * 0.530, 1.55, -0.450), (s * 0.525, 1.30, -0.440)]
    for dx in (0.0, 0.0022): facing_to(skin([[Vector(p) + Vector((-s * dx, 0, -0.022)), Vector(p) + Vector((-s * dx, 0, 0.022))] for p in Q_], 'Belt'), (-s if dx else s, 0, 0))
    rbox((0.016, 0.060, 0.052), 0.006, 'Steel', (s * 0.522, 1.285, -0.440), n=(1, 1, 1), arc=2); lathe([(0, 0.024), (0.012, 0.022), (0.014, 0)], 'Steel', (s * 0.520, 2.10, -0.452), (-s, 0, 0), 16)
    # 席のふちどり・背の物入れ・上下の取っ手
    for x in (-0.222, 0.222): tube([(s * SX + x, 1.345, z) for z in lin(-0.40, 0.03, 6)], 0.0055, 'Piping', seg=6)
    rbox((0.34, 0.24, 0.022), 0.010, 'SeatTrim', (s * SX, 1.50, -0.545), (-0.15, 0, 0), (1, 1, 1), arc=2); tube([(s * SX - 0.15, 1.20, 0.075), (s * SX + 0.15, 1.20, 0.075)], 0.008, 'Steel', seg=8)
for x in (-0.24, 0.24):      # 後ろの席の腰のベルト
    for q in (-0.15, 0.15): facing_to(skin([[Vector((x + q * u - 0.022, 1.322 + h_, z)), Vector((x + q * u + 0.022, 1.322 + h_, z))] for u, h_, z in ((1.1, 0.010, -1.33), (0.8, 0.012, -1.18), (0.35, 0.014, -1.07))], 'Belt'), (0, 1, 0))
    rbox((0.075, 0.014, 0.050), 0.006, 'Steel', (x, 1.338, -1.05), n=(1, 1, 1), arc=2)
c = Vector((0, 2.135, 0.545)); rbox((0.085, 0.070, 0.075), 0.022, 'Panel', c, n=(1, 1, 1)); lathe([(0, 0.027), (0.004, 0.025), (0.005, 0)], 'White', c + Vector((0, 0, -0.037)), (0, 0, -1), 24); tube([c + Vector((0, -0.024, -0.0435)), c + Vector((0, 0.024, -0.0435))], 0.0014, 'Red', seg=4); tube([c + Vector((0, 0.03, 0.01)), c + Vector((0, 0.13, -0.02))], 0.007, 'Steel', seg=8)
# 遮断器の列・鍵・物入れのふた・ねじ
for i in range(9):
    for j in range(2): lathe([(0, 0.0075), (0.005, 0.0070), (0.006, 0.0045), (0.011, 0.0045), (0.012, 0)], 'Steel' if (i + j) % 4 else 'White', (-0.19 - i * 0.030, 1.415 - j * 0.032, F), (0, 0, -1), 12)
P = [(-0.34 + x, 1.345 + y, F - 0.001) for x, y in rrect(0.150, 0.022, 0.008, 3)]; tube(P, 0.0018, 'Trim', True, 5); lathe([(0, 0.008), (0.008, 0.007), (0.010, 0)], 'Steel', (-0.34, 1.357, F), (0, 0, -1), 12)
lathe([(0, 0.016), (0.008, 0.015), (0.010, 0)], 'Steel', (0.518, 1.43, F), (0, 0, -1), 18); rbox((0.005, 0.022, 0.030), 0.002, 'Steel', (0.518, 1.43, F - 0.022), n=(1, 1, 1), arc=1)
for x in (-0.535, 0.535):
    for y in (1.335, 1.525, 1.715): lathe([(0, 0.0055), (0.002, 0.005), (0.0025, 0)], 'Steel', (x, y, F), (0, 0, -1), 8)
tube([(u * 0.52, 1.722 + 0.0 * u, 0.795 + 0.01 * abs(u)) for u in lin(-1, 1, 20)], 0.0042, 'Piping', seg=6)
# 燃料の切り替え（床）・つまみのまわりの板
lathe([(0, 0.060), (0.010, 0.058), (0.014, 0.050), (0.014, 0)], 'Panel', (0, 0.945, 0.36), (0, 1, 0), 24); rbox((0.020, 0.024, 0.085), 0.007, 'Red', (0, 0.970, 0.37), n=(1, 1, 1), arc=2)

# ---- 操縦かん（2 本） ----
for g, x in (('Steer', SX), ('Steer2', -SX)):
    o = Vector((x, 1.55, 0.72)); tube([o, o + Vector((0, 0, 0.26))], 0.013, 'Steel', seg=12, group=g)
    H = soft([(-0.158, 0.095, -0.012), (-0.162, 0.03, -0.008), (-0.135, -0.022, 0), (-0.06, -0.028, 0.0), (0, -0.012, 0.0), (0.06, -0.028, 0.0), (0.135, -0.022, 0), (0.162, 0.03, -0.008), (0.158, 0.095, -0.012)], k=3); tube([o + p for p in H], lambda t: 0.0165 if min(t, 1 - t) < 0.24 else 0.0135, 'Panel', seg=12, group=g, squash=((0, 0, 1), 1.25))
    rbox((0.085, 0.058, 0.036), 0.015, 'Panel', o + Vector((0, -0.012, 0)), n=(2, 1, 1), group=g); rbox((0.05, 0.018, 0.004), 0.002, 'Steel', o + Vector((0, -0.010, -0.0185)), n=(1, 1, 1), group=g, arc=1)
    lathe([(0, 0.009), (0.008, 0.008), (0.009, 0)], 'Red', o + Vector((0.158, 0.088, -0.028)), (0, 0.3, -1), 12, g)

ORIGIN = {'Steer': Vector((SX, 1.55, 0.72)), 'Steer2': Vector((-SX, 1.55, 0.72)), 'Prop': Vector((0, 1.4, 2.55)), 'Elevator': Vector((0, 1.875, HT)), 'Rudder': Vector((0, FY0, -4.70))}
for s, k in ((1, 'L'), (-1, 'R')):
    hp = lambda x: (lambda q: (q[22] + q[23]) / 2)(wing(s, x, HZ)); ORIGIN['Aileron_' + k] = hp(2.60); hinge('Aileron_' + k, (hp(5.18) - hp(2.60)) * s)
finish(body, ORIGIN, Vector((0, 0, 1)))
