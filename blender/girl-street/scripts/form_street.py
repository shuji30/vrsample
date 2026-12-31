# ストリートの子の目・鼻・口の形を整える（後処理。cute_street.py の出力から作り、このあと slim_vrm.py）
#   python -I blender/girl-street/scripts/form_street.py <元.vrm> <出力.vrm>
#   唇を引っ込めてあごを出し、唇の輪郭を丸く、鼻をなだらかに、下まぶたをゆるい弧にする。こめかみの縦の筋（面の波打ち）もならす
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); from vrm_io import Vrm, ss, facet
V = Vrm(sys.argv[1]); J = V.J; nm = lambda p: J["materials"][p["material"]]["name"]
C = dict(
    lips=.0050, chin=.0040,             # 唇を引っ込める量、あごを前へ出す量
    lower=.0006, upper=.0011, gap=.0009,    # 下唇の角をならす量、上唇の外側を薄くする量、合わせ目のすき間を詰める量
    rim=.0017, ala=(.0027, .0010), fill=.0024,    # 鼻の穴の前のふちを下げる量（上がりすぎて穴の奥が見えていた）、小鼻を前と横へふくらませる量、鼻の横の壁の根元を埋める量
    lid=(.0016, .0007),                 # 下まぶたのまん中を下げる量、目尻側を上げる量
    side=24, nose=3, jaw=8, corner=10,             # ならす回数：こめかみ、鼻、あご、口角の上の肌
    lash=(76, .0038, .0070, .0092, .00062),    # まつ毛エクステ：片目の本数、目頭側・まん中・目尻側の長さ、根元の太さ
    under=(34, .0012, .0043, .00026),           # 下まつ毛：片目の本数、目頭側・目尻側の長さ、根元の太さ
    line=16, slim=.0028,                # あごの骨の線のがたつきを取る回数、あごの横を締める量
    gloss=.12,                          # 肌と唇のつや（1 で元のまま）。縁に出る白い光の線は、このつやが真横の面で強まったもの
    ear=.0115)                          # 耳・もみ上げ・横の生え際を前へ寄せる量（目尻から耳までが広すぎた）
assert J["asset"].setdefault("extras", {}).get("cute_street") and not J["asset"]["extras"].get("form_street"), "cute_street.py の出力から、1 度だけ作る"
FACE = ("X_Skin", "X_Lip", "MouthInner", "Teeth", "X_Tongue", "LashStrand", "LidCrease"); bell = lambda t: ss(1-np.abs(t))


def move(P):      # 顔の中の場所だけで決まる動き。口の中・まつ毛・表情の動きにも同じ式を使うので、すき間や突き抜けが出ない
    Q = P.copy(); x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; f = ss((z-.055)/.035)
    Q[:, 2] -= C["lips"]*ss(1.45*(1-np.hypot(x/.036, (y-1.4715)/np.where(y > 1.4715, .0215, .0190))))*f      # 唇と鼻の下
    Q[:, 0] -= np.sign(P[:, 0])*C["slim"]*ss(1.4*(1-np.hypot((x-.050)/.036, (y-1.4400)/.0300)))*ss((z-.015)/.030)
    Q[:, 2] += C["chin"]*ss(1.35*(1-np.hypot(x/.034, (y-1.4420)/.0170)))*f                                   # あご
    lip = ss((z-.120)/.012); Q[:, 1] += C["lower"]*bell((x-.0062)/.0050)*bell((y-1.4612)/.0060)*lip-C["upper"]*bell((x-.0128)/.0062)*bell((y-1.4768)/.0050)*lip
    Q[:, 1] -= C["rim"]*ss((z-.1505)/.0065)*ss((1.4975-y)/.0070)*(.45+.55*ss((x-.0012)/.0024))*ss((.0135-x)/.0030)*ss((y-1.4800)/.0040)
    a = ss(1.5*(1-np.hypot((x-.0108)/.0060, (y-1.4915)/.0080)))*ss((z-.138)/.008); Q[:, 2] += C["ala"][0]*a*ss((x-.0085)/.0030)+C["fill"]*bell((x-.0130)/.0056)*ss((y-1.4860)/.0060)*ss((1.5180-y)/.0100)*ss((z-.138)/.008); Q[:, 0] += np.sign(P[:, 0])*C["ala"][1]*a*ss((x-.0050)/.0040)
    Q[:, 1] -= (C["lid"][0]*ss(1.4*(1-np.abs(x-.0355)/.0160))-C["lid"][1]*bell((x-.0480)/.0050))*np.where(y > 1.5212, ss(1-(y-1.5212)/.0090), ss(1-(1.5212-y)/.0130))*ss((z-.120)/.010)
    return Q
def lash(x): return np.interp(np.abs(x), [.0385, .0405, .0420, .0440, .0460, .0480, .0495, .0510], np.array([0, .15, .5, 1.0, 1.6, 2.4, 2.9, 3.1])*1e-3)      # 目尻側で、まつ毛と二重の線がまぶたの縁から浮いている量
def ear(P):      # 頭の横だけを前へ寄せる。顔の正面・首・後頭部は動かさず、肌・髪・耳飾りに同じ式を使う
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; Q = P.copy(); Q[:, 2] += C["ear"]*ss((x-.034)/.024)*ss((y-1.425)/.045)*ss((1.650-y)/.070)*np.where(z > .045, ss((.128-z)/.083), ss((z+.055)/.075)); return Q
def merge(P): _, f, w = np.unique(np.rint(P*1e5), axis=0, return_index=True, return_inverse=True); return f, w.ravel()
def edges(W): e = np.unique(np.sort(np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]]), 1), axis=0); return e[e[:, 0] != e[:, 1]]
def relax(P, T, w, n, k=.5, X=None):      # まわりの点の平均へ寄せる（w は点ごとの重み、X は寄せる値。省くと位置そのもの）
    f, u = merge(P); Z = (P if X is None else X)[f].copy(); g = w[f][:, None]; e = edges(u[T]); e = np.r_[e, e[:, ::-1]]; c = np.maximum(np.bincount(e[:, 0], minlength=len(Z)), 1)[:, None]
    for _ in range(n): a = np.zeros_like(Z); np.add.at(a, e[:, 0], Z[e[:, 1]]); Z += (a/c-Z)*g*k
    return Z[u]
def surface(Q, T):
    A = Q[T[(Q[T][..., 1].min(1) > 1.52) & (Q[T][..., 1].max(1) < 1.58) & (Q[T][..., 2].min(1) > .06)]]
    def at(x, y):
        a = A[..., :2]; d = (a[:, 1, 1]-a[:, 2, 1])*(a[:, 0, 0]-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(a[:, 0, 1]-a[:, 2, 1]); d = np.where(np.abs(d) < 1e-14, np.nan, d); u = ((a[:, 1, 1]-a[:, 2, 1])*(x-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(y-a[:, 2, 1]))/d; v = ((a[:, 2, 1]-a[:, 0, 1])*(x-a[:, 2, 0])+(a[:, 0, 0]-a[:, 2, 0])*(y-a[:, 2, 1]))/d; w = np.stack([u, v, 1-u-v], 1); k = np.nan_to_num(w, nan=-9).min(1) > -1e-4
        return (w[k]*A[k][..., 2]).sum(1).max() if k.any() else np.nan
    return at


# 唇の網目を細かくする：唇の辺をすべて 2 つに割る。輪郭の辺は、輪郭に沿った曲線の上に中点を置く（肌の側の同じ辺も同じ点で割るので、すき間は出ない）
lp = V.prims("X_Lip")[0][1]; L = V.get(lp["attributes"]["POSITION"]).astype(float); TL = V.get(lp["indices"]).reshape(-1, 3).astype(int); key = lambda x: tuple(np.rint(x*1e5).astype(int)); W = np.array([key(x) for x in L]); cut, ring = {}, {}
for t in TL:
    for a, b in ((0, 1), (1, 2), (2, 0)): k = tuple(sorted((tuple(W[t[a]]), tuple(W[t[b]])))); cut[k] = cut.get(k, 0)+1
for a, b in [k for k, n in cut.items() if n == 1 and k[0] != k[1]]: ring.setdefault(a, []).append(b); ring.setdefault(b, []).append(a)
print("唇の辺", len(cut), "輪郭の点", len(ring), "つながりの数", {len(v) for v in ring.values()})
def split(p):
    at = p["attributes"]; X = {q: V.get(i) for q, i in at.items()}; P = X["POSITION"].astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); K = [key(x) for x in P]; near = {}
    for i, k in enumerate(K):
        if k in ring: near.setdefault(k, []).append(i)
    new, idx, out = [], {}, []
    def mid(a, b):
        k = tuple(sorted((K[a], K[b])))
        if k not in cut or K[a] == K[b]: return None
        if (a, b) in idx: return idx[a, b]
        s = [(a, .5), (b, .5)]
        if cut[k] == 1:      # 輪郭：前後の点も使った曲線（重みは 9:9:-1:-1）
            c = [q for q in ring[K[a]] if q != K[b]]; d = [q for q in ring[K[b]] if q != K[a]]
            if len(c) == len(d) == 1 and c[0] in near and d[0] in near: s = [(a, .5625), (b, .5625), (near[c[0]][0], -.0625), (near[d[0]][0], -.0625)]
        idx[a, b] = idx[b, a] = len(P)+len(new); new.append(s); return idx[a, b]
    for a, b, c in T.tolist():
        m = [mid(a, b), mid(b, c), mid(c, a)]; n = sum(x is not None for x in m)
        if n == 0: out.append([a, b, c]); continue
        if n == 3: out += [[a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], c], m]; continue
        v = [a, b, c]
        if n == 1: i = [x is not None for x in m].index(True); out += [[v[i], m[i], v[i-1]], [m[i], v[(i+1) % 3], v[i-1]]]; continue
        i = [x is None for x in m].index(True); j, k = (i+1) % 3, (i+2) % 3; out += [[m[j], v[k], m[k]], [v[i], v[j], m[j]], [v[i], m[j], m[k]]]
    def ext(x): return np.concatenate([x, np.array([sum(x[i]*w for i, w in s) for s in new]).reshape(-1, x.shape[1])])
    def lin(x): return np.concatenate([x, np.array([(x[s[0][0]]+x[s[1][0]])/2 for s in new]).reshape(-1, x.shape[1])])      # 絵の貼り位置は面の上のまま
    if new:
        for q in list(at):
            A = J["accessors"][at[q]]; x = X[q]
            if q in ("JOINTS_0", "WEIGHTS_0"): y = np.concatenate([x, x[[s[0][0] for s in new]]])
            elif q == "TEXCOORD_0": assert A["componentType"] == 5126; y = lin(x.astype(float))
            else: y = ext(x.astype(float))
            if q == "NORMAL": y /= np.maximum(np.linalg.norm(y, axis=1), 1e-9)[:, None]
            at[q] = V.add(y, A["type"], A["componentType"]); J["accessors"][-1].update({"normalized": True} if A.get("normalized") else {})
        for t in p.get("targets", []):
            for q in list(t): t[q] = V.add(ext(V.get(t[q]).astype(float)))
        p["indices"] = V.add(np.array(out).ravel(), "SCALAR", 5125, 34963)
    print(nm(p), "点", len(P), "→", len(P)+len(new), "面", len(T), "→", len(out))
split(lp); LIPS = {key(x) for x in V.get(lp["attributes"]["POSITION"]).astype(float)}; sp = V.prims("X_Skin")[0][1]; split(sp)

def weights(a, x, y):      # 正面から見た三角形 a (n,3,2) の中での、点の重み
    d = (a[:, 1, 1]-a[:, 2, 1])*(a[:, 0, 0]-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(a[:, 0, 1]-a[:, 2, 1]); d = np.where(np.abs(d) < 1e-14, np.nan, d); u = ((a[:, 1, 1]-a[:, 2, 1])*(x-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(y-a[:, 2, 1]))/d; v = ((a[:, 2, 1]-a[:, 0, 1])*(x-a[:, 2, 0])+(a[:, 0, 0]-a[:, 2, 0])*(y-a[:, 2, 1]))/d; return np.nan_to_num(np.stack([u, v, 1-u-v], 1), nan=-9)
def below(names):      # 下まつ毛：下まぶたの縁（正面から見て肌が途切れる所）をなぞって生やす。動きは、根元の肌の動きをそのまま写す
    P = V.get(sp["attributes"]["POSITION"]).astype(float); T = V.get(sp["indices"]).reshape(-1, 3).astype(int); A = P[T]; T = T[(A[..., 1].min(1) > 1.512) & (A[..., 1].max(1) < 1.530) & (A[..., 2].min(1) > .125)]; A = P[T]; ep = V.prims("X_Eye")[0][1]; E = V.get(ep["attributes"]["POSITION"]).astype(float)[V.get(ep["indices"]).reshape(-1, 3).astype(int)]; N, l0, l1, wd = C["under"]; pts, move_ = [], {n: [] for n in names}
    sm = next(m for m in J["meshes"] if sp in m["primitives"])["extras"]["targetNames"]; D = {n: V.get(sp["targets"][sm.index(n)]["POSITION"]).astype(float) for n in names}; k = np.linspace(0, 1, 7)[:, None]
    for sg in (1, -1):
        hit = []; rng = np.random.default_rng(9); xs = np.sort(.0240+.0250*np.linspace(0, 1, N)**.85+rng.normal(0, .00016, N))
        for x in xs:
            seen = []
            for y in np.arange(1.5175, 1.5270, .0001):
                w = weights(A[..., :2], x*sg, y); j = np.flatnonzero(w.min(1) > -1e-6)
                if not len(j): break
                q = max(((w[i]@A[i][:, 2], i, w[i], y) for i in j), key=lambda q: q[0]); w = weights(E[..., :2], x*sg, y); e = np.flatnonzero(w.min(1) > -1e-6)
                if len(e) and q[0] < (w[e]*E[e][..., 2]).sum(1).max()+.0002: break      # ここから先は目玉の裏に隠れる
                seen.append(q)
            assert seen, "下まぶたの縁が見つからない"; top = max(q[0] for q in seen[-16:]); hit.append([q for q in seen[-16:] if q[0] > top-.0016][-1])      # まぶたの厚みの、手前の角
        fit = lambda v: np.polyval(np.polyfit(xs, v, 4), xs); ry, rz = fit([h[3] for h in hit])-.0002, fit([h[0] for h in hit])+.0002
        for n, x in enumerate(xs):
            g = n/(N-1); L = (l0+(l1-l0)*g)*(1.10 if n % 3 == 0 else .72)*(1+rng.uniform(-.08, .08)); c = np.array([x*sg, ry[n], rz[n]])+L*k*np.array([sg*(-.10+.75*g+rng.normal(0, .14)), 0, 0])+L*(k*np.array([0, -.95, .62])+k**2*np.array([0, .22, .05])); c[:, 2] = np.maximum(c[:, 2], [max([(w@A[i][:, 2]) for i, w in ((i, w[i]) for w in [weights(A[..., :2], a, b)] for i in np.flatnonzero(w.min(1) > -1e-6))], default=-9)+.0004+.0004*q for (a, b, _), q in zip(c, k[:, 0])]); e = np.array([1, .10*sg, 0])*wd/2*(1-.92*k**2); pts.append(np.stack([c-e, c+e], 1).reshape(-1, 3))
            _, i, w, _ = hit[n]
            for q in names: move_[q].append(np.repeat((w@D[q][T[i]])[None], 14, 0))
    print("下まつ毛", len(pts), "本  縁の高さ", np.round([h[3] for h in hit][::6], 4)); return np.concatenate(pts), {q: np.concatenate(v) for q, v in move_.items()}
def extend(p):      # まつ毛エクステ：もとの毛（7 段 × 2 点）の間を補って本数を増やし、細く長くする。どの表情の形でも同じ作り方をして、差を動きにする
    at = p["attributes"]; X = {q: V.get(i) for q, i in at.items()}; P = X["POSITION"].astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); l = np.arange(len(P))
    while True:
        a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
        if (q == l).all(): break
        l = q
    ids, cnt = np.unique(l, return_counts=True); band = np.isin(l, ids[cnt != 14]); H = np.array([np.flatnonzero(l == i) for i in ids[cnt == 14]]); re = np.cumsum(band)-1; keep = [re[T[band[T[:, 0]]]]]; make = []
    for sg in (1, -1):
        h = H[P[H[:, 0], 0]*sg > 0]; h = h[np.argsort(np.abs(P[h[:, 0], 0]))]; N = C["lash"][0]; u = np.linspace(0, len(h)-1.0001, N); i = u.astype(int); f = (u-i)[:, None, None]; g = u/(len(h)-1); rng = np.random.default_rng(5)
        size = np.interp(g, [0, .45, .88, 1], [C["lash"][1], C["lash"][2], C["lash"][3], C["lash"][3]*.92])*np.where(np.arange(N) % 4 == 0, 1.06, .84)*(1+rng.uniform(-.05, .05, N)); fan = (rng.normal(0, .05, N)+.30*ss((g-.45)/.55)-.10*ss((.25-g)/.25))*sg
        k = np.linspace(0, 1, 7)[None, :, None]; c0 = P[h].reshape(-1, 7, 2, 3).mean(2); c0 = c0[i]*(1-f)+c0[i+1]*f; grow = (size/np.linalg.norm(np.diff(c0, axis=1), axis=2).sum(1))[:, None, None]
        def build(R, h=h, i=i, f=f, fan=fan, size=size, grow=grow, k=k):
            Z = R[h].reshape(-1, 7, 2, 3); c = Z.mean(2); w = Z[:, 0, 1]-Z[:, 0, 0]; c = c[i]*(1-f)+c[i+1]*f; w = w[i]*(1-f[:, 0])+w[i+1]*f[:, 0]; w /= np.linalg.norm(w, axis=1)[:, None]; c = c[:, :1]+(c-c[:, :1])*grow; c = c+(size*fan)[:, None, None]*k**1.5*np.array([1, 0, 0])
            e = w[:, None]*C["lash"][4]*(1-.92*k**2)/2; return np.stack([c-e, c+e], 2).reshape(-1, 3)
        make.append((build, h[i][:, :1].repeat(14, 1).ravel())); b = int(band.sum())+sum(len(x[1]) for x in make[:-1])+np.arange(N)[:, None]*14; q = np.array([[2*j+a for a in v] for j in range(6) for v in ((0, 1, 2), (1, 3, 2))]); keep.append((b[:, None]+q[None]).reshape(-1, 3))
    names = next(m for m in J["meshes"] if p in m["primitives"])["extras"]["targetNames"]; Lo, Ld = below(names); b = int(band.sum())+sum(len(x[1]) for x in make)+np.arange(len(Lo)//14)[:, None]*14; keep.append((b[:, None]+q[None]).reshape(-1, 3))
    full = lambda R: np.concatenate([R[band]]+[b(R) for b, _ in make]); up = full(P); base = np.concatenate([up, Lo])
    for n, t in zip(names, p["targets"]):
        d = V.get(t["POSITION"]).astype(float); t.clear(); t["POSITION"] = V.add(np.concatenate([full(P+d)-up, Ld[n]]))
    for q in list(at):
        A = J["accessors"][at[q]]; at[q] = V.add(base, "VEC3") if q == "POSITION" else V.add(np.concatenate([X[q][band]]+[X[q][s] for _, s in make]+[X[q][make[0][1][:1]].repeat(len(Lo), 0)]), A["type"], A["componentType"]); J["accessors"][-1].update({"normalized": True} if A.get("normalized") else {})
    p["indices"] = V.add(np.concatenate(keep).ravel(), "SCALAR", 5125, 34963); print("まつ毛", len(H), "本 →", 2*C["lash"][0], "本  面", len(T), "→", sum(len(x) for x in keep))
extend(V.prims("LashStrand")[0][1])

for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in FACE: continue
        P = V.get(p["attributes"]["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); Q = move(P); blur = np.zeros(len(P)); n = V.get(p["attributes"]["NORMAL"]).astype(float)
        for t in p.get("targets", []):
            d = V.get(t["POSITION"]).astype(float)
            if np.abs(d).max() > 1e-7: t["POSITION"] = V.add(move(P+d)-Q)
        if nm(p) in ("LashStrand", "LidCrease"):      # まつ毛と二重の線を、まぶたの縁まで下ろす。閉じた位置は変えない
            dy = lash(P[:, 0])*ss((P[:, 1]-1.5245)/.002); Q[:, 1] -= dy; b = V.get(p["targets"][m["extras"]["targetNames"].index("exp-blink")]["POSITION"]).astype(float); bb = np.maximum((b*b).sum(1), 1e-12)
            for t in p["targets"]:
                d = V.get(t["POSITION"]).astype(float)
                if np.abs(d).max() > 1e-7: d[:, 1] += dy*np.clip((d*b).sum(1)/bb, 0, 1); t["POSITION"] = V.add(d)
        if nm(p) == "X_Lip":      # 合わせ目のすき間：下唇の上の縁だけを上げる
            x = np.abs(Q[:, 0]); seam = 1.4693+np.clip(x-.003, 0, 1)*.16; Q[:, 1] += C["gap"]*(n[:, 1] > -.1)*bell((Q[:, 1]-seam)/.0045)*(Q[:, 1] < seam)*ss((.0185-x)/.003)
        if nm(p) == "X_Skin":
            x, y, z = np.abs(Q[:, 0]), Q[:, 1], Q[:, 2]; eye = ss((np.hypot((x-.036)/.0195, (y-1.5245)/.0135)-1)/.18)
            side = ss((x-.0500)/.0050)*eye*ss((y-1.478)/.020)*ss((1.600-y)/.025)*ss((z-.068)/.030)*(np.abs(x) < .09); A = relax(Q, T, side, C["side"]); print("こめかみをならした量 最大mm %.1f" % (np.linalg.norm(A-Q, axis=1).max()*1e3)); Q = A
            nose = ss(1.8*(1-np.hypot(x/.0200, (y-1.5030)/np.where(y > 1.503, .034, .0155))))*ss((z-.138)/.008); A = relax(Q, T, nose, C["nose"]); print("鼻をならした量 最大mm %.1f" % (np.linalg.norm(A-Q, axis=1).max()*1e3)); Q = A
            free = np.array([key(q) not in LIPS for q in P])
            jaw = ss((y-1.4435)/.006)*ss((1.461-y)/.008)*ss((z-.050)/.020)*ss((.062-x)/.012)*free; Q = relax(Q, T, jaw, C["jaw"])
            jl = ss((y-1.408)/.010)*ss((1.470-y)/.012)*ss((z-.015)/.025)*ss((.080-x)/.012)*free; A = Q      # あごの骨の線：寄せたあと同じだけ戻すので、角を丸めずに細かいがたつきだけが取れる
            for _ in range(C["line"]): Q = relax(relax(Q, T, jl, 1), T, jl, 1, -.52)
            print("あごの線をならした量 最大mm %.1f" % (np.linalg.norm(A-Q, axis=1).max()*1e3)); co = ss(1.6*(1-np.hypot((x-.0175)/.0100, (y-1.4775)/.0065)))*ss((z-.120)/.010)*free; Q = relax(Q, T, co, C["corner"]); under = ss((x-.016)/.006)*ss((.047-x)/.004)*ss((y-1.494)/.005)*ss((1.5145-y)/.003)*ss((z-.115)/.010)
            edge = np.maximum(ss(1.7*(1-np.hypot((x-.0205)/.0090, (y-1.4712)/.0085)))*ss((z-.128)/.006), ss(1.7*(1-np.hypot((x-.0072)/.0060, (y-1.4825)/.0045)))*ss((z-.140)/.004)); blur = np.max([side, .85*nose, co, under], 0)      # edge：口角の外と鼻の穴の下。折れた面が明るく見えるので、向きだけをまわりの肌にそろえる
            uv = V.get(p["attributes"]["TEXCOORD_0"]).astype(float); uv = relax(P, T, co, C["corner"], X=uv); p["attributes"]["TEXCOORD_0"] = V.add(uv, "VEC2")      # 折れの内側にあった暗い絵が、灰色の点に見えるのを防ぐ
        k = ss(np.linalg.norm(Q-P, axis=1)/.0002)[:, None]
        if nm(p) in ("X_Skin", "X_Lip"):
            F, F0 = facet(Q, T, P), facet(P, T, P); n1 = n+(F-F0)*k; h = np.maximum(blur, jl)[:, None] if nm(p) == "X_Skin" else blur[:, None]; n1 = n1*(1-h)+F*h
            if blur.any(): n1 = relax(P, T, blur, 12, X=n1/np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None])
            if nm(p) == "X_Skin":
                n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]; near = (z > .125) & (n1[:, 2] > .55) & (edge < .15) & (y > 1.455) & (y < 1.492) & (x < .034)
                for i in np.flatnonzero(edge > .02): g = np.exp(-((Q[near]-Q[i])**2).sum(1)/(2*.0045**2)); a = (n1[near]*g[:, None]).sum(0); n1[i] += (a/max(np.linalg.norm(a), 1e-9)-n1[i])*edge[i]*.9
            p["attributes"]["NORMAL"] = V.add(n1/np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None])
        p["attributes"]["POSITION"] = V.add(Q); print(nm(p), "動いた量 最大mm %.1f" % (np.linalg.norm(Q-P, axis=1).max()*1e3))
        if nm(p) == "X_Skin": was, now = surface(P, T), surface(Q, T)
for m, p in V.prims("X_Brows_M"):      # 眉：肌からの浮きを保つ
    P = V.get(p["attributes"]["POSITION"]).astype(float); d = np.array([now(*q[:2])-was(*q[:2]) for q in P]); print("眉の奥行き mm", np.nanmin(d)*1e3, np.nanmax(d)*1e3, "面が見つからない点", int(np.isnan(d).sum())); P[:, 2] += np.nan_to_num(d); p["attributes"]["POSITION"] = V.add(P)
for m in J["meshes"]:
    for p in m["primitives"]:
        P = V.get(p["attributes"]["POSITION"]).astype(float); Q = ear(P); g = np.linalg.norm(Q-P, axis=1)
        if g.max() < 1e-5: continue
        if nm(p) == "X_Skin": T = V.get(p["indices"]).reshape(-1, 3).astype(int); n = V.get(p["attributes"]["NORMAL"]).astype(float); n = n+(facet(Q, T, P)-facet(P, T, P))*ss(g/.0030)[:, None]; p["attributes"]["NORMAL"] = V.add(n/np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None])
        p["attributes"]["POSITION"] = V.add(Q); print(nm(p), "前へ寄せた量 最大mm %.1f" % (g.max()*1e3), "点", int((g > 1e-4).sum()))
for m in J["materials"]:
    if m["name"] in ("X_Skin", "X_Lip"): m.setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": C["gloss"]}
J["extensionsUsed"] = sorted(set(J.get("extensionsUsed", [])) | {"KHR_materials_specular"})
J["asset"]["extras"]["form_street"] = [C["lips"], C["chin"]]; V.save(sys.argv[2])