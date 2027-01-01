# 馬のモデルを作って models/horse.glb へ書き出す。
#   blender -b --factory-startup -P blender/horse/make_horse.py
# 体高（き甲）約 1.55m。骨の付け根は src/horse.js の模型の回転の中心と同じ所に置く（乗る位置・手綱の位置を変えないため）。
# 体の頂点の色は「塗り分けの割合」：R = 毛色の明るさ（0.5 が基準）、G = 黒い所、B = 白い所。色は horse.js が付ける（鹿毛・芦毛）。
import os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
exec(open(os.path.join(ROOT, "blender", "animals", "common.py"), encoding="utf-8").read())
A = Animal("Horse"); L = Lump()

# ── 胴 ──
L.e((0, 1.155, 0.02), (0.280, 0.318, 0.62)); L.e((0, 1.115, 0.20), (0.268, 0.330, 0.42)); L.e((0, 1.175, -0.28), (0.252, 0.285, 0.36))
L.sweep([((0, 1.440, 0.50), (0.055, 0.090, 0.10)), ((0, 1.462, 0.36), (0.050, 0.085, 0.12)), ((0, 1.420, 0.16), (0.075, 0.065, 0.12))])    # き甲
L.e((0, 1.235, -0.47), (0.232, 0.275, 0.315))                                                                                               # 尻
L.pair((0.104, 1.215, -0.54), (0.130, 0.240, 0.230), (16, 0, 0)); L.pair((0.086, 1.110, -0.680), (0.086, 0.190, 0.108), (14, 0, 0))
L.pair((0.150, 1.370, -0.42), (0.070, 0.070, 0.110))                                                                                       # 腰の角
L.sweep([((0, 1.415, -0.70), 0.060), ((0, 1.385, -0.815), 0.042), ((0, 1.27, -0.865), 0.030), ((0, 1.12, -0.880), 0.020)])                 # 尾の芯
L.pair((0.150, 1.17, 0.50), (0.105, 0.300, 0.175), (-22, 0, 0)); L.pair((0.165, 1.06, 0.38), (0.085, 0.150, 0.160))                       # 肩・上腕
L.pair((0.115, 1.09, 0.65), (0.095, 0.160, 0.100)); L.e((0, 1.10, 0.58), (0.180, 0.230, 0.200)); L.pair((0.075, 1.01, 0.70), (0.080, 0.110, 0.085))
# ── 首 ──
L.sweep([((0, 1.300, 0.560), (0.150, 0.17, 0.270)), ((0, 1.480, 0.760), (0.110, 0.14, 0.215)), ((0, 1.680, 0.915), (0.082, 0.12, 0.172)), ((0, 1.880, 1.060), (0.070, 0.10, 0.135)), ((0, 1.955, 1.110), (0.066, 0.07, 0.110))], 7, (35, 0, 0))
L.both([((0.085, 1.22, 0.66), (0.055, 0.09, 0.07)), ((0.070, 1.50, 0.86), (0.042, 0.09, 0.06)), ((0.050, 1.76, 1.03), (0.034, 0.08, 0.05))], 6, (35, 0, 0))    # 首の筋
# ── 頭：poll から鼻先へ s、額から下あごへ q ──
ANG = 136.0; D = Vector((0, math.cos(math.radians(ANG)), math.sin(math.radians(ANG)))); Q = Vector((0, -D.z, D.y)); POLL = Vector((0, 2.000, 1.130))
def H(x, s, q): p = POLL+D*s+Q*q; return (x, p.y, p.z)
R = (ANG, 0, 0)
L.e(H(0, 0.06, 0.055), (0.072, 0.105, 0.090), R); L.e(H(0, 0.17, 0.045), (0.088, 0.115, 0.076), R)
L.pair(H(0.072, 0.185, 0.022), (0.030, 0.055, 0.030), R)                                                 # 目の上の骨
L.pair(H(0.046, 0.195, 0.125), (0.040, 0.115, 0.092), R)                                                 # ほお（あごの丸み）
L.sweep([(H(0, 0.24, 0.045), (0.066, 0.06, 0.070)), (H(0, 0.36, 0.045), (0.049, 0.06, 0.058)), (H(0, 0.47, 0.043), (0.046, 0.05, 0.050)), (H(0, 0.55, 0.046), (0.049, 0.045, 0.046))], 7, R)
L.sweep([(H(0, 0.28, 0.125), (0.040, 0.05, 0.036)), (H(0, 0.42, 0.098), (0.033, 0.05, 0.027)), (H(0, 0.52, 0.090), (0.033, 0.04, 0.025))], 6, R)      # 下あご
L.both([(H(0.066, 0.235, 0.060), 0.016), (H(0.050, 0.37, 0.058), 0.010)], 8)                             # 顔の横の骨のすじ
L.pair(H(0.032, 0.555, 0.018), (0.024, 0.042, 0.028), R)                                                 # 鼻の穴のふくらみ
L.e(H(0, 0.598, 0.052), (0.040, 0.026, 0.030), R); L.e(H(0, 0.575, 0.092), (0.032, 0.032, 0.022), R)     # 上くちびる・下くちびる
# 耳：先が少し内へ曲がった筒
for s in (1, -1):
    for i in range(15):
        t = i/14; w = 0.030*math.sin(math.pi*(0.22+0.78*t))**0.75+0.003
        L.e((s*(0.046+0.030*math.sin(t*2.2)), 2.035+0.150*t, 1.118+0.022*t), (w, 0.012, w*0.62), (8, s*25, 0), 12)
# ── 前脚 ──
L.both([((0.148, 0.99, 0.50), (0.078, 0.08, 0.115)), ((0.146, 0.86, 0.525), (0.064, 0.08, 0.088)), ((0.142, 0.70, 0.545), (0.049, 0.06, 0.062)), ((0.140, 0.57, 0.553), (0.040, 0.05, 0.047))])
L.pair((0.140, 0.515, 0.560), (0.043, 0.060, 0.048)); L.pair((0.140, 0.490, 0.525), (0.026, 0.040, 0.026))
L.both([((0.140, 0.44, 0.553), (0.030, 0.04, 0.034)), ((0.140, 0.25, 0.550), (0.027, 0.04, 0.032))])
L.both([((0.140, 0.44, 0.524), 0.014), ((0.140, 0.24, 0.520), 0.015)], 30)                                   # 腱
L.pair((0.140, 0.195, 0.548), (0.036, 0.040, 0.042)); L.pair((0.140, 0.180, 0.518), (0.024, 0.026, 0.022))
L.both([((0.140, 0.160, 0.560), 0.031), ((0.140, 0.085, 0.598), (0.037, 0.03, 0.040))])
# ── 後ろ脚 ──
L.pair((0.146, 1.03, -0.53), (0.096, 0.245, 0.190), (-12, 0, 0)); L.pair((0.148, 0.93, -0.43), (0.072, 0.120, 0.095))
L.both([((0.154, 0.88, -0.49), (0.074, 0.08, 0.120)), ((0.148, 0.75, -0.58), (0.056, 0.07, 0.085)), ((0.143, 0.62, -0.685), (0.036, 0.05, 0.052))])
L.both([((0.140, 0.615, -0.815), (0.018, 0.03, 0.020)), ((0.143, 0.72, -0.755), (0.017, 0.03, 0.020)), ((0.148, 0.84, -0.68), (0.030, 0.04, 0.035))], 14)   # アキレス腱
L.both([((0.147, 0.84, -0.610), (0.040, 0.07, 0.095)), ((0.144, 0.73, -0.672), (0.026, 0.05, 0.080)), ((0.141, 0.635, -0.750), (0.019, 0.035, 0.058))], 12)   # すねと腱のあいだ（あけておくと、穴に見えた）
L.both([((0.094, 1.05, -0.685), (0.082, 0.15, 0.098)), ((0.118, 0.95, -0.668), (0.068, 0.12, 0.088)), ((0.140, 0.84, -0.648), (0.048, 0.09, 0.072)), ((0.145, 0.755, -0.680), (0.034, 0.06, 0.056))], 14)   # ももの裏：尻から、すねへ細くなりながらつながる（丸い塊で終わると、垂れた袋に見えた）
L.pair((0.140, 0.555, -0.750), (0.040, 0.068, 0.052)); L.pair((0.140, 0.585, -0.800), (0.027, 0.045, 0.030))
L.both([((0.140, 0.48, -0.762), (0.031, 0.05, 0.037)), ((0.140, 0.25, -0.748), (0.028, 0.04, 0.034))])
L.both([((0.140, 0.48, -0.795), 0.014), ((0.140, 0.24, -0.780), 0.015)], 30)
L.pair((0.140, 0.195, -0.745), (0.036, 0.040, 0.042)); L.pair((0.140, 0.180, -0.775), (0.024, 0.026, 0.022))
L.both([((0.140, 0.160, -0.732), 0.031), ((0.140, 0.085, -0.696), (0.037, 0.03, 0.040))])

EYE = Vector(H(0.0775, 0.208, 0.040)); NOSE = Vector(H(0.046, 0.578, 0.016))
def sculpt(me):
    p = coords(me); n = normals(me); ax = np.abs(p[:, 0]); P = np.stack([ax, p[:, 1], p[:, 2]], 1)
    dent = np.zeros(len(p))
    dent += 0.016*np.exp(-(np.linalg.norm((P-np.array(NOSE))/np.array((1, 1, 1)), axis=1)/0.013)**2)            # 鼻の穴
    dent += 0.010*np.exp(-(np.linalg.norm(P-np.array(EYE), axis=1)/0.020)**2)                                   # 目のくぼみ
    s = (p-np.array(POLL))@np.array(D); q = (p-np.array(POLL))@np.array(Q)
    dent += 0.006*np.exp(-((q-0.072-0.02*(0.6-s))/0.0045)**2)*ss(0.47, 0.51, s)*(ax < 0.06)                      # 口のすじ
    ear = (p[:, 1] > 2.05)*ss(0.2, 0.8, n[:, 2]*0.8+np.sign(p[:, 0])*n[:, 0]*0.5)
    dent += 0.010*ear
    # ならすだけでは出ない、筋肉の境目のくぼみ：肩の後ろ・首と肩の境・ももと腹の境
    side = ss(0.10, 0.17, ax)
    line = lambda z0, y0, k, w: np.exp(-(((p[:, 2]-z0)-(p[:, 1]-y0)*k)/w)**2)
    dent += 0.009*side*line(0.335, 1.15, 0.28, 0.035)*ss(0.86, 1.0, p[:, 1])*ss(1.45, 1.32, p[:, 1])
    dent += 0.008*side*line(0.665, 1.25, -0.55, 0.030)*ss(1.0, 1.12, p[:, 1])*ss(1.50, 1.38, p[:, 1])
    dent += 0.004*side*line(-0.335, 1.05, 0.25, 0.035)*ss(0.90, 1.0, p[:, 1])*ss(1.38, 1.25, p[:, 1])
    dent += 0.003*side*line(-0.735, 1.05, 0.10, 0.022)*ss(0.86, 0.95, p[:, 1])*ss(1.32, 1.2, p[:, 1])
    set_coords(me, p-n*dent[:, None]); smooth(me, 2)
me = A.body(L, 0.0085, 36, 30000, sculpt)
FUR = A.material("HorseCoat", 0.55); me.materials.append(FUR)

# ── 塗り分け ──
p = coords(me); n = normals(me); X, Y, Z = p.T; AX = np.abs(X)
s = (p-np.array(POLL))@np.array(D); q = (p-np.array(POLL))@np.array(Q); head = (s > -0.02)*(Z > 1.05)*(Y > 1.35)
wob = 0.02*np.sin(Z*31+X*17)+0.014*np.sin(Y*47+Z*23)
tone = 0.5+0.10*np.sin(Y*5.1+Z*3.3)*0.5+0.06*np.sin(Z*9.7+X*8.1+Y*4.0)-0.09*ss(0.4, 1, n[:, 1])*(~head)
tone += 0.10*ss(0.2, 0.9, -n[:, 1])*ss(0.75, 0.95, Y)+0.08*np.exp(-((Y-1.0)/0.12)**2-((Z+0.36)/0.16)**2)               # 腹・わきは淡い
dark = np.maximum(ss(0.70, 0.52, Y+wob)*(Z > 0), ss(0.76, 0.56, Y+wob)*(Z < 0))                                       # 足もと
dark = np.maximum(dark, 0.92*ss(0.44, 0.56, s+wob*0.5)*head)                                                          # 鼻先
dark = np.maximum(dark, 0.55*np.exp(-(np.linalg.norm((np.stack([AX, Y, Z], 1)-np.array(EYE)), axis=1)/0.034)**2))       # 目のまわり
dark = np.maximum(dark, (Y > 2.05)*np.maximum(0.75*ss(2.13, 2.19, Y), 0.8*ss(0.3, 0.9, n[:, 2]*0.8+np.sign(X)*n[:, 0]*0.5)))
dark = np.maximum(dark, 0.9*ss(-0.825, -0.865, Z)*(Y > 1.05))
nos = np.exp(-(np.linalg.norm(np.stack([AX, Y, Z], 1)-np.array(NOSE), axis=1)/0.013)**2)
mouth = np.exp(-((q-0.072-0.02*(0.6-s))/0.005)**2)*ss(0.47, 0.51, s)*head*(AX < 0.06)
tone *= (1-0.85*nos)*(1-0.7*mouth)
front = ss(0.1, 0.5, -(n@np.array(Q)))
white = head*(q < 0.05)*front*(ss(0.034, 0.024, AX+wob*0.25+0.012*ss(0.2, 0.4, s))*ss(0.10, 0.14, s)*ss(0.56, 0.50, s)+ss(0.052, 0.036, np.hypot(X, (s-0.165)*0.8)+wob*0.3))
white = np.maximum(white, ss(0.27, 0.235, Y+wob*0.6)*(Z < 0)*(X > 0))                                                 # 左の後ろ足の白
A.color(me, np.stack([tone, dark*(1-nos*0.0), np.clip(white, 0, 1)], 1))

# ── 目・ひづめ ──
A.eyes(EYE.x-0.004, EYE.y, EYE.z, 0.0265, math.radians(68), math.radians(2), (0.86, 0.56), "head", 0x17100c, lin(0x4a2410), pupil=(0.55, 0.36), tilt=math.radians(-28))
HV, HF, HC, HW = [], [], [], []
for x, z, bone_ in ((0.14, 0.604, "frontHoofL"), (-0.14, 0.604, "frontHoofR"), (0.14, -0.690, "hindHoofL"), (-0.14, -0.690, "hindHoofR")):
    rows = [(0.092, 0.040, 0.040, 0.000), (0.080, 0.046, 0.047, 0.004), (0.074, 0.043, 0.045, 0.006), (0.040, 0.050, 0.054, 0.018), (0.004, 0.057, 0.063, 0.032), (0.0, 0.055, 0.061, 0.032), (0.0, 0.001, 0.001, 0.02)]
    for r, (y, rx, rz, dz) in enumerate(rows):
        for k in range(20):
            a = 2*math.pi*k/20; back = 0.80 if math.sin(a) < 0 else 1.0
            HV.append((x+rx*math.cos(a), y, z+dz+rz*math.sin(a)*back)); HC.append(lin(0x2b2520 if r > 1 else 0x15110e)*(1.0+0.25*math.sin(y*900))); HW.append({bone_: 1.0})
    b0 = len(HV)-len(rows)*20
    for r in range(len(rows)-1):
        for k in range(20): a, b = b0+r*20+k, b0+r*20+(k+1) % 20; HF.append((a, b, b+20, a+20))
A.part("Hooves", HV, HF, A.material("HorseHoof", 0.5), HW, color=HC)

# ── たてがみ・前髪・尾（毛束） ──
rng = np.random.default_rng(7)
def nlerp(t, a, b): return a+(b-a)*t
NA = Vector((0, 0.819, 0.574)); NU = Vector((0, 0.574, -0.819))
def neck_center(t):
    P = [(1.40, 0.62), (1.68, 0.915), (1.88, 1.06), (1.975, 1.115)]; k = min(2, int(t*3)); f = t*3-k
    return Vector((0, nlerp(f, P[k][0], P[k+1][0]), nlerp(f, P[k][1], P[k+1][1])))
def neck_weight(q):
    t = max(0.0, min(1.0, (Vector((0, q.y, q.z))-Vector((0, 1.42, 0.66))).dot(NA)/0.62)); w = {}
    for b, c in (("body", -0.05), ("neck", 0.35), ("neck2", 0.80), ("head", 1.12)):
        v = max(0.0, 1-abs(t-c)/0.45)
        if v > 0: w[b] = v
    k = sum(w.values()); return {b: v/k for b, v in w.items()}
paths = []
for layer, count in ((0, 260), (1, 240)):
    for i in range(count):
        t = 0.02+0.98*(i+rng.uniform(0, 1))/count; c = neck_center(t); hit, _ = A.ray(c+NU*0.6, -NU)
        if hit is None: continue
        root = hit+Vector((rng.uniform(-0.008, 0.010), 0, 0))-NU*0.006; ln = rng.uniform(0.28, 0.42)*(0.70 if t > 0.9 else 1); pts = [root]
        side = -1 if (layer == 0 or rng.uniform() < 2) else 1; lean = rng.uniform(-0.20, 0.06); x = root.x
        for j in range(1, 8):
            u = j/7; base = root+NU*(0.016*math.sin(min(1, u*2.2)*math.pi)); y = base.y-ln*max(0, u-0.10)**1.12; z = base.z+lean*u*ln+0.012*math.sin(u*5+i)+0.03*u
            h2, _ = A.ray((side*0.6, y, z), (-side, 0, 0)); want = (abs(h2.x) if h2 else 0.02)+0.008+0.012*rng.uniform()+0.006*layer
            x = side*max(abs(x) if j > 1 else 0, min(want, 0.03+u*0.22)) if h2 else side*max(abs(x), 0.02)
            pts.append(Vector((x, y, z)))
        paths.append(pts)
hair = A.material("HorseHair", 0.6); BASE = np.array((0.5, 0.5, 0.5))
def add_locks(name, paths, width, wdir, nof, wof):
    V, F, C, UV, N, W = locks(paths, width, 0, wdir, nof, BASE, rng, wof); A.part(name, V, F, hair, W, color=C, uvs=UV, normal=N)
add_locks("Mane", paths, 0.040, lambda q, t: (NA+Vector((0, 0, 0.0))).normalized(), lambda q, t: Vector((math.copysign(1, q.x if abs(q.x) > 0.012 else -1)*min(1, t*2.5+0.1), 0.75*(1-t)+0.15, -0.25*(1-t))), neck_weight)
paths = []
for i in range(34):
    x0 = rng.uniform(-0.028, 0.028); s0 = rng.uniform(-0.03, 0.05); ln = rng.uniform(0.15, 0.25); pts = []; k = rng.uniform(-0.05, 0.05)
    for j in range(7):
        u = j/6; o = Vector(H(x0*(1+u*0.5)+k*u*u, s0+ln*u, -0.35)); h, _ = A.ray(o, Q)
        pts.append((h if h else Vector(H(x0, s0+ln*u, -0.03)))-Q*(0.006+0.012*math.sin(u*math.pi)+0.005*rng.uniform()))
    paths.append(pts)
add_locks("Forelock", paths, 0.022, lambda q, t: Vector((1, 0, 0)), lambda q, t: (-Q+Vector((q.x*6, 0.2, 0))), lambda q: {"head": 1.0})
paths = []
for i in range(230):
    a = rng.uniform(0, 2*math.pi); d0 = rng.uniform(0, 1)**1.2; f = rng.uniform(0.35, 1.0)**0.5; ln = rng.uniform(0.82, 1.14)*(1-0.15*d0)
    y0 = 1.425-0.26*d0; z0 = -0.795-0.075*math.sin(min(1, d0*1.4)*math.pi/2); pts = []
    for j in range(9):
        u = j/8; y = y0-ln*u; k = max(0, min(1, (1.42-y)/0.9)); rad = (0.030+0.050*math.sin(math.pi*min(1, k*0.9+0.08))-0.022*max(0, k-0.75)/0.25)*f
        cz = z0+(-0.900-z0)*min(1, u*3)-0.030*math.sin(k*math.pi)+0.035*k
        pts.append(Vector((math.cos(a+u*0.5)*rad*min(1, 0.6+u), y+0.012*math.sin(u*6+i), cz+math.sin(a+u*0.5)*rad*min(1, 0.6+u))))
    paths.append(pts)
def tail_weight(q):
    k = max(0.0, (1.40-q.y)/0.30); i = min(2, int(k)); f = min(1.0, k-i) if i < 2 else 0.0; nm = ("tail", "tail2", "tail3")
    return {nm[i]: 1-f, nm[min(2, i+1)]: f} if i < 2 else {"tail3": 1.0}
def out(q): v = Vector((q.x, 0, q.z+0.905)); return v.normalized() if v.length > 1e-4 else Vector((0, 0, -1))
add_locks("Tail", paths, 0.032, lambda q, t: Vector((0, 1, 0)).cross(out(q)).normalized(), lambda q, t: out(q)+Vector((0, 0.25, 0)), tail_weight)

# ── 鞍・ゼッケン・腹帯・あぶみ（体の表面をなぞって、上に重ねる） ──
def shell(name, zs, angles, lift, mat, color=None, top=None, thick=0.012, bone_="body"):
    """胴のまわり：z の並び × 角度（0 = 真上、+ が左）。lift(z, a) だけ表面から浮かせ、厚みを付ける"""
    outer = []; inner = []
    for z in zs:
        for a in angles:
            r = math.radians(a); z_ = z(a) if callable(z) else z; c = Vector((0, 1.17, z_)); d = Vector((math.sin(r), math.cos(r), 0)); h, _ = A.ray(c+d*0.9, -d)
            h = h if h else c+d*0.3; e = lift(z_, a); outer.append(h+d*(e+thick)); inner.append(h+d*(e-0.004))
    if top: outer = [top(v) for v in outer]
    R_, C_ = len(zs), len(angles); V = outer+inner; F = []; m = len(outer)
    for r in range(R_-1):
        for k in range(C_-1): a, b = r*C_+k, r*C_+k+1; F.append((a, a+C_, b+C_, b)); F.append((m+a, m+b, m+b+C_, m+a+C_))
    rim = [k for k in range(C_)]+[r*C_+C_-1 for r in range(1, R_)]+[(R_-1)*C_+k for k in range(C_-2, -1, -1)]+[r*C_ for r in range(R_-2, 0, -1)]
    for a, b in zip(rim, rim[1:]+rim[:1]): F.append((a, b, m+b, m+a))
    o = A.part(name, V, F, mat, bone_, color=[color(i // C_ / (R_-1), (i % C_)/(C_-1)) for i in range(m)]*2 if color else None)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free(); return o
span = lambda a, b, k: [a+(b-a)*i/(k-1) for i in range(k)]
LEATHER = A.material("HorseLeather", 0.42, 0x4a2814); DARKL = A.material("HorseLeatherDark", 0.5, 0x2a170c); STEEL = A.material("HorseSteel", 0.25, 0xc8ccd0, 1.0)
PAD = A.material("HorsePad", 0.95); navy, trim = lin(0x24365c), lin(0xe6e0d2)
shell("SaddlePad", span(-0.36, 0.27, 22), span(-64, 64, 41), lambda z, a: 0.008, PAD, lambda r, k: trim if min(r, 1-r) < 0.03 or min(k, 1-k) < 0.02 else navy, thick=0.014)
def flap(side):
    zs = [(lambda a, t=t: -0.10+0.30*t+0.05*math.sin(math.radians(min(90, abs(a)*1.5)))*(0.4+t)) for t in span(0, 1, 14)]
    ang = span(14, 59, 18) if side > 0 else span(-59, -14, 18)
    shell("SaddleFlap"+("L" if side > 0 else "R"), zs, ang, lambda z, a: 0.024, LEATHER, thick=0.007)
flap(1); flap(-1)
# 座面：前橋・後橋が反り上がる（座る高さは 1.565m）
rows, cols = 26, 19; V, F = [], []
for i in range(rows):
    t = i/(rows-1); z = -0.285+0.52*t
    w = 0.100+0.075*math.exp(-((t-0.18)/0.24)**2)+0.022*math.exp(-((t-0.95)/0.10)**2)
    if t < 0.10: w *= math.sqrt(1-((0.10-t)/0.10)**2*0.85)
    if t > 0.93: w *= math.sqrt(1-((t-0.93)/0.07)**2*0.7)
    h = 1.563+0.085*ss(0.32, 0.0, t)+0.075*ss(0.70, 0.97, t)
    for k in range(cols):
        u = k/(cols-1)*2-1; V.append(Vector((u*w, h-(0.030+0.055*t)*abs(u)**2.6-0.010*math.exp(-(u/0.16)**2)*(0.2 < t < 0.75), z)))
m = len(V)
for v in list(V):
    hit, _ = A.ray((v.x, 1.9, v.z), (0, -1, 0)); V.append(Vector((v.x*0.93, min(v.y-0.012, (hit.y if hit else 1.45)+0.018), v.z)))
for i in range(rows-1):
    for k in range(cols-1): a = i*cols+k; F.append((a, a+cols, a+cols+1, a+1)); F.append((m+a, m+a+1, m+a+cols+1, m+a+cols))
rim = [k for k in range(cols)]+[r*cols+cols-1 for r in range(1, rows)]+[(rows-1)*cols+k for k in range(cols-2, -1, -1)]+[r*cols for r in range(rows-2, 0, -1)]
for a, b in zip(rim, rim[1:]+rim[:1]): F.append((a, b, m+b, m+a))
A.part("SaddleSeat", V, F, LEATHER, "body")
shell("SaddleGirth", span(0.10, 0.19, 5), span(56, 304, 60), lambda z, a: 0.004, DARKL, thick=0.007)
for sd, nm in ((1, "L"), (-1, "R")):
    c = Vector((sd*0.335, 0.985, 0.062)); V, F = [], []           # あぶみの金具
    ring = [(math.cos(t)*0.062, math.sin(t)*0.075) if math.sin(t) > -0.55 else (math.cos(t)*0.064, -0.045) for t in span(0, 2*math.pi, 29)[:-1]]
    for i, (dz, dy) in enumerate(ring):
        o_ = Vector((0, dy, dz)).normalized(); wd = 0.018 if dy < -0.04 else 0.006
        for j in range(6): a = 2*math.pi*j/6; V.append(c+Vector((math.cos(a)*wd, dy, dz))+o_*math.sin(a)*0.005)
    for i in range(28):
        for j in range(6): F.append((i*6+j, i*6+(j+1) % 6, ((i+1) % 28)*6+(j+1) % 6, ((i+1) % 28)*6+j))
    A.part("SaddleIron"+nm, V, F, STEEL, "body")
# 頭絡：顔の表面をなぞる帯
def strap(name, pts, width, closed=False, mat=LEATHER, bone_="head"):
    """pts … [(表面の点, 法線)]"""
    V, F = [], []; k = len(pts)
    for i in range(k):
        a = pts[(i-1) % k][0] if closed or i else pts[0][0]; b = pts[(i+1) % k][0] if closed or i < k-1 else pts[-1][0]
        t = (b-a).normalized(); nn = pts[i][1]; nn = (nn-t*nn.dot(t)).normalized(); w = t.cross(nn)*width/2
        V += [pts[i][0]-w-nn*0.002, pts[i][0]-w+nn*0.005, pts[i][0]+w+nn*0.005, pts[i][0]+w-nn*0.002]
    for i in range(k if closed else k-1):
        j = (i+1) % k
        for e in range(4): F.append((i*4+e, i*4+(e+1) % 4, j*4+(e+1) % 4, j*4+e))
    A.part(name, V, F, mat, bone_)
for sd, nm in ((1, "L"), (-1, "R")):          # あぶみ革：座面の下から、あおりの上を通って、あぶみまで
    line_ = []
    for i in range(16):
        y = 1.500-(1.500-1.058)*i/15; h, _ = A.ray((sd*0.9, y, 0.062), (-sd, 0, 0)); x = abs(h.x) if h else 0.2; line_.append(max(x+0.036, line_[-1] if line_ else 0))
    for i in range(16): line_[i] = line_[i]+(0.335-line_[i])*max(0, (i-9)/6)**1.5 if i > 9 else line_[i]
    strap("SaddleLeather"+nm, [(Vector((sd*x, 1.500-(1.500-1.058)*i/15, 0.062)), Vector((sd, 0.4 if i < 6 else 0.05, 0))) for i, x in enumerate(line_)], 0.030, mat=DARKL, bone_="body")
def head_ring(s_, tilt=0, k=44, q0=0.06):
    r = []
    for i in range(k):
        a = 2*math.pi*i/k; d = Vector((math.sin(a), 0, 0))-Q*math.cos(a)+D*(tilt*math.cos(a)); d.normalize(); c = Vector(H(0, s_, q0)); h, _ = A.ray(c+d*0.35, -d)
        r.append((h if h else c+d*0.07, d))
    return r
strap("HalterNose", head_ring(0.375, 0.0), 0.022, True)
strap("HalterThroat", head_ring(0.095, -0.55, q0=0.10), 0.018, True)
for sd, nm in ((1, "L"), (-1, "R")):
    line_ = []
    for i in range(16):
        t = i/15; c = Vector(H(0, 0.375-0.33*t, 0.085-0.01*t)); h, nn = A.ray(c+Vector((sd*0.3, 0, 0)), (-sd, 0, 0)); line_.append((h if h else c+Vector((sd*0.07, 0, 0)), Vector((sd, 0, 0))))
    strap("HalterCheek"+nm, line_, 0.018)
    c = line_[0][0]+Vector((sd*0.008, 0, 0)); V, F = [], []
    for i in range(20):
        a = 2*math.pi*i/20
        for j in range(6): b = 2*math.pi*j/6; r_ = 0.019+0.0035*math.cos(b); V.append(c+D*math.cos(a)*r_+Q*math.sin(a)*r_+Vector((math.sin(b)*0.0035, 0, 0)))
    for i in range(20):
        for j in range(6): F.append((i*6+j, i*6+(j+1) % 6, ((i+1) % 20)*6+(j+1) % 6, ((i+1) % 20)*6+j))
    A.part("HalterRing"+nm, V, F, A.material("HorseBrass", 0.3, 0xc9a04a, 1.0), "head")

# ── 骨 ──
bones = [("body", (0, 1.25, -0.30), (0, 1.28, 0.45), None), ("neck", (0, 1.35, 0.72), (0, 1.66, 0.93), "body"), ("neck2", (0, 1.66, 0.93), (0, 1.97, 1.14), "neck"),
         ("head", (0, 1.97, 1.14), (0, 1.60, 1.50), "neck2"), ("tail", (0, 1.39, -0.785), (0, 1.12, -0.880), "body"), ("tail2", (0, 1.12, -0.880), (0, 0.84, -0.905), "tail"), ("tail3", (0, 0.84, -0.905), (0, 0.50, -0.89), "tail2")]
for sd, nm in ((1, "L"), (-1, "R")):
    bones += [("ear"+nm, (sd*0.048, 2.04, 1.12), (sd*0.074, 2.18, 1.14), "head"),
              ("frontUpper"+nm, (sd*0.145, 1.02, 0.52), (sd*0.14, 0.515, 0.555), "body"), ("frontLower"+nm, (sd*0.14, 0.515, 0.555), (sd*0.14, 0.195, 0.548), "frontUpper"+nm), ("frontHoof"+nm, (sd*0.14, 0.195, 0.548), (sd*0.14, 0.02, 0.63), "frontLower"+nm),
              ("hindUpper"+nm, (sd*0.15, 1.12, -0.58), (sd*0.155, 0.90, -0.46), "body"), ("hindShank"+nm, (sd*0.155, 0.90, -0.46), (sd*0.14, 0.555, -0.755), "hindUpper"+nm),
              ("hindLower"+nm, (sd*0.14, 0.555, -0.755), (sd*0.14, 0.195, -0.745), "hindShank"+nm), ("hindHoof"+nm, (sd*0.14, 0.195, -0.745), (sd*0.14, 0.02, -0.665), "hindLower"+nm)]
A.rig(bones)
A.export(os.path.join(ROOT, "models", "horse.glb"), os.path.join(HERE, "horse.blend"))
