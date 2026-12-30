# 書き出した VRM を軽くして models/ へ置く。表情の動き（morph target）は動かない点がほとんどなので、動く点だけを持つ形（glTF の sparse）に替える。見た目は変わらない
#   python -I pack_vrm.py <blender/girl-dress/export/girl-dress.vrm> <models/girl-dress.vrm> [名前] [SHOULDER DROP ARM WAIST LEG [頭身 [表情のしわの濃さ]]]
import json, struct, sys, numpy as np
b = open(sys.argv[1], 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; J = json.loads(b[20:20+n]); B = b[28+n:]; A, V = J["accessors"], J["bufferViews"]
blob = [B[v.get("byteOffset", 0):v.get("byteOffset", 0)+v["byteLength"]] for v in V]; EPS = {"POSITION": 1e-6, "NORMAL": 1e-3}


def uses(o):
    if isinstance(o, dict): return sum((([v] if k == "bufferView" else uses(v)) for k, v in o.items()), [])
    return sum(map(uses, o), []) if isinstance(o, list) else []


# ---- 骨格：華奢にする。体・服・髪の点と骨を同じ式で動かす（顔は動かさない）。0 にすると元の骨格
SHOULDER, DROP, ARM, WAIST, LEG = .012, .007, .10, .07, .06                      # 肩を片側で寄せる量 m、なで肩に下げる量 m、腕・ウエスト・脚を細くする割合
HEAD = 1.                                                                       # 頭の倍率。頭身を渡すと、下で計算する
if len(sys.argv) > 4: SHOULDER, DROP, ARM, WAIST, LEG = map(float, sys.argv[4:9])
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
CHIN = np.array((0, 1.425, .050)); grow = lambda p: ss((p[:, 1]-1.392)/.045)*(np.abs(p[:, 0]) < .20)      # 頭を大きくする中心（あごの高さの、首のまん中）と、首でなじませる重み


def frame(p, slim=True):
    """glTF の座標（x 左右・y 上・z 前）。slim=False は骨（太さの直しは掛けない）"""
    q = p.astype(float).copy(); x, y, z = np.abs(q[:, 0]), q[:, 1].copy(), q[:, 2].copy(); sg = np.sign(q[:, 0]); up = np.where(x > .20, y > 1.0, 1)*np.where(x > .20, 1, ss((y-1.21)/.08)*(1-ss((y-1.405)/.035)))
    q[:, 0] -= sg*up*SHOULDER*ss((x-.045)/.095); q[:, 1] -= up*DROP*ss((x-.060)/.100)
    if slim:
        w = ARM*ss((x-.150)/.080)*(1-ss((x-.50)/.07))*(y > 1.2); q[:, 1] -= (y-1.334)*w; q[:, 2] -= (z-.042)*w
        w = WAIST*np.exp(-((y-1.090)/.072)**2)*(x < .20); q[:, 0] -= sg*x*w
        w = LEG*(1-ss((y-.58)/.08))*ss((y-.12)/.10)*(x < .25); q[:, 0] -= sg*(x-.093)*w; q[:, 2] -= (z-.034)*w
    q += (q-CHIN)*((HEAD-1)*grow(p))[:, None]; return q


def rot(q): x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])


def put(i, q):
    a = A[i]; v = a["bufferView"]; o = a.get("byteOffset", 0); d = np.asarray(q, np.float32).tobytes(); blob[v] = blob[v][:o]+d+blob[v][o+len(d):]
    if "min" in a and a["type"] == "VEC3": f = np.asarray(q, np.float32); a["min"], a["max"] = f.min(0).tolist(), f.max(0).tolist()


get = lambda i, w: np.frombuffer(blob[A[i]["bufferView"]], np.float32, A[i]["count"]*w, A[i].get("byteOffset", 0)).reshape(-1, w)
prims = [p for m in J["meshes"] for p in m["primitives"]]; base = {p["attributes"]["POSITION"]: get(p["attributes"]["POSITION"], 3).copy() for p in prims}
if len(sys.argv) > 9:                                                          # 頭身＝身長 ÷ 頭の長さ（あご先から、髪も入れた頭のてっぺんまで）
    f = np.concatenate(list(base.values())); top = f[:, 1].max(); c = f[(np.abs(f[:, 0]) < .004) & (f[:, 2] > .078) & (f[:, 1] > 1.41) & (f[:, 1] < 1.46)]; chin = c[:, 1].min(); want = float(sys.argv[9])
    HEAD = (CHIN[1]/(want-1)*1.0)/(top-chin); print("頭身", round(top/(top-chin), 2), "->", want, "頭の倍率", round(HEAD, 3), "あご", round(float(chin), 3), "上", round(float(top), 3))
for i, q in base.items(): put(i, frame(q))
if HEAD != 1:                                                                  # 表情の動きも、頭と同じ倍率にする
    seen = set()
    for p in prims:
        for t in p.get("targets", []):
            i = t["POSITION"]
            if i in seen or "bufferView" not in A[i]: continue
            seen.add(i); assert "sparse" not in A[i]; put(i, get(i, 3)*(1+(HEAD-1)*grow(base[p["attributes"]["POSITION"]]))[:, None])
N = J["nodes"]; par = {c: i for i, x in enumerate(N) for c in x.get("children", [])}; G = {}


def glob(i):
    if i not in G:
        x = N[i]; assert "matrix" not in x and np.allclose(x.get("scale", 1), 1, atol=1e-4); R, t = rot(x.get("rotation", [0, 0, 0, 1])), np.array(x.get("translation", [0, 0, 0]), float); G[i] = (R, t) if i not in par else (glob(par[i])[0]@R, glob(par[i])[0]@t+glob(par[i])[1])
    return G[i]


S = J["skins"][0]; jn = S["joints"]; I = get(S["inverseBindMatrices"], 16).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); old = {i: glob(i)[1] for i in jn}
err = max(np.abs(np.linalg.inv(I[k])[:3, 3]-old[j]).max() for k, j in enumerate(jn)); assert err < 1e-3, err                       # 骨の位置と、点の基準が合っていること
new_ = {j: frame(old[j][None], False)[0] for j in jn}; I = I.copy()
for k, j in enumerate(jn):
    pp = par.get(j); R, t = glob(pp) if pp is not None else (np.eye(3), np.zeros(3)); t = new_.get(pp, t); N[j]["translation"] = (R.T@(new_[j]-t)).tolist()
    M = np.eye(4); M[:3, :3] = np.linalg.inv(I[k][:3, :3]); M[:3, 3] = new_[j]; I[k] = np.linalg.inv(M)
put(S["inverseBindMatrices"], I.transpose(0, 2, 1).reshape(-1, 16)); print("骨格：いちばん動いた骨 (mm)", round(max(np.linalg.norm(new_[j]-old[j]) for j in jn)*1e3, 1))
if len(sys.argv) > 10:                                                         # 表情のしわを薄くする：形はそのまま、陰影の向き（法線）の動きだけを弱める
    for i in {t["NORMAL"] for p in prims for t in p.get("targets", []) if "NORMAL" in t}:
        if "bufferView" in A[i] and "sparse" not in A[i]: put(i, get(i, 3)*float(sys.argv[10]))
cnt = {}
for i in uses(J): cnt[i] = cnt.get(i, 0)+1
done, worst, saved = set(), 0.0, 0
for m in J["meshes"]:
    for p in m["primitives"]:
        for t in p.get("targets", []):
            for k, i in t.items():
                a = A[i]
                if i in done or k not in EPS or "bufferView" not in a or "sparse" in a or cnt[a["bufferView"]] != 1 or "byteStride" in V[a["bufferView"]]: continue
                done.add(i); vi = a["bufferView"]; assert a["componentType"] == 5126 and a["type"] == "VEC3"
                q = np.frombuffer(blob[vi], np.float32, a["count"]*3, a.get("byteOffset", 0)).reshape(-1, 3); on = np.abs(q).max(1) > EPS[k]; ix = np.flatnonzero(on)
                if len(ix)*16 > a["count"]*12*.9: continue
                if (~on).any(): worst = max(worst, float(np.abs(q[~on]).max()) if k == "POSITION" else 0)
                saved += len(blob[vi]); a.pop("bufferView"); a.pop("byteOffset", None); blob[vi] = b''
                if len(ix) == 0:
                    if "min" in a: a["min"], a["max"] = [0, 0, 0], [0, 0, 0]
                    continue
                full = np.where(on[:, None], q, 0)
                if "min" in a: a["min"], a["max"] = full.min(0).tolist(), full.max(0).tolist()
                blob[vi] = ix.astype(np.uint32).tobytes(); V[vi] = {"buffer": 0}; V.append({"buffer": 0}); blob.append(q[ix].astype(np.float32).tobytes())
                a["sparse"] = {"count": len(ix), "indices": {"bufferView": vi, "componentType": 5125}, "values": {"bufferView": len(V)-1}}
# 空になった bufferView を抜いて、番号を詰める
keep = [i for i in range(len(V)) if blob[i]]; new = {o: k for k, o in enumerate(keep)}


def renum(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "bufferView": o[k] = new[v]
            else: renum(v)
    elif isinstance(o, list):
        for v in o: renum(v)


J["bufferViews"] = []; renum(J); out, off = [], 0
for i in keep:
    v = V[i]; v["byteOffset"], v["byteLength"] = off, len(blob[i]); J["bufferViews"].append(v); c = blob[i]+bytes(-len(blob[i]) % 4); out.append(c); off += len(c)
J["buffers"] = [{"byteLength": off}]; J["extensions"]["VRMC_vrm"]["meta"]["name"] = sys.argv[3] if len(sys.argv) > 3 else "Girl (dress)"
j = json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); d = b''.join(out)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(d))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(d), 0x004E4942)+d)
print("bytes", len(b), "->", 28+len(j)+len(d), "sparse", len(done), "捨てた動きの最大 (m)", worst)
