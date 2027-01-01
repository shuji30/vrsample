# 乗り物（ジェットスキー・セスナ・ポケバイ・カート・ゴンドラ・メリーゴーランド）を組み立てる道具。
# 車の道具（blender/cars/carkit.py）に足す分。
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'cars'))
import carkit
from carkit import *

def spline(C, count):
    """角をとった線（B スプライン）。両端は通る"""
    C = [Vector(c) for c in C]; C = [C[0] * 2 - C[1]] + C + [C[-1] * 2 - C[-2]]; m = len(C) - 3; out = []
    for k in range(count):
        t = k * m / (count - 1); i = min(int(t), m - 1); s = t - i
        B = [(1 - s) ** 3 / 6, (3 * s ** 3 - 6 * s * s + 4) / 6, (-3 * s ** 3 + 3 * s * s + 3 * s + 1) / 6, s ** 3 / 6]
        out.append(sum((C[i + j] * b for j, b in enumerate(B)), Vector((0, 0, 0))))
    return out
def skin(rings, material, mats=None, sharp=None, group='Body'):
    """開いた断面の列をつなぐ。mats(i, j) で面ごとに材質を変える"""
    nv = len(rings[0]); names = [material]; o = add([v for r in rings for v in r], grid_faces(len(rings), nv), material, group)
    if mats:
        for k, p in enumerate(o.data.polygons):
            n = mats(k // (nv - 1), k % (nv - 1))
            if n not in names: names.append(n); o.data.materials.append(MATS[n])
            p.material_index = names.index(n)
    return weld(o, 1e-5, sharp)
def facing_to(o, d):
    """開いた面の表を、d（ゲームの向き）のほうへそろえる"""
    d = Vector((d[0], -d[2], d[1]))
    if sum(p.area * p.normal.dot(d) for p in o.data.polygons) < 0: o.data.flip_normals()
    return o
def mirrored(half): return [Vector((-p.x, p.y, p.z)) for p in reversed(half[1:])] + half      # half は真ん中から左へ
def band(s, lo, hi, z0, z1, material, d=0.0025, n=40, m=5):
    """横腹（set_ref の面）に沿った帯。高さ lo(z)〜hi(z)"""
    V = [carkit.side(s, z, lo(z) + (hi(z) - lo(z)) * v, d) for z in np.linspace(z0, z1, n) for v in np.linspace(0, 1, m)]
    return facing_to(weld(add(V, grid_faces(n, m), material)), (s, 0, 0))
def glyphs(body_, size, shear=0.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body_; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 3; c.shear = shear
    o = bpy.data.objects.new('t', c); scene.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    return [(v.co.x, v.co.y) for v in me.vertices], [tuple(p.vertices) for p in me.polygons]
def letters(s, body_, size, z0, y0, material, d=0.0035, shear=0.25):
    """横腹の面に沿わせた文字"""
    V, F = glyphs(body_, size, shear); facing_to(add([carkit.side(s, z0 - s * x, y0 + y, d) for x, y in V], F, material, smooth=False), (s, 0, 0))
def airfoil(le, chord, along, thick, up, t=0.12, camber=0.0, f0=0.0, f1=1.0, n=20):
    """翼の断面（前の縁 le から along の向きに chord。f0〜f1 の割合だけ）。上の面を後ろから前へ、下の面を前から後ろへ"""
    def pt(f, s):
        y = 5 * t * (0.2969 * math.sqrt(f) - 0.126 * f - 0.3516 * f * f + 0.2843 * f ** 3 - 0.1036 * f ** 4)
        p = 0.4; c = camber / p ** 2 * (2 * p * f - f * f) if f < p else camber / (1 - p) ** 2 * (1 - 2 * p + 2 * p * f - f * f)
        return Vector(le) + Vector(along) * chord * f + Vector(up) * chord * (c + s * y) * thick
    F = [f0 + (f1 - f0) * (1 - math.cos(math.pi * i / n)) / 2 for i in range(n + 1)]
    return [pt(f, 1) for f in reversed(F)] + [pt(f, -1) for f in (F[1:] if f0 == 0 else F)]
def loft(secs, material, group='Body', sharp=35):
    """閉じた断面の列をつないで、両端をふさぐ"""
    n = len(secs[0])
    return weld(add([v for s in secs for v in s], grid_faces(len(secs), n, True) + [tuple(range(n)), tuple(reversed(range((len(secs) - 1) * n, len(secs) * n)))], material, group), 1e-5, sharp)
def hinge(group, axis):
    """動く部品の、回る軸（ゲームの向き。extras の axis）"""
    PARTS[group][0]['axis'] = list(Vector(axis).normalized())
def corners(P, r=0.05, k=6):
    """角だけを丸めた、平らな輪郭（2 次元の点）"""
    out = []; n = len(P)
    for i in range(n):
        a, b, c = (Vector((*P[(i + d) % n], 0)) for d in (-1, 0, 1)); q = min(r, (a - b).length * 0.45, (c - b).length * 0.45); u, v = (a - b).normalized() * q, (c - b).normalized() * q
        out += [tuple((b + u * (1 - t) ** 2 + v * t ** 2)[:2]) for t in np.linspace(0, 1, k + 1)]
    return out
