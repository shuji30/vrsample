# ニットの子（実写寄り）の髪に、細い毛束を重ねる。girl-knit-real.blend を開いて Blender の中で exec する（何度流してもよい）。
#   土台の Girl_Hair（殻）の面に沿って、先の細い板を並べた Girl_HairStrands を作る。土台は変えない。
import bpy, math, random
import numpy as np
from mathutils import Vector
assert "girl-knit-real" in bpy.data.filepath
N_LONG = globals().get("N_LONG", 104); N_BANG = globals().get("N_BANG", 40)
rnd = random.Random(11)
H = bpy.data.objects["Girl_Hair"]; me = H.data; uvd = me.uv_layers["UVMap"].data
BANG = globals().get("BANG", 52)                                  # 前髪の端の角度（make_face_knit.py の値）
SEAM = 2*BANG/360
grid = {"bang": {}, "long": {}}
for p in me.polygons:
    us = [uvd[l].uv.x for l in p.loop_indices]; kind = "bang" if sum(us)/len(us) < SEAM else "long"
    for l in p.loop_indices:
        u, v = uvd[l].uv; grid[kind].setdefault(round(u, 4), {})[round((1-v)*27)] = me.loops[l].vertex_index
def table(kind):
    us = sorted(grid[kind]); rows = sorted(set.intersection(*[set(c) for c in grid[kind].values()]))
    return us, rows, np.array([[me.vertices[grid[kind][u][r]].co[:] for r in rows] for u in us]), [[grid[kind][u][r] for r in rows] for u in us]
T = {k: table(k) for k in grid}
print({k: (len(t[0]), len(t[1])) for k, t in T.items()})
def sample(kind, u, r):                                             # u：横（0〜1）、r：縦（行）
    us, rows, P, I = T[kind]
    a = min(max(np.interp(u, us, range(len(us))), 0), len(us)-1); b = min(max(np.interp(r, rows, range(len(rows))), 0), len(rows)-1)
    i, j = min(int(a), len(us)-2), min(int(b), len(rows)-2); f, g = a-i, b-j
    return Vector((P[i, j]*(1-f)*(1-g)+P[i+1, j]*f*(1-g)+P[i, j+1]*(1-f)*g+P[i+1, j+1]*f*g)), I[round(a)][round(b)]
C = Vector(T["long"][2][:, 0].mean(0)); C.z -= 0.09                 # 頭の中心のあたり
def frame(kind, u, r):
    us = T[kind][0]; e = 0.012
    c, i = sample(kind, u, r); s = (sample(kind, min(u+e, us[-1]), r)[0]-sample(kind, max(u-e, us[0]), r)[0])
    d = sample(kind, u, r+0.6)[0]-sample(kind, u, r-0.6)[0]
    n = s.cross(d); out = Vector((c.x-C.x, c.y-C.y, max(0, c.z-C.z)))
    if n.length < 1e-9: n = out
    n.normalize()
    if n.dot(out) < 0: n = -n
    return c, n, d.normalized() if d.length > 1e-9 else Vector((0, 0, -1)), i
ss = lambda x: (lambda t: t*t*(3-2*t))(max(0.0, min(1.0, x)))
V, F, UV, SRC = [], [], [], []
def strand(kind, u, r0, r1, n, width, lift, sway, extra, uu):
    ph = rnd.uniform(0, 6.28); base = len(V); last = T[kind][1][-1]
    uw = 0.011
    for k in range(n+1):
        t = k/n; r = r0+(r1-r0)*t
        c, nor, d, i = frame(kind, u, min(r, last)); side = nor.cross(d).normalized()
        if r > last: c = c+d*(r-last)*0.018
        w = width*ss(t/0.18)*(1-(0.88 if kind == "long" else 0.45)*ss((t-0.62)/0.38))*0.5         # 根もとと毛先を細く
        c = c+nor*(lift*ss(t/0.45)*(1-0.75*ss((t-0.6)/0.4))+extra*ss((t-0.45)/0.55)*(1-ss((t-0.75)/0.25)))+side*sway*math.sin(ph+t*3.6)*ss(t/0.5)*(1-0.7*ss((t-0.7)/0.3))   # 毛先は土台の面へ寄せて、浮かせない
        vv = 1-r/27 if kind == "long" else 0.985-(0.985-0.665)*t
        if kind == "long": vv = max(vv, 0.115)                         # 画像の毛先の切り抜きは使わず、形で細くする
        for q in (-1, 0, 1):
            V.append(c+side*w*q-nor*(0.0011 if q else 0)); UV.append((uu+uw*q, vv)); SRC.append(i)
    for k in range(n):
        for q in range(2):
            a = base+k*3+q; F.append((a, a+1, a+4, a+3))
ul = T["long"][0]; ub = T["bang"][0]
for k in range(N_LONG):
    u = ul[0]+(ul[-1]-ul[0])*(k+0.5+rnd.uniform(-.45, .45))/N_LONG
    strand("long", u, rnd.uniform(0.6, 3.5), T["long"][1][-1]+rnd.uniform(-2.4, -0.1), 13, rnd.uniform(.008, .019), rnd.uniform(.0010, .0026), rnd.uniform(.0005, .003), rnd.uniform(-.001, .0015),
           min(max(rnd.uniform(SEAM+.02, .98), SEAM+.012), .988))
for k in range(N_BANG):
    u = ub[0]+(ub[-1]-ub[0])*(k+0.5+rnd.uniform(-.4, .4))/N_BANG
    strand("bang", u, rnd.uniform(1, 4), T["bang"][1][-1]+rnd.uniform(-.12, .10), 8, rnd.uniform(.007, .013), rnd.uniform(.0008, .0020), rnd.uniform(.0003, .0012), rnd.uniform(-.0008, .0002), rnd.uniform(.02, SEAM-.02))
for e in (0.001, 0.007, 0.014):                                      # 前髪と横髪の継ぎ目に重ねて、すき間の光る線を隠す
    for u in (ul[0]+e, ul[-1]-e):
        strand("long", u, 1.5+rnd.uniform(0, 1), T["long"][1][-1]-rnd.uniform(.3, 1.5), 13, 0.013, 0.0030, 0.0008, 0.0, rnd.uniform(SEAM+.03, .97))
old = bpy.data.objects.get("Girl_HairStrands")
if old: bpy.data.objects.remove(old, do_unlink=True)
m = bpy.data.meshes.new("Girl_HairStrands"); m.from_pydata(V, [], F)
l1 = m.uv_layers.new(name="UVMap"); l2 = m.uv_layers.new(name="Tip")
for l in m.loops: l1.data[l.index].uv = UV[l.vertex_index]; l2.data[l.index].uv = (UV[l.vertex_index][0], 5.0)
for p in m.polygons: p.use_smooth = True
m.materials.append(bpy.data.materials["Hair"])
o = bpy.data.objects.new("Girl_HairStrands", m); H.users_collection[0].objects.link(o)
o.parent = H.parent; o.parent_type = H.parent_type; o.matrix_parent_inverse = H.matrix_parent_inverse.copy(); o.matrix_basis = H.matrix_basis.copy()
gs = {g.index: o.vertex_groups.new(name=g.name) for g in H.vertex_groups if g.name != "thick"}
for i, s in enumerate(SRC):
    for g in me.vertices[s].groups:
        if g.group in gs and g.weight > 0: gs[g.group].add([i], g.weight, 'REPLACE')
md = o.modifiers.new("Armature", 'ARMATURE'); md.object = bpy.data.objects["Girl_Rig"]
print("strands", N_LONG+N_BANG+6, "tris", len(F)*2)
