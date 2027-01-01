# 短いスカートの骨の付き方を、すぐ下の服に合わせる。座ったとき、下の服がスカートを突き抜けるのを防ぐ。
#   python -I skirt_fit.py <元.vrm> <出力.vrm> <スカートのノード名> <下の服のノード名（, 区切り）> [すそで腰に残す割合] [上着のノード名] [体のノード名]
#   例： python -I skirt_fit.py girl-swim.vrm girl-swim-fit.vrm X_Skirt X_Shorts,X_Top .15 X_Top X_Body
#   ・スカートの点ごとに、近い下の服の点の付き方を、距離で重みを付けて平均する（布が体から離れるほど、広くならす）
#   ・上着を書くと、上着の裾の下に重なる所（スカートの上端と、下の服の腰まわり）を内側へ数 mm しまい、上着と同じ付き方にする
#   ・体も書くと、腰まわりの服に隠れている肌も 10mm 内側へしまう（座ったとき、お腹の肌が上着を突き抜けるため）
#   ・立っているときの形・UV・材質は変えない。skirt_sway.py より前に掛ける
import sys, json, struct, numpy as np
src, dst, SK, UNDER = sys.argv[1:5]; KEEP = float(sys.argv[5]) if len(sys.argv) > 5 else 0.; OVER = sys.argv[6] if len(sys.argv) > 6 else None; BODY = sys.argv[7] if len(sys.argv) > 7 else None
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


hips = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["hips"]["node"]
under = [(n, p["attributes"]) for n in N if n.get("name") in UNDER.split(",") and "mesh" in n for p in J["meshes"][n["mesh"]]["primitives"]]; assert under, "下の服が無い"
UP = np.concatenate([get(a["POSITION"]) for _, a in under]).astype(float); UW = np.concatenate([full(n, a) for n, a in under])
sk = [(n, p["attributes"]) for n in N if n.get("name") == SK and "mesh" in n for p in J["meshes"][n["mesh"]]["primitives"]]; assert sk, "スカートが無い"
hem = min(get(a["POSITION"])[:, 1].min() for _, a in sk); top = max(get(a["POSITION"])[:, 1].max() for _, a in sk)
for n, at in sk:
    P = get(at["POSITION"]).astype(float); W = np.zeros((len(P), len(N)))
    for i, p in enumerate(P):
        d = np.linalg.norm(UP-p, axis=1); m = d.min(); w = np.exp(-.5*((d-m)/max(.008, m*.35))**2); W[i] = (w[:, None]*UW).sum(0)/w.sum()
    k = KEEP*np.clip((top-P[:, 1])/(top-hem), 0, 1)[:, None]; W *= 1-k; W[:, hips] += k[:, 0]
    jo = S[n["skin"]]["joints"]; F = W[:, jo]; j = np.argsort(-F, 1)[:, :4]; w = np.take_along_axis(F, j, 1); lost = 1-w.sum(1); w[w < 1e-4] = 0; j[w == 0] = 0
    at["JOINTS_0"] = add(j, A[at["JOINTS_0"]]["componentType"]); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), 5126)
    print(SK, len(P), "点  4 本に入らず捨てた重み：最大 %.3f" % lost.max())
if OVER:                                      # 上着の裾の下へしまう
    ov = [(n, p["attributes"]) for n in N if n.get("name") == OVER for p in J["meshes"][n["mesh"]]["primitives"]]; OP = np.concatenate([get(a["POSITION"]) for _, a in ov]).astype(float); OW = np.concatenate([full(n, a) for n, a in ov]); y0 = OP[:, 1].min()
    for n, at, lo, hi, mm in [(n, a, y0-.008, y0+.002, .004) for n, a in sk]+[(n, a, y0-.030, y0, .009) for n, a in under if n.get("name") != OVER]+[(n, p["attributes"], y0-.030, y0, .010) for n in N if BODY and n.get("name") == BODY for p in J["meshes"][n["mesh"]]["primitives"] if (get(p["attributes"]["POSITION"])[:, 1] < y0).any()]:
        P = get(at["POSITION"]).astype(float); W = full(n, at); u = np.clip((P[:, 1]-lo)/(hi-lo), 0, 1); u = u*u*(3-2*u)
        if n.get("name") == BODY: u *= np.clip((y0+.11-P[:, 1])/.04, 0, 1)*(np.abs(P[:, 0]) < .2)      # 腰まわりだけ。腕は動かさない
        for i in np.nonzero(u)[0]:
            d = np.linalg.norm(OP-P[i], axis=1); w = np.exp(-.5*((d-d.min())/.008)**2); W[i] = W[i]*(1-u[i])+u[i]*(w[:, None]*OW).sum(0)/w.sum()
        q = OP[OP[:, 1] < y0+.03]; c = np.array([0, 0, (q[:, 2].min()+q[:, 2].max())/2]); r = (P-c)*(1, 0, 1); r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-6); P -= r*(u*mm)[:, None]
        F = W[:, S[n["skin"]]["joints"]]; j = np.argsort(-F, 1)[:, :4]; w = np.take_along_axis(F, j, 1); w[w < 1e-4] = 0; j[w == 0] = 0
        ct = A[at["JOINTS_0"]]["componentType"]; at["POSITION"] = add(P, 5126, "VEC3"); A[-1].update(min=P.astype(np.float32).min(0).tolist(), max=P.astype(np.float32).max(0).tolist()); at["JOINTS_0"] = add(j, ct); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), 5126)
        print("しまう", n["name"], int((u > 0).sum()), "点")
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", dst)
