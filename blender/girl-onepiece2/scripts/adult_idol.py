# 白いワンピースの子（20 歳の大人の女性）を、80 年代のステージ風に仕上げる。顔の形と比率は変えない（化粧と髪だけ）。特定の人には似せない
#   blender -b --factory-startup -P adult_idol.py -- <adult_face.py を掛けた.vrm> <出力.vrm>
import sys, os, json, struct, tempfile
import numpy as np, bpy
K = dict(
    light=.08, tint=(255, 238, 230),                     # 肌を明るくする割合と、寄せる色（体と顔に同じだけ）
    blush=.26, pink=(240, 128, 138), at=(.0470, 1.4490), size=(.0250, .0105), slope=.55,      # 頬紅：強さ・色・中心（x・y）・長さと幅・こめかみへ上がる傾き
    lid=.12, shadow=(226, 140, 140),                     # 上まぶたの色
    gloss=.86,                                           # 肌のざらつきの倍率（小さいほどつやが出る）
    iris=1.35,                                           # 瞳の明るさ
)
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1)); unit = lambda v: v/(np.linalg.norm(v, axis=1, keepdims=True)+1e-12)
src, dst = sys.argv[sys.argv.index("--")+1:][:2]; raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); ORG = raw[28+jl:]; BIN = bytearray(ORG); tmp = tempfile.mkdtemp()
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
mat = {m["name"]: m for m in J["materials"]}; prims = lambda n: [p for m in J["meshes"] for p in m["primitives"] if J["materials"][p["material"]]["name"] == n]


def get(i):
    a = J["accessors"][i]; b = J["bufferViews"][a["bufferView"]]; d = np.dtype(DT[a["componentType"]]); c = NC[a["type"]]
    return np.ndarray((a["count"], c), d, ORG, b.get("byteOffset", 0)+a.get("byteOffset", 0), (b.get("byteStride", c*d.itemsize), d.itemsize)).copy()


def blob(b, **k):
    BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(b), **k}); BIN.extend(b); return len(J["bufferViews"])-1


def add(x):
    x = np.ascontiguousarray(x, np.float32); J["accessors"].append({"bufferView": blob(x.tobytes(), target=34962), "componentType": 5126, "count": len(x), "type": "VEC3", "min": x.min(0).tolist(), "max": x.max(0).tolist()}); return len(J["accessors"])-1


def picture(t):
    im = J["images"][J["textures"][t["index"]]["source"]]; b = J["bufferViews"][im["bufferView"]]; o = b.get("byteOffset", 0); p = os.path.join(tmp, "in%d.%s" % (t["index"], im["mimeType"].split("/")[1])); open(p, "wb").write(ORG[o:o+b["byteLength"]])
    g = bpy.data.images.load(p); g.colorspace_settings.name = "Non-Color"; w, h = g.size; a = np.empty(w*h*4, np.float32); g.pixels.foreach_get(a); return im, a.reshape(h, w, 4)[::-1].copy()


def write(im, a, kind="JPEG"):
    h, w = a.shape[:2]; g = bpy.data.images.new("o", w, h, alpha=kind == "PNG"); g.alpha_mode = "CHANNEL_PACKED"; g.colorspace_settings.name = "Non-Color"; g.pixels.foreach_set(np.ascontiguousarray(np.clip(a[::-1], 0, 1), np.float32).ravel()); p = os.path.join(tmp, "out.jpg"); g.filepath_raw = p; g.file_format = kind; g.save(quality=93)
    im["bufferView"] = blob(open(p, "rb").read()); im["mimeType"] = "image/"+kind.lower()


def paint(m, value, size):
    """頂点ごとの値を、その素材の画像の上へ塗りひろげる"""
    M = np.zeros((size, size), np.float32)
    for p in prims(m):
        P = get(p["attributes"]["POSITION"]).astype(float); U = get(p["attributes"]["TEXCOORD_0"]).astype(float)*size; w = value(P); I = get(p["indices"]).reshape(-1, 3).astype(int)
        for t in I[w[I].max(1) > 1e-3]:
            q = U[t]; lo, hi = np.floor(q.min(0)-1).astype(int), np.ceil(q.max(0)+1).astype(int); X, Y = np.meshgrid(np.arange(lo[0], hi[0]+1), np.arange(lo[1], hi[1]+1)); a, b = q[1]-q[0], q[2]-q[0]; d = a[0]*b[1]-a[1]*b[0]
            if abs(d) < 1e-9: continue
            x, y = X+.5-q[0, 0], Y+.5-q[0, 1]; u = (x*b[1]-y*b[0])/d; v = (a[0]*y-a[1]*x)/d; g = 1/max(np.sqrt(abs(d)), 1); ok = (u > -g) & (v > -g) & (u+v < 1+g) & (X >= 0) & (Y >= 0) & (X < size) & (Y < size); np.maximum.at(M, (Y[ok], X[ok]), np.clip(w[t[0]]*(1-u-v)+w[t[1]]*u+w[t[2]]*v, 0, 1)[ok])
    return M[..., None]


# 1. 肌：体と顔を同じだけ明るくし、頬紅と上まぶたの色をのせる
def blush(P):
    ax = np.abs(P[:, 0]); a, b = ax-K["at"][0], P[:, 1]-K["at"][1]; n = np.hypot(1, K["slope"]); u, v = (a+b*K["slope"])/n, (b-a*K["slope"])/n; return K["blush"]*np.exp(-(u/K["size"][0])**2-(v/K["size"][1])**2)*ss((P[:, 2]-.08)/.03)*ss((ax-.020)/.012)


def lid(P): ax = np.abs(P[:, 0]); return K["lid"]*np.exp(-((ax-.036)/.014)**2-((P[:, 1]-1.4865)/.0045)**2)*ss((P[:, 2]-.10)/.03)


c255 = lambda c: np.array(c, np.float32)/255
for m in ("X_Skin", "X_Face"):
    q = mat[m]["pbrMetallicRoughness"]; im, a = picture(q["baseColorTexture"]); c = a[..., :3]; dark = ss((c.min(-1, keepdims=True)-.35)/.25)      # まつ毛の線などの濃い所は残す
    c += (c255(K["tint"])-c)*K["light"]*dark
    for f, col in ((lid, K["shadow"]), (blush, K["pink"])): c += (c255(col)-c)*paint(m, f, a.shape[0])*dark
    write(im, a); q["roughnessFactor"] = q.get("roughnessFactor", 1)*1.0; im, a = picture(q["metallicRoughnessTexture"]); a[..., 1] *= K["gloss"]; write(im, a)
# 2. 瞳：明るくし、下の側に小さな光を足す
im, a = picture(mat["X_Eye"]["pbrMetallicRoughness"]["baseColorTexture"]); c = a[..., :3]; S = a.shape[0]; sat = ss(((c.max(-1)-c.min(-1))-.10)/.12)[..., None]; c *= 1+(K["iris"]-1)*sat; Y, X = np.mgrid[:S, :S]; brown = sat[..., 0] > .5
for half in (X < S/2, X >= S/2):
    o = brown & half; x0, x1, y0, y1 = X[o].min(), X[o].max(), Y[o].min(), Y[o].max(); cx, cy, rx, ry = (x0+x1)/2, (y0+y1)/2, (x1-x0)/2, (y1-y0)/2; d = np.array([.13*rx*(1 if cx < S/2 else -1), .48*ry])      # 左右の絵は鏡写し
    e = np.hypot((X-cx-d[0])/(rx*.17), (Y-cy-d[1])/(ry*.17)); c += (1-c)*(.85*(1-ss((e-.7)/.5)))[..., None]; print("瞳", cx, cy, rx, ry, "光のずれ", d.round(1))
write(im, a)


# 3. 髪：聖子ちゃんカット。元の髪は使わず、頭を包む下地と、重ねる毛束で作り直す
#   前髪は眉を隠し、横は目の横から後ろへ流して段ごとに毛先を外へはねさせ、首もとで細くする
im, a = picture(mat["X_Hair_M"]["pbrMetallicRoughness"]["baseColorTexture"]); l = a[..., :3].mean(-1, keepdims=True); l = ss((l-.17)/.26); v = ss((np.linspace(0, 1, a.shape[0])[:, None, None]-.12)/.50); a[..., :3] = (c255((32, 22, 17))*(1-v)+c255((54, 36, 26))*v)*(1-l)+(c255((102, 75, 60))*(1-v)+c255((150, 108, 82))*v)*l; write(im, a, "PNG")      # 色：黒に近い焦げ茶
q = mat["X_Hair_M"]["pbrMetallicRoughness"]; im, a = picture(q["metallicRoughnessTexture"]); a[..., 1] *= .90; write(im, a)      # つや
H = dict(
    c=(0, 1.500, .090), r=(.0930, .0975, .1025), back=.0860,         # 髪の土台の楕円体：中心と半径
    bang=dict(n=66, half=35, y=1.4872, round=.0020, sweep=7, width=.0150),      # 前髪：束の数・左右の広さ（度）・毛先の高さ・端の下がり・外への流れ
    round=([1.355, 1.368, 1.388, 1.415, 1.445, 1.475, 1.505, 1.540, 1.575, 1.600], [-.032, -.018, .002, .019, .026, .028, .028, .026, .019, .008]),      # 高さごとの、横へのふくらみ（m）。頬の高さがいちばん広く、首へ向かって丸く閉じる
    tier=((88, 44, 1.372, 1.384, .003), (84, 44, 1.400, 1.414, .007), (80, 46, 1.416, 1.432, .009), (66, 50, 1.434, 1.452, .0105)),      # 段：束の数・いちばん前の角度・毛先の高さ（下と上）・重なりの浮き
    seed=8,
)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
rnd = np.random.default_rng(H["seed"]); C, R = np.array(H["c"]), np.array(H["r"]); vs, fs, vn, base = [], [], [], 0
for m in ("X_Skin", "X_Face"):
    for p in prims(m): q = get(p["attributes"]["POSITION"]); i = get(p["indices"]).reshape(-1, 3).astype(int); i = i[q[i][:, :, 1].min(1) > 1.25]; vs += q.tolist(); fs += (i+base).tolist(); base += len(q); vn += get(p["attributes"]["NORMAL"]).tolist()
tree = BVHTree.FromPolygons(vs, fs); nz = lambda v: v/(np.linalg.norm(v)+1e-12); step = lambda t: float(ss(t))


def out_dir(th, ph): th, ph = np.radians(th), np.radians(ph); return np.array([np.sin(ph)*np.sin(th), np.cos(ph), np.sin(ph)*np.cos(th)])      # th：正面から左へ、ph：てっぺんから


def dome(th, ph, extra=0.):
    d = out_dir(th, ph); e = d/np.sqrt(((d/[R[0], R[1], R[2] if d[2] > 0 else H["back"]])**2).sum()); return C+e+d*(extra+.0075*step((72-ph)/50))


def off_skin(p, gap):
    q, n, _, dist = tree.find_nearest(Vector(p)); q, n = np.array(q), np.array(n); return q+n*gap if (p-q)@n < 0 or dist < gap else p


def even(pts, n):
    pts = np.array(pts); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; s = np.linspace(0, L[-1], n); return np.stack([np.interp(s, L, pts[:, c]) for c in range(3)], 1)


def curl(p, d, back, r, ang, n=8): a = np.radians(ang)*np.arange(1, n+1)/n; back = nz(back-d*(back@d)); return [p+back*r+(-back*np.cos(x)+d*np.sin(x))*r for x in a]      # 向き d のまま、back の側へなめらかに巻く


locks = []
side_r = lambda th: 1/np.hypot(np.sin(np.radians(th))/R[0], np.cos(np.radians(th))/(R[2] if np.cos(np.radians(th)) > 0 else H["back"])); puff = lambda y: float(np.interp(y, *H["round"])); ring = lambda th, r, y: np.array([C[0]+np.sin(np.radians(th))*r, y, C[2]+np.cos(np.radians(th))*r])


def lay(pts, n, width, mode, thick, it=3):
    pts = even(pts, n)
    for _ in range(it): pts[1:-1] += .5*((pts[:-2]+pts[2:])/2-pts[1:-1])
    locks.append((pts, width, mode, thick))


def crown(s, th0, ph, la):
    """つむじから放射状に広がる。根元が少し立ち上がる"""
    p0 = 10*max(0, 1-th0/100); a, b = out_dir(s*2, max(p0, .8)), out_dir(s*th0, ph); pts = []
    for k in range(9): d = nz(a*(1-k/8)+b*k/8); pts.append(dome(np.degrees(np.arctan2(d[0], d[2])), np.degrees(np.arccos(np.clip(d[1], -1, 1))), .004+(la-.004)*step(k/4)+.0015*np.sin(np.pi*min(1, k/6))*(p0 > 0)))
    return pts

# 横と後ろの土台：丸い輪郭に沿って下り、毛先は首の方へ丸く入る
for s in (1, -1):
    for la, n in ((.000, 30), (.005, 30)):
        for i in range(n):
            th0 = 66+114*(i+.5*(la > 0))/n+rnd.uniform(-1, 1); lo = 1.376+rnd.uniform(-.013, .013)*(1-.75*step((th0-100)/25))+la; pts = crown(s, th0, 78, la); y0 = pts[-1][1]; r0 = np.hypot(pts[-1][0]-C[0], pts[-1][2]-C[2])
            for q in np.linspace(.08, 1, 13): y = y0+(lo-y0)*q; th = th0+(12*q*q if th0 < 150 else 0); pts.append(ring(s*th, r0+(side_r(th)+la+puff(y)*(1-.50*step((th-105)/55))-.004-(.024+.012*step((th-110)/30))*step((q-.62)/.38)-r0)*step(q*4), y))
            lay(pts, 24, .034, "under", .005)
# 耳を隠す毛束：こめかみから頬に沿って下り、あごの高さで後ろへ流れる
for s in (1, -1):
    for i in range(22):
        th0 = 50+46*i/21+rnd.uniform(-1, 1); lo = 1.396+rnd.uniform(-.013, .013); la = .004+.002*(i % 3); pts = crown(s, th0, 75, .004); top = pts[-1]; r = np.hypot(top[0]-C[0], top[2]-C[2])
        for q in np.linspace(.08, 1, 13):
            y = top[1]+(lo-top[1])*q; th = th0+34*step((q-.55)/.45); e = ring(s*th, 1, 0)-C*[1, 0, 1]; h = tree.ray_cast(Vector(C*[1, 0, 1]+e*.3+[0, y, 0]), Vector(-e))[0]; g = np.hypot(h[0]-C[0], h[2]-C[2]) if h else 0
            r = max(g+.007+la, r-.0035, np.interp(th0, [50, 57, 70, 92], [0, .080, .090, .099])/max(abs(e[0]), .5)*(1 if y > 1.44 else .96)); pts.append(ring(s*th, r, y))
        lay(pts, 24, .026, "under", .004, 2)
# 前髪：つむじから下りて眉を隠す。端へ行くほど外へ流れて、横の流れにつながる
B = H["bang"]; fore = lambda th, y: side_r(th)*np.sqrt(max(0, 1-(max(0, y-C[1])/(R[1]+.004))**2))
for i in range(B["n"]):
    a = -1+2*((i*.618) % 1); g = np.random.default_rng(300+int((a+1)*9)); th1 = a*B["half"]+rnd.uniform(-1, 1); y1 = B["y"]-B["round"]*a*a+g.uniform(-.0035, .0035)+rnd.uniform(-.0015, .0015); la = .005+.004*(i % 4)/3; pts = crown(1 if th1 > 0 else -1, abs(th1), 48, la); yt = pts[-1][1]
    for q in np.linspace(.07, 1, 13): y = yt+(y1-yt)*q; th = th1+B["sweep"]*(a+.15)*q**2; pts.append(ring(th, fore(th, y)+la+.0095*np.sin(np.pi*min(1, q*.88))-.004*step((q-.8)/.2), y))
    lay(pts, 22, B["width"]*rnd.uniform(.7, 1.15), "bang", .0024, 2)
# 前髪の脇から、目の横を通って後ろへ流れる羽のような髪。毛先は外へはねる
for s in (1, -1):
    for i in range(64):
        u = (i*.618) % 1; v = i/63; g = np.random.default_rng(700+i//5+(90 if s < 0 else 0)); th0 = 20+30*u; la = .006+.005*v; ye = 1.450-.036*(1-v)+.016*(1-u)+g.uniform(-.006, .006); T = (54-10*u)*g.uniform(.9, 1.15); fl = g.uniform(-.004, .003); pts = crown(s, th0, 46, la); yt = pts[-1][1]
        for q in np.linspace(.05, 1, 18):
            y = yt+(ye-yt)*(1-(1-q)**1.35); th = th0+T*step((1.516-y)/.078)+12*q**4
            pts.append(ring(s*th, fore(th, y)+la+.005*np.sin(np.pi*min(1, q*1.3))+puff(y)*step((th-26)/38)+fl*step((q-.72)/.28), y))
        lay(pts, 24, rnd.uniform(.010, .0165), "wing", .0028, 3)
    for k in range(3): z = .099+.007*k; lay([np.array([s*x, y, z]) for x, y in ((.084, 1.535), (.0845, 1.510), (.0835, 1.485), (.0815, 1.460), (.0790, 1.435), (.0770, 1.410), (.0780, 1.390))], 18, .020, "front", .002, 1)      # 耳たぶを正面から隠す
# 段を入れた髪：つむじから毛先まで一本でつながる長い束。顔のきわで外へふくらみ、斜め後ろへ下りて、毛先は内へ収まる


def fall(s, th0, ye, la, turn, wave, ph, tip, width, thick, start=46, edge=None):
    pts = crown(s, th0, start, la); top = pts[-1]; r0 = np.hypot(top[0]-C[0], top[2]-C[2]); edge = edge or max(th0, 48+.10*th0)
    for q in np.linspace(.06, 1, 17):
        y = top[1]+(ye-top[1])*(1-(1-q)**1.45); th = th0+(edge-th0)*step((1.558-y)/.060)+turn*q**1.7
        r = side_r(th)*np.sqrt(max(0, 1-(max(0, y-C[1])/(R[1]+.004))**2))+la+puff(y)*(1-.45*step((th-105)/55))+wave*np.sin(2*np.pi*(1.25*q+ph))*step(q*3)-tip*step((q-.72)/.28); pts.append(ring(s*th, r0+(r-r0)*step(q*2.2), y))
    lay(pts, 20, width, "wing", thick, 3)


for s in (1, -1):
    for ti, (n, a0, y0, y1, la) in enumerate(H["tier"]):
        for i in range(n):
            g = np.random.default_rng(1000*ti+i//4+(500 if s < 0 else 0)); th0 = a0+(176-a0)*(i+rnd.uniform(-.4, .4)+.5)/n; front = 1-step((th0-60)/90); back = step((th0-98)/22)
            fall(s, th0, y0+(y1-y0)*(.5+(g.uniform()-.5)*(1-.6*back))+rnd.uniform(-.005, .005)*(1-.7*back), la+rnd.uniform(-.001, .002), (40*front-(0 if ti == 0 else 40)*step((th0-112)/40))*g.uniform(.90, 1.10)+rnd.uniform(-1.5, 1.5), .0030*g.uniform(.5, 1.2), g.uniform(-.08, .08), (.034 if ti == 0 else (.002-.003*front)*(1-back)+.011*back)*g.uniform(.6, 1.2), rnd.uniform(.012, .0195), .0032)
    # 前髪と横をつなぐ束：前髪の端から、こめかみを越えて斜め後ろへ流れる
    for i in range(30):
        u = i/29; fall(s, 22+36*u, 1.484-.050*u**1.2+rnd.uniform(-.005, .005), .007+.0015*(i % 3), 20*rnd.uniform(.7, 1.2), .002, 0, .004, rnd.uniform(.013, .019), .0038, 48, 30+40*u)
    # 後れ毛：細い束を少しだけ浮かせて、輪郭と面をやわらかくする
    for i in range(36):
        th0 = 30+82*((i*.618) % 1); front = 1-step((th0-60)/90); fall(s, th0, 1.385+.110*rnd.uniform(), .013+rnd.uniform(0, .004), (34*front-34*step((th0-112)/40))*rnd.uniform(.8, 1.2), .005*rnd.uniform(.4, 1.2), rnd.uniform(-.2, .2), rnd.uniform(-.002, .008), rnd.uniform(.005, .010), .002)
VP, VN, VU, VI = [], [], [], []; nv = 0


def sheet(P, N, U, close=False):
    """縦 × 横に並んだ点を面にする。表が N の側を向くようにそろえる"""
    global nv
    h, w = P.shape[:2]; i = (np.arange(h-1)[:, None]*w+np.arange(w-1)).ravel(); T = np.concatenate([np.stack([i, i+w, i+w+1], 1), np.stack([i, i+w+1, i+1], 1)]); p, n = P.reshape(-1, 3), N.reshape(-1, 3); f = np.cross(p[T[:, 1]]-p[T[:, 0]], p[T[:, 2]]-p[T[:, 0]]); bad = (f*n[T].sum(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]
    VP.append(p); VN.append(n); VU.append(U.reshape(-1, 2)); VI.append(T+nv); nv += len(p)



for li, (pts, width, mode, thick) in enumerate(locks):
    ac = np.linspace(-1, 1, 3 if mode == "under" or width < .021 else 5); n = len(pts); pts = np.array([off_skin(p, .0065+.002*(li % 3)) for p in pts])
    for _ in range(2): pts[1:-1] += .5*((pts[:-2]+pts[2:])/2-pts[1:-1])
    T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); S = None; P, N = np.zeros((n, len(ac), 3)), np.zeros((n, len(ac), 3)); tt = np.linspace(0, 1, n)
    tilt = (.05 if mode == "bang" else .10)*np.clip(-pts[n//2][0]/.03, -1, 1)      # 前の毛束が後ろの毛束へ、左右対称にかぶさる向き
    for j in range(n):
        if S is None: S = nz(np.cross(T[j], (pts[min(n-1, 6)]-C)))
        o = np.array([.25*np.sign(pts[j][0]), 0, 1.]) if mode == "front" else (pts[j]-C)*[1, .3+.7*step((pts[j][1]-C[1])/.03), 1]; S1 = nz(np.cross(T[j], o)) if j < n*.60 or mode == "wing" else S; S = nz(S1-T[j]*(S1@T[j])); nn = nz(np.cross(S, T[j])); tp = tt[j]; w = width*(.35+.65*step(tp*5))*(1-.88*step((tp-.58)/.44)) if mode != "bang" else width*(.35+.65*step(tp*4))*(1-.90*step((tp-.60)/.40))
        P[j] = pts[j]+S*(ac[:, None]*w/2)+nn*(ac[:, None]*w*tilt+(1-ac[:, None]**2)*thick*min(1, w/width)**1.3); N[j] = unit(nn+S*(ac[:, None]*.55))
    u0, du = (rnd.uniform(.23, .88), .075) if mode != "wing" else (rnd.uniform(.005, .125), .070); U = np.stack(np.broadcast_arrays(u0+du*(ac+1)/2, (.04+(.935 if mode != "wing" else .900)*tt)[:, None]), -1); sheet(P, N, U)
# 下地：頭にぴったり沿い、横と後ろは首の後ろまで下りる。毛束のすき間から地肌が見えないようにする
ths = np.linspace(-180, 180, 73); low = np.interp(np.abs(ths), [0, 10, 22, 40, 56, 70, 84, 110, 180], [1.530, 1.529, 1.525, 1.520, 1.512, 1.470, 1.402, 1.388, 1.378]); G = np.zeros((22, 73, 3))
for k, th in enumerate(ths):
    e = out_dir(th, 90)
    for j in range(22):
        ph = 90*min(1, j/11); p = dome(th, ph, -.004)
        if low[k] >= C[1]: p = dome(th, np.degrees(np.arccos(np.clip((low[k]-C[1])/R[1], -1, 1)))*j/21, -.004)
        if j > 11 and low[k] < C[1]: q = (j-11)/10; p = dome(th, 90, -.004); p = p-e*(.014*q*q); p[1] = C[1]+(low[k]-C[1])*q
        G[j, k] = off_skin(p, .0045) if abs(th) > 50 or p[1] > 1.505 else p
NG = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1)); NG = np.where((NG*(G-C)).sum(-1, keepdims=True) < 0, -NG, NG); NG = NG/(np.linalg.norm(NG, axis=-1, keepdims=True)+1e-12); NG[0] = [0, 1, 0]
sheet(G, NG, np.stack(np.broadcast_arrays(.25+.70*np.abs(ths)[None]/180, np.linspace(.05, .975, 22)[:, None]), -1))
P, N, U, I = np.concatenate(VP), unit(np.concatenate(VN)), np.concatenate(VU), np.concatenate(VI)
node = next(n for n in J["nodes"] if n["name"] == "X_Hair"); mesh = J["meshes"][node["mesh"]]; old = mesh["primitives"]
hj = J["skins"][node["skin"]]["joints"].index(J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"]); HJ, HW = np.zeros((len(P), 4), np.uint16), np.zeros((len(P), 4), np.float32); HJ[:, 0] = hj; HW[:, 0] = 1      # いったん全部を頭の骨へ。横と後ろの揺れは、次の blender/common/hair_sway.py（bob）が付ける


def raw_add(x, ty, ct, tgt):
    x = np.ascontiguousarray(x); J["accessors"].append({"bufferView": blob(x.tobytes(), target=tgt), "componentType": ct, "count": x.size if ty == "SCALAR" else len(x), "type": ty}); return len(J["accessors"])-1


mesh["primitives"] = [{"attributes": {"POSITION": add(P), "NORMAL": add(N), "TEXCOORD_0": raw_add(U.astype(np.float32), "VEC2", 5126, 34962), "JOINTS_0": raw_add(HJ, "VEC4", 5123, 34962), "WEIGHTS_0": raw_add(HW, "VEC4", 5126, 34962)}, "indices": raw_add(I.astype(np.uint32).ravel(), "SCALAR", 5125, 34963), "material": old[0]["material"]}]
print("髪 毛束", len(locks), "三角形", len(I), "範囲", P.min(0).round(3), P.max(0).round(3))
# 耳が見えないか：正面から真横・後ろまで、上下の向きも変えて、髪にさえぎられない耳の点を数える
ear = np.array(vs); k = (np.abs(ear[:, 0]) > .0775) & (ear[:, 1] > 1.435) & (ear[:, 1] < 1.525) & (ear[:, 2] < .135); ear, en = ear[k], np.array(vn)[k]; ht = BVHTree.FromPolygons(P.tolist(), I.tolist()); bad = []
for up in (-20, 0, 20):
    for th in range(-150, 151, 15):
        d = out_dir(th, 90-up); see = [q for q, m in zip(ear, en) if m@d > .05 and tree.ray_cast(Vector(q+d*.0006), Vector(d))[0] is None]; n = sum(ht.ray_cast(Vector(q), Vector(d))[0] is None for q in see)
        if n: bad.append((th, up, n, len(see), np.mean([q for q in see if ht.ray_cast(Vector(q), Vector(d))[0] is None], 0).round(3).tolist()))
print("耳 点", len(ear), "範囲", ear.min(0).round(3), ear.max(0).round(3), "髪で隠れない向き（横・上下・見える点・全体）", bad)
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", dst)