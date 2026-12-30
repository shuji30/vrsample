# コーギーの「こむぎ」を、本物の犬の骨格と顔つきに寄せて作り、models/corgi.glb へ書き出す（いま使っているのはこちら。make_corgi.py は前の、ぬいぐるみ風の形）。
#   blender -b --factory-startup -P blender/corgi/make_corgi_real.py
# 体高（肩）約 0.28m・体長 約 0.62m。骨の名前と付け根は前と同じ（src/corgi.js の動かし方は変わらない）。毛並みは corgi.js が殻を重ねて付ける。
import os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
exec(open(os.path.join(ROOT, "blender", "animals", "common.py"), encoding="utf-8").read())
A = Animal("Corgi"); L = Lump()
# ── 胴：胸は深く、腹は少し上がり、背はまっすぐ ──
L.sweep([((0, 0.206, 0.110), (0.066, 0.072, 0.10)), ((0, 0.208, -0.16), (0.066, 0.072, 0.10))], 24)
L.e((0, 0.186, 0.125), (0.082, 0.094, 0.110)); L.e((0, 0.194, 0.00), (0.079, 0.080, 0.170)); L.e((0, 0.200, -0.17), (0.080, 0.082, 0.115))
L.e((0, 0.180, 0.200), (0.058, 0.070, 0.045)); L.pair((0.045, 0.190, 0.150), (0.044, 0.075, 0.060)); L.pair((0.040, 0.180, -0.225), (0.050, 0.075, 0.050))
L.e((0, 0.252, -0.275), (0.020, 0.018, 0.028))
# ── 首・頭（くさび形の、きつねに似た顔） ──
L.sweep([((0, 0.225, 0.165), (0.066, 0.075, 0.066)), ((0, 0.290, 0.225), (0.051, 0.058, 0.052))])
L.e((0, 0.347, 0.255), (0.056, 0.046, 0.062)); L.e((0, 0.348, 0.292), (0.042, 0.036, 0.040))
L.pair((0.037, 0.322, 0.272), (0.030, 0.034, 0.044)); L.pair((0.024, 0.366, 0.306), (0.016, 0.012, 0.018))
L.sweep([((0, 0.330, 0.312), (0.034, 0.028, 0.03)), ((0, 0.3245, 0.345), (0.0275, 0.0225, 0.03)), ((0, 0.3225, 0.378), (0.0215, 0.0175, 0.016))], 7)
L.sweep([((0, 0.306, 0.300), (0.029, 0.015, 0.03)), ((0, 0.3035, 0.340), (0.0215, 0.0105, 0.03)), ((0, 0.305, 0.368), (0.0155, 0.0085, 0.014))], 7)
# 耳：根元が広く、先の丸い立ち耳。前が浅くくぼむ
for s in (1, -1):
    b, t_ = Vector((s*0.041, 0.374, 0.246)), Vector((s*0.062, 0.456, 0.246))
    for i in range(17):
        t = i/16; w = 0.0275*(1-t**2.3)**0.65*(0.86+0.14*math.sin(t*3))+0.004; c = b.lerp(t_, t); L.e((c.x, c.y, c.z+0.004*math.sin(t*math.pi)), (w, 0.012, 0.0085*(1-0.4*t)), (0, -s*28, -s*14), 14)
# ── 脚 ──
L.both([((0.058, 0.150, 0.135), (0.036, 0.05, 0.048)), ((0.061, 0.085, 0.130), (0.026, 0.03, 0.028)), ((0.063, 0.040, 0.137), (0.0205, 0.02, 0.022))])
L.pair((0.064, 0.0175, 0.150), (0.0235, 0.0165, 0.026))
L.pair((0.060, 0.140, -0.170), (0.040, 0.072, 0.064), (8, 0, 0))
L.both([((0.066, 0.095, -0.155), (0.029, 0.03, 0.038)), ((0.069, 0.056, -0.192), (0.0185, 0.02, 0.022)), ((0.069, 0.028, -0.188), (0.0185, 0.02, 0.019))]); L.pair((0.069, 0.060, -0.206), (0.012, 0.018, 0.010))
L.pair((0.070, 0.0165, -0.172), (0.0225, 0.0155, 0.026))
for cx, cz in ((0.064, 0.168), (0.070, -0.153)):
    for k, dz in ((-1.5, -0.004), (-0.5, 0.003), (0.5, 0.003), (1.5, -0.004)): L.pair((cx+k*0.0112, 0.0125, cz+dz), (0.0068, 0.0115, 0.0135))
EYE = Vector((0.0305, 0.3535, 0.3135))
def sculpt(me):
    p = coords(me); n = normals(me); ax = np.abs(p[:, 0]); P = np.stack([ax, p[:, 1], p[:, 2]], 1); z = p[:, 2]; y = p[:, 1]
    dent = 0.0045*np.exp(-(np.linalg.norm(P-np.array(EYE), axis=1)/0.0085)**2)
    lip = 0.3125+0.10*np.maximum(0, 0.345-z)*0+0.0015*np.sin(z*60); dent += 0.0030*np.exp(-((y-lip)/0.0022)**2)*ss(0.318, 0.332, z)      # 口のすじ
    dent += 0.0025*np.exp(-(p[:, 0]/0.0025)**2)*ss(0.372, 0.386, z)*(y > lip)                                                              # 鼻の下のすじ
    dent += 0.0050*(y > 0.385)*ss(0.35, 0.8, n[:, 2])
    dent += 0.0022*np.exp(-(p[:, 0]/0.006)**2)*ss(0.345, 0.365, y)*ss(0.27, 0.30, z)*ss(0.345, 0.325, z)                                   # 額のみぞ
    set_coords(me, p-n*dent[:, None])
me = A.body(L, 0.0034, 12, 14000, sculpt); me.materials.append(A.material("CorgiFur", 0.85))
# ── 毛色（トライカラー：背と頭は黒、眉・ほお・脚は茶、口先・額の筋・胸・腹・足先は白） ──
p = coords(me); n = normals(me); X, Y, Z = p.T; AX = np.abs(X)
wob = 0.004*np.sin(X*140+Z*110)+0.004*np.sin(Z*75+X*50)+0.003*np.sin(Y*210+Z*90)
BLACK, TAN, TAND, CREAM, WHITE, SKIN = (lin(h) for h in (0x1b1816, 0xa86a36, 0x7d4a24, 0xc9a274, 0xe9e3d8, 0xb98a7c))
mix = lambda c, d, w: c+(d-c)*np.clip(w, 0, 1)[:, None]
c = np.tile(TAN, (len(p), 1)); c = mix(c, CREAM, 0.7*ss(0.2, 0.9, -n[:, 1])*ss(0.20, 0.12, Y)); c = mix(c, TAND, 0.6*ss(0.30, 0.34, Y)*(Z > 0.2))
line = np.interp(Z, [-0.30, -0.24, -0.12, 0.10, 0.18, 0.235, 0.29, 0.33], [0.235, 0.215, 0.185, 0.180, 0.225, 0.340, 0.372, 0.372])
c = mix(c, BLACK, ss(-0.004, 0.014, Y+wob-line)); c = mix(c, BLACK, 0.75*np.exp(-((AX-0.010)/0.010)**2)*ss(0.300, 0.315, Z)*ss(0.352, 0.342, Z)*(Y > 0.335))
c = mix(c, TAN, ss(0.0085, 0.0045, np.hypot(AX-0.0215, (Y-0.374)*1.2))*(Z > 0.295))                                                     # 眉
w = ss(0.014, 0.004, AX+wob*0.7-0.010*ss(0.300, 0.335, Z)-0.006*ss(0.27, 0.24, Z)*0)*ss(0.262, 0.276, Z)*(Y > 0.32)                        # 額の筋
w = np.maximum(w, ss(0.329, 0.341, Z+wob*0.6)*ss(0.345, 0.335, Y)); w = np.maximum(w, ss(0.318, 0.306, Y+wob*0.5)*ss(0.235, 0.262, Z)*ss(0.052, 0.036, AX))
w = np.maximum(w, ss(0.150, 0.175, Z+wob)*ss(0.305, 0.270, Y+wob)*ss(0.075, 0.055, AX)); w = np.maximum(w, ss(0.175, 0.205, Z+wob)*ss(0.262, 0.245, Y+wob))
w = np.maximum(w, ss(0.13, 0.115, Y+wob)*(Z > 0.05)); w = np.maximum(w, ss(0.050, 0.036, Y+wob)*(Z < 0)); w = np.maximum(w, ss(0.2, 0.7, -n[:, 1])*ss(0.155, 0.135, Y)*(np.abs(Z) < 0.2))
c = mix(c, WHITE, w)
c = mix(c, WHITE*0.93, 0.8*ss(-0.235, -0.262, Z)*ss(0.185, 0.155, Y+wob))
inner = (Y > 0.383)*ss(0.35, 0.75, n[:, 2]); rim = ss(0.004, 0.018, 0.030-np.abs((AX-0.041)-(Y-0.374)*0.307))
c = mix(c, mix(np.tile(CREAM*0.55, (len(p), 1)), SKIN*0.75, rim), inner*0.9)
lip = 0.3125+0.0015*np.sin(Z*60); c = mix(c, lin(0x1a1413), 0.95*np.exp(-((Y-lip)/0.0026)**2)*ss(0.318, 0.335, Z))
c = mix(c, lin(0x15100e), 0.9*np.exp(-(np.linalg.norm(np.stack([AX, Y, Z], 1)-np.array(EYE), axis=1)/0.0118)**4))
A.color(me, c)
# ── 目・鼻・爪・舌 ──
A.eyes(EYE.x-0.0002, EYE.y, EYE.z+0.0006, 0.0112, math.radians(33), math.radians(6), (0.88, 0.70), "head", 0x120d0b, lin(0x4a2812), pupil=(0.50, 0.50), tilt=math.radians(12), seg=24)
NB = A.material("CorgiNose", 0.38, 0x0e0c0c); V, F = [], []; M_, N_ = 28, 18
for i in range(N_+1):
    q = math.pi*i/N_
    for k in range(M_):
        a = 2*math.pi*k/M_; d = Vector((math.sin(q)*math.cos(a), math.sin(q)*math.sin(a), math.cos(q))); r = 1.0
        for s in (1, -1): r -= 0.42*math.exp(-(((d.x-s*0.50)/0.20)**2+((d.y+0.05+0.25*abs(d.x))/0.17)**2))*(d.z > 0)
        r -= 0.12*math.exp(-(d.x/0.07)**2)*(d.z > 0)*(d.y < 0.3)
        V.append((d.x*0.0130*r*(1.0+0.12*d.y), 0.3285+d.y*0.0098*r, 0.3885+d.z*0.0100*r))
for i in range(N_):
    for k in range(M_): a, b = i*M_+k, i*M_+(k+1) % M_; F.append((a, a+M_, b+M_, b))
A.part("Nose", V, F, NB, "head")
V, F, W = [], [], []
for s, nm in ((1, "L"), (-1, "R")):
    for cx, cz, bone_ in ((0.064, 0.168, "frontPaw"), (0.070, -0.153, "hindPaw")):
        for k, dz in ((-1.5, -0.004), (-0.5, 0.003), (0.5, 0.003), (1.5, -0.004)):
            f = len(V); base = Vector((s*(cx+k*0.0112), 0.0115, cz+dz+0.0105))
            for j in range(4):
                t = j/3; r = 0.0026*(1-t*0.8)
                for m in range(6): a = 2*math.pi*m/6; V.append(base+Vector((math.cos(a)*r*0.9, math.sin(a)*r-0.0050*t*t, -0.001+0.0062*t))); W.append({bone_+nm: 1.0})
            for j in range(3):
                for m in range(6): F.append((f+j*6+m, f+j*6+(m+1) % 6, f+j*6+6+(m+1) % 6, f+j*6+6+m))
A.part("Claws", V, F, A.material("CorgiClaw", 0.45, 0x2a2321), W)
V, F = [], []; pts = [(0.310, 0.330, 0.0095), (0.3105, 0.357, 0.0120), (0.3075, 0.377, 0.0125), (0.298, 0.3875, 0.0120), (0.286, 0.3905, 0.0095), (0.279, 0.3905, 0.004)]
for y, z, wd in pts:
    for lay in (0.0012, -0.0012):
        for u in (-1, -0.5, 0, 0.5, 1): V.append((u*wd, y+lay+0.0018*(u*u-0.4)*(z < 0.384), z+(lay+0.0014*(u*u-0.4) if z > 0.384 else 0)))
for i in range(len(pts)-1):
    for k in range(4): a = i*10+k; F += [(a, a+1, a+11, a+10), (a+5, a+15, a+16, a+6)]
    F += [(i*10, i*10+10, i*10+15, i*10+5), (i*10+4, i*10+9, i*10+19, i*10+14)]
A.part("Tongue", V, F, A.material("CorgiTongue", 0.42, 0xb8646a), "head")
# ── 首輪（赤い革）と、丸い迷子札 ──
CC = Vector((0, 0.262, 0.202)); AXIS = Vector((0, 0.72, 0.69)).normalized(); U, W_ = Vector((1, 0, 0)), AXIS.cross(Vector((1, 0, 0))); ring = []
for k in range(56):
    a = 2*math.pi*k/56; d = U*math.cos(a)+W_*math.sin(a); h, _ = A.ray(CC+d*0.3, -d); ring.append(((h if h else CC+d*0.06)+d*0.0065, d))
V, F = [], []
for q, d in ring: V += [q-AXIS*0.0055, q-AXIS*0.0050+d*0.0022, q+AXIS*0.0050+d*0.0022, q+AXIS*0.0055]
for i in range(56):
    j = (i+1) % 56
    for e in range(3): F.append((i*4+e, i*4+e+1, j*4+e+1, j*4+e))
A.part("Collar", V, F, A.material("CorgiCollar", 0.5, 0x8e2430), "neck")
low, d = min(ring, key=lambda r: r[0].y-r[0].z*0.5); V, F = [], []; cen = low+d*0.004+Vector((0, -0.0135, 0.004)); nn = Vector((0, 0.35, 0.94)).normalized(); vv = Vector((0, nn.z, -nn.y))
for z_ in (-0.0008, 0.0008):
    for k in range(24): a = 2*math.pi*k/24; V.append(cen+Vector((math.cos(a)*0.0095, 0, 0))+vv*math.sin(a)*0.0095+nn*z_)
F = [tuple(range(24, 48)), tuple(range(23, -1, -1))]+[(k, (k+1) % 24, 24+(k+1) % 24, 24+k) for k in range(24)]
A.part("Tag", V, F, A.material("CorgiGold", 0.28, 0xcaa352, 1.0), "neck", flat=True)
# ── 骨（名前・付け根は前のモデルと同じ） ──
bones = [("hips", (0, 0.196, -0.205), (0, 0.196, -0.060), None), ("spine", (0, 0.196, -0.060), (0, 0.201, 0.110), "hips"), ("chest", (0, 0.201, 0.110), (0, 0.229, 0.185), "spine"),
         ("neck", (0, 0.229, 0.170), (0, 0.303, 0.235), "chest"), ("head", (0, 0.303, 0.235), (0, 0.391, 0.270), "neck"), ("tail", (0, 0.240, -0.255), (0, 0.262, -0.305), "hips")]
for s, nm in ((1, "L"), (-1, "R")):
    bones += [("ear"+nm, (s*0.041, 0.376, 0.246), (s*0.068, 0.462, 0.246), "head"),
              ("frontUpper"+nm, (s*0.060, 0.156, 0.138), (s*0.062, 0.072, 0.132), "chest"), ("frontLower"+nm, (s*0.062, 0.072, 0.132), (s*0.064, 0.026, 0.139), "frontUpper"+nm), ("frontPaw"+nm, (s*0.064, 0.026, 0.139), (s*0.064, 0.010, 0.185), "frontLower"+nm),
              ("hindUpper"+nm, (s*0.062, 0.165, -0.175), (s*0.066, 0.088, -0.150), "hips"), ("hindLower"+nm, (s*0.066, 0.088, -0.150), (s*0.069, 0.038, -0.194), "hindUpper"+nm), ("hindPaw"+nm, (s*0.069, 0.038, -0.194), (s*0.070, 0.011, -0.140), "hindLower"+nm)]
A.rig(bones)
mouth = bpy.data.objects.new("CorgiMouth", None); A.col.objects.link(mouth); mouth.parent = A.armature; mouth.parent_type = 'BONE'; mouth.parent_bone = "head"; bpy.context.view_layer.update(); mouth.matrix_world = Matrix.Translation(B((0, 0.308, 0.380)))
A.export(os.path.join(ROOT, "models", "corgi.glb"), os.path.join(HERE, "corgi_real.blend"))
