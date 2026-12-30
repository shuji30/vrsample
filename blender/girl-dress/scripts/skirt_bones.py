# ドレスのスカートを、左右の脚ではなく「前の布」「後ろの布」の 2 本の骨（hemFront・hemBack）に付け替える（pack_vrm.py のあとに流す）。
#   python -I skirt_bones.py <元.vrm> <出力.vrm>
#   元の重みは、左半分が左脚・右半分が右脚・腰まわりも腿に 0.72 付いていて、歩くとズボンのように左右が別々に動き、腰の布ごとねじれていた。
#   前の布は前に出ている脚に、後ろの布は後ろの脚に付いて動く。骨を回すのは src/character.js の followHem()。座って両脚がそろうと、前後とも腿と同じ向きになる
import sys, json, struct, numpy as np
TOP, BOTTOM, OWN = 1.06, .82, .35      # 腰に付けたままにする高さ、腿の動きに付ける高さ（m）、横の布がその側の脚に付く割合
MESH, MAT = "X_Skirt", "X_Satin"
raw = open(sys.argv[1], "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); N, A, S = J["nodes"], J["accessors"], J["skins"]
DT = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}; NC = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
assert not any(n.get("name") == "hemFront" for n in N), "すでに付け替えてある"


def get(i):
    a = A[i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; assert "sparse" not in a and "byteStride" not in v or v["byteStride"] == c*DT[a["componentType"]]().itemsize
    return np.frombuffer(BIN, DT[a["componentType"]], a["count"]*c, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, c).copy()


def add(x, ty, ct):
    x = np.ascontiguousarray(x, DT[ct]); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": x.nbytes}); BIN.extend(x.tobytes())
    A.append({"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": len(x), "type": ty}); return len(A)-1


HB = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]; hips, LL, RL = (HB[k]["node"] for k in ("hips", "leftUpperLeg", "rightUpperLeg"))
node = next(n for n in N if "mesh" in n and "skin" in n and any(J["materials"][p["material"]]["name"] == MAT for p in J["meshes"][n["mesh"]]["primitives"]) and J["meshes"][n["mesh"]]["name"].startswith(MESH)); mesh = J["meshes"][node["mesh"]]; sk = S[node["skin"]]
I = get(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); jn = sk["joints"]; W = {j: np.linalg.inv(I[k]) for k, j in enumerate(jn)}      # 骨の、立っているときの位置
p = (W[LL][:3, 3]+W[RL][:3, 3])/2; p[0] = 0; new = []
for nm in ("hemFront", "hemBack"):
    N.append({"name": nm, "translation": (np.linalg.inv(W[hips])@np.r_[p, 1])[:3].tolist()}); new.append(len(N)-1); N[hips].setdefault("children", []).append(len(N)-1)
M = np.eye(4); M[:3, :3] = W[hips][:3, :3]; M[:3, 3] = p; Ii = np.linalg.inv(M)
for q in {id(x): x for x in S if hips in x["joints"]}.values():
    if q is not sk: continue
    q["joints"] = jn+new; q["inverseBindMatrices"] = add(np.concatenate([I, Ii[None], Ii[None]]).transpose(0, 2, 1).reshape(-1, 16), "MAT4", 5126)
h, l, r, f, b = jn.index(hips), jn.index(LL), jn.index(RL), len(jn), len(jn)+1
for q in mesh["primitives"]:
    at = q["attributes"]; P = get(at["POSITION"]).astype(float); c = np.array((0, 0, (P[:, 2].min()+P[:, 2].max())/2)); an = np.arctan2(P[:, 0]-c[0], P[:, 2]-c[2]); k = 1-ss((P[:, 1]-BOTTOM)/(TOP-BOTTOM)); own = OWN*np.sin(an)**2*ss(np.abs(P[:, 0])/.08); fr = ss((np.cos(an)+.75)/1.5)
    w = np.c_[1-k, k*own, k*(1-own)*fr, k*(1-own)*(1-fr)]; j = np.c_[np.full(len(P), h), np.where(P[:, 0] > 0, l, r), np.full(len(P), f), np.full(len(P), b)]; j[w == 0] = 0
    ct = A[at["JOINTS_0"]]["componentType"]; at["JOINTS_0"] = add(j, "VEC4", ct if j.max() < 256 or ct != 5121 else 5123); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), "VEC4", 5126); print(mesh["name"], len(P), "verts  pivot", p.round(4))
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(sys.argv[2], "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", sys.argv[2])