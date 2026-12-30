# ドレスの子の顔の後処理：小鼻の横の段（しわ）をならし、鼻筋のまん中の縦の線を消す。書き出した VRM に、add_tongue.py の前に掛ける
#   python -I smooth_face.py <export/girl-dress.vrm> <出力.vrm>
#   小鼻の外側の縁で面がぎざぎざに折れていて、光が当たると鼻の横のしわに見えた。まん中の線は、左右の継ぎ目の点が 2 つに分かれていて、面の向きがそろっていなかったため
import sys, json, struct
import numpy as np
# 左の小鼻の横の、ならす範囲（中心 x・y と半径。m、Y が上）、鼻の穴のまわりで動かさない範囲、ならす回数
SPOT, SIZE, HOLE, ITER = (.0145, 1.4840), (.0150, .0150), (.0050, 1.4812, .0024), 60
raw = open(sys.argv[1], "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:])
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))


def ref(i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; d = DT[a["componentType"]]; assert "sparse" not in a and v.get("byteStride", c*d().itemsize) == c*d().itemsize, "軽くする前の、書き出したままの VRM を使う"
    return np.frombuffer(BIN, d, a["count"]*c, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, c)


def put(i, x):
    ref(i)[:] = x; a = J["accessors"][i]
    if "min" in a: f = ref(i); a["min"], a["max"] = f.min(0).tolist(), f.max(0).tolist()


mat = lambda p: J["materials"][p["material"]]["name"]; mesh = next(m for m in J["meshes"] if any(mat(p) == "X_Face" for p in m["primitives"])); ps = [p for p in mesh["primitives"] if mat(p) in ("X_Face", "X_Skin", "X_Lips")]; names = mesh["extras"]["targetNames"]
assert len({p["attributes"]["POSITION"] for p in ps}) == len(ps); PS = [ref(p["attributes"]["POSITION"]).astype(float) for p in ps]; cut = np.cumsum([0]+[len(x) for x in PS]); P = np.concatenate(PS); T = np.concatenate([ref(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(ps, cut)]); lip = np.concatenate([np.full(len(x), mat(p) == "X_Lips") for x, p in zip(PS, ps)])
near = np.flatnonzero((np.abs(P[:, 0]) < .045) & (P[:, 1] > 1.44) & (P[:, 1] < 1.55) & (P[:, 2] > .06)); _, first, inv = np.unique(np.round(P[near]*1e5).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); m = len(first)
loc = np.full(len(P), -1); loc[near] = inv; t = loc[T]; t = t[(t >= 0).all(1)]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
Q = P[near][first]; e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); e = np.concatenate([e, e[:, ::-1]]); deg = np.maximum(np.bincount(e[:, 0], minlength=m), 1)[:, None]; ql = np.zeros(m, bool); np.logical_or.at(ql, inv, lip[near])
avg = lambda X: np.stack([np.bincount(e[:, 0], X[e[:, 1], c], minlength=m) for c in range(3)], 1)/deg
# 唇のふち（高さ 1.472）より下は動かさない。動かすと、唇とのあいだに白いすき間が開く
x, y = np.abs(Q[:, 0]), Q[:, 1]; r = np.hypot((x-SPOT[0])/SIZE[0], (y-SPOT[1])/SIZE[1]); w = (1-ss((r-.55)/.45))*ss((np.hypot(x-HOLE[0], y-HOLE[1])-HOLE[2])/.0022)*ss((x-.0040)/.0035)*ss((y-1.4740)/.0035)*~ql*(Q[:, 2] > .09)
# 目頭の下、鼻の付け根の横にある縦の溝。まぶたにつながる目頭（中心から 10 mm より外）は動かさない
r2 = np.hypot((x-.0068)/.0056, (y-1.5055)/.0075); w = np.maximum(w, (1-ss((r2-.55)/.45))*(1-ss((x-.0084)/.0018))*ss((x-.0015)/.0025)*(Q[:, 2] > .09)); w = w[:, None]


def geo(X):
    f = np.cross(X[t[:, 1]]-X[t[:, 0]], X[t[:, 2]]-X[t[:, 0]]); n = np.stack([np.bincount(t.ravel(), np.repeat(f[:, c], 3), minlength=m) for c in range(3)], 1); return n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-15)


def relax(X):
    X = X.copy()
    for _ in range(ITER): X += .6*w*(avg(X)-X)
    return X


# 面の向きを作り直すのは、ならした所と、鼻筋・上唇のまん中の継ぎ目だけ。ほかは元のまま
seam = ((1-ss((x-.0008)/.0022))*(y > 1.4665)*(y < 1.545)*(Q[:, 2] > .09))[:, None]; mix = np.maximum(np.minimum(w*3, 1), seam)
def unit(v): return v/(np.linalg.norm(v, axis=1, keepdims=True)+1e-12)
def weld(N): return unit(np.stack([np.bincount(inv, N[:, c], minlength=m) for c in range(3)], 1))
NR = np.concatenate([ref(p["attributes"]["NORMAL"]).astype(float) for p in ps]); flip = 1 if (geo(Q)*weld(NR[near])).sum(1).mean() > 0 else -1
def normals(old, X): k = mix[inv]; return unit(old*(1-k)+flip*geo(X)[inv]*k)


Q2 = relax(Q); N2 = NR.copy(); N2[near] = normals(NR[near], Q2); P2 = P.copy(); P2[near] += (Q2-Q)[inv]; print("ならした点", int((w > .01).sum()), "動いた最大 mm", round(float(np.linalg.norm(Q2-Q, axis=1).max()*1e3), 2))
split = lambda key, X, get: [put(get(p)[key], X[a:b]) for p, a, b in zip(ps, cut, cut[1:])]
for k, nm in enumerate(names):
    D = np.concatenate([ref(p["targets"][k]["POSITION"]).astype(float) for p in ps]); DN = np.concatenate([ref(p["targets"][k]["NORMAL"]).astype(float) for p in ps]); d0 = D[near][first]
    X = relax(Q+d0); n1 = normals(unit(NR[near]+DN[near]), X); D[near] += (X-Q2-d0)[inv]; hit = (mix[inv] > 1e-3).ravel(); v = DN[near]; v[hit] = (n1-N2[near])[hit]; DN[near] = v
    split("POSITION", D, lambda p: p["targets"][k]); split("NORMAL", DN, lambda p: p["targets"][k])
split("POSITION", P2, lambda p: p["attributes"]); split("NORMAL", N2, lambda p: p["attributes"])
js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4); open(sys.argv[2], "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", sys.argv[2])
