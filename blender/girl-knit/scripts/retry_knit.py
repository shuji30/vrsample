# ニットの子の前髪と目の作り直し（後処理）。元は必ず控え export/girl-knit-before-retry.vrm を使う。このあと slim_vrm.py
#   python -I blender/girl-knit/scripts/retry_knit.py blender/girl-knit/export/girl-knit-before-retry.vrm <出力.vrm>
#   前髪：額の前の厚い板と毛束を外し、まぶたのすぐ上で切りそろえた前髪（ぱっつん）を、毛の帯で作り直す。両端はなだらかに下がり、横の髪へつながる
#   目：大きくして内へ寄せ、上まぶたを開く。まつ毛は上下とも 1 本ずつ作り直す
import sys, json, importlib.util
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent.parent/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss, facet
vrm_io.NC["MAT4"] = 16
C = dict(
    eye=1.14, near=.0018, drop=.0020, back=.0010,    # 目の倍率、内へ寄せる量、下げる量、奥へ戻す量（m）
    lid=-.06,                                        # 上まぶたを開く量（まばたきの動きを逆へ進める割合。負の値は閉じる向き）
    slant=(.0028, .0013), short=.13,                 # 目尻を上げる量（マイナスで下げる）、目頭を下げる量。目の横幅を、目尻側から縮める割合
    iris=(.92, .0024, .0006),                        # 黒目：大きさの倍率、鼻のほうへ寄せる量、下げる量（m）。短くした目の中央に合わせる
    lash=(64, .0016, .0030, .0060, .00040),          # 上まつ毛：片目の本数、目頭側・まん中・目尻側の長さ、根元の太さ
    under=(34, .0010, .0024, .00022),                # 下まつ毛：片目の本数、目頭側・目尻側の長さ、根元の太さ
    cards=(76, 92), gloss=.60,                      # 前髪の帯の数（下の層、上の層）、横に入るつやの明るさ
    dark=(21., 18., 20.), light=(84., 75., 79.),    # 髪の色（暗い毛、明るい毛）
    puff=(.0140, .55),                               # 前髪のふくらみ：前へ張り出す量（m）、下の層に掛ける割合
    hem=1.5915, side=1.5660,                         # 毛先の高さ：まん中、両端
    wave=(.0060, .17, .40), fill=26, roll=16,                 # 横と後ろの髪の流れ：揺れの幅と長さ（m）、毛先を房に寄せる割合。前と背中の束の境目へ足す帯、横の髪の層をつなぐ帯の数（片側）
    line=1.6800)                                     # 生え際。これより下の板を外す
V = Vrm(sys.argv[1]); J = V.J; rng = np.random.default_rng(11); U_ = rng.uniform; nm = lambda p: J["materials"][p["material"]]["name"]; unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-12)
assert J["asset"].setdefault("extras", {}).get("head_knit") and not J["asset"]["extras"].get("retry_knit"), "控えから、1 度だけ作る"
sp = importlib.util.spec_from_file_location("k", HERE/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
hb = {n: x["node"] for n, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; S = J["skins"][0]; jo = S["joints"]; I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); B = {q: np.linalg.inv(I[i]) for i, q in enumerate(jo)}; HJ = jo.index(hb["head"])
EC = B[hb["leftEye"]][:3, 3].copy()
def move(P):      # 位置だけで決まる動き。肌・目玉・まつ毛・眉・表情の動きに同じ式を掛ける
    Q = P.copy()
    for sg in (1, -1): c = EC*[sg, 1, 1]; g = (1-ss((np.linalg.norm((P-c)/np.stack([0*P[:, 0]+1.10, np.where(P[:, 1] < c[1], .84, 1.), 0*P[:, 0]+1.2], 1), axis=1)-.027)/.025))*ss(P[:, 0]*sg/.012); Q += ((P-c)*(C["eye"]-1)+[-sg*C["near"], -C["drop"], -C["back"]])*g[:, None]
    return Q
def slant(P):      # 切れ長にする動き。目玉には掛けない（黒目がゆがむ）
    Q = P.copy(); x, y = np.abs(P[:, 0]), P[:, 1]; f = ss((P[:, 2]-.115)/.020); a = np.exp(-((np.clip(.0500-x, 0, None)/.0110)**2+(np.clip(x-.0500, 0, None)/.0090)**2)-((y-1.5790)/.0110)**2)*f; b = np.exp(-((x-.0165)/.0060)**2-((y-1.5760)/.0070)**2)*f; Q[:, 1] += C["slant"][0]*a-C["slant"][1]*b; g = (1-ss((np.hypot((x-.034)/1.1, y-1.580)-.024)/.024))*f; Q[:, 0] -= np.sign(P[:, 0])*(x-.021)*C["short"]*g*ss((x-.006)/.010); return Q
def tuck(P):      # 目玉の外側の白目：短くした目尻から突き出ないように、縮めて奥へ下げる。黒目の範囲は動かさない
    Q = P.copy(); dx = np.abs(P[:, 0])-.0330; f = P[:, 1] > 1.55; o = np.clip(dx-.0095, 0, None)*f; Q[:, 0] -= np.sign(P[:, 0])*o*.48; Q[:, 2] -= .0060*ss((dx-.0095)/.0110)*f+.0009*f; return Q
par = {c: i for i, n in enumerate(J["nodes"]) for c in n.get("children", [])}
for n in ("leftEye", "rightEye"):
    q = hb[n]; M = B[q].copy(); M[:3, 3] = move(M[None, :3, 3])[0]; I[jo.index(q)] = np.linalg.inv(M); H_ = B[par[q]]; J["nodes"][q]["translation"] = (H_[:3, :3].T @ (M[:3, 3]-H_[:3, 3])).tolist(); print(n, "骨の移動 mm", ((M[:3, 3]-B[q][:3, 3])*1e3).round(2))
S["inverseBindMatrices"] = V.add(I.transpose(0, 2, 1).reshape(-1, 16), "MAT4"); J["bufferViews"][-1].pop("target", None)
def parts(T, n):
    l = np.arange(n)
    while True:
        a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
        if (q == l).all(): return l
        l = q

# ---- 目 ----
ROOT = {}
def rim(x, y0):
    """下まぶたの厚みの、手前の角。目玉のふちに根元を置くと、毛が白目に乗って見える"""
    A = SK1[ST]; A = A[(A[..., 1].min(1) > y0.min()-.012) & (A[..., 1].max(1) < y0.max()+.010) & (A[..., 2].min(1) > .12)]; ys, zs = [], []
    for a, b in zip(x, y0):
        c = A[(A[..., 0].min(1) <= a) & (A[..., 0].max(1) >= a)]; yy = np.arange(b+.0012, b-.0050, -.0001); zz = np.full(len(yy), np.nan); d = (c[:, 1, 1]-c[:, 2, 1])*(c[:, 0, 0]-c[:, 2, 0])+(c[:, 2, 0]-c[:, 1, 0])*(c[:, 0, 1]-c[:, 2, 1]); d = np.where(np.abs(d) < 1e-14, np.nan, d)
        for i, v in enumerate(yy):
            p0 = ((c[:, 1, 1]-c[:, 2, 1])*(a-c[:, 2, 0])+(c[:, 2, 0]-c[:, 1, 0])*(v-c[:, 2, 1]))/d; p1 = ((c[:, 2, 1]-c[:, 0, 1])*(a-c[:, 2, 0])+(c[:, 0, 0]-c[:, 2, 0])*(v-c[:, 2, 1]))/d; w = np.nan_to_num(np.stack([p0, p1, 1-p0-p1], 1), nan=-9); q = w.min(1) > -1e-4
            if q.any(): zz[i] = (w[q]*c[q][..., 2]).sum(1).max()
        i = np.flatnonzero(zz > np.nanmax(zz[yy > b-.0030])-.0007)[0]; ys.append(yy[i]); zs.append(zz[i])
    f = lambda v: np.polyval(np.polyfit(np.abs(x), v, 4), np.abs(x)); return f(ys)-.0001, f(zs)+.0003
def lashes(p, P, T, X, names):
    """もとのまつ毛（7 点の部品）の根元をつないだ線の上に、新しいまつ毛を 1 本ずつ生やす。どの表情でも根元の動きに付いていく"""
    at = p["attributes"]; l = parts(T, len(P)); ids, cnt = np.unique(l, return_counts=True); old = np.isin(l, ids[cnt == 7]); H = np.array([np.flatnonzero(l == i) for i in ids[cnt == 7]]); H = np.array([h[np.argsort(np.linalg.norm(P[h]-EC*[np.sign(P[h, 0].mean()), 1, 1], axis=1))] for h in H]); r = H[:, 0]; ib = names.index("exp-blink"); fall = -X[ib][r, 1]; up = fall > .5*np.percentile(fall, 80)
    print("もとのまつ毛", len(H), "上", up.sum(), "根元の範囲 上", (np.abs(P[r[up], 0]).min()*1e3).round(1), (np.abs(P[r[up], 0]).max()*1e3).round(1), "下", (np.abs(P[r[~up], 0]).min()*1e3).round(1), (np.abs(P[r[~up], 0]).max()*1e3).round(1))
    seg = 6; s = np.linspace(0, 1, seg+1); base, mv, tri = [], [[] for _ in names], []; tq = np.array([[2*j+a for a in v] for j in range(seg) for v in ((0, 1, 2), (1, 3, 2))]); cnt_ = 0
    for top in (True, False):
        for sg in (1, -1):
            h = r[(up == top) & (P[r, 0]*sg > 0)]; h = h[np.argsort(np.abs(P[h, 0]))]
            if top: o_ = r[~up & (P[r, 0]*sg > 0)]; h = np.r_[h, np.repeat(o_[np.argmax(np.abs(P[o_, 0]))], 4)]      # もとの毛は目尻の 4mm 手前で終わっていたので、上下のまぶたが合う角まで延ばす
            N, *ls, wd = C["lash"] if top else C["under"]; ax = np.abs(P[h, 0]); xs = np.linspace(ax[0]+(.001 if top else .006), ax[-1]-(0 if top else .0022), N); xs[1:-1] += rng.normal(0, .00012, N-2)
            def fit(v): return np.stack([np.polyval(np.polyfit(ax, v[:, c], 5), xs) for c in range(3)], 1)
            if not top: ROOT[sg] = (xs, *rim(xs*sg, np.polyval(np.polyfit(ax, P[h, 1], 5), xs)))
            g = np.linspace(0, 1, N); L = np.interp(g, [0, .45, .86, 1], [ls[0], ls[1], ls[2], ls[2]*.95]) if top else ls[0]+(ls[1]-ls[0])*g; L = L*np.where(np.arange(N) % 4 == 0, 1.08, .84)*(1+U_(-.06, .06, N)) if top else L*np.where(np.arange(N) % 3 == 0, 1.12, .72); fan = (-.16+.66*g**1.3+rng.normal(0, .05, N))*sg if top else (-.10+.75*g+rng.normal(0, .12, N))*sg; R0 = fit(P[h]); R0[:, 0] = xs*sg; R0 = R0 if top else np.stack([xs*sg, ROOT[sg][1], ROOT[sg][2]], 1); tg = unit(np.gradient(R0, axis=0))
            def curve(R, t):      # t：0 で開いた目、1 で閉じた目
                t = t[:, None, None]; q = s[None, :, None]; o = np.zeros((N, 1, 3)); f3 = fan[:, None, None]*np.array([1, 0, 0])
                if top: a = f3*q**1.3+np.array([0, -.10, .62])*q+np.array([0, .98, .02])*q**2; b = f3*q**1.2+np.array([0, -.62, .70])*q+np.array([0, .30, .10])*q**2; o = a*(1-t)+b*t
                else: o = f3*q+np.array([0, -.85, .70])*q+np.array([0, .16, .02])*q**2
                c = R[:, None]+o*L[:, None, None]; e = tg[:, None]*(wd/2*(1-.92*s**2))[None, :, None]; return np.stack([c-e, c+e], 2).reshape(-1, 3)
            P0 = curve(R0, np.zeros(N)); base.append(P0); bk = fit(X[ib][h]); bb = np.maximum((bk*bk).sum(1), 1e-10)
            for j in range(len(names)): d = fit(X[j][h]); mv[j].append(curve(R0+d, np.clip((d*bk).sum(1)/bb, -.15, 1) if top else np.zeros(N))-P0)
            tri.append((cnt_+np.arange(N)[:, None, None]*2*(seg+1)+tq[None]).reshape(-1, 3)); cnt_ += N*2*(seg+1)
    keep = ~old; re = np.cumsum(keep)-1; nb = int(keep.sum()); Bp = np.concatenate(base); src = np.full(len(Bp), r[0])
    for q in list(at):
        A = J["accessors"][at[q]]; x = V.get(at[q]).copy()
        if q == "COLOR_0": top_ = {5121: 255, 5123: 65535, 5126: 1.}[A["componentType"]]; mo = keep & (P[:, 1] < 1.54); x[mo, :3] = np.clip(x[mo, :3]+.045*top_, 0, top_).astype(x.dtype)      # つやを抑えたぶん、口の中が黒くならないように
        at[q] = V.add(np.concatenate([P[keep], Bp]), "VEC3") if q == "POSITION" else V.add(np.concatenate([x[keep], x[src]]), A["type"], A["componentType"]); J["accessors"][-1].update({"normalized": True} if A.get("normalized") else {})
    for j, t in enumerate(p["targets"]): t.clear(); t["POSITION"] = V.add(np.concatenate([X[j][keep], np.concatenate(mv[j])]))
    p["indices"] = V.add(np.concatenate([re[T[keep[T[:, 0]]]], nb+np.concatenate(tri)]).ravel(), "SCALAR", 5125, 34963); print("まつ毛の面", len(T), "→", J["accessors"][p["indices"]]["count"]//3)
for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in ("X_Skin", "X_EyeLash_M", "X_FaceParts", "BrowSoft"): continue
        at = p["attributes"]; names = m["extras"]["targetNames"]; P = V.get(at["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); mv = (lambda q: tuck(move(q))) if nm(p) == "X_EyeLash_M" else lambda q: slant(move(q)); Q = mv(P); D = [V.get(t["POSITION"]).astype(float) for t in p["targets"]]; X = [np.where(np.abs(d).max(1, keepdims=True) > 1e-7, mv(P+d)-Q, 0) for d in D]
        if nm(p) != "BrowSoft":      # 上まぶたを開く。まばたきで閉じた位置は変えない
            b = X[names.index("exp-blink")]; bb = np.maximum((b*b).sum(1), 1e-12); g = C["lid"]*ss((P[:, 1]-1.560)/.004)*ss(-b[:, 1]/.0015); g = np.where(np.abs(P[:, 0]) > 1e-3, g, 0); up_ = np.abs(g) > 1e-9; s_ = np.zeros_like(Q)
            for sg in (1, -1): q = (P[:, 0]*sg > 0) & up_; c = move((EC*[sg, 1, 1])[None])[0]; a = Q[q]-c; e = a-b[q]*g[q, None]; r0, r1 = np.linalg.norm(a, axis=1), np.linalg.norm(a+b[q], axis=1); s_[q] = e*((r0+(r0-r1)*g[q])/np.maximum(np.linalg.norm(e, axis=1), 1e-9))[:, None]-a
            X = [x-s_*np.clip((x*b).sum(1)/bb, 0, 1)[:, None] for x in X]; Q = Q+s_; print(nm(p), "まぶたを開いた量 最大mm %.1f" % (np.linalg.norm(s_, axis=1).max()*1e3))
        if nm(p) == "X_Skin":
            n = V.get(at["NORMAL"]).astype(float); w = ss(np.linalg.norm(Q-P, axis=1)/.0002)[:, None]; f0, f1 = facet(P, T, P), facet(Q, T, P); n1 = unit(n+(f1-f0)*w); SK0, SK1, ST, SKB = P, Q, T, Q+X[names.index("exp-blink")]
            for t, d, x in zip(p["targets"], D, X):
                if "NORMAL" in t: dn = V.get(t["NORMAL"]).astype(float); t["NORMAL"] = V.add(unit(n1+dn+(facet(Q+x, T, P)-f1-facet(P+d, T, P)+f0)*w)-n1)
            at["NORMAL"] = V.add(n1)
        if nm(p) == "X_EyeLash_M":      # 黒目の大きさと位置：目玉の形はそのままで、絵の貼り方だけを変える
            U = V.get(at["TEXCOORD_0"]).astype(float); eb = (U[:, 0] < .26) & (U[:, 1] > .45) & (P[:, 1] > 1.55); s_, dx_, dy_ = C["iris"]
            for sg in (1, -1):
                q = eb & (P[:, 0]*sg > 0); c = move((EC*[sg, 1, 1])[None])[0]; d = Q[q]-c; o = U[q]; i = (np.hypot(d[:, 0], d[:, 1]) < .0085) & (d[:, 2] > 0); M = np.c_[d[:, :2], np.ones(len(d))]; A = np.linalg.lstsq(M[i], o[i], rcond=None)[0]; print("黒目の貼り方 誤差", np.abs(M[i]@A-o[i]).max().round(5), "点", i.sum(), "中心", A[2].round(4), "範囲", o.min(0).round(4), o.max(0).round(4)); U[q] = np.clip(A[2]+(o-np.array([-sg*dx_, -dy_, 1])@A)/s_, o.min(0), o.max(0))
            at["TEXCOORD_0"] = V.add(U, "VEC2")
        at["POSITION"] = V.add(Q)
        for t, x in zip(p["targets"], X): t["POSITION"] = V.add(x)
        print(nm(p), "動いた量 最大mm %.1f" % (np.linalg.norm(Q-P, axis=1).max()*1e3))
        if nm(p) == "X_FaceParts": lashes(p, Q, T, X, names)

# ---- 前髪 ----
HC = np.array([0, 1.590, .060]); mesh = next(m for m in J["meshes"] if any(nm(p) == "LongHair" for p in m["primitives"])); hp = {nm(p): p for p in mesh["primitives"]}
def load(p): return V.get(p["attributes"]["POSITION"]).astype(float), V.get(p["indices"]).reshape(-1, 3).astype(int)
PB, TB = load(hp["X_HairBrows_M"]); PL, TL = load(hp["LongHair"]); l = parts(TL, len(PL)); c = np.bincount(l, minlength=len(PL))[l] == 27; TL = TL[~c[TL[:, 0]]]; print("外した頭頂の帯", c.sum()//27)
def cast(D, tr):
    a0, e1, e2 = tr[:, 0], tr[:, 1]-tr[:, 0], tr[:, 2]-tr[:, 0]; s = HC-a0; q = np.cross(s, e1); out = np.full(len(D), np.nan)
    for i, d in enumerate(D):
        h = np.cross(d, e2); a = (e1*h).sum(1); a = np.where(np.abs(a) < 1e-14, 1e-14, a); u = (s*h).sum(1)/a; v = (q@d)/a; r = (e2*q).sum(1)/a; m = (u >= -.01) & (v >= -.01) & (u+v <= 1.01) & (r > .01)
        if m.any(): out[i] = r[m].max()
    return out
ga, gf = np.radians(np.linspace(-75, 75, 31)), np.radians(np.linspace(3, 118, 24)); G = np.stack(np.meshgrid(ga, gf, indexing="ij"), 2).reshape(-1, 2); dirs = lambda a, f: np.stack([np.sin(a)*np.sin(f), np.cos(f), np.cos(a)*np.sin(f)], -1); D = dirs(G[:, 0], G[:, 1])
def grid(P, T, it):
    t = P[T]; t = t[(t[..., 1].min(1) > 1.50) & (t[..., 2].max(1) > .02)]; Z = cast(D, t).reshape(31, 24)
    for ax in (1, 0):
        Z = np.moveaxis(Z, ax, 0)
        for j in range(Z.shape[1]):
            m = np.isfinite(Z[:, j])
            if m.any(): Z[:, j] = np.interp(np.arange(len(Z)), np.flatnonzero(m), Z[m, j])
        Z = np.moveaxis(Z, 0, ax)
    for _ in range(it): W = np.pad(Z, 1, mode="edge"); Z = .5*Z+.125*(W[:-2, 1:-1]+W[2:, 1:-1]+W[1:-1, :-2]+W[1:-1, 2:])
    return Z
SKZ, OUT = np.maximum(grid(SK1, ST, 2), grid(SKB, ST, 2)), np.maximum(grid(PB, TB, 3), grid(PL, TL, 3)); GA, GF = np.meshgrid(ga, gf, indexing="ij")
low = ss((np.degrees(GF)-46)/24); wide_ = ss((np.abs(np.degrees(GA))-40)/12); R_ = (OUT-.0015)*(1-low)+low*((SKZ+.0050)*(1-wide_)+np.maximum(SKZ+.0050, OUT+.0005)*wide_)
for _ in range(3): W = np.pad(R_, 1, mode="edge"); R_ = np.maximum(.5*R_+.125*(W[:-2, 1:-1]+W[2:, 1:-1]+W[1:-1, :-2]+W[1:-1, 2:]), SKZ+.0035)
def look(Z, a, f): i = np.clip((a-ga[0])/(ga[1]-ga[0]), 0, 29.999); j = np.clip((f-gf[0])/(gf[1]-gf[0]), 0, 22.999); i0, j0 = i.astype(int), j.astype(int); x, y = i-i0, j-j0; return (Z[i0, j0]*(1-x)+Z[i0+1, j0]*x)*(1-y)+(Z[i0, j0+1]*(1-x)+Z[i0+1, j0+1]*x)*y
def polar(y, a):      # 高さ y になる向き（上からの角度）
    f = np.pi/2
    for _ in range(12): f = np.arccos(np.clip((y-HC[1])/look(R_, np.array([a]), np.array([f]))[0], -.9, .99))
    return f
# 板を外す：生え際より下で、顔の前にある面
c = PB[TB].mean(1); az = np.abs(np.arctan2(c[:, 0], c[:, 2]-HC[2])); cut = (az < np.radians(62)) & (c[:, 1] < C["line"]-.030*ss((np.degrees(az)-25)/30)) & (c[:, 1] > 1.55) & (c[:, 2] > .09); hp["X_HairBrows_M"]["indices"] = V.add(TB[~cut].ravel(), "SCALAR", 5125, 34963); hp["LongHair"]["indices"] = V.add(TL.ravel(), "SCALAR", 5125, 34963); print("外した板の面", int(cut.sum()), "残り", int((~cut).sum()))
# 毛の絵：細い毛を密に描く。毛ごとの明暗の差が大きいと木目に見えるので、差は小さくして、つやの帯で立体感を出す
CW, H, CO = 128, 1024, 6; al, lu = np.zeros((H, CW*CO)), np.full((H, CW*CO), .30); t_ = (np.arange(H)+.5)/H; DK, LT = np.array(C["dark"]), np.array(C["light"])
for c in range(CO):
    for i in range((230, 220, 210, 200, 190, 180)[c]):
        z = U_(-1, 1); e = 1-.012*U_(0, 1); q = np.clip(t_/e, 0, 1); x = (c+.5)*CW+CW*.44*z*+U_(.5, 2.)*np.sin(U_(1.5, 4)*t_+U_(0, 6.3)); r = U_(.7, 1.3)*(1-.25*ss((q-.95)/.05)); l_ = U_(.20, .42)+C["gloss"]*U_(.6, 1.2)*np.exp(-((t_-.655-U_(-.022, .022))/.060)**2); l_ = np.clip(l_, 0, 1.4)
        for o in range(-4, 5): xi = np.round(x).astype(int)+o; a = np.clip(r+.5-np.abs(xi-x), 0, 1)*(t_ < e); m = (a > 0) & (xi//CW == c); yy, xx = np.flatnonzero(m), xi[m]; lu[yy, xx] = lu[yy, xx]*(1-a[m])+l_[m]*a[m]; al[yy, xx] = np.maximum(al[yy, xx], a[m])
d = k.png_write(np.clip(np.rint(np.dstack((DK+(LT-DK)*lu[..., None], al*255))), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); J["images"].append({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1}); J["textures"].append({"sampler": 0, "source": len(J["images"])-1})
J["materials"].append({"name": "FringeHair", "alphaMode": "MASK", "alphaCutoff": .4, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": len(J["textures"])-1}, "metallicFactor": 0., "roughnessFactor": .48}, "extensions": {"KHR_materials_specular": {"specularFactor": .4}}})
def repaint(name, band):      # 横と後ろの髪・下地の絵も、同じ色と細かさにそろえる
    im = J["images"][J["textures"][next(m for m in J["materials"] if m["name"] == name)["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); a = k.png_read(bytes(V.B[o:o+v["byteLength"]])).astype(float); L = a[..., :3].mean(2); ok = a[..., 3] > 100 if a.shape[2] == 4 else L > -1; lo, hi = np.percentile(L[ok], (3, 97)); L = np.clip((L-lo)/(hi-lo), 0, 1); h, w = L.shape; q = rng.normal(0, 1, (h//32+2, w)); y = np.arange(h)/32; i = y.astype(int); f = (y-i)[:, None]; q = q[i]*(1-f)+q[i+1]*f; tt = (np.arange(h)+.5)/h
    if band:      # 毛と毛の間が透けると、肌や背景が白い線になる。毛先の手前までは塞ぐ
        for y_ in range(int(h*.92)):
            lim = 1e9 if y_ < h*.74 else 40*(1-(y_/h-.74)/.18)
            for c in range(6): r_ = a[y_, c*w//6:(c+1)*w//6, 3]; e = np.flatnonzero(r_ > 100); [r_.__setitem__(slice(i, j+1), 255) for i, j in zip(e[:-1], e[1:]) if 1 < j-i <= lim]
    L = .30+(L-L[ok].mean())*.16+q*.045+(C["gloss"]*.75*np.exp(-((tt-.205)/.026)**2)[:, None]*(1+.25*q) if band else 0); a[..., :3] = DK+(LT-DK)*np.clip(L, 0, 1.3)[..., None]; d = k.png_write(np.clip(np.rint(a), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); im.update({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1})
next(m for m in J["materials"] if m["name"] == "LongHair")["extensions"] = {"KHR_materials_specular": {"specularFactor": .32}}      # 青白いてかりを抑える
repaint("LongHair", True); repaint("X_HairBrows_M", False)
def flow(p):
    """横と後ろの髪：前へ流れる束と背中へ流れる束の境目に、両方の中間を通る帯を足す。肩より下は、ゆるく揺らして房に寄せる"""
    at = p["attributes"]; R = np.random.default_rng(5); A = {q: V.get(at[q]) for q in at}; T = V.get(p["indices"]).reshape(-1, 3).astype(int); l = parts(T, len(A["POSITION"])); ids = np.unique(l[T[:, 0]]); n_ = np.bincount(l, minlength=len(l))[ids]; X = A["POSITION"].astype(float); N = A["NORMAL"].astype(float); add = {q: [] for q in at}; tri = []; dark = []; b = len(X)
    ang = lambda i, c: (lambda v: np.arctan2(abs(v[0]), v[2]-.040))(X[i:i+c].reshape(-1, 3, 3)[int(c/3*.62), 1]); K = 27; u = np.linspace(0, 1, K)
    def res(M, c): M = M.reshape(c//3, 3, -1).astype(float); q = u*(c//3-1); i = np.minimum(q.astype(int), c//3-2); f = (q-i)[:, None, None]; return M[i]*(1-f)+M[i+1]*f
    for sg in (1, -1):
        s_ = [(i, c) for i, c in zip(ids, n_) if X[i:i+c, 0].mean()*sg > .012]; fr = sorted([q for q in s_ if q[1] == 81], key=lambda q: -ang(*q))[:9]; bk = sorted([q for q in s_ if q[1] == 72], key=lambda q: ang(*q))[:9]
        side_ = sorted([q for q in s_ if q[1] == 81], key=lambda q: ang(*q)); side_ = [side_[i] for i in np.linspace(0, len(side_)*.80, C["roll"]).astype(int)]
        def put(own, Z):
            nonlocal b
            q = np.rint(u*(own[1]//3-1)).astype(int); rows = (own[0]+q[:, None]*3+np.arange(3)).ravel()
            for k_ in at: add[k_].append(A[k_][rows])
            add["POSITION"][-1] = Z.reshape(-1, 3); add["NORMAL"][-1] = unit(res(N[own[0]:sum(own)], own[1])).reshape(-1, 3); i = (b+np.arange(K-1)[:, None]*3+np.arange(2)[None]).ravel(); tri.append(np.concatenate([np.stack([i, i+3, i+1], 1), np.stack([i+1, i+3, i+4], 1)])); b += K*3
        for own in side_:      # 髪は薄い板の重なりなので、ふちを真横から見ると層の間が透ける。板を立てて、層と層をつなぐ
            Z = res(X[own[0]:sum(own)], own[1]); cen = Z.mean(1, keepdims=True); ax = unit(np.gradient(cen[:, 0], axis=0)); t_ = (np.radians(R.uniform(55, 80))*ss((1.690-cen[:, 0, 1])/.050)*(1-.75*ss((1.450-cen[:, 0, 1])/.100)))[:, None, None]; v = (Z-cen)*.62; d = cen-[0, 0, .040]; d[..., 1] = 0; put(own, cen-unit(d)*.0085*ss((1.700-cen[..., 1:2])/.05)+v*np.cos(t_)+np.cross(ax[:, None], v)*np.sin(t_)); dark.append(len(tri)-1)
        for j in range(C["fill"]):
            F, G_ = fr[R.integers(len(fr))], bk[R.integers(len(bk))]; own, oth = (F, G_) if j % 2 else (G_, F); a_, o_ = res(X[own[0]:sum(own)], own[1]), res(X[oth[0]:sum(oth)], oth[1])
            if (a_[13, 0]-a_[13, 2])@(o_[13, 0]-o_[13, 2]) < 0: o_ = o_[:, ::-1]
            m = R.uniform(.25, .75)*(1-ss((1.490-a_[:, 1, 1])/.090)); Z = a_+(o_-a_)*m[:, None, None]; cen = Z.mean(1, keepdims=True); d = cen-[0, 0, .040]; d[..., 1] = 0; Z = cen+(Z-cen)*1.10-unit(d)*(.0022*ss((1.700-cen[..., 1])/.05)*(1-ss((1.470-cen[..., 1])/.06)))[..., None]
            put(own, Z)
    X = np.concatenate([X, *add["POSITION"]]); L_ = np.r_[l, np.repeat(np.arange(len(tri))+len(l), K*3)]; w, lam, cl = C["wave"]
    y = X[:, 1]; d = X-[0, 0, .040]; th = np.arctan2(d[:, 0], d[:, 2]); g = ss((1.500-y)/.170); tip = ss((1.330-y)/.200); tan = np.stack([np.cos(th), 0*th, -np.sin(th)], 1); out = np.stack([np.sin(th), 0*th, np.cos(th)], 1); _, inv = np.unique(L_, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv); e = np.zeros((len(cnt), 2)); low_ = y < 1.200
    for c in range(2): e[:, c] = np.bincount(inv[low_], X[low_][:, 2*c], len(cnt))/np.maximum(np.bincount(inv[low_], minlength=len(cnt)), 1)      # 束ごとの毛先の位置
    c0 = np.zeros_like(e)
    for lo_ in (e[:, 1] > .06, e[:, 1] <= .06):
        for sg in (1, -1): q = np.flatnonzero(lo_ & (e[:, 0]*sg > 0)); q = q[np.argsort(e[q, 0])]; [c0.__setitem__(r_, e[r_].mean(0)) for r_ in np.array_split(q, 6)]      # 片側 6 房
    ph = R.normal(0, .35, len(cnt)); s_ = w*g*np.sin(2*np.pi*(1.500-y)/lam+1.3*np.sin(3*np.abs(th))+ph[inv])*np.sign(X[:, 0]+1e-9)*ss(np.abs(X[:, 0])/.030)
    X = X+tan*s_[:, None]+out*(.0010*g)[:, None]; X[:, [0, 2]] += (c0-e)[inv]*(cl*tip)[:, None]
    for k_ in at:
        M = X if k_ == "POSITION" else np.concatenate([A[k_], *add[k_]]); a_ = J["accessors"][at[k_]]; ty, ct, no = a_["type"], a_["componentType"], a_.get("normalized"); at[k_] = V.add(M) if k_ in ("POSITION", "NORMAL") else V.add(M.astype(A[k_].dtype), ty, ct)
        if no: J["accessors"][-1]["normalized"] = True
    ins = np.concatenate([len(l)+i*K*3+np.arange(K*3) for i in dark]); vi = np.full(len(X), -1); vi[ins] = np.arange(len(ins)); at2 = {}      # 立てた帯は、空の光を反射すると青白く見えるので、反射しない暗い材質に分ける
    for k_ in at: a_ = J["accessors"][at[k_]]; at2[k_] = V.add(V.get(at[k_])[ins], a_["type"], a_["componentType"]); J["accessors"][-1].update({"normalized": True} if a_.get("normalized") else {})
    mt = json.loads(json.dumps(J["materials"][p["material"]])); mt["name"] = "InnerHair"; mt["pbrMetallicRoughness"].update({"baseColorFactor": [.45, .42, .40, 1.], "roughnessFactor": 1.}); mt["extensions"] = {"KHR_materials_specular": {"specularFactor": 0.}}; J["materials"].append(mt); z2 = V.add(np.zeros((len(ins), 3))); mesh["primitives"].append({"attributes": at2, "indices": V.add(vi[np.concatenate([tri[i] for i in dark])].ravel(), "SCALAR", 5125, 34963), "material": len(J["materials"])-1, "targets": [{"POSITION": z2} for _ in p["targets"]]})
    p["indices"] = V.add(np.concatenate([T, *[t for i, t in enumerate(tri) if i not in dark]]).ravel(), "SCALAR", 5125, 34963); z = V.add(np.zeros_like(X)); p["targets"] = [{"POSITION": z} for _ in p["targets"]]; print("髪の流れ：足した帯", len(tri), "揺れ 最大mm %.1f" % (np.abs(s_).max()*1e3))
flow(hp["LongHair"])
BP, BN, BU, BT = [], [], [], []; n = 13; u = np.linspace(0, 1, n)      # 板の残りは、毛束の下へ沈める（切り口が見えないように）
o = PB-HC; r = np.linalg.norm(o, axis=1); pa, pf = np.arctan2(o[:, 0], o[:, 2]), np.arccos(np.clip(o[:, 1]/r, -1, 1)); g = ss((62-np.abs(np.degrees(pa)))/12)*ss((np.degrees(pf)-14)/14)*(PB[:, 1] > 1.55); PB2 = PB+o/r[:, None]*(np.minimum(r, np.maximum(look(R_, np.clip(pa, ga[0], ga[-1]), np.clip(pf, gf[0], gf[-1]))-.0030, look(SKZ, np.clip(pa, ga[0], ga[-1]), np.clip(pf, gf[0], gf[-1]))+.0008))-r)[:, None]*g[:, None]; hp["X_HairBrows_M"]["attributes"]["POSITION"] = V.add(PB2)
def card(a0, a1, bend, f0, tip, h, w, col, curl, puff=0):      # sl：毛先の線の傾き。帯の先を傾けて、段々にならないようにする
    f = f0+(tip-f0)*u; a = a0+(a1-a0)*ss(u/.95)+bend*np.sin(np.pi*u)*ss(u/.4); lift = h*ss(u/.25)+curl*np.sin(np.pi*np.clip((u-.45)/.55, 0, 1))+puff*ss(u/.45)*(1-.80*ss((u-.66)/.34))*(1-.90*ss((np.abs(np.degrees(a))-14)/31)); c = HC+dirs(a, f)*(look(R_, a, f)+lift-.0070*ss((np.abs(np.degrees(a))-35)/7))[:, None]; c[1:-1] = .5*c[1:-1]+.25*(c[:-2]+c[2:]); nor = unit(c-HC); side = unit(np.cross(nor, unit(np.gradient(c, axis=0)))); w_ = w*(.35+.65*ss(u/.30))*1.; z = np.array([-1., 0, 1.]); sl = (hem(a1+.02)-hem(a1-.02))/(.04*.100)*ss((u-.70)/.30); m_ = 1 if U_(0, 1) < .5 else -1; b = sum(map(len, BP))
    BP.append((c[:, None]+np.array([0, 1., 0])*(sl[:, None]*z*w_[:, None]*.5)[..., None]+side[:, None]*(z[None, :, None]*w_[:, None, None]*.5)-nor[:, None]*(z*z*.12)[None, :, None]*w_[:, None, None]).reshape(-1, 3)); BN.append(unit(nor[:, None]+side[:, None]*(z*.12)[None, :, None]).reshape(-1, 3)); BU.append(np.stack(np.broadcast_arrays(((col+.5+z*m_*.47)/CO)[None], u[:, None]*.985+.002), 2).reshape(-1, 2)); i = (b+np.arange(n-1)[:, None]*3+np.arange(2)[None]).ravel(); BT.append(np.concatenate([np.stack([i, i+3, i+1], 1), np.stack([i+1, i+3, i+4], 1)]))
rad = np.radians
EDGE = 47.      # 前髪の端の向き（正面からの角度）。端は横の髪の下へもぐらせる
def hem(a): return C["hem"]-np.minimum(.0070*(np.abs(np.degrees(a))/31)**2.2, C["hem"]-C["side"])
for lay, N in enumerate(C["cards"]):      # 下の層は少し短く、上の層で毛先の線をそろえる
    for i in range(N): a = rad(EDGE)*(-1+2*(i+U_(0, 1))/N); card(a*.92, a, rad(U_(-.8, .8)), rad(U_(2, 9)), polar(hem(a)+(U_(.0008, .0030) if lay == 0 else U_(-.0004, .0006)), a), U_(-.0006, .0010) if lay == 0 else U_(.0018, .0040), U_(.0120, .0165), int(U_(0, CO)), U_(.0008, .0018), C["puff"][0]*(C["puff"][1] if lay == 0 else 1))
BP, BN, BU, BT = map(np.concatenate, (BP, BN, BU, BT)); assert np.isfinite(BP).all(); A = J["accessors"][hp["LongHair"]["attributes"]["JOINTS_0"]]["componentType"]; JB = np.zeros((len(BP), 4), {5121: np.uint8, 5123: np.uint16}[A]); JB[:, 0] = HJ; WB = np.zeros((len(BP), 4), np.float32); WB[:, 0] = 1; z0 = V.add(np.zeros_like(BP)); p = hp["BangStrand"]
p.update({"attributes": {"POSITION": V.add(BP), "NORMAL": V.add(BN), "TEXCOORD_0": V.add(BU, "VEC2"), "JOINTS_0": V.add(JB, "VEC4", A), "WEIGHTS_0": V.add(WB, "VEC4")}, "indices": V.add(BT.ravel(), "SCALAR", 5125, 34963), "material": next(i for i, m in enumerate(J["materials"]) if m["name"] == "FringeHair"), "targets": [{"POSITION": z0} for _ in p["targets"]]})
next(m for m in J["materials"] if m["name"] == "X_FaceParts")["extensions"] = {"KHR_materials_specular": {"specularFactor": .12}}      # まつ毛が青白く光るのを防ぐ
J["asset"]["extras"]["retry_knit"] = 1; V.save(sys.argv[2]); print("前髪の三角形", len(BT))