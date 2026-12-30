# ストリートの子の体つき：肩幅を狭め、頭を 7.5 頭身の大きさにする（後処理）
#   python -I blender/girl-street/scripts/body_street.py <元.vrm> <出力.vrm> [頭身 [肩を片側で寄せる量 m]]      元は hair_street.py の出力
#   体・服・髪・表情の動き・骨を同じ式で動かすので、重なりや動きは崩れない。頭身＝身長 ÷（あご先から頭のてっぺんまで。髪は入れない）
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); import vrm_io; from vrm_io import Vrm, ss
vrm_io.NC["MAT4"] = 16
V = Vrm(sys.argv[1]); J = V.J; HEADS = float(sys.argv[3]) if len(sys.argv) > 3 else 7.5; D = float(sys.argv[4]) if len(sys.argv) > 4 else .026
assert len(J["skins"]) == 1
ND = J["nodes"]; hb = {k: x["node"] for k, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; par = {c: i for i, n in enumerate(ND) for c in n.get("children", [])}; S = J["skins"][0]; jo = S["joints"]
def under(i): return {i}.union(*[under(c) for c in ND[i].get("children", [])])
I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); BM = {q: np.linalg.inv(I[k]) for k, q in enumerate(jo)}; W = {q: m[:3, 3] for q, m in BM.items()}      # 体の点を作った姿勢での、骨の向きと位置。待機姿勢（両腕を横に広げた形）とは違うので、骨の移動は、親の骨から見た位置で書く
loc = lambda q, w: BM[par[q]][:3, :3].T @ (w[q]-w[par[q]]); assert max(np.abs(loc(q, W)-ND[q].get("translation", (0, 0, 0))).max() for q in jo if par.get(q) in BM) < 1e-3, "骨の位置と点の基準が合わない"
nm = lambda p: J["materials"][p["material"]]["name"]; prims = [p for m in J["meshes"] for p in m["primitives"]]; HAIR = ("HairStrand", "X_HairPony_M")

# 頭の倍率：あごの高さの、首のまん中を中心に大きくする
C = np.array([0, 1.405, W[hb["neck"]][2]+.012]); sk = np.concatenate([V.get(p["attributes"]["POSITION"]) for p in prims if nm(p) == "X_Skin"]); c = sk[(np.abs(sk[:, 0]) < .004) & (sk[:, 2] > .078) & (sk[:, 1] > 1.40) & (sk[:, 1] < 1.45)]; chin, top = c[:, 1].min(), sk[:, 1].max(); ic = int(np.argmin(((sk-c[c[:, 1].argmin()])**2).sum(1))); fl = min(V.get(p["attributes"]["POSITION"])[:, 1].min() for p in prims)
K = (C[1]-fl)/(HEADS*(top-chin)-(top-C[1])); grow = lambda y: ss((y-1.378)/.050)
# 肩
xa, ya = abs(W[hb["leftUpperArm"]][0]), W[hb["leftUpperArm"]][1]; arm = {**{i: 1. for i in under(hb["leftUpperArm"])}, **{i: -1. for i in under(hb["rightUpperArm"])}}; assert W[hb["leftUpperArm"]][0] > .14, "肩はすでに狭めてある。元から作り直す"; NK = under(hb["neck"]); HD = under(hb["head"]); aw, hw = np.array([arm.get(q, 0) for q in jo]), np.array([float(q in NK) for q in jo])
print("頭身 %.2f -> %.2f 頭の倍率 %.3f 肩の関節の幅 mm %d -> %d" % ((top-fl)/(top-chin), HEADS, K, xa*2e3, (xa-D)*2e3))
done, seen = {}, set()
for p in prims:
    A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); jn = V.get(A["JOINTS_0"]).astype(int); w = V.get(A["WEIGHTS_0"]).astype(float); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); a, h = (w*aw[jn]).sum(1), (w*hw[jn]).sum(1)
    g = np.ones(len(P)) if nm(p) in HAIR else grow(P[:, 1])*(1-np.minimum(np.abs(a), 1)); f = ss((np.abs(P[:, 0])-.040)/(xa-.040))*ss((P[:, 1]-(ya-.19))/.14)
    if nm(p) in HAIR: f = 0*f
    Q = P.copy(); Q[:, 0] -= D*(a+np.sign(P[:, 0])*np.clip(1-np.abs(a)-h, 0, 1)*f); Q += (Q-C)*((K-1)*g)[:, None]
    key = (A["POSITION"], A["JOINTS_0"], A["WEIGHTS_0"]); done.setdefault(key, None)
    if done[key] is None: done[key] = V.add(Q)
    A["POSITION"] = done[key]
    for t in p.get("targets", []):
        d = V.get(t["POSITION"]).astype(float)
        if np.abs(d).max() > 1e-7 and g.max() > 0: t["POSITION"] = V.add(d*(1+(K-1)*g)[:, None])
new = {}
for q in jo:
    x = W[q].copy(); x[0] -= D*arm.get(q, 0); new[q] = x+(x-C)*(K-1)*(1. if q in HD else 0. if q in arm else float(grow(x[1])))
for k, q in enumerate(jo):
    M = BM[q].copy(); M[:3, 3] = new[q]; I[k] = np.linalg.inv(M)
    if par.get(q) in BM: ND[q]["translation"] = loc(q, new).tolist()
    else: assert np.allclose(new[q], W[q])
S["inverseBindMatrices"] = V.add(I.transpose(0, 2, 1).reshape(-1, 16), "MAT4"); J["bufferViews"][-1].pop("target", None); lk = J["extensions"]["VRMC_vrm"].get("lookAt", {})
if "offsetFromHeadBone" in lk: lk["offsetFromHeadBone"] = (np.array(lk["offsetFromHeadBone"])*K).tolist()
V.save(sys.argv[2])
V = Vrm(sys.argv[2]); sk = np.concatenate([V.get(p["attributes"]["POSITION"]) for m in V.J["meshes"] for p in m["primitives"] if V.J["materials"][p["material"]]["name"] == "X_Skin"]); tp, ch = sk[:, 1].max(), sk[ic, 1]; print("書き出し後の頭身 %.2f 頭の高さ mm %.0f 身長 m %.3f" % ((tp-fl)/(tp-ch), (tp-ch)*1e3, tp-fl))
