# 公園の滑り台を、何もない所から組み立てて models/slide.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_slide.py -- models/slide.glb [確認用の.blend]
# 画像も配布データも使わない（形だけ）。塗装・鉄・コンクリートの質感と根もとの土よごれは、src/park.js がゲームの遊具の素材（src/playground.js）を貼る。
# 座標：+X 左・+Y 上・+Z 滑りおりる向き（m）。原点は地面。踊り場の高さ 1.45・柱の位置・滑る面の通り道は、前の模型（src/park.js の createSlide）と同じ。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('PaintRed', (0.55, 0.05, 0.025), 0.4)
mat('PaintBlue', (0.028, 0.17, 0.46), 0.4)
mat('PaintYellow', (0.72, 0.38, 0.023), 0.4)
mat('PaintGreen', (0.05, 0.23, 0.09), 0.45)
mat('Steel', (0.60, 0.62, 0.64), 0.28, 1.0)
mat('Bolt', (0.45, 0.46, 0.47), 0.4, 1.0)
mat('Rubber', (0.018, 0.018, 0.020), 0.9)
mat('Concrete', (0.34, 0.33, 0.31), 0.95)
lin = lambda a, b, n: list(np.linspace(a, b, n))
DY, H, ZB, ZF = 1.45, 0.46, -0.86, -0.05          # 踊り場の高さ・柱の x・後ろの柱・前の柱

def bolt(p, axis, r=0.011): lathe([(0, r * 1.45), (0.003, r * 1.45), (0.004, r), (0.006, r), (0.010, r * 0.72), (0.0125, 0)], 'Bolt', p, axis, 10)
def foot(x, z, r=0.11): lathe([(-0.04, r), (0.016, r * 0.98), (0.024, r * 0.90), (0.026, 0)], 'Concrete', (x, 0, z), (0, 1, 0), 22)
def flange(x, z):       # 柱の根もとの板とボルト
    rbox((0.13, 0.008, 0.13), 0.003, 'PaintRed', (x, 0.031, z), n=(1, 1, 1), arc=1)
    for a in (-1, 1):
        for b in (-1, 1): bolt((x + a * 0.048, 0.035, z + b * 0.048), (0, 1, 0), 0.008)

# ---- 柱・踊り場 ----
for x in (-H, H):
    for z in (ZB, ZF):
        tube([(x, y, z) for y in (0.02, 0.5, 1.0, 1.5, 2.19)], 0.038, 'PaintRed', seg=20); lathe([(-0.01, 0.0405), (0.0, 0.0405), (0.016, 0.034), (0.026, 0.018), (0.028, 0)], 'PaintYellow', (x, 2.19, z), (0, 1, 0), 20); foot(x, z); flange(x, z)
        rbox((0.085, 0.10, 0.085), 0.008, 'PaintRed', (x, DY - 0.065, z), n=(1, 1, 1), arc=2)       # 柱と床のつなぎ
        bolt((x + math.copysign(0.0425, x), DY - 0.065, z), (math.copysign(1, x), 0, 0))
zm = (ZB + ZF) / 2; L = ZF - ZB
rbox((2 * H - 0.05, 0.012, L + 0.03), 0.004, 'PaintGreen', (0, DY + 0.014, zm), n=(6, 1, 6), arc=2)
for z in (ZB + 0.012, ZF - 0.012): rbox((2 * H - 0.05, 0.075, 0.028), 0.006, 'PaintGreen', (0, DY - 0.026, z), n=(4, 1, 1), arc=2)
for x in (-H + 0.030, H - 0.030): rbox((0.028, 0.075, L), 0.006, 'PaintGreen', (x, DY - 0.026, zm), n=(1, 1, 4), arc=2)
for x in (-0.15, 0.15): rbox((0.035, 0.045, L - 0.04), 0.004, 'PaintGreen', (x, DY - 0.018, zm), n=(1, 1, 2), arc=1)
V, F = [], []          # すべり止めの小さな山（互い違い）
for i, z in enumerate(np.arange(ZB + 0.05, ZF - 0.03, 0.036)):
    for k in range(20):
        x = -0.37 + k * 0.039 + (0.0195 if i % 2 else 0); a = math.pi / 4 * (1 if (i + k) % 2 else -1)
        if abs(x) > 0.385: continue
        d = Vector((math.cos(a), 0, math.sin(a))); q = Vector((-d.z, 0, d.x)); c = Vector((x, DY + 0.0198, z)); b = len(V)
        V += [c - d * 0.014, c + q * 0.0045, c + d * 0.014, c - q * 0.0045, c + Vector((0, 0.0024, 0))]; F += [(b, b + 1, b + 4), (b + 1, b + 2, b + 4), (b + 2, b + 3, b + 4), (b + 3, b, b + 4)]
facing_to(add(V, F, 'PaintGreen', smooth=False), (0, 1, 0))

# ---- 踊り場の両わきの柵（縦の格子）と、滑り出しの門 ----
for s in (-1, 1):
    x = s * H
    for y, r in ((DY + 0.68, 0.021), (DY + 0.12, 0.016)): tube([(x, y, ZB), (x, y, zm), (x, y, ZF)], r, 'PaintYellow', seg=14)
    for z in lin(ZB, ZF, 8)[1:-1]: tube([(x, DY + 0.12, z), (x, DY + 0.68, z)], 0.0095, 'PaintYellow', seg=10)
    for z in (ZB, ZF):
        for y in (DY + 0.68, DY + 0.12): lathe([(-0.022, 0.0405), (-0.020, 0.0425), (0.020, 0.0425), (0.022, 0.0405)], 'PaintRed', (x, y, z), (0, 1, 0), 20)
tube(soft([(-H, 2.03, ZF), (-H, 2.22, ZF), (-0.30, 2.34, ZF), (0.30, 2.34, ZF), (H, 2.22, ZF), (H, 2.03, ZF)], k=4), 0.021, 'PaintYellow', seg=14)
# 門の中の、手を掛ける横棒（座ってから滑るように）
tube([(-H, DY + 0.64, ZF), (0, DY + 0.64, ZF), (H, DY + 0.64, ZF)], 0.019, 'PaintYellow', seg=14)
for s in (-1, 1):      # 滑り出しの両わきをふさぐ板
    Q = corners([(s * 0.315, DY + 0.02), (s * (H - 0.03), DY + 0.02), (s * (H - 0.03), DY + 0.52), (s * 0.345, DY + 0.52)], 0.03, 4)
    loft([[Vector((x, y, ZF + d)) for x, y in Q] for d in (-0.005, 0.005)], 'PaintBlue', sharp=40)
    for y in (DY + 0.10, DY + 0.44): bolt((s * 0.405, y, ZF + 0.005), (0, 0, 1), 0.008)

# ---- 階段：斜めの側板・踏み板・両わきの手すり ----
B, T = Vector((0, 0.03, -1.56)), Vector((0, DY + 0.01, ZB - 0.02)); D = T - B; u = D.normalized(); n = Vector((0, -u.z, u.y)); HX = 0.31
for s in (-1, 1):
    x = s * HX; P = [B - n * 0.05 + Vector((x, 0, 0)), B + n * 0.05 + Vector((x, 0, 0)), T + n * 0.05 + Vector((x, 0, 0)), T - n * 0.05 + Vector((x, 0, 0))]
    P[0].y = P[1].y = 0.022; P[2].y = P[3].y = DY - 0.005; P[2].z = min(P[2].z, ZB - 0.03); P[3].z = min(P[3].z, ZB - 0.03)
    loft([[p + Vector((d, 0, 0)) for p in P] for d in (-0.006, 0.006)], 'PaintRed', sharp=40)
    tube([P[1].lerp(P[2], t) for t in lin(0, 1, 6)], 0.010, 'PaintRed', seg=8); tube([P[0].lerp(P[3], t) for t in lin(0, 1, 6)], 0.010, 'PaintRed', seg=8); foot(x, -1.56, 0.10)
    up_ = Vector((0, 0.62, 0)); hx = s * (HX + 0.045)
    R = [Vector((hx, 0.20, -1.545)), Vector((hx, 0.62, -1.60)), Vector((hx, 0.90, -1.50)), Vector((hx, 1.45, -1.25)), Vector((hx, 2.00, -1.03)), Vector((s * (H - 0.01), 2.13, -0.93)), Vector((s * H, 2.13, ZB))]
    tube(soft(R, k=3), 0.019, 'PaintYellow', seg=14)
    for y, z in ((0.20, -1.545),): rbox((0.06, 0.05, 0.03), 0.006, 'PaintYellow', (s * (HX + 0.022), y, z), n=(1, 1, 1), arc=1)
    for t in (0.50,): c = B.lerp(T, t); tube([Vector((s * (HX + 0.006), c.y + 0.02, c.z)), Vector((hx, c.y + 0.06, c.z - 0.03)), Vector((hx, 1.28, -1.325))], 0.013, 'PaintYellow', seg=10)
for i in range(6):
    t = (i + 1) / 7; c = B + D * ((DY * t - B.y) / D.y); y = DY * t
    rbox((2 * HX - 0.014, 0.010, 0.135), 0.003, 'PaintGreen', (0, y, c.z), n=(4, 1, 1), arc=1); rbox((2 * HX - 0.014, 0.034, 0.010), 0.003, 'PaintGreen', (0, y - 0.014, c.z - 0.064), n=(4, 1, 1), arc=1); rbox((2 * HX - 0.014, 0.030, 0.008), 0.003, 'PaintGreen', (0, y - 0.012, c.z + 0.062), n=(4, 1, 1), arc=1)
    rbox((2 * HX - 0.05, 0.003, 0.026), 0.0012, 'Rubber', (0, y + 0.0062, c.z - 0.048), n=(4, 1, 1), arc=1)
    for k in range(3): rbox((2 * HX - 0.10, 0.003, 0.005), 0.0012, 'PaintGreen', (0, y + 0.006, c.z - 0.015 + 0.024 * k), n=(4, 1, 1), arc=1)
    for s in (-1, 1): [bolt((s * (HX + 0.006), y - 0.012, c.z + q), (s, 0, 0), 0.008) for q in (-0.03, 0.03)]

# ---- 滑る所：ステンレスの面（前の模型と同じ通り道）と、青い側板・丸めたふち ----
KEY = {-0.02: DY - 0.03, 0.52: DY - 0.28, 1.28: DY - 0.78, 2.05: 0.30, 2.55: 0.17, 2.92: 0.22}
Y = curve({**KEY, -0.10: DY - 0.012}); N = 64; zz = lin(-0.06, 2.95, N); W = 0.30
# 折れ目が見えないよう、通り道を少しならす
yy = np.array([Y(z) for z in zz]); [yy.__setitem__(slice(1, -1), (yy[:-2] + 2 * yy[1:-1] + yy[2:]) / 4) for _ in range(6)]
C = [Vector((0, y, z)) for y, z in zip(yy, zz)]; TG = [(C[min(i + 1, N - 1)] - C[max(i - 1, 0)]).normalized() for i in range(N)]; NR = [Vector((0, t.z, -t.y)) for t in TG]
def wallh(i): z = zz[i]; return 0.175 + 0.055 * max(0, 1 - max(0, z + 0.06) / 0.5) ** 2 - 0.085 * max(0, (z - 2.55) / 0.40) ** 2      # 滑り出しは高く、出口は低く
def at(i, x, h): return C[i] + NR[i] * h + Vector((x, 0, 0))
bed = [(-0.285, 0.085), (-0.281, 0.060), (-0.268, 0.040), (-0.245, 0.0315), (-0.16, 0.0295), (0, 0.029), (0.16, 0.0295), (0.245, 0.0315), (0.268, 0.040), (0.281, 0.060), (0.285, 0.085)]
facing_to(skin([[at(i, x, h) for x, h in bed] for i in range(N)], 'Steel'), (0, 1, 0.5))
facing_to(skin([[at(i, x, h - 0.006) for x, h in bed] for i in range(N)], 'PaintBlue'), (0, -1, -0.5))
for s in (-1, 1):
    secs = []
    for i in range(N):
        w = wallh(i); secs.append([at(i, s * x, h) for x, h in ((0.285, 0.018), (0.285, w * 0.6), (0.287, w), (0.297, w), (0.299, w * 0.6), (0.299, 0.018))])
    loft(secs, 'PaintBlue', sharp=40)
    tube([at(i, s * 0.292, wallh(i) + 0.008) for i in range(N)], 0.0165, 'PaintBlue', seg=12)
    for i in range(6, N - 4, 9): bolt(at(i, s * 0.299, 0.075), (s, 0, 0), 0.008)
# 出口のふちを、下へ丸める
E = [at(N - 1, x, h) for x, h in bed]; tube([p + Vector((0, -0.010, 0.002)) for p in E[1:-1]], 0.012, 'PaintBlue', seg=10)
# 面の継ぎ目（2 か所）
for i in (22, 43): tube([at(i, x, h + 0.0004) for x, h in bed[2:-2]], 0.0016, 'Bolt', seg=5)
# 滑り出しの受け：踊り場の床から滑る面へ
rbox((0.56, 0.010, 0.10), 0.003, 'Steel', (0, DY + 0.018, -0.075), (0.16, 0, 0), (2, 1, 1), arc=1)
# 支え：左右へ開いた脚 2 組と、滑る面の下の桁
for s in (-1, 1): tube([at(i, s * 0.17, -0.012) for i in range(3, N - 5, 3)], 0.014, 'PaintRed', seg=8)
for z, w in ((1.20, 0.33), (2.34, 0.30)):
    i = min(range(N), key=lambda k: abs(zz[k] - z)); c = C[i]
    tube([at(i, x, -0.032) for x in (-0.25, 0, 0.25)], 0.020, 'PaintRed', seg=12)
    for s in (-1, 1):
        tube([at(i, s * 0.20, -0.035), Vector((s * (0.20 + w) / 2, c.y * 0.5, c.z)), Vector((s * w, 0.02, c.z))], 0.024, 'PaintRed', seg=14); foot(s * w, c.z, 0.085)
    if c.y > 0.5: tube([(-0.285, c.y * 0.42, c.z), (0.285, c.y * 0.42, c.z)], 0.015, 'PaintRed', seg=10)

PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Steel', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
finish(PARTS['Body'][0], {}, (1, 0, 0))
