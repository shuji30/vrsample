# 完成した VRM の顔の仕上げ直し。元は必ず控えを使う（二度掛けすると、直しが 2 倍かかる）。このあと slim_vrm.py で軽くする
#   python -I blender/common/refine_face.py knit blender/girl-knit/export/girl-knit-before-nose.vrm <出力.vrm>
#   python -I blender/common/refine_face.py swim blender/girl-swim/export/girl-swim-before-corner.vrm <出力.vrm>
#   knit：鼻先を丸く、小鼻のふくらみ、まぶたを奥へ、こめかみを細く、下唇の上のふちと口角、唇の輪郭の色   swim：目尻から上へ伸びる筋、下唇の左右の黒い跡
#   形は「位置の関数」で動かし、表情で動いたあとの形にも同じ式を掛ける
import sys, json, struct, importlib.util
from pathlib import Path
import numpy as np
who, src, dst = sys.argv[1:4]
K = dict(
    lid=(.0016, .115), bridge=.0016,          # まぶたを奥へ下げる量（m）と、外側ほど深くする割合。鼻の付け根を高くする量
    temple=.085,                              # こめかみ・額の横を細くする割合（髪もいっしょに動かす）
    ala=(.0027, .0006), tip=(.0020, 10),       # 小鼻のふくらみ（前へ、横へ）、鼻先（低くする量、丸くならす回数）
    shelf=(.0004, .0012), corner=.0006,       # 下唇の上のふちの、台形の角を下げる量（下へ、奥へ）、口角を上げる量
)
C, ITER = (.0545, 1.5330, .0190, .0220), 40   # 水着の子の目尻の外：ならす範囲の中心（x・y）と半径、回数
MOUTH = 1.4910                                # ニットの子の、唇の合わせ目の高さ（まん中）
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1)); unit = lambda v: v/(np.linalg.norm(v, axis=1, keepdims=True)+1e-12)
raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); ORG = raw[28+jl:]
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def view(v, off, ct, c, n):
    b = J["bufferViews"][v]; d = np.dtype(DT[ct]); return np.ndarray((n, c), d, ORG, b.get("byteOffset", 0)+off, (b.get("byteStride", c*d.itemsize), d.itemsize)).copy()


def get(i):
    a = J["accessors"][i]; c = NC[a["type"]]; o = view(a["bufferView"], a.get("byteOffset", 0), a["componentType"], c, a["count"]) if "bufferView" in a else np.zeros((a["count"], c), DT[a["componentType"]])
    if "sparse" in a: s = a["sparse"]; k = view(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), s["indices"]["componentType"], 1, s["count"]).ravel(); o[k] = view(s["values"]["bufferView"], s["values"].get("byteOffset", 0), a["componentType"], c, s["count"])
    return o


def blob(b, **k):
    BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(b), **k}); BIN.extend(b); return len(J["bufferViews"])-1


def add(x):
    x = np.ascontiguousarray(x, np.float32); J["accessors"].append({"bufferView": blob(x.tobytes(), target=34962), "componentType": 5126, "count": len(x), "type": "VEC3", "min": x.min(0).tolist(), "max": x.max(0).tolist()}); return len(J["accessors"])-1


mat = lambda p: J["materials"][p["material"]]["name"]
prims = [(m, p) for m in J["meshes"] for p in m["primitives"]]


class Skin:
    """肌。同じ位置の点をまとめて、形・向き・表情を扱う"""
    def __init__(s, p):
        s.p, A = p, p["attributes"]; s.P = get(A["POSITION"]).astype(float); s.N = get(A["NORMAL"]).astype(float); s.T = get(p["indices"]).reshape(-1, 3).astype(int); s.UV = get(A["TEXCOORD_0"]).astype(float)
        s.D = [get(t["POSITION"]).astype(float) for t in p["targets"]]; s.DN = [get(t["NORMAL"]).astype(float) if "NORMAL" in t else None for t in p["targets"]]
        _, s.first, k = np.unique(np.round(s.P*1e5).astype(int), axis=0, return_index=True, return_inverse=True); s.k = k.ravel(); s.n = len(s.first); t = s.k[s.T]
        e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; s.e = np.concatenate([e, e[:, ::-1]]); s.deg = np.maximum(np.bincount(s.e[:, 0], minlength=s.n), 1)[:, None]

    def geo(s, X):
        f = np.cross(X[s.T[:, 1]]-X[s.T[:, 0]], X[s.T[:, 2]]-X[s.T[:, 0]]); a = np.stack([np.bincount(s.k[s.T].ravel(), np.repeat(f[:, c], 3), minlength=s.n) for c in range(3)], 1); return unit(a)[s.k]

    def relax(s, X, w, it):                                                      # w は点ごと（まとめた番号）の強さ
        V = X[s.first].copy()
        for _ in range(it): V += w[:, None]*(np.stack([np.bincount(s.e[:, 0], V[s.e[:, 1], c], minlength=s.n) for c in range(3)], 1)/s.deg-V)
        return np.where((w[s.k] > 1e-4)[:, None], V[s.k], X)

    def save(s, fn, own, soft):
        """fn：動かす式。own：面の向きを形から作り直す所（0〜1）。soft：面の向きを、まわりとならす所（まとめた番号ごと。細い筋を消す）"""
        Q = fn(s.P); g0, g1 = s.geo(s.P), s.geo(Q); o = own[:, None]; M = unit(unit(s.N+g1-g0)*(1-o)+g1*o); so = lambda n: unit(s.relax(n, soft*.6, 40)); M0, M = M, so(M); print(mat(s.p), "動いた最大 mm", round(float(np.linalg.norm(Q-s.P, axis=1).max()*1e3), 2))
        for t, d, dn in zip(s.p["targets"], s.D, s.DN):
            R = fn(s.P+d); t["POSITION"] = add(R-Q)
            if dn is None: continue
            h0, h1 = s.geo(s.P+d), s.geo(R); a = unit(s.N+dn+h1-h0)-unit(s.N+g1-g0); a = a*(1-o)+(h1-g1)*o; hit = soft[s.k] > 1e-3; a[hit] = (so(M0+a)-M)[hit]; a[(np.abs(R-Q).max(1) < 1e-7) & (np.abs(dn).max(1) < 1e-7)] = 0; t["NORMAL"] = add(a)
        s.p["attributes"]["POSITION"], s.p["attributes"]["NORMAL"] = add(Q), add(M)


def skin():
    m, p = next(q for q in prims if mat(q[1]) == "X_Skin"); return Skin(p), m["extras"]["targetNames"]


def knit():
    def head(P):                                                                # 肌・目玉・まつ毛・髪に、同じ式を掛ける
        Q = P.copy(); x, y, z = P.T; ax = np.abs(x); w = ss((ax-.0105)/.009)*(1-ss((ax-.050)/.016))*ss((y-1.514)/.016)*(1-ss((y-1.574)/.038))*ss((z-.085)/.02)
        Q[:, 2] -= (K["lid"][0]+K["lid"][1]*np.clip(ax-.014, 0, .036))*w
        t = ss((ax-.040)/.024)*ss((y-1.520)/.035)*ss((z+.035)/.06); Q[:, 0] -= x*K["temple"]*t; return Q

    def nose(P):
        Q = P.copy(); x, y, z = P.T; ax = np.abs(x); f = ss((z-.115)/.012)
        Q[:, 2] += K["bridge"]*(1-ss((ax-.002)/.009))*ss((y-1.532)/.012)*(1-ss((y-1.575)/.02))*f
        b = (1-ss((np.hypot((ax-.0096)/.0062, (y-1.5118)/.0060)-.15)/.85))*f; Q[:, 2] += K["ala"][0]*b; Q[:, 0] += np.sign(x)*K["ala"][1]*b                # 小鼻
        Q[:, 2] -= K["tip"][0]*np.exp(-(ax/.0058)**2-((y-1.5165)/.0085)**2)*f                                                                             # とがった鼻先を低く。丸くするのは、下の round_
        return Q
    S, names = skin(); aa = S.D[names.index("exp-aa")][:, 1]; x, y, z = S.P.T; ax = np.abs(x)
    low = ss(-aa/.004)*ss((z-.120)/.008); w = ss((ax-.0070)/.0040)*(1-ss((ax-.0150)/.0025))*(1-ss((MOUTH-y-.0025)/.0060))*low; c = np.exp(-((ax-.0165)**2+(y-MOUTH)**2)/.0065**2)*ss((z-.115)/.008)
    lips = np.zeros((len(S.P), 3)); lips[:, 1] = K["corner"]*c-K["shelf"][0]*w; lips[:, 2] = -K["shelf"][1]*w
    own = np.maximum((1-ss((np.hypot((ax-.0080)/.011, (y-1.5130)/.011)-.6)/.4))*ss((z-.12)/.01), w)*.8
    # ならす所：鼻先（とがりと割れ）、鼻の穴（つぶれた面が白いごみに見える）、口角の外（しわ）。唇の上と、口の中は動かさない
    V = S.P[S.first]; vx, vy, vz = np.abs(V[:, 0]), V[:, 1], V[:, 2]; fr = np.zeros(S.n, bool); np.logical_or.at(fr, S.k, S.UV[:, 0] > .8725); fr &= vz > .118; out = lip_line(vx, vy) < -.0006
    wt = (1-ss((np.hypot(vx/.0170, (vy-1.5135)/.0120)-.5)/.5))*ss((vy-1.5015)/.003)*fr; wn = (1-ss((np.hypot((vx-.0060)/.0036, (vy-1.5073)/.0030)-.5)/.5))*fr; wc = (1-ss((np.hypot((vx-.0195)/.0085, (vy-1.4880)/.0110)-.5)/.5))*fr*out*ss((-lip_line(vx, vy)-.0002)/.0008)
    round_ = lambda P: S.relax(S.relax(S.relax(P, wt*.6, K["tip"][1]), wn*.7, 20), wc*.6, 60); own = np.maximum(own, np.maximum(np.maximum(wt, wn), wc)[S.k])
    paint(S, round_(nose(S.P)+lips)); S.save(lambda P: head(round_(nose(P)+lips)), own, np.maximum(wc, (1-ss((np.hypot((vx-.0178)/.0060, (vy-1.4905)/.0085)-.5)/.5))*fr*ss((vx-.0145)/.0015)))
    for m, p in prims:
        if p is S.p or mat(p) == "X_Outfit_M": continue
        P = get(p["attributes"]["POSITION"]).astype(float); Q = head(P); p["attributes"]["POSITION"] = add(Q)
        for t in p.get("targets", []): t["POSITION"] = add(head(P+get(t["POSITION"]).astype(float))-Q)


def lip_line(ax, y):
    """唇の輪郭からの距離（内側が正）"""
    W = .0166; u = np.clip(ax/W, 0, 1); top = MOUTH+.0004+(.0056+.0011*np.exp(-((ax-.0042)/.0026)**2)-.0004*np.exp(-(ax/.0018)**2))*(1-u**2.3)**.9; bot = MOUTH+.0004-.0080*(1-u**2.4)**.85; return np.minimum(np.minimum(top-y, y-bot), (W-ax)*.7)


def paint(S, P):
    """唇の輪郭の色を、なめらかな線で塗り直す。鼻の穴に陰を付ける。P は直したあとの形（直す前の形に塗ると、鼻の穴がいびつになる）"""
    sp = importlib.util.spec_from_file_location("k", Path(__file__).resolve().parent.parent/"girl-knit"/"scripts"/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
    im = J["images"][J["textures"][J["materials"][S.p["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; I = k.png_read(ORG[v.get("byteOffset", 0):v.get("byteOffset", 0)+v["byteLength"]])[..., :3].astype(float); h, w, _ = I.shape
    T = S.T; c = S.P[T]; T = T[((np.abs(c[..., 0]) < .030) & (c[..., 1] > 1.471) & (c[..., 1] < 1.522) & (c[..., 2] > .120) & (S.UV[T][..., 0] > .8725)).all(1)]; X = np.full((h, w, 3), np.nan)
    for t in T:                                                                 # 画像の 1 画素ごとに、顔の上の位置を求める
        a = S.UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200: continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.03
        X[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*P[t[0]]+b1[..., None]*P[t[1]]+b2[..., None]*P[t[2]])[ok]
    g = np.isfinite(X[..., 0]); q = X[g]; col = I[g]; ax, y = np.abs(q[:, 0]), q[:, 1]
    lip, sk = np.array([211., 146., 141.]), np.array([228., 190., 171.]); print("塗る画素", int(g.sum()))                  # いまの唇と、口のまわりの肌の色
    d = lip_line(ax, y); inn = ss((d+.0004)/.0010)[:, None]; near = (1-ss((-d-.0022)/.0030))[:, None]; out = col*(1-near)+(sk*.8+np.clip(col, 0, sk+6)*.2)*near; new = out*(1-inn)+(lip*np.where(y > MOUTH, .95, 1.03)[:, None]*.85+col*.15)*inn
    hole = lambda r: (1-ss((np.hypot((ax-.0061)/.0023, (y-1.5072-(ax-.0061)*.22)/.00115)*r-.25)/.75))[:, None]; n = hole(1)*.85; I[g] = new*(1-n)+np.array([92., 50., 43.])*n
    im["bufferView"] = blob(k.png_write(np.clip(np.rint(I), 0, 255).astype(np.uint8)))
    # 凹凸の画像：鼻の穴と、口角の外のしわを平らにする
    im = J["images"][J["textures"][J["materials"][S.p["material"]]["normalTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; I = k.png_read(ORG[v.get("byteOffset", 0):v.get("byteOffset", 0)+v["byteLength"]])[..., :3].astype(float); assert I.shape[:2] == (h, w)
    n = np.maximum(hole(.6), (1-ss((np.hypot((ax-.0185)/.0085, (y-1.4885)/.0110)-.5)/.5))[:, None]*.85); I[g] = I[g]*(1-n)+np.array([128., 128., 255.])*n; im["bufferView"] = blob(k.png_write(np.clip(np.rint(I), 0, 255).astype(np.uint8)))

def swim():
    S, names = skin(); V = S.P[S.first]; W = V*[1, 1, 1]; W[:, 0] = np.abs(V[:, 0]); ax, y, z = W.T
    lash = np.concatenate([get(p["attributes"]["POSITION"]) for m, p in prims if mat(p) == "LashStrand"]).astype(float); lash[:, 0] = np.abs(lash[:, 0]); rim = np.full(S.n, 9.); c = np.flatnonzero((z > .085) & (y > 1.49) & (y < 1.57))
    rim[c] = np.sqrt(((W[c, None]-lash[None])**2).sum(2).min(1)); lid = np.linalg.norm(S.D[names.index("exp-blink")], axis=1)[S.first]                       # まつ毛の付け根までの距離と、まばたきで動く量
    near = 1-ss((rim-.0020)/.0030); hold = near*ss((lid-.0008)/.0020)+(1-near)*ss((lid-.0008)/.0060)                                                         # まぶたのふちは動かさない。離れた所は、段が出ないようゆるやかに
    reg = lambda r, k: (1-ss((np.hypot((ax-C[0])/C[2], (y-C[1])/C[3])*r-k)/(1-k)))*(z > .085); w = reg(1, .25)*(1-hold); print("ならす点", int((w > .01).sum()))
    S.save(lambda P: S.relax(P, w*.6, ITER), np.minimum(w*2.5, 1)[S.k], reg(1, .3)*(1-ss((lid-.0030)/.0060)))
    # 唇の色の画像に、暗い三角形が描き込まれている（下唇の左右の黒い跡）。唇の色で塗りつぶす
    sp = importlib.util.spec_from_file_location("k", Path(__file__).resolve().parent.parent/"girl-knit"/"scripts"/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
    im = J["images"][J["textures"][next(m for m in J["materials"] if m["name"] == "X_Lip")["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); I = k.png_read(ORG[o:o+v["byteLength"]])[..., :3].astype(np.uint8)
    red = I[..., 0]; dark = (red > 20) & (red < 214); lip = np.median(I[red >= 214], 0); print("塗りつぶす画素", int(dark.sum()), "唇の色", lip); I[dark] = lip; im["bufferView"] = blob(k.png_write(I)); im["mimeType"] = "image/png"

{"knit": knit, "swim": swim}[who]()
used = {}                                         # 使わなくなった画像などを捨てて詰める


def touch(o):
    if isinstance(o, dict):
        for k, x in o.items():
            if k == "bufferView": used.setdefault(x, []).append(o)
            else: touch(x)
    elif isinstance(o, list): [touch(x) for x in o]


touch(J["accessors"]); touch(J["images"]); new, views = bytearray(), []
for i in sorted(used):
    b = J["bufferViews"][i]; new.extend(b"\0"*(-len(new) % 4)); o = b.get("byteOffset", 0); views.append({**b, "byteOffset": len(new)}); new.extend(BIN[o:o+b["byteLength"]])
    for r in used[i]: r["bufferView"] = len(views)-1
J["bufferViews"] = views; new.extend(b"\0"*(-len(new) % 4)); J["buffers"][0]["byteLength"] = len(new); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(new))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(new), 0x004E4942)+new); print("wrote", dst, round(len(new)/1e6, 1), "MB")
