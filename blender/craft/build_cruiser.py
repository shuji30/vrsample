# 桟橋のクルーザー「しおかぜ号」（架空の、屋根の無い 13m ほどの船）を、何もない所から組み立てて models/cruiser.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_cruiser.py -- models/cruiser.glb [確認用の.blend]
# 実在の船の形・名前・マークは使わない。配布データも画像も使わない（形と材質だけ）。
# 座標はゲームと同じ（+X が左・+Y が上・+Z が前、y 0 が喫水線、m）。床 1.0・席の上 1.55・舵輪の中心 (-0.5, 1.78, -0.55) は src/cruiser.js と合わせる。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *
import random
random.seed(5)

mat('Paint', (0.012, 0.035, 0.11), 0.14)            # 紺（暗がりを焼かない）
mat('Gelcoat', (0.84, 0.85, 0.84), 0.2)
mat('NonSkid', (0.66, 0.67, 0.66), 0.85)
mat('Antifoul', (0.02, 0.045, 0.10), 0.7)
mat('Rubber', (0.012, 0.012, 0.014), 0.8)
mat('Plastic', (0.022, 0.024, 0.028), 0.5)
mat('Steel', (0.74, 0.76, 0.78), 0.16, 1.0)
mat('Cushion', (0.74, 0.70, 0.60), 0.72)
mat('CushionNavy', (0.022, 0.045, 0.10), 0.7)
mat('Leather', (0.03, 0.022, 0.018), 0.5)
mat('Screen', (0.01, 0.014, 0.02), 0.12)
mat('Dial', (0.80, 0.80, 0.76), 0.4)
mat('Window', (0.012, 0.018, 0.026), 0.06)
mat('GlassClear', (0.55, 0.70, 0.72), 0.04, alpha=0.20, two=True)
mat('Lamp', (0.95, 0.93, 0.86), 0.2, emit=(1, 0.95, 0.8))
mat('NavRed', (0.6, 0.01, 0.01), 0.2, emit=(1, 0.03, 0.02))
mat('NavGreen', (0.01, 0.4, 0.06), 0.2, emit=(0.02, 1, 0.15))
TEAK = ['Teak', 'TeakB', 'TeakC', 'TeakD']
for n, c in zip(TEAK, [(0.40, 0.225, 0.105), (0.36, 0.195, 0.088), (0.44, 0.255, 0.125), (0.38, 0.22, 0.11)]): mat(n, c, 0.68)

FLOOR, Z0, ZC, Z1 = 1.0, -4.95, 0.92, 7.4      # 床の高さ、船尾、操縦席の前の壁、船首
w = curve({-4.95: 1.70, -3.5: 1.80, -1: 1.85, 1: 1.85, 2.6: 1.73, 4.2: 1.38, 5.6: 0.92, 6.6: 0.48, 7.15: 0.20, 7.4: 0.035})
sheer = curve({-4.95: 1.13, -2: 1.14, 1: 1.19, 4: 1.30, 7.4: 1.47})

# ---- 船体（深い V・水を切る筋・外へ開く船首） ----
keel = curve({-4.95: -0.42, 0: -0.50, 2.8: -0.44, 4.6: -0.20, 5.9: 0.26, 6.8: 0.84, 7.4: 1.43})
chine = curve({-4.95: -0.02, 0: 0.0, 2.8: 0.13, 4.6: 0.42, 5.9: 0.76, 6.8: 1.10, 7.4: 1.44})
cf = curve({-4.95: 0.93, 0: 0.91, 2.8: 0.80, 4.6: 0.60, 5.9: 0.46, 7.4: 0.36})
fl = curve({-4.95: 0.75, 0: 0.85, 2.8: 1.15, 4.6: 1.55, 7.4: 1.75})
def hull(z):
    W, yk, yc, yr = w(z), keel(z), chine(z), sheer(z); cx = cf(z) * W; k = min(1, W / 0.8); P = [(0, yk)]
    for u in (0.3, 0.62):
        y = yk + (yc - yk) * u ** 1.08; P += [(cx * u, y), (cx * u + 0.045 * k, y - 0.012 * k), (cx * u + 0.055 * k, y + 0.022 * k)]
    P += [(cx, yc), (cx + 0.05 * k, yc + 0.008)]
    for u in np.linspace(0.05, 1, 16): P.append((cx + 0.05 * k + (W - cx - 0.05 * k) * u ** fl(z), yc + 0.008 + (yr - yc - 0.008) * u))
    return [Vector((x, y, z)) for x, y in P]
zs = list(np.linspace(Z0, 2.0, 50)) + list(np.linspace(2.0, Z1, 60))[1:]
B = [mirrored(hull(z)) for z in zs]; nb = len(B[0]); mid = (nb - 1) / 2
body = skin(B, 'Gelcoat', lambda i, j: 'Antifoul' if abs(j + 0.5 - mid) < 8 else 'Gelcoat', 30)
add(B[0], [tuple(reversed(range(nb)))], 'Gelcoat', smooth=False)

# ---- 前の甲板と、低い船室を 1 枚の面でつなぐ ----
tw = curve({ZC: 1.36, 2.2: 1.30, 3.4: 1.06, 4.4: 0.72, 5.1: 0.34, 5.5: 0.16, 7.4: 0.012})
th = curve({ZC: 0.40, 2.2: 0.385, 3.4: 0.32, 4.3: 0.21, 5.1: 0.05, 5.5: 0.0, 7.4: 0.0})
DN = 73
def deck(z):
    W, ys, t, h = w(z), sheer(z), min(tw(z), w(z) * 0.8), th(z); k = min(1, W / 0.5); yd = ys - 0.005; c = 0.035 * k
    C = [(0, yd + h + c), (t * 0.5, yd + h + c * 0.8), (t * 0.84, yd + h + c * 0.35), (t * 0.95, yd + h * 0.93 + c * 0.2), (t * 0.995, yd + h * 0.72 + c * 0.15), (t * 1.03, yd + h * 0.2 + c * 0.1), (t * 1.05 + 0.01 * k, yd + c * 0.1), (t + (W - t) * 0.45, yd), (W - 0.13 * k, yd + 0.002), (W - 0.10 * k, yd + 0.055 * k), (W - 0.05 * k, yd + 0.065 * k), (W - 0.008 * k, yd + 0.05 * k), (W, ys)]
    return [p + Vector((0, 0, z)) for p in spline([(a, b, 0) for a, b in C], DN)]
dz = list(np.linspace(ZC, 5.6, 70)) + list(np.linspace(5.6, Z1, 24))[1:]
D = [mirrored(deck(z)) for z in dz]; nd = len(D[0]); dm = (nd - 1) / 2
def deckmat(i, j):
    z = (dz[i] + dz[i + 1]) / 2; t = abs(j + 0.5 - dm) / (DN - 1) * 12
    if 6.35 < t < 8.0 and z < 6.6: return 'NonSkid'
    if z > 5.2 and t < 8.0 and z < 6.6: return 'NonSkid'
    return 'Gelcoat'
facing_to(skin(D, 'Gelcoat', deckmat), (0, 1, 0))

# ---- 操縦席のまわりの囲い（船尾まで）と、壁 ----
def coam(z):
    W, ys = w(z), sheer(z)
    C = [(W, ys), (W - 0.008, ys + 0.045), (W - 0.05, ys + 0.06), (W - 0.12, ys + 0.062), (W - 0.20, ys + 0.06), (W - 0.245, ys + 0.045), (W - 0.255, ys), (W - 0.26, FLOOR + 0.06), (W - 0.26, FLOOR - 0.01)]
    return [p + Vector((0, 0, z)) for p in spline([(a, b, 0) for a, b in C], 33)]
cz = np.linspace(Z0, ZC, 50); CO = [coam(z) for z in cz]
for s in (1, -1): facing_to(skin([[Vector((s * p.x, p.y, p.z)) for p in r] for r in CO], 'Gelcoat'), (-s, 1, 0))
DV = [v for r in D for v in r]; n0 = len(DV); CV = [Vector((s * p.x, p.y, p.z)) for s in (1, -1) for r in CO for p in r]; n1 = n0 + len(CV); q = len(CO) * 33
set_ref(DV + CV + [v for r in B for v in r], grid_faces(len(D), nd) + [tuple(n0 + s * q + a for a in f) for s in (0, 1) for f in grid_faces(len(CO), 33)] + [tuple(n1 + a for a in f) for f in grid_faces(len(B), nb)])
# 前の壁（船室の後ろ）：上の縁から床までを、縦に分けて張る
E = D[0]; V = [Vector((p.x, FLOOR - 0.01 + (p.y - FLOOR + 0.01) * v, ZC)) for p in E for v in np.linspace(0, 1, 9)]
facing_to(add(V, grid_faces(nd, 9), 'Gelcoat'), (0, 0, -1))
# 船尾の囲い
rbox((2 * w(Z0) - 0.36, 0.215, 0.20), 0.05, 'Gelcoat', (0, 1.088, Z0 + 0.10), n=(6, 1, 1))

# ---- 床（チークの板。継ぎ目ごとに少しずつ色を変える） ----
def planks(x0, x1, z0, z1, y, lim, pw=0.062, axis='z', group='Body'):
    """幅 pw の板を並べる。lim(奥ゆき) = 半幅。黒い目地は、下の黒い面が見える"""
    F = {n: ([], []) for n in TEAK}
    for a in np.arange(x0, x1 - 1e-6, pw):
        ln = z0 - random.random() * 1.4
        while ln < z1:
            e = ln + 1.5 + random.random() * 0.5; n = random.choice(TEAK); V, Fc = F[n]; lo, hi = max(ln + 0.0015, z0), min(e - 0.0015, z1); ln = e
            if hi - lo < 0.02: continue
            g = np.linspace(lo, hi, max(2, int((hi - lo) / 0.3) + 1)); b = len(V)
            for c in g:
                h = lim(c); l, r = min(max(a + 0.0025, -h), h), min(max(a + pw - 0.0025, -h), h); V += [(l, y, c), (r, y, c)]
            Fc += [(b + 2 * i, b + 2 * i + 2, b + 2 * i + 3, b + 2 * i + 1) for i in range(len(g) - 1) if V[b + 2 * i + 1][0] - V[b + 2 * i][0] > 0.004]
    for n, (V, Fc) in F.items():
        if Fc: facing_to(add(V, Fc, n, group, smooth=False), (0, 1, 0))
inner = lambda z: w(z) - 0.262
facing_to(add([(s * (inner(z) + 0.01), FLOOR + 0.001, z) for z in np.linspace(Z0, ZC + 0.02, 30) for s in (-1, 1)], grid_faces(30, 2), 'Rubber', smooth=False), (0, 1, 0))
planks(-1.612, 1.60, Z0 + 0.15, ZC - 0.01, FLOOR + 0.005, lambda z: inner(z) - 0.03)
# 船尾の泳ぐための台と、はしご
def plat(p, e): return Vector((p.x * (1 - 0.10 * max(0, -p.z / 0.42) ** 3), p.y, p.z))
rbox((3.1, 0.11, 0.84), 0.05, 'Gelcoat', (0, 0.36, -5.33), n=(12, 1, 6), fn=plat)
add([(x, 0.4165, z) for z in (-5.66, -4.99) for x in (-1.36, 1.36)], [(0, 1, 3, 2)], 'Rubber', smooth=False)
planks(-1.35, 1.34, -5.65, -5.0, 0.421, lambda z: 1.35)
for s in (-1, 1): tube(soft([(s * 0.12 + 1.0, 0.43, -5.45), (s * 0.12 + 1.0, 0.47, -5.72), (s * 0.12 + 1.0, 0.30, -5.80), (s * 0.12 + 1.0, -0.35, -5.80)]), 0.014, 'Steel', seg=10)
for y in (0.22, 0.0, -0.22): rbox((0.25, 0.022, 0.05), 0.01, 'Plastic', (1.0, y, -5.80), n=(1, 1, 1), arc=2)
for s in (-1, 1):       # 船尾の排気口と、引き上げ用の環
    lathe([(0.0, 0.085), (-0.03, 0.082), (-0.035, 0.07), (0.01, 0.066), (0.02, 0.0)], 'Steel', (s * 1.18, 0.16, Z0), (0, 0, 1), 28)
    lathe([(0.011, 0.066), (0.010, 0.0)], 'Plastic', (s * 1.18, 0.16, Z0 - 0.012), (0, 0, 1), 20)
text('しおかぜ号', 0.24, Vector((0, 0.80, Z0 - 0.006)), math.pi, 'Paint', 0.002)

# ---- 横腹：紺の帯・喫水の線・窓・名前・ゴムのへり ----
for s in (-1, 1):
    band(s, lambda z: sheer(z) - 0.175, lambda z: sheer(z) - 0.095, Z0 + 0.01, 6.9, 'Paint', 0.003, 90, 3)
    band(s, lambda z: 0.085, lambda z: 0.125, Z0 + 0.01, 2.35, 'Paint', 0.003, 50, 2)
    def win(z, up):
        u = (z - 3.05) / 1.35; h = 0.098 * max(0, 1 - abs(u) ** 3.2) ** 0.5; m = sheer(z) - 0.345 - 0.02 * u; return m + (h if up else -h)
    band(s, lambda z: win(z, 0) - 0.016, lambda z: win(z, 1) + 0.016, 1.69, 4.41, 'Steel', 0.003, 60, 5)
    band(s, lambda z: win(z, 0), lambda z: win(z, 1), 1.72, 4.38, 'Window', 0.006, 60, 5)
    letters(s, 'しおかぜ号', 0.34, 0.05 if s > 0 else 0.05, 0.63, 'Paint', shear=0.0)
    R = [Vector((s * (w(z) + 0.006), sheer(z) - 0.012, z)) for z in np.linspace(Z0 + 0.01, Z1 - 0.01, 60)]
    tube(R, 0.026, 'Rubber', seg=8, squash=((0, 1, 0), 1.3)); tube([p + Vector((s * 0.024, 0, 0)) for p in R], 0.007, 'Steel', seg=6)

# ---- 船室：横の窓・天窓・前のベッド ----
def tside(s, z, v, d):
    """船室の横の面。v 0 が下・1 が上"""
    y = sheer(z) - 0.005 + th(z) * (0.24 + 0.5 * v); p, n = hit((s * (tw(z) + 0.14), y, z), (-s, 0, 0)); return p + n * d
for s in (-1, 1):
    for a, b in ((1.12, 2.0), (2.10, 2.95), (3.05, 3.75)):
        for m, g, d in (('Steel', 0.018, 0.002), ('Window', 0.0, 0.005)):
            V = [tside(s, z, min(1.12, max(-0.12, 0.5 + (v - 0.5) * ((1 + g * 7) if g else 1))), d) for z in np.linspace(a - g, b + g, 16) for v in np.linspace(0, 1, 6)]; facing_to(add(V, grid_faces(16, 6), m), (s, 0, 0))
def hatch(x, z, hw, hh):
    o = top(x, z, 0.0); n = hit((x, 3, z), (0, -1, 0))[1]; f = Vector((0, 0, 1)); f = (f - n * f.dot(n)).normalized(); r = n.cross(f); out = rrect(hw, hh, 0.06, 6); k = len(out)
    V = [o + r * a * e + f * b * e + n * d for e, d in ((1.12, -0.01), (1.12, 0.022), (1.07, 0.032), (1.0, 0.030)) for a, b in out]
    weld(add(V, grid_faces(4, k, True), 'Steel'), sharp=40); facing_to(add(V[-k:], [tuple(range(k))], 'Window', smooth=False), (0, 1, 0))
hatch(0, 4.0, 0.27, 0.25); hatch(0.62, 1.75, 0.2, 0.17); hatch(-0.62, 1.75, 0.2, 0.17)
# 前に寝そべるためのクッション（船室の上）
for s in (-1, 1):
    V = []
    for z in np.linspace(2.1, 3.58, 22):
        for x in np.linspace(0.02, 0.60, 12):
            e = min(1, min(x - 0.02, 0.60 - x) / 0.05) * 1.0; f = min(1, min(z - 2.1, 3.58 - z) / 0.05); h = 0.055 * math.sqrt(max(0, 1 - (1 - e) ** 2)) * math.sqrt(max(0, 1 - (1 - f) ** 2)) - 0.006 * (math.exp(-((z - 2.62) / 0.02) ** 2) + math.exp(-((z - 3.1) / 0.02) ** 2)); V.append(top(s * x, z, 0) + Vector((0, h, 0)))
    facing_to(add(V, grid_faces(22, 12), 'Cushion'), (0, 1, 0))
# 中へ下りる戸（煙色）と、その枠
rbox((0.64, 0.50, 0.03), 0.012, 'Window', (0.62, 1.27, ZC - 0.012), n=(1, 1, 1), arc=2)
tube([(0.29, 1.01, ZC - 0.02), (0.29, 1.53, ZC - 0.02), (0.95, 1.53, ZC - 0.02), (0.95, 1.01, ZC - 0.02)], 0.014, 'Steel', seg=8)
tube(soft([(0.36, 1.18, ZC - 0.03), (0.36, 1.19, ZC - 0.07), (0.36, 1.35, ZC - 0.07), (0.36, 1.36, ZC - 0.03)]), 0.008, 'Steel', seg=8)

# ---- 風防：前から横へ回り込む、1 枚の曲がったガラス ----
base = dense(soft([(-1.66, 0, -0.75), (-1.63, 0, 0.35), (-1.38, 0, 1.06), (-0.7, 0, 1.25), (0.7, 0, 1.25), (1.38, 0, 1.06), (1.63, 0, 0.35), (1.66, 0, -0.75)], k=3), 0.09, False)
def wind(p, v):
    k = min(1, max(0, (p.z + 0.75) / 1.5)); k = k * k * (3 - 2 * k); b = top(p.x, p.z, -0.004); ty = 1.50 + 0.52 * k
    n = Vector((p.x * 0.22, 0, 0.36 * k)); return Vector((p.x - n.x * v * (ty - 1.24) * 0.9, b.y + (ty - b.y) * v, p.z - n.z * v))
nv = 9; nw = len(base); WV = [[wind(p, v) for v in np.linspace(0, 1, nv)] for p in base]
add([q_ for r in WV for q_ in r], grid_faces(nw, nv), 'GlassClear')
tube([r[-1] for r in WV], 0.016, 'Steel', seg=10); tube([r[0] + Vector((0, 0.004, 0)) for r in WV], 0.012, 'Rubber', seg=8)
for r in (WV[0], WV[-1]): tube(r, 0.014, 'Steel', seg=8)
for x in (-1.22, -0.42, 0.42, 1.22):
    r = min(WV, key=lambda r: abs(r[0].x - x) + (9 if r[0].z < 0.6 else 0)); tube(r, 0.012, 'Steel', seg=8)
for x in (-0.78, 0.78):     # ワイパー
    r = min(WV, key=lambda r: abs(r[0].x - x) + (9 if r[0].z < 0.6 else 0)); f = Vector((0, 0.012, 0.022)); tube([r[0] + f, r[4] + f + Vector((0.10, 0, 0))], 0.006, 'Plastic', seg=6); tube([r[2] + f + Vector((-0.02, -0.04, 0.0)), r[6] + f + Vector((0.16, 0, 0))], 0.005, 'Rubber', seg=6)

# ---- 操縦台（右の席の前。風防の下の壁までつながる） ----
PX, HW = -0.5, 0.36
prof = smooth([(-0.36, 0.99), (-0.44, 1.30), (-0.455, 1.56), (-0.40, 1.655), (-0.10, 1.815), (0.02, 1.84), (0.20, 1.80), (0.70, 1.62), (ZC + 0.03, 1.56), (ZC + 0.03, 0.99)], 2)
V = []; np_ = len(prof); xs = [-HW, -HW + 0.006, -HW + 0.02, -HW + 0.045] + list(np.linspace(-HW + 0.1, HW - 0.1, 9)) + [HW - 0.045, HW - 0.02, HW - 0.006, HW]
for x in xs:
    d = max(0, 0.045 - (HW - abs(x))); e = 0.045 - math.sqrt(max(0, 0.045 ** 2 - d * d))
    for p in prof:      # 角を丸める（輪郭を内へ縮める）
        c = Vector((0.24, 1.42)); q_ = Vector((p.x, p.y)); V.append((PX + x, q_.y - e * (1 if q_.y > c.y else 0), q_.x + e * (1 if q_.x < c.x else 0)))
weld(add(V, grid_faces(len(xs), np_, True) + [tuple(range(np_)), tuple(reversed(range((len(xs) - 1) * np_, len(xs) * np_)))], 'Gelcoat'), sharp=40)
# 計器の面（傾いた面。up は面に沿って奥・上へ、no は目のほうへ）
up = Vector((0, 0.16, 0.30)).normalized(); no = Vector((0, 0.30, -0.16)).normalized(); O = Vector((PX, 1.738, -0.245))
def slab(x, v, hw, hh, r, h0, h1, material, edge=0.006):
    out = rrect(hw, hh, r, 5); k = len(out); c = O + Vector((1, 0, 0)) * x + up * v
    V = [c + Vector((1, 0, 0)) * a * e + up * b * e + no * d for e, d in ((1, h0), (1, h1 - edge * 0.5), (1 - edge / hw, h1)) for a, b in out]
    facing_to(add(V[-k:], [tuple(range(k))], material, smooth=False), no); weld(add(V, grid_faces(3, k, True), material), sharp=40)
slab(0, 0, 0.315, 0.145, 0.03, -0.01, 0.006, 'Plastic')
slab(0, 0.035, 0.125, 0.085, 0.012, 0.0, 0.014, 'Screen')
def dial(x, v, r, a):
    c = O + Vector((1, 0, 0)) * x + up * v
    lathe([(0.0, r * 1.14), (0.012, r * 1.14), (0.015, r * 1.06), (0.009, r)], 'Steel', c, no, 32); lathe([(0.008, r), (0.008, 0)], 'Dial', c, no, 32)
    X = Vector((-1, 0, 0))
    for k in range(9):
        t = math.radians(225 - 270 * k / 8); d = X * math.cos(t) + up * math.sin(t); tube([c + no * 0.009 + d * r * 0.74, c + no * 0.009 + d * r * 0.92], 0.0016, 'Plastic', seg=4)
    t = math.radians(a); d = X * math.cos(t) + up * math.sin(t); tube([c + no * 0.011 - d * r * 0.15, c + no * 0.011 + d * r * 0.72], 0.002, 'NavRed', seg=4); lathe([(0.008, r * 0.12), (0.014, r * 0.10), (0.014, 0)], 'Plastic', c, no, 12)
for s in (-1, 1): dial(s * 0.215, 0.048, 0.055, 205); dial(s * 0.185, -0.075, 0.034, 130)
for k in range(5): slab(-0.10 + 0.05 * k, -0.095, 0.016, 0.022, 0.005, 0, 0.013, 'Gelcoat' if k % 2 else 'Plastic', 0.003)
# 羅針盤（台の上）
lathe([(0, 0.055), (0.02, 0.052), (0.028, 0.044)], 'Plastic', (PX, 1.835, 0.06), (0, 1, 0), 24); lathe([(0.02, 0.044), (0.04, 0.041), (0.058, 0.028), (0.066, 0.0)], 'Screen', (PX, 1.835, 0.06), (0, 1, 0), 24)
# スロットルの 2 本のレバー
rbox((0.10, 0.09, 0.15), 0.025, 'Plastic', (PX - 0.335, 1.70, -0.30), (-0.49, 0, 0), (1, 1, 1))
for d in (-0.022, 0.022): a = Vector((PX - 0.335 + d, 1.74, -0.30)); b = a + Vector((0, 0.12, -0.02)); tube([a, b], 0.007, 'Steel', seg=8); rbox((0.032, 0.055, 0.032), 0.014, 'Plastic', b, n=(1, 1, 1))
# 舵輪の軸（台から出ている所）
ST = Vector((-0.5, 1.78, -0.55)); ax = Vector((0, -math.sin(0.68), math.cos(0.68)))
lathe([(0.19, 0.062), (0.15, 0.058), (0.13, 0.040), (0.03, 0.034), (0.03, 0.0)], 'Plastic', ST, ax, 24)

# ---- 舵輪（輪の面は +Z。ゲームの入れ物が傾ける。切ると +Z のまわりに回る） ----
G = 'Steer'
tube([ST + Vector((0.18 * math.cos(a), 0.18 * math.sin(a), 0)) for a in np.linspace(0, TAU, 49)[:-1]], 0.0155, 'Leather', True, 14, G)
tube([ST + Vector((0.1655 * math.cos(a), 0.1655 * math.sin(a), 0.0)) for a in np.linspace(0, TAU, 49)[:-1]], 0.0035, 'Steel', True, 6, G)
for k in range(5):
    a = math.pi / 2 + TAU * k / 5; d = Vector((math.cos(a), math.sin(a), 0)); tube([ST + d * 0.03 + Vector((0, 0, -0.02)), ST + d * 0.10 + Vector((0, 0, -0.016)), ST + d * 0.168], lambda t: 0.0085 - 0.003 * t, 'Steel', seg=10, group=G, squash=((0, 0, 1), 0.6))
lathe([(-0.035, 0.0), (-0.035, 0.030), (-0.012, 0.042), (0.004, 0.040), (0.012, 0.030), (0.015, 0.0)], 'Steel', ST, (0, 0, 1), 28, G); lathe([(0.0125, 0.026), (0.0165, 0.018), (0.0175, 0.0)], 'Paint', ST, (0, 0, 1), 24, G)

# ---- 席（2 人がけ。座る面の高さは平らに 1.55） ----
rbox((2.24, 0.44, 0.60), 0.04, 'Gelcoat', (0, 1.215, -1.27), n=(6, 2, 3))
rbox((2.02, 0.05, 0.02), 0.008, 'Plastic', (0, 1.05, -0.975), n=(1, 1, 1), arc=2)
for s in (-1, 1):
    rbox((1.04, 0.13, 0.58), 0.045, 'Cushion', (s * 0.525, 1.485, -1.25), n=(8, 2, 5))
    rbox((1.04, 0.56, 0.13), 0.05, 'Cushion', (s * 0.525, 1.79, -1.56), (-0.15, 0, 0), (8, 6, 2), fn=lambda p, e: Vector((p.x, p.y, p.z)))
    M = Matrix.Translation((s * 0.525, 1.79, -1.56)) @ Matrix.Rotation(-0.15, 4, 'X')
    tube([M @ Vector((p.x, p.y, 0.0652)) for p in dense([(x, y, 0) for x, y in rrect(0.455, 0.225, 0.05, 3)], 0.2)], 0.0045, 'CushionNavy', True, 6)
    tube([Vector((s * 0.525 + p.x, 1.5503 - 0.003, -1.25 + p.y)) for p in dense([(x, y, 0) for x, y in rrect(0.455, 0.215, 0.05, 3)], 0.2)], 0.004, 'CushionNavy', True, 6)
rbox((2.20, 0.50, 0.05), 0.02, 'Gelcoat', (0, 1.76, -1.66), (-0.15, 0, 0), (4, 2, 1))
for s in (-1, 1): tube(soft([(s * 1.135, 1.42, -1.50), (s * 1.16, 1.72, -1.52), (s * 1.16, 1.74, -1.10), (s * 1.135, 1.42, -1.03)], k=4), 0.014, 'Steel', seg=10)       # ひじかけ

# ---- 後ろ：日光浴の台と、横の長いす ----
rbox((2.5, 0.36, 1.30), 0.05, 'Gelcoat', (0, 1.175, -4.02), n=(6, 2, 4))
for s in (-1, 1): rbox((1.20, 0.12, 1.24), 0.05, 'Cushion', (s * 0.605, 1.405, -4.02), n=(8, 2, 8)); rbox((0.9, 0.09, 0.24), 0.04, 'CushionNavy', (s * 0.605, 1.49, -4.45), (0.25, 0, 0), (5, 1, 2))
for x in np.arange(-0.9, 0.91, 0.3): rbox((0.2, 0.02, 0.012), 0.005, 'Plastic', (x, 1.20, -3.365), n=(1, 1, 1), arc=2)

# ---- アーチ（席の後ろ。レーダー・あかり・旗ざお） ----
A = soft([(1.60, 1.19, -2.05), (1.56, 1.75, -2.28), (1.42, 2.62, -2.66), (1.05, 2.92, -2.80), (-1.05, 2.92, -2.80), (-1.42, 2.62, -2.66), (-1.56, 1.75, -2.28), (-1.60, 1.19, -2.05)], k=3)
secs = []
for i, p in enumerate(A):
    t = (A[min(i + 1, len(A) - 1)] - A[max(i - 1, 0)]).normalized(); z_ = Vector((0, 0, 1)); z_ = (z_ - t * z_.dot(t)).normalized(); x_ = t.cross(z_); lo = abs(p.y - 1.19) / 1.73; W_ = 0.24 - 0.07 * min(1, lo)
    secs.append([p + z_ * a + x_ * b for a, b in rrect(W_, 0.038, 0.034, 4)])
loft(secs, 'Gelcoat', sharp=60)
for s in (-1, 1): rbox((0.11, 0.03, 0.56), 0.012, 'Rubber', (s * 1.61, 1.205, -2.05), n=(1, 1, 3), arc=2)
lathe([(0, 0.05), (0.06, 0.05), (0.07, 0.20), (0.10, 0.255), (0.18, 0.262), (0.24, 0.235), (0.275, 0.15), (0.285, 0.0)], 'Gelcoat', (0, 2.95, -2.80), (0, 1, 0), 40)
tube([(0.62, 2.94, -2.82), (0.62, 3.9, -3.02)], lambda t: 0.011 - 0.007 * t, 'Gelcoat', seg=8); tube([(-0.72, 2.94, -2.82), (-0.72, 3.25, -2.86)], 0.011, 'Steel', seg=8); lathe([(0, 0.028), (0.05, 0.028), (0.06, 0.018), (0.065, 0)], 'Lamp', (-0.72, 3.25, -2.86), (0, 1, 0), 18)
for s in (-1, 1): lathe([(0, 0.045), (0.02, 0.043), (0.024, 0.036)], 'Steel', (s * 0.55, 2.882, -2.80), (0, -1, 0), 20); lathe([(0.022, 0.036), (0.02, 0)], 'Lamp', (s * 0.55, 2.882, -2.80), (0, -1, 0), 20)

# ---- 手すり：前の甲板をぐるりと、後ろの囲いの上 ----
def rail_pt(z, h, inset=0.07): return Vector((max(0.0, w(z) - inset), sheer(z) + 0.05 + h, z))
hr = curve({0.75: 0.02, 1.25: 0.34, 2.4: 0.42, 6.9: 0.46})
RR = [rail_pt(z, hr(z)) for z in np.linspace(0.75, 6.95, 40)]; tip = [Vector((0.16, RR[-1].y + 0.005, 7.18)), Vector((0.0, RR[-1].y + 0.01, 7.26))]
half = RR + tip; tube(half + [Vector((-p.x, p.y, p.z)) for p in reversed(half[:-1])], 0.0155, 'Steel', seg=10)
mr = [rail_pt(z, hr(z) * 0.5) for z in np.linspace(1.9, 6.8, 50)]
for s in (-1, 1):
    f = lambda p: Vector((s * p.x, p.y, p.z)); tube([f(p) for p in mr], 0.006, 'Steel', seg=6)
    for z in (1.35, 2.3, 3.3, 4.3, 5.25, 6.1, 6.8):
        a = rail_pt(z, -0.01); tube([f(a), f(rail_pt(z, hr(z)))], 0.0115, 'Steel', seg=8); lathe([(0, 0.032), (0.008, 0.030), (0.012, 0.016)], 'Steel', f(rail_pt(z, -0.006)), (0, 1, 0), 16)
    tube(soft([f(rail_pt(-2.75, 0.0, 0.12)), f(rail_pt(-2.85, 0.13, 0.12)), f(rail_pt(-4.55, 0.13, 0.12)), f(rail_pt(-4.65, 0.0, 0.12))], k=4), 0.014, 'Steel', seg=10)
    for z in (-4.78, -0.95, 6.35):       # 綱をかける金具
        c = f(rail_pt(z, 0.045, 0.12 if z < 0 else 0.19)); c.y = top(c.x, c.z).y + 0.045; tube([c + Vector((0, 0.004, -0.13)), c + Vector((0, 0, -0.06)), c + Vector((0, 0, 0.06)), c + Vector((0, 0.004, 0.13))], lambda t: 0.013 - 0.006 * abs(2 * t - 1), 'Steel', seg=8)
        for d in (-0.035, 0.035): tube([c + Vector((0, -0.05, d)), c + Vector((0, 0, d))], 0.010, 'Steel', seg=8)
    at = side(s, 6.55, sheer(6.55) - 0.24, 0.0); rbox((0.05, 0.05, 0.12), 0.018, 'NavRed' if s > 0 else 'NavGreen', at, (0, -s * 0.42, 0), (1, 1, 1))
# いかりと巻き上げ機
rbox((0.15, 0.035, 0.62), 0.012, 'Steel', (0, sheer(7.15) + 0.085, 7.17), (0.02, 0, 0), (1, 1, 2), arc=2)
lathe([(-0.06, 0.03), (-0.04, 0.045), (0.04, 0.045), (0.06, 0.03)], 'Rubber', (0, sheer(7.4) + 0.085, 7.47), (1, 0, 0), 20)
tube(soft([(0, sheer(7.15) + 0.14, 6.85), (0, sheer(7.4) + 0.145, 7.46), (0, sheer(7.4) - 0.02, 7.60), (0, sheer(7.4) - 0.16, 7.57)]), 0.016, 'Steel', seg=8)
rbox((0.24, 0.022, 0.15), 0.008, 'Steel', (0, sheer(7.4) - 0.16, 7.53), (0.9, 0, 0), (4, 1, 2), fn=lambda p, e: Vector((p.x * (1 - 0.75 * max(0, -p.z / 0.075)), p.y + 2.2 * p.x * p.x, p.z)), arc=2)
c = top(0, 6.45, 0); lathe([(0, 0.08), (0.05, 0.078), (0.06, 0.05), (0.09, 0.045), (0.10, 0.062), (0.115, 0.05), (0.118, 0)], 'Steel', c, (0, 1, 0), 24)
tube([c + Vector((0, 0.08, 0.05)), Vector((0, sheer(6.85) + 0.13, 6.85))], 0.012, 'Steel', seg=6)
# 探照灯とラッパ（船室の上の前寄り）
c = top(0, 4.62, 0); lathe([(0, 0.05), (0.05, 0.035), (0.07, 0.03)], 'Steel', c, (0, 1, 0), 18); lathe([(-0.075, 0.0), (-0.07, 0.04), (-0.02, 0.066), (0.05, 0.072), (0.052, 0.064)], 'Gelcoat', c + Vector((0, 0.125, 0)), (0, 0, 1), 28); lathe([(0.049, 0.066), (0.055, 0.0)], 'Lamp', c + Vector((0, 0.125, 0)), (0, 0, 1), 24)

finish(body, {'Steer': ST}, Vector((0, 0, 1)))
