# ジェットコースターの車両と駅を、何もない所から組み立てて models/coaster.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_coaster.py -- models/coaster.glb [確認用の.blend]
# 画像も配布データも使わない（形と材質だけ）。実在の会社の車両・名前・マークは使っていない。
# Body は先頭の車両、CarR は 2 両目から（原点は線路の上。レールの上面が y 0.015）、Bar は安全バー（原点は根元の軸）、Station は駅（原点は地面、+X が進む向き）。
# src/coaster.js と合わせる所：レール x ±0.42（太さの半分 0.055）・座面 y 0.55（x ±0.30、z -0.15）・背もたれの前の面 z -0.39・床 y 0.13・
# 下ろしたバーの棒 y 0.90・z 0.35・太さの半分 0.03（BAR の軸 y 0.34・z 0.52）・車両の間隔 1.95・駅の線路の高さ 0.55。
# 先頭の鼻先は、乗った目（x -0.30、y 1.25、z -0.12）から前の線路が見えるように、y 0.60 より低くする。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('Paint', (0.72, 0.33, 0.012), 0.22)
mat('Accent', (0.014, 0.090, 0.33), 0.25)
mat('White', (0.80, 0.79, 0.75), 0.3)
mat('Shell', (0.030, 0.032, 0.038), 0.5)
mat('Seat', (0.045, 0.048, 0.055), 0.62)
mat('Piping', (0.55, 0.050, 0.030), 0.55)
mat('Steel', (0.55, 0.56, 0.58), 0.32, 1.0)
mat('Under', (0.055, 0.058, 0.065), 0.6, 0.4)
mat('Wheel', (0.34, 0.085, 0.030), 0.6)
mat('Rubber', (0.018, 0.018, 0.020), 0.9)
mat('Light', (0.95, 0.92, 0.84), 0.2, emit=(1.0, 0.93, 0.78))
mat('Concrete', (0.42, 0.41, 0.38), 0.93)
mat('Paver', (0.50, 0.44, 0.37), 0.9)
mat('Deck', (0.27, 0.155, 0.080), 0.78)
mat('Ceiling', (0.46, 0.30, 0.165), 0.7)
mat('Roof', (0.47, 0.050, 0.030), 0.42, 0.15)
mat('Frame', (0.74, 0.72, 0.67), 0.45)
mat('Yellow', (0.75, 0.47, 0.02), 0.6)
mat('Screen', (0.05, 0.16, 0.20), 0.25, emit=(0.10, 0.45, 0.55))
mat('Red', (0.62, 0.02, 0.015), 0.35)
lin = lambda a, b, n: list(np.linspace(a, b, n))
V = lambda *p: Vector(p)
def box(size, at, material, group='Body', rot=None, r=0.006, arc=2): return rbox(size, r, material, at, rot, n=(1, 1, 1), arc=arc, group=group)
def disc(at, axis, r, d, material, seg=24): return lathe([(0, 0), (0, r * 0.94), (d * 0.18, r), (d * 0.82, r), (d, r * 0.94), (d, 0)], material, at, axis, seg)

# ================ 車両 ================
GAP = 1.95
def car(front_):
    if front_:
        Z = lin(-0.86, 1.46, 78)
        H = curve({-0.86: 0.52, -0.74: 0.68, -0.58: 0.77, -0.42: 0.73, -0.16: 0.55, 0.12: 0.505, 0.42: 0.525, 0.64: 0.575, 0.86: 0.555, 1.10: 0.475, 1.32: 0.375, 1.46: 0.290})
        W = curve({-0.86: 0.52, -0.74: 0.63, -0.40: 0.685, 0.50: 0.690, 0.80: 0.665, 1.05: 0.590, 1.30: 0.440, 1.46: 0.285})
        B = curve({-0.86: 0.22, -0.72: 0.115, 0.95: 0.105, 1.25: 0.120, 1.46: 0.165})
    else:
        Z = lin(-0.86, 0.92, 62)
        H = curve({-0.86: 0.52, -0.74: 0.68, -0.58: 0.77, -0.42: 0.73, -0.16: 0.55, 0.12: 0.505, 0.42: 0.525, 0.64: 0.590, 0.78: 0.570, 0.92: 0.430})
        W = curve({-0.86: 0.52, -0.74: 0.63, -0.40: 0.685, 0.50: 0.690, 0.74: 0.650, 0.92: 0.500})
        B = curve({-0.86: 0.22, -0.72: 0.115, 0.76: 0.115, 0.92: 0.200})
    N = 72
    def ring(z, k=1.0, dz=0.0):
        w, h, b = W(z), H(z), B(z); c, q = (h + b) / 2, (h - b) / 2; out = []
        for i in range(N):
            a = TAU * i / N; ca, sa = math.cos(a), math.sin(a); e = 0.42
            x = w * math.copysign(abs(ca) ** e, ca); y = q * math.copysign(abs(sa) ** e, sa)
            if y < 0: x *= 1 - 0.07 * (-y / q) ** 2.5      # 裾を絞る
            else: x *= 1 - 0.045 * (y / q) ** 2
            out.append(V(x * k, c + y * k, z + dz))
        return out
    R = [ring(Z[0], 0.55, -0.028), ring(Z[0], 0.86, -0.020)] + [ring(z) for z in Z] + [ring(Z[-1], 0.86, 0.026 if front_ else 0.020), ring(Z[-1], 0.55, 0.040 if front_ else 0.028)]
    bv = [p for r in R for p in r]; bf = grid_faces(len(R), N, True) + [tuple(reversed(range(N))), tuple(range((len(R) - 1) * N, len(R) * N))]
    body = weld(add(bv, bf, 'Paint'), 1e-6)
    set_ref(bv, bf)
    # 乗る所と、車輪の上のくぼみ
    hole = [(x, z + 0.045) for x, z in rrect(0.600, 0.565, 0.11, 7)]
    prism(hole, 0.235, 2.0, 'y', 'Shell'); prism([(x * 0.86, 0.045 + (z - 0.045) * 0.97) for x, z in hole], 0.13, 0.30, 'y', 'Shell')
    for z in (-0.68, 0.76): prism([(z + 0.145 * math.cos(a), 0.085 + 0.145 * math.sin(a)) for a in lin(0, TAU, 33)[:-1]], -1.0, 1.0, 'x', 'Under')
    apply_cuts(body, bv, bf)
    top_ = lambda x, z, d=0.0: carkit.top(x, z, d)
    # 乗り口のへりの、やわらかい縁
    rim = [top_(x, z, 0.004) for x, z in [(p.x * 1.018, 0.045 + (p.z - 0.045) * 1.018) for p in dense([(x, 0, z) for x, z in hole], 0.035)]]
    tube(rim, 0.016, 'Rubber', closed=True, seg=10)
    # 横の帯と、板の継ぎ目
    for s in (-1, 1):
        band(s, lambda z: 0.335, lambda z: 0.395, -0.80, 0.90 if front_ else 0.84, 'White', 0.0022, 60, 4)
        band(s, lambda z: 0.300, lambda z: 0.322, -0.80, 0.90 if front_ else 0.84, 'Accent', 0.0022, 60, 3)
        letters(s, 'UMIKAZE', 0.050, 0.10, 0.366, 'Accent', 0.0032, 0.22)
        for z in (-0.47, 0.60): tube([carkit.side(s, z, y, 0.0004) for y in lin(0.17, H(z) - 0.07, 16)], 0.0022, 'Under', seg=5)
        for z in (-0.40, 0.00, 0.40):
            p = carkit.side(s, z, 0.205, 0.0005); lathe([(0, 0.009), (0.002, 0.009), (0.004, 0.006), (0.004, 0)], 'Steel', p, (s, 0, 0), 12)
    # 室内：床のゴム・足置き・座席の台
    box((1.00, 0.010, 0.62), V(0, 0.134, 0.27), 'Rubber', r=0.003, arc=1)
    for z in lin(0.02, 0.50, 13): box((0.98, 0.006, 0.014), V(0, 0.141, z), 'Shell', r=0.002, arc=1)
    for s in (-1, 1): box((0.40, 0.012, 0.16), V(s * 0.30, 0.195, 0.545), 'Under', rot=(-0.75, 0, 0), r=0.004)
    box((1.17, 0.33, 0.50), V(0, 0.295, -0.215), 'Shell', r=0.03); box((1.17, 0.42, 0.10), V(0, 0.50, -0.475), 'Shell', r=0.03)
    for s in (-1, 1): seat(s * 0.30)
    # 座席のあいだの仕切りと、つかまる棒
    box((0.050, 0.14, 0.40), V(0, 0.535, -0.19), 'Shell', r=0.022)
    # 安全バーの軸受け
    for s in (-1, 1):
        box((0.030, 0.17, 0.13), V(s * 0.588, 0.34, 0.52), 'Under', r=0.012); lathe([(0, 0.034), (0.014, 0.034), (0.018, 0.028), (0.018, 0)], 'Steel', V(s * 0.574, 0.34, 0.52), (-s, 0, 0), 20)
    if front_: nose(Z, H, W)
    else:
        for s in (-1, 1): lamp(s * 0.40, 0.84, 0.020)
    tail()
    chassis()
    return body

def seat(cx):
    """包みこむ形の座席。座面 y 0.55、背もたれの前 z -0.39"""
    S = spline([(z, y, 0) for z, y in [(0.155, 0.470), (0.150, 0.515), (0.105, 0.548), (0.00, 0.552), (-0.14, 0.543), (-0.27, 0.543), (-0.350, 0.570), (-0.385, 0.650), (-0.393, 0.80), (-0.415, 0.98), (-0.440, 1.13), (-0.452, 1.205)]], 46); S = [(p.x, p.y) for p in S]
    m = len(S); n = 25; F = []; K = []
    for i, (z, y) in enumerate(S):
        a, b = S[max(i - 1, 0)], S[min(i + 1, m - 1)]; t = V(0, b[1] - a[1], b[0] - a[0]).normalized(); nr = V(0, -t.z, t.y)      # 座る人の側へ
        if nr.y < 0 and y < 0.60: nr = -nr
        if y >= 0.60 and nr.z < 0: nr = -nr
        u = i / (m - 1); back = max(0.0, min(1.0, (y - 0.60) / 0.15)); hw = 0.232 - 0.030 * max(0, (y - 1.0) / 0.2) ** 2
        side_ = 0.016 * (1 - back) + back * (0.062 - 0.030 * max(0, (y - 0.95) / 0.25))
        row, rowb = [], []
        for v in lin(-1, 1, n):
            w = max(0.0, (abs(v) - 0.58) / 0.42); w = w * w * (3 - 2 * w)
            pad = 0.0030 * abs(math.sin(math.pi * 9 * u)) ** 0.5 * (1 - w) if abs(v) < 0.56 else 0      # 横のぬい目のふくらみ
            p = V(cx + v * hw, y, z) + nr * (side_ * w + pad); row.append(p); rowb.append(V(cx + v * (hw + 0.012), y, z) - nr * 0.040)
        F.append(row); K.append(rowb)
    facing_to(skin(F, 'Seat'), (0, 1, 1)); facing_to(skin(K, 'Shell'), (0, -1, -1))
    edge = [[F[i][j], F[i][j].lerp(K[i][j], 0.5) + V((-1 if j == 0 else 1) * 0.008, 0, 0), K[i][j]] for j in (0,) for i in range(m)]; skin(edge, 'Shell')
    edge = [[F[i][j], F[i][j].lerp(K[i][j], 0.5) + V(0.008, 0, 0), K[i][j]] for j in (n - 1,) for i in range(m)]; skin(edge, 'Shell')
    skin([[F[-1][j], K[-1][j]] for j in range(n)], 'Shell'); skin([[F[0][j], K[0][j]] for j in range(n)], 'Shell')
    for j in (0, n - 1): tube([F[i][j] for i in range(m)], 0.0055, 'Piping', seg=6)
    # 頭の当て
    rbox((0.285, 0.215, 0.085), 0.036, 'Seat', V(cx, 1.315, -0.482), (-0.10, 0, 0), n=(4, 4, 2)); tube([V(cx + x, y, z) for x, y, z in [(-0.085, 1.15, -0.475), (-0.085, 1.26, -0.492)]], 0.010, 'Steel', seg=8); tube([V(cx + x, y, z) for x, y, z in [(0.085, 1.15, -0.475), (0.085, 1.26, -0.492)]], 0.010, 'Steel', seg=8)
    rbox((0.30, 0.235, 0.030), 0.014, 'Shell', V(cx, 1.315, -0.522), (-0.10, 0, 0), n=(1, 1, 1))

def lamp(x, z, r):
    p = carkit.front(x, 0.40, 0.0); lathe([(-0.02, r * 1.35), (0.004, r * 1.35), (0.008, r * 1.15), (0.004, r)], 'Steel', p, (0, 0, 1), 24); lathe([(0.004, r), (0.010, r * 0.6), (0.012, 0)], 'Light', p, (0, 0, 1), 24)

def nose(Z, H, W):
    """先頭の鼻先：飾りの帯・前の灯り・突き当たりのゴム"""
    for a, b, m_ in ((0.045, 0.150, 'White'), (0.170, 0.195, 'Accent')):
        for s in (-1, 1):
            P = [[carkit.top(s * (a + (b - a) * v) * (1 - 0.35 * u), 0.68 + 0.70 * u, 0.0022) for v in lin(0, 1, 5)] for u in lin(0, 1, 40)]; facing_to(skin(P, m_), (0, 1, 0))
    for s in (-1, 1):
        # 前の灯り：まぶたのある細長い形
        C = [(s * (0.255 + 0.085 * math.cos(a)), 0.300 + 0.034 * math.sin(a) + 0.016 * math.cos(a) * -1) for a in lin(0, TAU, 37)[:-1]]
        rim_ = [carkit.front(x, y, 0.003) for x, y in C]; tube(rim_, 0.0070, 'Steel', closed=True, seg=8)
        c = sum(rim_, Vector()) / len(rim_); loft([[c + (p - c) * k + V(0, 0.45, 0.9) * d for p in rim_] for k, d in ((1.0, 0.0), (0.86, 0.016), (0.5, 0.026), (0.05, 0.030))], 'Light', sharp=60)
    zf = 1.49; rbox((0.34, 0.060, 0.050), 0.022, 'Rubber', V(0, 0.190, zf), n=(4, 1, 1))

def tail():
    """後ろ：赤い灯り・連結器"""
    for s in (-1, 1):
        p = carkit.rear(s * 0.36, 0.40, 0.0); lathe([(-0.02, 0.040), (0.004, 0.040), (0.008, 0.034), (0.005, 0.031)], 'Steel', p, (0, 0, -1), 24); lathe([(0.005, 0.031), (0.011, 0.018), (0.013, 0)], 'Red', p, (0, 0, -1), 24)
    tube([V(0, 0.185, -0.80), V(0, 0.185, -GAP + 0.90)], 0.022, 'Steel', seg=14)
    for z in (-0.905, -0.945, -0.985): lathe([(-0.014, 0.030), (0, 0.044), (0.014, 0.030)], 'Rubber', V(0, 0.185, z), (0, 0, -1), 20)

def chassis():
    """台車：上・横・下の車輪でレールをはさむ"""
    for z in (-0.68, 0.76):
        tube([V(-0.50, 0.115, z), V(0.50, 0.115, z)], 0.026, 'Steel', seg=14)
        for s in (-1, 1):
            x = s * 0.42
            lathe([(-0.030, 0), (-0.030, 0.045), (-0.036, 0.052), (-0.036, 0.074), (-0.030, 0.085), (0.030, 0.085), (0.036, 0.074), (0.036, 0.052), (0.030, 0.045), (0.030, 0)], 'Wheel', V(x, 0.100, z), (s, 0, 0), 32)
            lathe([(0.030, 0.044), (0.040, 0.030), (0.052, 0.026), (0.056, 0.016), (0.056, 0)], 'Steel', V(x, 0.100, z), (s, 0, 0), 20)
            for k in range(5): a = TAU * k / 5; lathe([(0, 0.006), (0.006, 0.006), (0.006, 0)], 'Steel', V(x + s * 0.030, 0.100 + 0.036 * math.sin(a), z + 0.036 * math.cos(a)), (s, 0, 0), 6)
            # レールの外へ下りる腕と、横・下の車輪
            box((0.018, 0.225, 0.070), V(s * 0.540, -0.005, z), 'Under', r=0.008); box((0.070, 0.016, 0.060), V(s * 0.505, -0.118, z), 'Under', r=0.005)
            disc(V(s * 0.512, -0.062, z - 0.0), (0, 1, 0), 0.0345, 0.040, 'Wheel', 20)
            disc(V(x - s * 0.022, -0.143, z), (s, 0, 0), 0.046, 0.044, 'Wheel', 20); tube([V(x + s * 0.02, -0.143, z), V(s * 0.545, -0.143, z)], 0.010, 'Steel', seg=8); box((0.016, 0.060, 0.050), V(s * 0.540, -0.130, z), 'Under', r=0.006)
    for s in (-1, 1): box((0.060, 0.055, 1.50), V(s * 0.26, 0.085, 0.04), 'Under', r=0.012)

def moved(group, by):
    """いま組んだ Body の部品を、別の部品 group にして、離して置く（原点は by）"""
    by = Vector(by); d = Vector((by.x, -by.z, by.y)); PARTS[group] = PARTS['Body']; PARTS['Body'] = []
    for o in PARTS[group]: o.data.transform(Matrix.Translation(d))
    return by

car(False); O_R = moved('CarR', (4, 0, 0))

# ================ 駅（+X が進む向き。線路は z 0、高さ 0.55。北のホームが -Z） ================
X0, X1 = -7.0, 7.0
# ホーム：敷石・線路の下の床・南の点検通路
for i in range(23):
    for j in range(4):
        rbox((0.598, 0.030, 0.498), 0.004, 'Paver', V(X0 + 0.32 + i * 0.608, 0.004, -2.78 + j * 0.508), n=(1, 1, 1), arc=1)
box((14.1, 0.016, 2.14), V(0, 0.002, -2.02), 'Concrete', r=0.004, arc=1)
box((14.1, 0.030, 1.40), V(0, 0.004, -0.02), 'Concrete', r=0.004, arc=1); box((14.1, 0.030, 1.10), V(0, 0.006, 1.38), 'Concrete', r=0.004, arc=1)
# 乗り降りの段（2 段。車両の床へ上がる）
for y, z, d in ((0.29, -1.235, 0.27), (0.50, -0.915, 0.35)):
    k = 3 if d > 0.3 else 2
    for i in range(k): box((12.0, 0.032, d / k - 0.008), V(-0.45, y, z - d / 2 + d * (i + 0.5) / k), 'Deck', r=0.005)
    box((12.0, 0.010, 0.030), V(-0.45, y + 0.015, z - d / 2 + 0.010), 'Yellow', r=0.003, arc=1); box((12.0, 0.075, 0.030), V(-0.45, y - 0.052, z - d / 2 + 0.030), 'Under', r=0.004)
    for x in lin(-6.35, 5.45, 9): box((0.045, y - 0.02, 0.045), V(x, (y - 0.02) / 2, z), 'Under', r=0.005); box((0.045, 0.04, d - 0.04), V(x, y - 0.04, z), 'Under', r=0.005)
# 柱と屋根の骨
roof = lambda z: 3.02 + 0.92 * (1 - min(1.0, abs(z + 0.40) / 2.95) ** 1.7)
for x in (-6.5, -2.2, 2.2, 6.5):
    for z in (-2.90, 1.92):
        if abs(x) < 3 and z < 0 and x > 0: continue      # 女の子と人が通る所はあける
        h = roof(z) - 0.05
        tube([V(x, 0, z), V(x, h, z)], 0.062, 'Frame', seg=20); lathe([(0, 0.145), (0.018, 0.145), (0.022, 0.135), (0.022, 0.075), (0.070, 0.066)], 'Frame', V(x, 0.015, z), (0, 1, 0), 28)
        for k in range(6): a = TAU * k / 6; lathe([(0, 0.013), (0.014, 0.013), (0.014, 0)], 'Steel', V(x + 0.112 * math.cos(a), 0.037, z + 0.112 * math.sin(a)), (0, 1, 0), 6)
        s = 1 if z < 0 else -1; tube(soft([V(x, h - 0.75, z), V(x, h - 0.38, z + s * 0.10), V(x, roof(z + s * 0.62) - 0.14, z + s * 0.62)], k=3), 0.030, 'Frame', seg=12)
    arch = [V(x, roof(z) - 0.085, z) for z in lin(-3.25, 2.45, 34)]; tube(arch, 0.050, 'Frame', seg=14, squash=((0, 1, 0), 1.5))
    tube([V(x, 2.93, -2.90), V(x, 2.93, 1.92)], 0.020, 'Steel', seg=10)
    for z in (-1.85, -0.40, 1.05): tube([V(x, 2.93, z), V(x, roof(z) - 0.10, z)], 0.014, 'Steel', seg=8)
for z in (-2.90, 1.92): tube([V(-7.3, roof(z) - 0.13, z), V(7.3, roof(z) - 0.13, z)], 0.045, 'Frame', seg=12)
# 屋根：曲げた鋼板（縦の継ぎ目）と、裏の板張り
ZR = lin(-3.35, 2.55, 44); upv = lambda z: V(0, 1, -(roof(z + 0.01) - roof(z - 0.01)) / 0.02).normalized()
facing_to(skin([[V(x, roof(z) + 0.035, z) for z in ZR] for x in (-7.5, 7.5)], 'Roof'), (0, 1, 0))
for i in range(31):
    x = -7.5 + i * 0.5; loft([[V(x - 0.010, roof(z) + 0.030, z), V(x + 0.010, roof(z) + 0.030, z), V(x + 0.008, roof(z) + 0.068, z), V(x - 0.008, roof(z) + 0.068, z)] for z in ZR[::2] + [ZR[-1]]], 'Roof', sharp=30)
for k in range(len(ZR) - 1):
    a, b = ZR[k] + 0.004, ZR[k + 1] - 0.004; facing_to(add([V(x, roof(z) - 0.012, z) for x in (-7.46, 7.46) for z in (a, b)], [(0, 1, 3, 2)], 'Ceiling', smooth=False), (0, -1, 0))
facing_to(skin([[V(x, roof(z) - 0.008, z) for z in ZR] for x in (-7.46, 7.46)], 'Shell'), (0, -1, 0))
for s in (-1, 1):
    E = [V(s * 7.5, roof(z) + 0.02, z) for z in ZR]; loft([[p + V(s * d, h, 0) for d, h in ((-0.02, -0.10), (0.02, -0.10), (0.02, 0.055), (-0.02, 0.055))] for p in E], 'Frame', sharp=30)
for z, s in ((-3.35, -1), (2.55, 1)):      # のきの板と雨どい
    box((15.04, 0.16, 0.035), V(0, roof(z) - 0.03, z + s * 0.01), 'Frame', r=0.008)
    G = [(z + s * (0.03 + 0.055 * (1 - math.cos(a))), roof(z) - 0.035 - 0.055 * math.sin(a)) for a in lin(0, math.pi, 10)]; o = skin([[V(x, y, q) for q, y in G] for x in (-7.5, 7.5)], 'Steel'); facing_to(o, (0, -1, 0)); facing_to(skin([[V(x, y + 0.003, q) for q, y in G] for x in (-7.5, 7.5)], 'Steel'), (0, 1, 0))
    for x in (-7.30, 7.30): tube(soft([V(x, roof(z) - 0.08, z + s * 0.08), V(x, 2.72, z + s * 0.02), V(x, 2.55, (-2.90 if s < 0 else 1.92) + s * 0.10), V(x, 0.08, (-2.90 if s < 0 else 1.92) + s * 0.10)], k=2), 0.032, 'Frame', seg=10)
# つり下げの灯り
for x in (-4.4, 0.0, 4.4):
    for z in (-1.75, 0.95):
        tube([V(x, roof(z) - 0.02, z), V(x, 2.66, z)], 0.007, 'Steel', seg=6); lathe([(0.10, 0.018), (0.085, 0.05), (0.03, 0.125), (0.0, 0.165), (-0.006, 0.165), (0.024, 0.118), (0.06, 0.06)], 'Accent', V(x, 2.56, z), (0, 1, 0), 28); lathe([(0.065, 0.02), (0.05, 0.045), (0.02, 0.055), (-0.005, 0.040), (-0.018, 0)], 'Light', V(x, 2.56, z), (0, 1, 0), 18)
# 手すり
def rail(P, mid=(0.30, 0.55), h=1.00, post=1.2):
    P = [V(*p) for p in P]; tube(soft([p + V(0, h, 0) for p in P], k=2) if len(P) > 2 else [p + V(0, h, 0) for p in P], 0.021, 'Frame', seg=12)
    for y in mid: tube([p + V(0, y, 0) for p in P], 0.011, 'Frame', seg=8)
    for a, b in zip(P, P[1:]):
        n = max(1, round((b - a).length / post))
        for i in range(n + 1):
            p = a.lerp(b, i / n); tube([p, p + V(0, h, 0)], 0.019, 'Frame', seg=10); lathe([(0, 0.045), (0.008, 0.045), (0.012, 0.022)], 'Steel', p + V(0, 0.018, 0), (0, 1, 0), 16)
rail([(-6.9, 0, -2.90), (-0.3, 0, -2.90)]); rail([(4.3, 0, -2.90), (6.9, 0, -2.90)]); rail([(6.9, 0, -2.90), (6.9, 0, -1.55)]); rail([(-6.9, 0, -2.90), (-6.9, 0, -1.55)])
rail([(-5.9, 0, -2.15), (-1.3, 0, -2.15)]); rail([(-6.9, 0, 1.92), (6.9, 0, 1.92)], post=1.35)
# 出発の操作台
o = V(5.75, 0, -2.35)
box((0.62, 0.90, 0.34), o + V(0, 0.46, 0), 'Accent', r=0.03); box((0.70, 0.045, 0.44), o + V(0, 0.935, 0.02), 'Steel', rot=(0.38, 0, 0), r=0.012); box((0.20, 0.006, 0.13), o + V(-0.19, 0.962, 0.005), 'Screen', rot=(0.38, 0, 0), r=0.002, arc=1)
for x, m_ in ((0.03, 'Yellow'), (0.12, 'White'), (0.22, 'Red')): lathe([(0, 0.030), (0.008, 0.030), (0.010, 0.024), (0.026, 0.024), (0.030, 0.018), (0.030, 0)], m_, o + V(x, 0.955, 0.03), (0, math.cos(0.38), math.sin(0.38)), 20)
# 看板の枠（文字の板は src/coaster.js）
box((4.22, 1.20, 0.085), V(0, 3.85, -3.285), 'Frame', r=0.03); box((4.06, 1.06, 0.100), V(0, 3.85, -3.285), 'Shell', r=0.01)
for x in (-1.6, 1.6): box((0.07, 0.70, 0.07), V(x, 3.18, -3.285), 'Frame', r=0.01); tube([V(x, 3.95, -3.25), V(x, roof(-2.30) + 0.02, -2.30)], 0.020, 'Frame', seg=8)
O_S = moved('Station', (0, 0, -14))

main_ = car(True)

# ================ 安全バー ================
g = 'Bar'; O_B = V(0, 0.34, 0.52)
tube(soft([O_B + V(*p) for p in ((-0.562, 0, 0), (-0.562, 0.30, -0.055), (-0.562, 0.56, -0.17), (-0.46, 0.56, -0.17), (0.46, 0.56, -0.17), (0.562, 0.56, -0.17), (0.562, 0.30, -0.055), (0.562, 0, 0))], k=3), 0.0255, 'Steel', seg=16, group=g)
for s in (-1, 1):
    lathe([(-0.012, 0.030), (0, 0.040), (0.018, 0.040), (0.024, 0.032), (0.024, 0)], 'Steel', O_B + V(s * 0.556, 0, 0), (-s, 0, 0), 20, g)
    G = [(-0.190, 0.0258), (-0.188, 0.0325), (-0.176, 0.0325), (-0.172, 0.0300)] + [(x, 0.0300 - 0.0008 * (k % 2)) for k, x in enumerate(lin(-0.168, 0.168, 43))] + [(0.172, 0.0300), (0.176, 0.0325), (0.188, 0.0325), (0.190, 0.0258)]
    lathe(G, 'Rubber', O_B + V(s * 0.30, 0.56, -0.17), (1, 0, 0), 20, g)
rbox((0.075, 0.072, 0.060), 0.020, 'Yellow', O_B + V(0, 0.56, -0.17), n=(1, 1, 1), group=g)
PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Steel', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
finish(main_, {'Bar': O_B, 'CarR': O_R, 'Station': O_S}, (1, 0, 0))
