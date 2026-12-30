# 完成した VRM の後頭部を、前後に縮める。頭と髪を同じ式（位置の関数）で動かすので、地肌は出ない。顔・耳・首・肩にかかる髪は動かさない。
#   使い方：python blender/common/slim_back_vrm.py <元.vrm> <出力.vrm> <縮める割合> [材質,材質…]
#   ニットの子：元は blender/girl-knit/export/girl-knit-before-slim.vrm、割合は .24（二度掛けしないよう、必ず控えから作る）
#   ほかの子は real_vrm.py の slim で同じことをしている
import sys, json, struct
import numpy as np


def slim(src, dst, k, mats, side=.04):
    raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); N = J["nodes"]; par = {c: i for i, n in enumerate(N) for c in n.get("children", [])}
    ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
    def arr(i):
        a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; assert a["componentType"] == 5126 and a["type"] == "VEC3" and "sparse" not in a and v.get("byteStride", 12) == 12
        return np.frombuffer(BIN, np.float32, a["count"]*3, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, 3)
    ey = 0.; i = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["leftEye"]["node"]
    while i is not None: ey += N[i].get("translation", (0, 0, 0))[1]; i = par.get(i)
    use = {}
    for m in J["meshes"]:
        for p in m["primitives"]:
            n = J["materials"][p["material"]]["name"]
            if n in mats: use[p["attributes"]["POSITION"]] = n
    assert set(use.values()) == set(mats), "材質が見つからない"
    sk = np.concatenate([arr(i) for i, n in use.items() if n == mats[0]]); b = sk[(sk[:, 1] > ey+.03) & (sk[:, 1] < ey+.08)]; zc = (b[:, 2].min()+b[:, 2].max())/2
    for i, n in use.items():
        P = arr(i); q = P.astype(float); d = np.maximum(zc-.004-q[:, 2], 0); w = ss(d/.045)*ss((q[:, 1]-ey+.095)/.085); q[:, 2] += d*k*w; q[:, 0] *= 1-side*w
        mv = np.linalg.norm(q-P, axis=1); print(n, "moved", int((mv > 1e-5).sum()), "max mm", round(float(mv.max())*1e3, 1), "back z", round(float(P[P[:, 1] > ey, 2].min()), 4), "->", round(float(q[q[:, 1] > ey, 2].min()), 4))
        P[:] = q.astype(np.float32); a = J["accessors"][i]; a["min"] = P.min(0).tolist(); a["max"] = P.max(0).tolist()
    js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode("utf-8"); js += b" "*(-len(js) % 4)
    with open(dst, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN)
    print("wrote", dst)


if __name__ == "__main__": slim(sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4].split(",") if len(sys.argv) > 4 else ["X_Skin", "X_HairBrows_M"])