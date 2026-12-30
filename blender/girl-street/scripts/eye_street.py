# ストリートの子の目：見開いて大きすぎる目を、小さめで落ち着いた開きにする（後処理）
#   python -I blender/girl-street/scripts/eye_street.py <元.vrm> <出力.vrm> [目の倍率 [まぶたを下ろす割合 [内へ寄せる量 m]]]      元は body_street.py の出力
#   目玉・まぶた・まつ毛・二重の線・眉を同じ式で動かす。まぶたは、まばたきの動きを途中まで進めて下ろす。閉じ切る位置は変えない
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); import vrm_io; from vrm_io import Vrm, ss
vrm_io.NC["MAT4"] = 16
V = Vrm(sys.argv[1]); J = V.J; a = [float(x) for x in sys.argv[3:]]; SC, T, IN = (a+[.90, .13, .0015][len(a):])
ND = J["nodes"]; hb = {k: x["node"] for k, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; S = J["skins"][0]; jo = S["joints"]; I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); B = {q: np.linalg.inv(I[k]) for k, q in enumerate(jo)}
EY = [B[hb[n]][:3, 3].copy() for n in ("leftEye", "rightEye")]; nm = lambda p: J["materials"][p["material"]]["name"]
assert not J["asset"].get("extras", {}).get("eye_street"), "目はすでに直してある。元から作り直す"
R0, R1 = .026, .044
def move(P):      # 目を中心に縮めて、内へ寄せる
    Q, G = P.copy(), np.zeros(len(P))
    for c in EY:
        g = ss((R1-np.linalg.norm(P-c, axis=1))/(R1-R0))*(P[:, 0]*c[0] > 0)*ss(np.abs(P[:, 0])/.012); Q += (P-c)*((SC-1)*g)[:, None]; Q[:, 0] -= np.sign(c[0])*IN*g; G += g
    return Q, G
for m in J["meshes"]:
    names = m.get("extras", {}).get("targetNames") or m["primitives"][0].get("extras", {}).get("targetNames") or []
    for p in m["primitives"]:
        if nm(p) not in ("X_Skin", "X_Eye", "LashStrand", "LidCrease", "X_Brows_M"): continue
        P = V.get(p["attributes"]["POSITION"]).astype(float); Q, g = move(P); tg = p.get("targets", []); D = [V.get(t["POSITION"]).astype(float)*(1+(SC-1)*g)[:, None] for t in tg]; s = np.zeros_like(P); b = np.zeros_like(P)
        if "exp-blink" in names and nm(p) != "X_Eye":
            b = D[names.index("exp-blink")]; L = np.linalg.norm(b, axis=1); mv = L > 1e-6
            for c in EY:
                k = mv & (P[:, 0]*c[0] > 0); c2 = c-np.array([np.sign(c[0])*IN, 0, 0]); A, E = Q[k]-c2, Q[k]+b[k]-c2; M = A+T*(E-A); r = (1-T)*np.linalg.norm(A, axis=1)+T*np.linalg.norm(E, axis=1)      # 目玉に沿って下ろす。まっすぐ動かすと目玉に埋まる
                s[k] = M*(r/np.maximum(np.linalg.norm(M, axis=1), 1e-9))[:, None]-A
        print(nm(p), "まぶたの移動 最大mm %.1f" % (np.linalg.norm(s, axis=1).max()*1e3)); p["attributes"]["POSITION"] = V.add(Q+s); bb = np.maximum((b*b).sum(1), 1e-12)
        for t, d in zip(tg, D):
            if np.abs(d).max() > 1e-7: t["POSITION"] = V.add(d-s*np.clip((d*b).sum(1)/bb, 0, 1)[:, None])      # 目を閉じる動きは、下ろした分だけ短くする
par = {c: i for i, n in enumerate(ND) for c in n.get("children", [])}
for n, c in zip(("leftEye", "rightEye"), EY):
    q = hb[n]; M = B[q].copy(); M[0, 3] -= np.sign(c[0])*IN; I[jo.index(q)] = np.linalg.inv(M); H = B[par[q]]; ND[q]["translation"] = (H[:3, :3].T @ (M[:3, 3]-H[:3, 3])).tolist()
S["inverseBindMatrices"] = V.add(I.transpose(0, 2, 1).reshape(-1, 16), "MAT4"); J["bufferViews"][-1].pop("target", None); J["asset"].setdefault("extras", {})["eye_street"] = [SC, T, IN]
V.save(sys.argv[2])