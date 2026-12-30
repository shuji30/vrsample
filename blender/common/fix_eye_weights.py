# 目玉のほか（肌・唇・歯・まつ毛など）が目の骨や、髪の揺れ骨（hairSwing）に付いていたら、頭の骨へ移す
#   目の骨に付いたままだと、目線が動いたとき口や前髪の下の肌が一緒に回り、歯が口から出る。揺れ骨に付いたままだと、髪が大きく揺れたとき、顔とあごが引きのばされて崩れる
#   python -I blender/common/fix_eye_weights.py <元.vrm> <出力.vrm>      何度掛けても結果は同じ。形も容量も変わらない
import sys, json, struct, numpy as np
EYE = ("X_Eye",)                                     # 目の骨に付いていてよい材質（目玉）
raw = open(sys.argv[1], "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); out = bytearray(raw); base = 28+jl
DT = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}; H = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]


def view(i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; d = np.dtype(DT[a["componentType"]]); st = v.get("byteStride", 4*d.itemsize); assert a["type"] == "VEC4" and "sparse" not in a
    return np.ndarray((a["count"], 4), d, out, base+v.get("byteOffset", 0)+a.get("byteOffset", 0), (st, d.itemsize))


keep, todo = set(), {}
for n in J["nodes"]:
    if "mesh" not in n or "skin" not in n: continue
    jn = J["skins"][n["skin"]]["joints"]; ids = [jn.index(H[k]["node"]) for k in ("leftEye", "rightEye")]+[i for i, k in enumerate(jn) if J["nodes"][k].get("name", "").startswith("hairSwing")], jn.index(H["head"]["node"])
    for p in J["meshes"][n["mesh"]]["primitives"]:
        at = p["attributes"]; k = (at["JOINTS_0"], at["WEIGHTS_0"]); m = J["materials"][p["material"]]["name"]; assert "JOINTS_1" not in at
        if "Hair" in m: continue                     # 髪は揺れてよい
        if m in EYE: keep.update(k)
        else: todo[k] = (m, *ids)
for (a, b), (m, eyes, head) in todo.items():
    j, w = view(a), view(b); hit = np.isin(j, eyes) & (w > 0); rows = np.nonzero(hit.any(1))[0]
    if not len(rows): continue
    assert a not in keep and b not in keep and w.dtype == np.float32, m
    for i in rows:
        s = np.nonzero(hit[i] | ((j[i] == head) & (w[i] > 0)))[0]; t = w[i, s].sum(); w[i, s] = 0; j[i, s] = 0; j[i, s[0]] = head; w[i, s[0]] = t
    print(m, len(rows), "点を頭の骨へ。重みの合計", round(float(w.sum(1).min()), 4), "-", round(float(w.sum(1).max()), 4))
open(sys.argv[2], "wb").write(out); print("wrote", sys.argv[2])