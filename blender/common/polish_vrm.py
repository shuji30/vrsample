# 仕上げの直し（後処理）。元は必ず控え export/girl-<名前>-before-polish.vrm を使い、このあと slim_vrm.py を掛ける
#   python -I blender/common/polish_vrm.py <名前> <控え.vrm> <出力.vrm>
#   全員：目の映り込みを弱める（つるつるのままだと、横を見たとき明るい窓が映って黒目が白く曇る。光の点は目の絵に描いてある）
#   水着：前髪の深い切れ目をふさぎ、毛先を細かく描き直す。眉間の細い尾根と両わきの溝をならす
#   ストリート：舌・歯・口の中のてかりを抑える。舌を広げ、下唇から点々とのぞく下の歯を下げる
import sys, importlib.util
from pathlib import Path
import numpy as np
R = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(R/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss, facet
vrm_io.NC["MAT4"] = 16
NAME, SRC, DST = sys.argv[1:4]
C = dict(eye=.15, mouth=.12,                # 目と、口の中の映り込みの強さ（1 で元のまま）
         brow=60, nose=20, ridge=.0042, fill=.0012, long=.0035,   # 水着：眉間と、鼻筋・目頭の下をならす回数、通し直す丸い鼻筋の高さ、前髪を伸ばす量（m）、鼻筋の両わきの溝を埋める量（m）
         tip=(.012, .010),                  # 水着：前髪の毛先のそろい方（毛先の長さのばらつき、細い毛の長さ。絵の高さに対する割合）
         tongue=1.25, low=.0018)            # ストリート：舌の幅の倍率、下の歯を下げる量（m）
V = Vrm(SRC); J = V.J; ex = J["asset"].setdefault("extras", {}); assert not ex.get("polish"), "控えから、1 度だけ作る"; unit = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def spec(name, f):
    for m in J["materials"]:
        if m["name"] == name: m.setdefault("extensions", {}).setdefault("KHR_materials_specular", {})["specularFactor"] = f; J["extensionsUsed"] = sorted({*J.get("extensionsUsed", []), "KHR_materials_specular"})
def comp(P, T):
    l = np.arange(len(P))
    while True:
        a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
        if (q == l).all(): return l
        l = q
def relax(P, T, w, n, X=None):
    _, f, u = np.unique(np.rint(P*1e5), axis=0, return_index=True, return_inverse=True); u = u.ravel(); Z = (P if X is None else X)[f].copy(); g = w[f][:, None]; W = u[T]; e = np.unique(np.sort(np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; e = np.r_[e, e[:, ::-1]]; c = np.maximum(np.bincount(e[:, 0], minlength=len(Z)), 1)[:, None]
    for _ in range(n): a = np.zeros_like(Z); np.add.at(a, e[:, 0], Z[e[:, 1]]); Z += (a/c-Z)*g*.5
    return Z[u]
spec("X_Eye", C["eye"])
if NAME == "swim":
    hb = {n: x["node"] for n, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; S = J["skins"][0]; I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); E = np.linalg.inv(I[S["joints"].index(hb["leftEye"])])[:3, 3]
    m, p = V.prims("X_Skin")[0]; at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); x, y, z = np.abs(P[:, 0]), P[:, 1]-E[1], P[:, 2]-E[2]
    rr = np.hypot((x-E[0])/.0215, y/np.where(y > 0, .0125, .0095)); w = ss((.024-x)/.008)*ss((rr-1.05)/.35)*ss((y+.016)/.012)*ss((.034-y)/.016)*ss((z-.004)/.008); Q = P.copy(); Q[:, 2] += C["fill"]*np.exp(-((x-.0105)/.0050)**2-((y+.002)/.0100)**2)*w; Q = relax(P, T, w, C["brow"], Q); off = ss((rr-1.04)/.25)*ss((z-.002)/.006); w2 = np.maximum(ss((.019-x)/.008)*ss((y+.037)/.015)*ss((.012-y)/.010), .75*ss((.030-x)/.008)*ss((y+.026)/.010)*ss((.006-y)/.008))*off; Q = relax(P, T, w2, C["nose"], Q); Q[:, 2] += C["ridge"]*np.exp(-(x/.0062)**2)*ss((y+.037)/.018)*ss((.010-y)/.022); w = np.maximum(w, w2); print("眉間 動いた量 最大mm %.1f" % (np.linalg.norm(Q-P, axis=1).max()*1e3))
    n = V.get(at["NORMAL"]).astype(float); n1 = unit(n+(facet(Q, T, P)-facet(P, T, P))*ss(np.linalg.norm(Q-P, axis=1)/.0002)[:, None]); n1 = unit(relax(P, T, w, 14, n1)); at["POSITION"], at["NORMAL"] = V.add(Q), V.add(n1)
    sp = importlib.util.spec_from_file_location("k", R/"girl-knit"/"scripts"/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k); rng = np.random.default_rng(3)
    m, p = V.prims("X_HairWavy_M")[0]; at = p["attributes"]; H = V.get(at["POSITION"]).astype(float); uv = V.get(at["TEXCOORD_0"]); assert len(H) == 3516 and uv[2628:, 0].max() < .2135; H[2628:, 1] -= C["long"]*ss((uv[2628:, 1]-.45)/.5); B = H[2628:]; B += unit((B-[0, 0, .03])*[1, 0, 1])*.0022*ss((uv[2628:, 1]-.35)/.3)[:, None]; at["POSITION"] = V.add(H)      # 2628 番からが前髪の板。眉が突き抜けないよう下の方を外へ
    M = J["materials"][p["material"]]; im = J["images"][J["textures"][M["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); a = k.png_read(bytes(V.B[o:o+v["byteLength"]])).copy(); h, W = a.shape[:2]; X = int(.2135*W); r = a[:, :X]; op = r[..., 3] > 127; last = np.array([np.flatnonzero(op[:, c]).max() if op[:, c].any() else 0 for c in range(X)]); base = np.percentile(last, 75)/h; print("前髪の毛先 絵の高さの割合 今", np.percentile(last/h, (5, 25, 50, 75, 95)).round(3))
    run = np.where(op, np.arange(h)[:, None], 0); run = np.maximum.accumulate(run, 0); first = op.argmax(0)      # 抜けている所の色は、同じ列のすぐ上の毛の色で埋める
    col = np.take_along_axis(r[..., :3], np.maximum(run, 0)[..., None], 0).astype(float); near = np.array([np.abs(np.flatnonzero(op.any(0))-c).argmin() for c in range(X)]); L = np.zeros(X); c = 0
    while c < X:      # 毛束ごとに、斜めにそいだ毛先。ところどころに細いすき間
        wd = int(rng.integers(6, 22)); q = np.arange(c, min(c+wd, X)); g = (q-c)/max(wd-1, 1); L[q] = base-C["tip"][0]*rng.random()**2-C["tip"][1]*np.abs(g-rng.choice([.15, .4, .6, .85]))**1.2
        if rng.random() < .35: L[q[:3]] -= np.array([.012, .024, .010])[:len(q[:3])]*rng.uniform(.5, 1)
        c += wd
    L -= .0035*rng.random(X)
    yy = (np.arange(h)+.5)/h; al = np.where(yy[:, None] < L[None], 255, 0); r[..., :3] = np.clip(col, 0, 255).astype(np.uint8); r[..., 3] = al; d = k.png_write(a); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); im.update({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1})
if NAME == "street":
    for n in ("X_Tongue", "MouthInner"): spec(n, C["mouth"])
    spec("Teeth", .35); OPEN = ("exp-aa", "exp-ih", "exp-ou", "exp-ee", "exp-oh", "exp-happy", "exp-surprised")
    m, p = V.prims("X_Tongue")[0]; P = V.get(p["attributes"]["POSITION"]).astype(float); P[:, 0] *= C["tongue"]; p["attributes"]["POSITION"] = V.add(P)
    m, p = V.prims("Teeth")[0]; P = V.get(p["attributes"]["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); l = comp(P, T); ym = np.array([P[l == i][:, 1].mean() for i in l]); lo = ym < (ym.min()+ym.max())/2; print("下の歯の点", lo.sum(), "/", len(P))
    for nn, t in zip(m["extras"]["targetNames"], p["targets"]):
        if nn in OPEN: d = V.get(t["POSITION"]).astype(float); d[lo, 1] -= C["low"]; t["POSITION"] = V.add(d)
ex["polish"] = 1; V.save(DST); print(NAME, "できた")