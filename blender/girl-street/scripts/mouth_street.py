# ストリートの子の口：開きすぎる表情を小さくし、歯を入れ、舌と口の内張りを足す（後処理）
#   python -I blender/girl-street/scripts/mouth_street.py <元.vrm> <出力.vrm>      元は real_vrm.py の出力（歯がないもの）
#   歯は、体の土台が同じ水着の子の物を写す。舌と内張りは blender/common/add_tongue.py を使う
import sys, json, struct, importlib.util, tempfile, os
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[3]
OPEN = {"exp-aa": (.46, .9), "exp-ih": (.42, .8), "exp-ou": (.38, 1.), "exp-ee": (.50, .8), "exp-oh": (.46, 1.), "exp-happy": (.45, .62), "exp-surprised": (.62, 1.)}      # 口の動きを何倍にするか（上下・前後、横幅）
WIDE, DEEP, LOW = 1.05, .0010, .0008      # 歯の並びの幅の倍率、唇の裏から奥へ離す量、下の歯の先を下唇のふちより下げる量
JAW = (.45, .0050, .88)                 # 下の歯：高さの倍率と、さらに奥へ下げる量（どちらも、あごの肌を突き抜けないように）、下唇に付いて下がる割合
TONGUE, FOLLOW = -.0035, (.45, .40)     # 舌の先の高さ（下唇のふちから）、下の歯に付いて動く割合。口を開けたとき、下唇の上から少し見える高さ
sys.path.insert(0, str(Path(__file__).resolve().parent)); from vrm_io import Vrm, ss, DT, NC


names = lambda m, p: (m.get("extras") or p.get("extras"))["targetNames"]
V = Vrm(sys.argv[1]); assert not V.prims("Teeth"), "すでに歯がある。歯のない元から作り直す"; D = Vrm(ROOT/"models"/"girl-swim.vrm")
lm, lp = V.prims("X_Lip")[0]; L = V.get(lp["attributes"]["POSITION"]).astype(float); tn = names(lm, lp); eye = V.get(V.prims("X_Eye")[0][1]["attributes"]["POSITION"])[:, 1].mean(); lip = L[:, 1].mean()

# 1) 口の開きを小さくする。目元の動き（笑顔の細めた目など）は変えない
for nm in ("X_Skin", "X_Lip"):
    m, p = V.prims(nm)[0]; P = V.get(p["attributes"]["POSITION"]).astype(float); w = (1-ss((P[:, 1]-lip-.022)/(eye-.014-lip-.022)))[:, None]
    for n, t in zip(names(m, p), p["targets"]):
        if n not in OPEN: continue
        f, g = OPEN[n]; k = 1+(np.array([g, f, f])-1)*w; t["POSITION"] = V.add(V.get(t["POSITION"])*k)
        if "NORMAL" in t: t["NORMAL"] = V.add(V.get(t["NORMAL"])*(1+(f-1)*w))
LD = {n: V.get(t["POSITION"]).astype(float) for n, t in zip(tn, lp["targets"])}
mid = np.abs(L[:, 0]) < .004; dy = LD["exp-surprised"][:, 1]; cut = (dy[mid].min()+dy[mid].max())/2; lo = mid & (dy < cut); up = mid & (dy > cut); lrim = np.flatnonzero(lo)[L[lo, 1] > L[lo, 1].max()-.0008]      # 下唇の上のふち
print("口の開き mm", {n: round(float(((L+LD[n])[up, 1].min()-(L+LD[n])[lrim, 1].max())*1e3), 1) for n in OPEN})

def smooth_mouth():
    """口のまわりのしわ：唇のふち・鼻・口の中は動かさず、すぐ外の肌だけを、形も面の向きもならす。表情で動いたあとの形にも同じ処理を掛ける"""
    _, p = V.prims("X_Skin")[0]; A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); N = V.get(A["NORMAL"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int)
    _, first, k = np.unique(np.round(P*2e4).astype(int), axis=0, return_index=True, return_inverse=True); k = k.ravel(); m = len(first); t = k[T]; e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]
    q = P[first]; near = np.flatnonzero((np.abs(q[:, 0]) < .06) & (np.abs(q[:, 1]-lip) < .06) & (q[:, 2] > .08)); d = np.full(m, 9.); d[near] = np.sqrt(((q[near, None]-L[None])**2).sum(2).min(1))                       # 唇までの距離
    rim = d < 5e-5; ok = ~rim; c = np.arange(m)                                              # 唇のふちで切り分けて、顔の外側とつながっている肌だけを対象にする（口の中の肌を除く）
    ee = e[ok[e].all(1)]
    while True:
        b = c.copy(); lo_ = c[ee].min(1); np.minimum.at(b, ee[:, 0], lo_); np.minimum.at(b, ee[:, 1], lo_); b = b[b]
        if (b == c).all(): break
        c = b
    outer = c == c[int(np.argmin(np.abs(q-[.045, lip, .10]).sum(1)))]; x, y, z = np.abs(q[:, 0]), q[:, 1]-lip, q[:, 2]
    top = np.where(x < .013, .0165, .0165+.010*ss((x-.013)/.007)); w = ss((.050-x)/.016)*ss((top-y)/.005)*ss((y+.034)/.012)*ss((z-.095)/.015)*outer; w = w*(1-ss((x-.012)/.004)*.9*(1-ss((d-.0008)/.0030))); w[rim] = 0; print("口のまわりをならす点", int((w > .05).sum()), "唇のふち", int(rim.sum()))
    e2 = np.concatenate([e, e[:, ::-1]]); e2 = e2[w[e2[:, 0]] > 1e-4]; e2 = e2[(outer | rim)[e2[:, 1]]]; deg = np.maximum(np.bincount(e2[:, 0], minlength=m), 1)[:, None]
    avg = lambda X: np.stack([np.bincount(e2[:, 0], X[e2[:, 1], j], minlength=m) for j in range(3)], 1)/deg; unit = lambda v: v/(np.linalg.norm(v, axis=1, keepdims=True)+1e-12)
    def flat(X, it=50):
        for _ in range(it): X = X+(w*.6)[:, None]*(avg(X)-X)
        return X
    ts = t[(outer | rim)[t].all(1)]                                                          # 面の向きは、外側の肌の三角形だけから作る
    nw = np.maximum(w, 0); nw[rim] = ss((.0165-np.abs(y[rim]))/.004); er = np.concatenate([e, e[:, ::-1]]); er = er[(outer | rim)[er].all(1) & (nw[er[:, 0]] > 1e-4)]; dr = np.maximum(np.bincount(er[:, 0], minlength=m), 1)[:, None]
    def normal(X):
        f = np.cross(X[ts[:, 1]]-X[ts[:, 0]], X[ts[:, 2]]-X[ts[:, 0]]); a = unit(np.stack([np.bincount(ts.ravel(), np.repeat(f[:, j], 3), minlength=m) for j in range(3)], 1))
        for _ in range(12): a = a+(nw*.6)[:, None]*(np.stack([np.bincount(er[:, 0], a[er[:, 1], j], minlength=m) for j in range(3)], 1)/dr-a)
        return unit(a)
    Q = flat(q); mv = Q-q; g = np.minimum(nw*2, 1)[k][:, None]; g[~(outer | rim)[k]] = 0; N1 = normal(Q); M = unit(N*(1-g)+N1[k]*g); print("動いた最大 mm", round(float(np.linalg.norm(mv, axis=1).max()*1e3), 2))
    for x_ in p["targets"]:
        D_ = V.get(x_["POSITION"]).astype(float); X = q+D_[first]
        if np.abs(D_[first][w > 0]).max() < 1e-6: continue
        R = flat(X); x_["POSITION"] = V.add(D_+(R-X-mv)[k])
        if "NORMAL" in x_: B_ = V.get(x_["NORMAL"]).astype(float); x_["NORMAL"] = V.add(unit((N+B_)*(1-g)+normal(R)[k]*g)-M)
    A["POSITION"], A["NORMAL"] = V.add(P+mv[k]), V.add(M)


smooth_mouth()

# 2) 歯：水着の子の歯を写し、下の歯は下唇のふちについて動かす（上の歯の高さは add_tongue.py が決める）
sm, sp = D.prims("Teeth")[0]; T = D.get(sp["attributes"]["POSITION"]).astype(float); sd = D.get(sp["targets"][names(sm, sp).index("exp-surprised")]["POSITION"]); q = T[:, 1]+sd[:, 1]; low = q < q.mean(); assert low.sum() == len(T)//2
T[:, 0] *= WIDE; back = L[mid, 2].min(); T[:, 2] += back-DEEP-T[:, 2].max(); T[low, 2] -= JAW[1]; T[low, 1] = T[low, 1].max()+(T[low, 1]-T[low, 1].max())*JAW[0]; T[low, 1] += L[lrim, 1].max()-LOW-T[low & (np.abs(T[:, 0]) < .006), 1].max()
half = np.abs(L[:, 0]).max(); W = V.get(lp["attributes"]["WEIGHTS_0"]); jo = V.get(lp["attributes"]["JOINTS_0"]); at = lp["attributes"]; tg = []
for n in tn:
    d = LD[n]; e = np.zeros_like(T); r = np.abs((L+d)[:, 0]).max()/half; e[:, 0] = T[:, 0]*(np.clip(r, .8, 1.10)-1); e[low, 1:] = d[lrim, 1:].mean(0)*[JAW[2], 1]; tg.append({"POSITION": V.add(e)})
body = V.J["meshes"].index(lm); node = next(k for k in V.J["nodes"] if k.get("mesh") == body)
V.J["materials"].append({"name": "Teeth", "doubleSided": True, "pbrMetallicRoughness": {**{k: x for k, x in D.J["materials"][sp["material"]]["pbrMetallicRoughness"].items() if not k.endswith("Texture")}}})
h = jo[int(np.argmax(W.max(1)))].copy(); hw = np.zeros((len(T), 4), np.float32); hw[:, 0] = 1; hj = np.zeros((len(T), 4), jo.dtype); hj[:, 0] = h[int(np.argmax(W[int(np.argmax(W.max(1)))]))]
V.J["meshes"].append({"name": "X_Teeth", "extras": {"targetNames": tn}, "primitives": [{"attributes": {"POSITION": V.add(T), "NORMAL": V.add(D.get(sp["attributes"]["NORMAL"])), "JOINTS_0": V.add(hj, "VEC4", V.J["accessors"][at["JOINTS_0"]]["componentType"]), "WEIGHTS_0": V.add(hw, "VEC4")},
                        "indices": V.add(D.get(sp["indices"]).ravel(), "SCALAR", 5123, 34963), "material": len(V.J["materials"])-1, "mode": 4, "targets": tg}], "weights": [0]*len(tn)})
V.J["nodes"].append({k: x for k, x in node.items() if k in ("skin", "translation", "rotation", "scale")} | {"name": "X_Teeth", "mesh": len(V.J["meshes"])-1}); new = len(V.J["nodes"])-1; old = V.J["nodes"].index(node)
par = next((k for k in V.J["nodes"] if old in k.get("children", [])), None); (par["children"] if par else V.J["scenes"][V.J.get("scene", 0)]["nodes"]).append(new)
for e in V.J["extensions"]["VRMC_vrm"]["expressions"].get("preset", {}).values():                                       # 表情が体のメッシュを動かすとき、歯も同じ番号で動かす
    b = e.get("morphTargetBinds", []); b += [{**x, "node": new} for x in b if x["node"] == old]
fp = V.J["extensions"]["VRMC_vrm"].get("firstPerson", {}).get("meshAnnotations")
if fp: fp += [{**x, "node": new} for x in fp if x["node"] == old]

# 口の奥の袋：前が閉じているので、前の面を外して開ける（縁を、内張りの帯で唇につなぐ）
_, bp = V.prims("MouthInner")[0]; B = V.get(bp["attributes"]["POSITION"]); t = V.get(bp["indices"]).reshape(-1, 3).astype(int); z = B[:, 2]; t = t[~(z[t].min(1) > z.max()-.48*np.ptp(z))]; bp["indices"] = V.add(t.ravel(), "SCALAR", V.J["accessors"][bp["indices"]]["componentType"], 34963); print("袋の面", len(t), "前の縁 z mm", round(float(z[np.unique(t)].max()*1e3), 1))

# 3) 舌と内張り。add_tongue.py は唇の材質を X_Lips と呼ぶので、そのあいだだけ名前を合わせる
mt = V.J["materials"][lp["material"]]; mt["name"] = "X_Lips"; tmp = os.path.join(tempfile.gettempdir(), "mouth_street_%d.vrm" % os.getpid()); V.save(tmp)
sp_ = importlib.util.spec_from_file_location("add_tongue", ROOT/"blender"/"common"/"add_tongue.py"); A = importlib.util.module_from_spec(sp_); sp_.loader.exec_module(A)
A.TONGUE = TONGUE; A.C = dict(A.C, follow=FOLLOW)
try: A.main(tmp, sys.argv[2])
finally: os.remove(tmp)
F = Vrm(sys.argv[2]); next(m for m in F.J["materials"] if m["name"] == "X_Lips")["name"] = "X_Lip"; F.save(sys.argv[2]); print("wrote", sys.argv[2])