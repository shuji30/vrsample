# スカートの下に隠れる服（ショートパンツ・裏地）を内側へしまう。座ったとき、スカートの表に斑になって出るのを防ぐ。
#   python -I tuck_under.py <元.vrm> <出力.vrm> <表の服のノード名> <下の服のノード名（, 区切り）> <しまう量 m> <この高さから下は動かさない m>
#   例： python -I tuck_under.py girl-blouse.vrm girl-blouse-tuck.vrm X_Skirt X_Shorts,X_Inner .008 .84
#   ・しまった所は、表の服の近い点と同じ骨の付き方にする（一緒に曲がる）。裾から見える所は動かさない
#   ・light_merge.py より前に掛ける
import sys, json, struct, numpy as np
src, dst, OUT, INN = sys.argv[1:5]; MM, LOW = float(sys.argv[5]), float(sys.argv[6])
raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); N, A, S = J["nodes"], J["accessors"], J["skins"]
DT = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}; NC = {"VEC3": 3, "VEC4": 4}


def get(i):
    a = A[i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; d = np.dtype(DT[a["componentType"]]); assert "sparse" not in a and not a.get("normalized")
    return np.ndarray((a["count"], c), d, BIN, v.get("byteOffset", 0)+a.get("byteOffset", 0), (v.get("byteStride") or c*d.itemsize, d.itemsize)).copy()


def add(x, ct, ty="VEC4"):
    x = np.ascontiguousarray(x, DT[ct]); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": x.nbytes}); BIN.extend(x.tobytes())
    A.append({"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": len(x), "type": ty}); return len(A)-1


def full(n, at):
    w = np.zeros((A[at["POSITION"]]["count"], len(N))); j = np.array(S[n["skin"]]["joints"])[get(at["JOINTS_0"]).astype(int)]; v = get(at["WEIGHTS_0"]).astype(float)
    for c in range(4): np.add.at(w, (np.arange(len(w)), j[:, c]), v[:, c])
    return w


pr = lambda names: [(n, p["attributes"]) for n in N if n.get("name") in names.split(",") and "mesh" in n for p in J["meshes"][n["mesh"]]["primitives"]]
out, inn = pr(OUT), pr(INN); assert out and inn, "服が見つからない"
OP = np.concatenate([get(a["POSITION"]) for _, a in out]).astype(float); OW = np.concatenate([full(n, a) for n, a in out]); use = OW.any(0); ow = OW[:, use]
for n, at in inn:
    P = get(at["POSITION"]).astype(float); W = full(n, at); u = np.clip((P[:, 1]-LOW)/.04, 0, 1); u = u*u*(3-2*u); nr = get(at["NORMAL"]).astype(float)
    for i in np.nonzero(u)[0]:
        d = np.linalg.norm(OP-P[i], axis=1); w = np.exp(-.5*((d-d.min())/.008)**2); W[i] *= 1-u[i]; W[i, use] += u[i]*(w @ ow)/w.sum()
    P -= nr*(u*MM)[:, None]; F = W[:, S[n["skin"]]["joints"]]; j = np.argsort(-F, 1)[:, :4]; w = np.take_along_axis(F, j, 1); w[w < 1e-4] = 0; j[w == 0] = 0
    ct = A[at["JOINTS_0"]]["componentType"]; at["POSITION"] = add(P, 5126, "VEC3"); q = P.astype(np.float32); A[-1].update(min=q.min(0).tolist(), max=q.max(0).tolist()); at["JOINTS_0"] = add(j, ct); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), 5126)
    print("しまう", n["name"], int((u > 0).sum()), "/", len(P), "点")
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", dst)
