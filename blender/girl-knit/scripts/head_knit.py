# ニットの子の頭の大きさ：7.5 頭身にする（後処理）
#   python -I blender/girl-knit/scripts/head_knit.py <hair_long_knit.py の出力> <出力.vrm> [頭身]      このあと slim_vrm.py
#   首を中心に、顔・髪・えり・表情の動き・骨を同じ式で大きくする。肩から下は変えない。頭身＝身長（靴を含む）÷（あご先から頭のてっぺんまで。髪は入れない）
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss
vrm_io.NC["MAT4"] = 16
V = Vrm(sys.argv[1]); J = V.J; HEADS = float(sys.argv[3]) if len(sys.argv) > 3 else 7.5; assert not J["asset"].get("extras", {}).get("head_knit"), "すでに大きくしてある。元から作り直す"
ND = J["nodes"]; hb = {k: x["node"] for k, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; par = {c: i for i, n in enumerate(ND) for c in n.get("children", [])}; assert len(J["skins"]) == 1; S = J["skins"][0]; jo = S["joints"]
def under(i): return {i}.union(*[under(c) for c in ND[i].get("children", [])])
I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); BM = {q: np.linalg.inv(I[k]) for k, q in enumerate(jo)}; W = {q: m[:3, 3] for q, m in BM.items()}
loc = lambda q, w: BM[par[q]][:3, :3].T @ (w[q]-w[par[q]]); err = max(np.abs(loc(q, W)-ND[q].get("translation", (0, 0, 0))).max() for q in under(hb["neck"]) if q in BM and par.get(q) in BM); assert err < 1e-3, err
nm = lambda p: J["materials"][p["material"]]["name"]; prims = [p for m in J["meshes"] for p in m["primitives"]]; sk = V.get(next(p for p in prims if nm(p) == "X_Skin")["attributes"]["POSITION"]).astype(float)
fl = min(V.get(p["attributes"]["POSITION"])[:, 1].min() for p in prims); c = np.flatnonzero((np.abs(sk[:, 0]) < .004) & (sk[:, 2] > .098) & (sk[:, 1] > 1.435) & (sk[:, 1] < 1.485)); ic = c[sk[c, 1].argmin()]; it = sk[:, 1].argmax(); chin, top = sk[ic, 1], sk[it, 1]
C = np.array([0, 1.425, W[hb["neck"]][2]+.012]); K = (C[1]-fl)/(HEADS*(top-chin)-(top-C[1])); print("あご %.3f 頭の上 %.3f 頭身 %.2f -> %.2f 倍率 %.3f" % (chin, top, (top-fl)/(top-chin), HEADS, K))
grow = lambda P: ss((P[:, 1]-1.400)/.048)*(1-ss((np.abs(P[:, 0])-.075)/.035)*(1-ss((P[:, 1]-1.44)/.03)))
done = {}
for p in prims:
    A = p["attributes"]; i = A["POSITION"]; P = V.get(i).astype(float); g = grow(P)
    if g.max() <= 0: continue
    gx = ss((P[:, 1]-1.200)/.255) if nm(p) in ("LongHair", "X_HairBrows_M", "BangStrand") else g      # 髪の横と前後は、頭から胸まで緩やかにつなぐ（首で切り替えると、髪がくびれる）
    if i not in done: done[i] = V.add(P+(P-C)*(K-1)*np.stack([gx, g, gx], 1))
    A["POSITION"] = done[i]
    for t in p.get("targets", []):
        d = V.get(t["POSITION"]).astype(float)
        if np.abs(d).max() > 1e-7: t["POSITION"] = V.add(d*(1+(K-1)*g)[:, None])
HD = under(hb["head"]); NK = under(hb["neck"]); new = {q: x+(x-C)*(K-1)*(1. if q in HD else float(grow(x[None])[0]) if q in NK else 0.) for q, x in W.items()}
for k, q in enumerate(jo):
    M = BM[q].copy(); M[:3, 3] = new[q]; I[k] = np.linalg.inv(M)
    if q in NK and par.get(q) in BM: ND[q]["translation"] = loc(q, new).tolist()
S["inverseBindMatrices"] = V.add(I.transpose(0, 2, 1).reshape(-1, 16), "MAT4"); J["bufferViews"][-1].pop("target", None); lk = J["extensions"]["VRMC_vrm"].get("lookAt", {})
if "offsetFromHeadBone" in lk: lk["offsetFromHeadBone"] = (np.array(lk["offsetFromHeadBone"])*K).tolist()
J["asset"].setdefault("extras", {})["head_knit"] = K; V.save(sys.argv[2])
V = Vrm(sys.argv[2]); sk = V.get(next(p for m in V.J["meshes"] for p in m["primitives"] if V.J["materials"][p["material"]]["name"] == "X_Skin")["attributes"]["POSITION"]); print("書き出し後の頭身 %.2f 頭の高さ mm %.0f 身長 m %.3f" % ((sk[it, 1]-fl)/(sk[it, 1]-sk[ic, 1]), (sk[it, 1]-sk[ic, 1])*1e3, sk[it, 1]-fl))