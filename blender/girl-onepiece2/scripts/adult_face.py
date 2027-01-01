# 白いワンピースの子（20 歳の大人の女性）の顔を整える。元は必ず控えを使う（二度掛けすると、直しが 2 倍かかる）
#   python -I adult_face.py <export/girl-onepiece2-before-light.vrm> <出力.vrm>      このあと light_merge.py → light_simplify.mjs → slim_vrm.py
#   顔の長さ・目・鼻・口の大きさ・頬は変えない（大人の比率のまま。幼く見せる値を入れない）。つり目をやわらげ、肌と鼻すじの影をならし、唇のふちをぼかす。
#   形は「位置の関数」で動かし、表情で動いたあとの形にも同じ式を掛ける
import sys, json, struct, zlib
import numpy as np
K = dict(
    droop=.0012,                              # 目頭を上げ、目尻を下げる量（つり目をやわらげる）
    smile=.0007,                              # 口角を上げる量
    grin=(.0038, .0020, .0030, .0005),        # 笑顔だけ：口角を横へ広げる量・上げる量・下唇を上げる量・上唇を下げる量（開きは真ん中で 3mm 弱。大きく開けすぎない）
    even=14,                                  # 頬とあごの横をならす回数
    lip=(226, 108, 118), skin=(232, 196, 177), fade=.0020,   # 唇の色、まわりの肌の色、ふちをぼかす幅（m）
)
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1)); unit = lambda v: v/(np.linalg.norm(v, axis=1, keepdims=True)+1e-12)
raw = open(sys.argv[1], "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); ORG = raw[28+jl:]; BIN = bytearray(ORG)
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
    x = np.ascontiguousarray(x, np.float32); J["accessors"].append({"bufferView": blob(x.tobytes(), target=34962), "componentType": 5126, "count": len(x), "type": f"VEC{x.shape[1]}", "min": x.min(0).tolist(), "max": x.max(0).tolist()}); return len(J["accessors"])-1


mat = lambda p: J["materials"][p["material"]]["name"]
node = {n["name"]: n for n in J["nodes"] if "mesh" in n}; prims = lambda n: J["meshes"][node[n]["mesh"]]["primitives"]


def face(P):
    """顔の肌・唇・まつ毛・口の中に、同じ式を掛ける"""
    x, y, z = P.T; ax = np.abs(x); D = np.zeros_like(P)
    D[:, 1] += K["smile"]*ss((ax-.010)/.010)*np.exp(-((y-1.4205)/.0110)**2)*(1-ss((ax-.021)/.014))*ss((z-.13)/.02)
    e = np.hypot((ax-.0315)/.0190, (y-1.4755)/.0130); w = (1-ss((e-1.05)/.85))*ss(ax/.006)*ss((z-.10)/.03); D[:, 1] -= K["droop"]*np.clip((ax-.0300)/.0150, -1, 1)*w      # 目の傾き
    return P+D


def grin(X, teeth=False):
    """笑顔で動いたあとの口に掛ける：横に広く、口角の上がった形"""
    x, y, z = X.T; ax = np.abs(x); D = np.zeros_like(X); a, b, c, u = K["grin"]; my = 1.4196+.0052*ss(ax/.022); mw = (1-ss((ax-.011)/.0095))*ss((z-.115)/.03); h = np.exp(-((y-1.422)/.016)**2)*ss((z-.115)/.03)
    dx = a*(1.2 if teeth else 1)*ss(ax/.0235)*(1-ss((ax-.0255)/.026))*h; D[:, 0] = np.sign(x)*dx; D[:, 2] = -.55*dx*ss((ax-.012)/.012)*(not teeth)
    if not teeth: D[:, 1] = b*ss((ax-.010)/.0135)*(1-ss((ax-.028)/.024))*h+c*ss((my+.0005-y)/.0035)*np.exp(-(np.minimum(y-1.414, 0)/.012)**2)*mw-u*ss((y-my)/.003)*np.exp(-(np.maximum(y-1.430, 0)/.006)**2)*mw
    return X+D


def move(p, f, smile=-1, teeth=False):
    P = get(p["attributes"]["POSITION"]).astype(float); Q = f(P)
    for i, t in enumerate(p.get("targets", [])): X = f(P+get(t["POSITION"]).astype(float)); t["POSITION"] = add((grin(X, teeth) if i == smile else X)-Q)
    p["attributes"]["POSITION"] = add(Q)


happy = {J["nodes"][b["node"]]["name"]: b["index"] for b in J["extensions"]["VRMC_vrm"]["expressions"]["preset"]["happy"]["morphTargetBinds"]}
# 1. 肌と唇：つなぎ目に線が出ないよう、まとめて面の向きを作り直す
ps = [p for p in prims("X_Body") if mat(p) in ("X_Skin", "X_Face", "X_Lips")]; at = lambda k: [get(p["attributes"][k]).astype(float) for p in ps]
PS = at("POSITION"); cut = np.cumsum([0]+[len(x) for x in PS]); P = np.concatenate(PS); N = np.concatenate(at("NORMAL")); T = np.concatenate([get(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(ps, cut)])
_, inv = np.unique(np.round(P*1e5).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); n = inv.max()+1; tk = inv[T].ravel()


def geo(X):
    f = np.cross(X[T[:, 1]]-X[T[:, 0]], X[T[:, 2]]-X[T[:, 0]]); return unit(np.stack([np.bincount(tk, np.repeat(f[:, c], 3), minlength=n) for c in range(3)], 1))[inv]


def put(o, k, X):
    for p, a, b in zip(ps, cut, cut[1:]): o(p)[k] = add(X[a:b])


near = ss((P[:, 2]-.12)/.02); ya, xa = P[:, 1], np.abs(P[:, 0])
soft = near*np.maximum(ss((xa-.012)/.006)*ss((ya-1.425)/.008)*(1-ss((ya-1.4628)/.0030)), ss((xa-.024)/.006)*(1-ss((ya-1.430)/.008))*ss((ya-1.385)/.01))      # 頬とあごの横：でこぼこと、目の下の線をならす。まぶた・鼻・唇は触らない
ed = np.concatenate([tk.reshape(-1, 3)[:, q] for q in ([0, 1], [1, 2], [2, 0])]); ed = np.unique(np.sort(ed, 1), axis=0); ed = ed[ed[:, 0] != ed[:, 1]]; ed = np.concatenate([ed, ed[:, ::-1]]); deg = np.maximum(np.bincount(ed[:, 0], minlength=n), 1)[:, None]; first = np.unique(inv, return_index=True)[1]


bone = ss((P[:, 2]-.176)/.006)*(1-ss((xa-.016)/.010))*ss((ya-1.4435)/.004)*(1-ss((ya-1.492)/.012))      # 鼻すじ：面の向きだけならす（硬い線を消す）


def relax(X, it, soft=soft):
    V = X[first].copy(); w = soft[first][:, None]*.6
    for _ in range(it): V += w*(np.stack([np.bincount(ed[:, 0], V[ed[:, 1], c], minlength=n) for c in range(3)], 1)/deg-V)
    return np.where(soft[:, None] > 1e-4, V[inv], X)


face0 = face(P); even = relax(face0, K["even"])-face0; Q = face0+even; g0, g1 = geo(P), geo(Q); M0 = unit(N+g1-g0); M = unit(relax(unit(relax(M0, K["even"]*2)), 45, bone)); print("動いた最大 mm", round(float(np.linalg.norm(Q-P, axis=1).max()*1e3), 1), "首から下 mm", round(float(np.linalg.norm((Q-P)[P[:, 1] < 1.33], axis=1).max()*1e3), 3))
# 眉間：怒り・悲しみで肌が鼻の付け根に折り重ならないよう、中央の動きを下へ向かってなだらかに消し、元の面に沿って滑らせる
bw = {b["index"] for k in ("angry", "sad") for b in J["extensions"]["VRMC_vrm"]["expressions"]["preset"][k]["morphTargetBinds"] if J["nodes"][b["node"]]["name"] == "X_Body"}
lidless = near*ss((ya-1.455)/.006)*(1-ss((ya-1.515)/.010))*(1-ss((xa-.012)/.006)*(1-ss((ya-1.482)/.007))); mid = (1-ss((xa-.006)/.015))*lidless; side = (1-ss((xa-.008)/.022))*lidless; calm = near*(1-ss((xa-.020)/.008))*ss((ya-1.466)/.006)*(1-ss((ya-1.508)/.008))*(1-ss((xa-.0125)/.004)*(1-ss((ya-1.483)/.004))); mi = np.where(side > 1e-4)[0]; plate = P[(xa < .026) & (ya > 1.445) & (ya < 1.535) & (P[:, 2] > .15)]


def glide(d):
    d = d.copy(); w = mid[mi][:, None]; d[mi, 1:] *= 1-w+w*.70*ss((ya[mi]-1.468)/.034)[:, None]; d[mi, 0] *= 1-.90*side[mi]; q = P[mi]+d[mi]
    def height(a): r = ((a[:, None, :2]-plate[None, :, :2])**2).sum(-1); g = np.exp(-r/(2*.0016**2)); return (g*plate[:, 2]).sum(1)/(g.sum(1)+1e-30)
    d[mi, 2] += w[:, 0]*(height(q)-height(P[mi])-d[mi, 2]); return relax(d, 60, calm)


for i in range(len(ps[0]["targets"])):
    d = np.concatenate([get(p["targets"][i]["POSITION"]).astype(float) for p in ps]); d = glide(d) if i in bw else d; R = face(P+d)+even; R = grin(R) if i == happy["X_Body"] else R; put(lambda p: p["targets"][i], "POSITION", R-Q)
    if all("NORMAL" in p["targets"][i] for p in ps):
        dn = np.concatenate([get(p["targets"][i]["NORMAL"]).astype(float) for p in ps]); a = unit(N+dn+geo(R)-geo(P+d))-M0
        if i in bw: w = mid[:, None]; a = unit(relax(unit((M0+a)*(1-w)+unit(M0+geo(R)-geo(Q))*w), 40, calm))-M0
        a[(np.abs(R-Q).max(1) < 1e-7) & (np.abs(dn).max(1) < 1e-7)] = 0; put(lambda p: p["targets"][i], "NORMAL", a)
put(lambda p: p["attributes"], "POSITION", Q); put(lambda p: p["attributes"], "NORMAL", M)
# 2. ほかの部品
for p in prims("X_Body"):
    if mat(p) == "MouthInner": move(p, face, happy["X_Body"])
for k in ("X_LashStrands", "X_LashLowerStrands", "X_Teeth", "X_MouthBag"):
    for p in prims(k): move(p, face, happy["X_Teeth"] if k == "X_Teeth" else -1, k == "X_Teeth")


# 3. 唇：顔の絵から切り離して、ふちのぼけた淡い色の絵を貼る
def png(I):
    c = lambda t, b: struct.pack(">I", len(b))+t+b+struct.pack(">I", zlib.crc32(t+b)); h, w, _ = I.shape; return b"\x89PNG\r\n\x1a\n"+c(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))+c(b"IDAT", zlib.compress(b"".join(b"\0"+r.tobytes() for r in I), 9))+c(b"IEND", b"")


p = next(q for q in ps if mat(q) == "X_Lips"); UV = get(p["attributes"]["TEXCOORD_0"]).astype(float); LP = P[cut[ps.index(p)]:][:len(UV)]; t = get(p["indices"]).reshape(-1, 3).astype(int)
lo, hi = UV.min(0), UV.max(0); lo, hi = lo-(hi-lo)*.06, hi+(hi-lo)*.06; V = (UV-lo)/(hi-lo); p["attributes"]["TEXCOORD_0"] = add(V)
_, k = np.unique(np.round(UV*2e4).astype(int), axis=0, return_inverse=True); k = k.ravel(); e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); _, i, c = np.unique(np.sort(k[e], 1), axis=0, return_index=True, return_counts=True); e = e[i[c == 1]]
r = np.linalg.norm(V-V.mean(0), axis=1); a = np.arctan2(*(V-V.mean(0)).T); b = ((a+np.pi)/(2*np.pi)*48).astype(int) % 48; far = np.array([r[b == q].max() if (b == q).any() else 9 for q in range(48)]); e = e[(r[e] > .75*far[b[e]]).all(1)]      # 外側のふち（口の中の側は除く）
S = 256; gy, gx = np.mgrid[:S, :S]; X = np.stack([(gx+.5)/S, (gy+.5)/S], -1).reshape(-1, 2); size = np.array([np.ptp(LP[:, 1]), np.ptp(LP[:, 0])])/np.ptp(V, 0); A, B = V[e[:, 0]]*size, V[e[:, 1]]*size; X = X*size; dist = np.full(len(X), 9.)
for q0, q1 in zip(A, B): d = q1-q0; h = np.clip(((X-q0)@d)/(d@d+1e-15), 0, 1); dist = np.minimum(dist, np.linalg.norm(X-q0-h[:, None]*d, axis=1))
w = ss(dist/K["fade"])[:, None]; I = np.array(K["skin"])*(1-w)+np.array(K["lip"])*w; J["images"].append({"name": "X_Lips_soft", "mimeType": "image/png", "bufferView": blob(png(np.rint(I).reshape(S, S, 3).astype(np.uint8)))}); J["textures"].append({"source": len(J["images"])-1, "sampler": J["textures"][0].get("sampler", 0)})
m = J["materials"][p["material"]]; m["pbrMetallicRoughness"] = {"baseColorTexture": {"index": len(J["textures"])-1}, "metallicFactor": 0, "roughnessFactor": .30}; m.pop("normalTexture", None); m.pop("occlusionTexture", None); print("唇のふちの辺", len(e))
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(sys.argv[2], "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", sys.argv[2], round(len(BIN)/1e6, 1), "MB")
