# 二人乗りのブランコを、何もない所から組み立てて models/buranko.glb に書き出す。
#   blender -b --factory-startup --python blender/craft/build_buranko.py -- models/buranko.glb [確認用の.blend]
# 画像も配布データも使わない（形だけ）。塗装・鉄・コンクリートの質感と根もとの土よごれは、src/buranko.js がゲームの遊具の素材（src/playground.js）を貼る。
# 座標：+X プレイヤーの席の側・+Y 上・+Z 前へこぐ向き（m）。原点は地面。
# src/buranko.js と合わせる所：軸の高さ 2.35・席の間 0.95・鎖の長さ 1.9・席の上面（軸から -1.88）・席 0.46×0.20・鎖 x ±0.21（握る手の位置）。
# Body は台、Chain_P / Chain_G は鎖（原点は軸）、Seat_P / Seat_G は席（原点は軸から 1.9 下。女の子の席は、鎖に対して少し回る）。
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from craftkit import *

mat('PaintGreen', (0.045, 0.24, 0.10), 0.4)
mat('PaintYellow', (0.74, 0.42, 0.05), 0.4)
mat('Steel', (0.56, 0.57, 0.59), 0.35, 1.0)
mat('Galv', (0.50, 0.52, 0.54), 0.42, 1.0)
mat('Seat', (0.030, 0.032, 0.036), 0.75)
mat('Concrete', (0.34, 0.33, 0.31), 0.95)
lin = lambda a, b, n: list(np.linspace(a, b, n))
PH, ROPE, GAP, CX = 2.35, 1.9, 0.95, 0.21
HW = GAP + 0.55; LEAN = math.tan(0.36)

def bolt(p, axis, r=0.011, g='Body'): lathe([(0, r * 1.45), (0.003, r * 1.45), (0.004, r), (0.007, r), (0.011, r * 0.72), (0.0135, 0)], 'Galv', p, axis, 10, g)

# ---- 台：A 字の脚・渡し・上の横棒・継ぎ手・基礎 ----
tube([(x, PH, 0) for x in lin(-HW - 0.10, HW + 0.10, 9)], 0.055, 'PaintGreen', seg=24)
for s in (-1, 1):
    x = s * HW; lathe([(0, 0.056), (0.004, 0.059), (0.016, 0.057), (0.026, 0.044), (0.031, 0.02), (0.032, 0)], 'PaintYellow', (s * (HW + 0.10), PH, 0), (s, 0, 0), 24)
    lathe([(-0.085, 0.0560), (-0.082, 0.0665), (0.082, 0.0665), (0.085, 0.0560)], 'PaintGreen', (x, PH, 0), (1, 0, 0), 24)        # 継ぎ手（横棒を抱く）
    for q in (-1, 1):
        zf = q * LEAN * PH; f = Vector((x, 0.02, zf)); t = Vector((x, PH - 0.02, q * 0.012)); tube([f.lerp(t, k) for k in lin(0, 1, 6)], lambda k: 0.050 - 0.005 * k, 'PaintGreen', seg=22)
        d = (f - t).normalized(); lathe([(0.03, 0.050), (0.033, 0.0585), (0.185, 0.0585), (0.190, 0.050)], 'PaintGreen', t, d, 24)      # 脚を差す筒
        for k in (0.09, 0.145): bolt(t + d * k + Vector((s * 0.0585, 0, 0)), (s, 0, 0), 0.009)
        lathe([(-0.05, 0.135), (0.018, 0.132), (0.028, 0.122), (0.031, 0)], 'Concrete', (x, 0, zf), (0, 1, 0), 26)
        lathe([(0.026, 0.085), (0.036, 0.085), (0.039, 0.056), (0.060, 0.052)], 'PaintGreen', (x, 0, zf), (0, 1, 0), 26)
        for a in range(4): a_ = TAU * (a + 0.5) / 4; bolt((x + 0.069 * math.cos(a_), 0.036, zf + 0.069 * math.sin(a_)), (0, 1, 0), 0.008)
    y = 0.62; w = LEAN * (PH - y); tube([(x, y, z) for z in lin(-w, w, 5)], 0.027, 'PaintGreen', seg=16)      # 脚のあいだの渡し
    for q in (-1, 1): lathe([(-0.055, 0.0478), (-0.052, 0.0535), (0.052, 0.0535), (0.055, 0.0478)], 'PaintGreen', (x, y, q * w), (0, math.cos(0.36), -q * math.sin(0.36)), 22)
# 鎖の付け根の金具（横棒を抱く輪。動かない側）
for p in (-1, 1):
    for c in (-1, 1):
        x = p * GAP / 2 + c * CX
        for d in (-0.032, 0.032): lathe([(-0.010, 0.0552), (-0.009, 0.0625), (0.009, 0.0625), (0.010, 0.0552)], 'Galv', (x + d, PH, 0), (1, 0, 0), 24); rbox((0.018, 0.030, 0.030), 0.004, 'Galv', (x + d, PH + 0.069, 0), n=(1, 1, 1), arc=1); bolt((x + d + 0.009, PH + 0.071, 0), (1, 0, 0), 0.006)

# ---- 鎖と席 ----
def link(c, side, g, hl=0.0206, hw=0.0125, r=0.0036):
    """輪 1 つ。side：輪の面の横の向き"""
    u = Vector(side); P = []
    for a in lin(0, TAU, 15)[:-1]: y = math.sin(a) * hw; P.append(c + u * (math.cos(a) * hw) + Vector((0, y + math.copysign(hl - hw, y) if abs(y) > 1e-6 else 0, 0)))
    tube(P, r, 'Steel', True, 6, g)
ORIGIN = {}
for p, k in ((1, 'P'), (-1, 'G')):
    X = p * GAP / 2; g, gs = f'Chain_{k}', f'Seat_{k}'; ORIGIN[g] = Vector((X, PH, 0)); ORIGIN[gs] = Vector((X, PH - ROPE, 0))
    for c in (-1, 1):
        x = X + c * CX
        # 横棒のまわりを回る輪と、鎖を受ける環
        lathe([(-0.019, 0.0560), (-0.018, 0.0660), (0.018, 0.0660), (0.019, 0.0560)], 'Steel', (x, PH, 0), (1, 0, 0), 26, g); rbox((0.022, 0.046, 0.030), 0.006, 'Steel', (x, PH - 0.080, 0), n=(1, 1, 1), arc=2, group=g)
        y0, y1 = PH - 0.092, PH - ROPE + 0.070; n = round((y0 - y1) / 0.0335)
        for i in range(n): link(Vector((x, y0 - (i + 0.5) * (y0 - y1) / n, 0)), (1, 0, 0) if i % 2 else (0, 0, 1), g)
        # 席の金具：鎖を受ける環・席を貫く棒・下の座金
        tube(soft([(x - 0.013, PH - ROPE + 0.030, 0), (x - 0.016, PH - ROPE + 0.062, 0), (x, PH - ROPE + 0.079, 0), (x + 0.016, PH - ROPE + 0.062, 0), (x + 0.013, PH - ROPE + 0.030, 0)], k=2), 0.0042, 'Steel', seg=8, group=gs)
        lathe([(0.0205, 0.024), (0.0235, 0.024), (0.0250, 0.019), (0.0310, 0.017), (0.0325, 0)], 'Galv', (x, PH - ROPE, 0), (0, 1, 0), 18, gs); lathe([(0.0195, 0.022), (0.0235, 0.022), (0.0245, 0.012), (0.034, 0.011), (0.035, 0)], 'Galv', (x, PH - ROPE, 0), (0, -1, 0), 12, gs)
    # 席：ゴムの板。上の面は平ら（座る高さ）で、前後のふちを丸め、すべり止めの筋を入れる
    o = Vector((X, PH - ROPE, 0))
    def form(q, e):
        q = Vector(q); q.x *= 1 - 0.10 * (abs(q.z) / 0.1) ** 3 * (abs(q.x) / 0.23) ** 6; return q
    rbox((0.46, 0.040, 0.20), 0.016, 'Seat', o, n=(12, 1, 6), fn=form, group=gs, arc=4)
    for z in lin(-0.068, 0.068, 9): rbox((0.33, 0.0020, 0.0055), 0.0009, 'Seat', o + Vector((0, 0.0195, z)), n=(1, 1, 1), arc=1, group=gs)
    tube([o + Vector((a * 0.2315 * (1 - 0.10 * (abs(b) ** 3)), 0, b * 0.101)) for a, b in [(c_, b) for c_, bs in ((1, lin(-0.72, 0.72, 7)), (-1, lin(0.72, -0.72, 7))) for b in bs]], 0.0052, 'PaintYellow', True, 8, gs)

PARTS['Steer'] = [add([(0, 0, 0), (0.001, 0, 0), (0, 0.001, 0)], [(0, 1, 2)], 'Steel', 'Steer')]      # 書き出しの道具が要る部品（ゲームでは使わない）
finish(PARTS['Body'][0], ORIGIN, (1, 0, 0))
