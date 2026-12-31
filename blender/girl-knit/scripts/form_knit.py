# ニットの子の鼻とあご（後処理）。retry_knit.py の出力に 1 度だけ掛ける。このあと slim_vrm.py
#   python -I blender/girl-knit/scripts/form_knit.py <retry_knit.py の出力> <出力.vrm>
#   鼻：上を向いた鼻先を下ろして長くし、出すぎを抑える。あご：短くし、頬からあごへなだらかに細くする。眉間のしわを取る。つやの光の線を消す
#   頭：髪の横幅を狭めて、てっぺんを高くする（縦長の丸い頭にする）
import sys, importlib.util
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss, facet
vrm_io.NC["MAT4"] = 16
C = dict(
    tip=.0062, back=.0020, base=.0010, ala=.0028, slim=.05,      # 鼻先を下げる量、奥へ戻す量、鼻の下のまん中と小鼻を下げる量、小鼻を細くする割合
    mouth=.0006, lips=.0010,                          # 口を上げる量、奥へ戻す量
    narrow=.14, corner=.0013, full=.0012, lip=(206., 142., 134.), glow=16.,      # 唇：口の幅を狭める割合、口角を下げる量、下唇をふくらませる量、色、下唇の明るみ
    bite=(.0014, .0030, .0010),                       # 受け口を直す：上唇を前へ出す量、下唇を奥へ戻す量、下唇の下の段を埋める量
    mood=(.42, .08, .20, .0026),                      # 驚きの目の開きを残す割合、悲しみで伏せるまぶた（全体、目尻側に足す分）、口角を下げる量
    chin=.0108, fore=.0012,                           # あごを短くする量、前へ出す量
    jaw=((1.440, 1.), (1.478, .74), (1.496, .76), (1.506, .75), (1.520, .78), (1.540, .90), (1.560, 1.)),      # 高さごとの、頬からあごの横幅の割合（中心から 22mm より外）
    head=((1.420, 62, 1.), (1.452, 62, .86), (1.520, 56, .68), (1.550, 54, .62), (1.580, 54, .62), (1.600, 54, .60), (1.637, 40, .72), (1.685, 25, .76), (1.705, 18, .74), (1.720, 12, .74)),
    hair=((1.420, 0), (1.452, .07), (1.520, .43), (1.600, .46), (1.637, .40), (1.660, .30), (1.685, .10)), top=.0065,      # head は高さごとの頭の横幅：ここ（mm）より外を、この割合に縮める。hair は、髪の外側だけ戻して広げる割合。てっぺんを上げる量
    brows=(1.5992, .0052, .0046, .0072, .0020, .0635), ink=(.20, .22, .27),      # 眉：眉頭の高さ、山までの上がり、眉尻の下がり、太さ（片側）、内と外の端。色の濃さ
    brow=45, cheek=60, lid=26,                                # ならす回数：眉間、頬骨の下から耳の前、まぶた
    shut=110, open_=70,                               # ならす回数：閉じたまぶた、口を開けたときのあごの動きのつなぎ目
    line=14, nose=4,                                  # ならす回数：あごの線、鼻
    gloss=.15)                                        # 肌のつや（1 で元のまま）
V = Vrm(sys.argv[1]); J = V.J; nm = lambda p: J["materials"][p["material"]]["name"]; ex = J["asset"].setdefault("extras", {}); assert ex.get("retry_knit") and not ex.get("form_knit"), "retry_knit.py の出力から、1 度だけ作る"
def move(P):      # 位置だけで決まる動き。口の中・表情の動きにも同じ式を掛ける
    Q = P.copy(); x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; sg = np.sign(P[:, 0]); f = ss((z-.150)/.022)
    up = ss((1.590-y)/.040)      # 鼻筋に沿って、鼻先へ向かって強くなる
    low = ss((y-1.5295)/.0110); side = ss((.0235-x)/.0160)
    t = ss((z-.1905)/.0125)*ss((.0150-x)/.0110)      # 鼻先
    Q[:, 1] -= f*side*up*low*(lambda b: b+(C["tip"]-b)*t)(C["base"]+(C["ala"]-C["base"])*ss((x-.0055)/.0045)); Q[:, 2] -= f*side*up*low*t*C["back"]
    Q[:, 0] -= P[:, 0]*C["slim"]*ss((.0200-x)/.0080)*ss((1.562-y)/.012)*ss((y-1.528)/.006)*ss((z-.168)/.010)
    m = ss((1.534-y)/.008)*f; Q[:, 1] += C["mouth"]*ss((1.532-y)/.010)*ss((z-.095)/.030); Q[:, 2] -= C["lips"]*m*ss((.036-x)/.018)*ss((y-1.500)/.008)
    e = ss((.046-x)/.022)*ss((y-1.480)/.015)*ss((1.540-y)/.010)*ss((z-.100)/.040); Q[:, 0] -= P[:, 0]*C["narrow"]*e; Q[:, 1] -= C["corner"]*np.exp(-((x-.0235)/.0060)**2-((y-1.5200)/.0060)**2)*f; Q[:, 2] += C["full"]*np.exp(-(x/.0130)**2-((y-1.5115)/.0050)**2)*f      # 唇
    g = ss((1.514-y)/.038)*ss((z-.056)/.076)*ss((y-1.432)/.030); Q[:, 1] += (C["chin"]-C["mouth"])*g; Q[:, 2] += C["fore"]*ss((1.508-y)/.022)*ss((.040-x)/.036)*ss((z-.120)/.040)
    r = tab(y, "jaw", 1); r = 1-(1-r)*ss((z-.020)/.050); Q[:, 0] -= sg*(1-r)*over(x-.022, .010); return Q
def tab(y, name, c, G=np.arange(1.40, 1.76, .001)):      # 高さの表を、なめらかにつないで読む
    t = np.array(C[name]); w = np.exp(-(np.arange(-20, 21)/7.)**2/2); v = np.interp(G, t[:, 0], t[:, c]); return np.interp(y, G, np.convolve(np.pad(v, 20, mode="edge"), w/w.sum(), "valid"))
def over(d, w): return np.where(d > w, d, np.where(d < -w, 0, (d+w)**2/(4*w)))      # 境目を丸めた max(d, 0)
def head(P, hair=False):      # 頭の横幅と高さ。髪も同じ式で縮めてから、外側だけ広げる（顔との間にすき間を作らない）
    Q = P.copy(); x, y = np.abs(P[:, 0]), P[:, 1]; Q[:, 0] -= np.sign(P[:, 0])*((1-tab(y, "head", 2))*over(x-tab(y, "head", 1)*1e-3, .007)-(tab(y, "hair", 1)*over(x-.074, .006) if hair else 0)); Q[:, 1] += C["top"]*ss((y-1.635)/.075); return Q
def bite(P):      # 口元の前後。閉じた口の位置で決めた量を、どの表情でもそのまま使う
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; a, b, c = C["bite"]; Q = P.copy(); g = lambda m, up, dn: np.exp(-((y-m)/np.where(y > m, up, dn))**2); Q[:, 2] += ss((.031-x)/.026)*ss((z-.125)/.030)*(a*g(1.5255, .0050, .0040)-b*g(1.5125, .0048, .0050)+c*g(1.5055, .0030, .0040)); return Q
face = lambda P: head(move(P))
def tune(X, names, P, eye=None, x=None):      # 表情の手直し。片目つぶりは、両目を閉じた形の片側を使う（別に作った形は、線が山なりに曲がった）
    x = np.abs(P[:, 0]) if x is None else x; y = P[:, 1]; skin = eye is None; eye = 1-ss((np.hypot(x-.034, (y-1.582)*1.2)-.026)/.014) if skin else eye; j = names.index; bl = X[j("exp-blink")]; wide, half, droop, corner = C["mood"]
    for n_, sg in (("exp-blinkLeft", 1), ("exp-blinkRight", -1)): m = (eye*(P[:, 0]*sg > 0))[:, None]; X[j(n_)] = X[j(n_)]*(1-m)+bl*m
    X[j("exp-surprised")] = X[j("exp-surprised")]*(1-(1-wide)*eye)[:, None]; X[j("exp-sad")] = X[j("exp-sad")]+bl*((half+droop*ss((x-.032)/.014))*eye)[:, None]
    if skin: X[j("exp-sad")][:, 1] -= corner*np.exp(-((x-.0225)/.0075)**2-((y-1.5195)/.0065)**2)*ss((P[:, 2]-.120)/.030)
def merge(P): _, f, w = np.unique(np.rint(P*1e5), axis=0, return_index=True, return_inverse=True); return f, w.ravel()
def relax(P, T, w, n, k=.5, X=None):
    f, u = merge(P); Z = (P if X is None else X)[f].copy(); g = w[f][:, None]; W = u[T]; e = np.unique(np.sort(np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; e = np.r_[e, e[:, ::-1]]; c = np.maximum(np.bincount(e[:, 0], minlength=len(Z)), 1)[:, None]
    for i in range(n):
        for q in ((k,) if k > 0 else (.5, -.52)): a = np.zeros_like(Z); np.add.at(a, e[:, 0], Z[e[:, 1]]); Z += (a/c-Z)*g*q
    return Z[u]
def flat(P, T, w, n): Q = P.copy(); Q[:, 2] = relax(P, T, w, n)[:, 2]; return Q      # 奥行きだけをならす。横へ動かすと、まぶたの線が折れ曲がる
def top(A, x, y):      # 三角形の集まりの、いちばん手前の奥行き（無い所は -1）
    A = A[(A[..., 0].min(1) <= x) & (A[..., 0].max(1) >= x)]; o = np.full(len(y), -1.); d = (A[:, 1, 1]-A[:, 2, 1])*(A[:, 0, 0]-A[:, 2, 0])+(A[:, 2, 0]-A[:, 1, 0])*(A[:, 0, 1]-A[:, 2, 1]); A, d = A[np.abs(d) > 1e-14], d[np.abs(d) > 1e-14]
    for i, v in enumerate(y): b0 = ((A[:, 1, 1]-A[:, 2, 1])*(x-A[:, 2, 0])+(A[:, 2, 0]-A[:, 1, 0])*(v-A[:, 2, 1]))/d; b1 = ((A[:, 2, 1]-A[:, 0, 1])*(x-A[:, 2, 0])+(A[:, 0, 0]-A[:, 2, 0])*(v-A[:, 2, 1]))/d; w = np.stack([b0, b1, 1-b0-b1], 1); q = w.min(1) > -1e-5; o[i] = (w[q]*A[q][..., 2]).sum(1).max() if q.any() else -1
    return o
KEEP = {}
for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in ("X_Skin", "X_FaceParts", "X_EyeLash_M"): continue
        at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); Q0 = face(P); D = [V.get(t["POSITION"]).astype(float) for t in p["targets"]]; X = [np.where(np.abs(d).max(1, keepdims=True) > 1e-7, face(P+d)-Q0, 0) for d in D]; Q = bite(Q0)
        if nm(p) == "X_Skin":
            x, y, z = np.abs(Q[:, 0]), Q[:, 1], Q[:, 2]; jl = ss((1.497-y)/.010)*ss((y-1.452)/.010)*ss((z-.042)/.030)*ss((.062-x)/.012); ns = ss(1.8*(1-np.hypot(x/.021, (y-1.546)/np.where(y > 1.546, .034, .011))))*ss((z-.180)/.010); ch = ss((.038-x)/.016)*ss((1.5040-y)/.007)*ss((y-1.468)/.010)*ss((z-.105)/.030); R = relax(relax(Q, T, jl*.7, 10), T, jl, C["line"], -1); R = relax(R, T, ch, 22); R = relax(R, T, ns, C["nose"]); xe, ye = np.abs(P[:, 0])-.0340, P[:, 1]-1.5800; rr = np.hypot(xe/.0205, ye/np.where(ye > 0, .0105, .0085)); br = ss((.021-x)/.010)*ss((rr-1.15)/.45)*ss((P[:, 1]-1.574)/.012)*ss((1.650-P[:, 1])/.020)*ss((z-.150)/.020); R = relax(R, T, br, C["brow"]); x0, y0, z0 = np.abs(P[:, 0]), P[:, 1], P[:, 2]; ck = ss((x0-.024)/.012)*ss((y0-1.480)/.016)*ss((1.5700-y0-.10*np.clip(.050-x0, 0, 1))/.022)*ss((z0-.045)/.025)*np.where(y0 < 1.532, ss((x0-.029)/.010), 1); R = relax(R, T, ck, C["cheek"]); ey = ss((2.6-rr)/.9)*ss((P[:, 2]-.095)/.030)*ss((x0-.012)/.008); ring = ey*ss((rr-1.10)/.35); old = R; R = flat(R, T, ring*.9, C["lid"]); LIDP, LIDD = P[ey > .01], (R-old)[ey > .01]; print("まぶたをならした量 最大mm %.1f" % (np.linalg.norm(LIDD, axis=1).max()*1e3)); names = m["extras"]["targetNames"]; SHUT = {}
            for j, nn in enumerate(names):      # 閉じたまぶたは、閉じた形そのものをならす
                if "blink" in nn: F = old+X[j]; G = flat(F, T, ring, C["shut"]); SHUT[nn] = (G-F)[ey > .01]; X[j] = G-R
            jw = ss((1.500-y0)/.012)*ss((y0-1.400)/.020)*ss((z0-.010)/.030)*np.maximum(ss((x0-.012)/.012), ss((1.482-y0)/.010))      # 口を開くとあごの横に段ができるので、動く量のほうをならす（唇のまわりはそのまま）
            for j, nn in enumerate(names):
                if nn in ("exp-aa", "exp-ih", "exp-ou", "exp-ee", "exp-oh", "exp-happy", "exp-surprised"): e_ = X[j]; X[j] = relax(P, T, jw, C["open_"], X=e_); print(nn, "あごの動きを直した量 最大mm %.1f" % (np.linalg.norm(X[j]-e_, axis=1).max()*1e3))
            tune(X, names, P); print("ならした量 最大mm %.1f" % (np.linalg.norm(R-Q, axis=1).max()*1e3)); Q = R
            n = V.get(at["NORMAL"]).astype(float); w = ss(np.linalg.norm(Q-P, axis=1)/.0002)[:, None]; f0, f1 = facet(P, T, P), facet(Q, T, P); n1 = n+(f1-f0)*w; h = np.max([jl, .8*ns, br, ck, ring, ch], 0)[:, None]; n1 = n1*(1-h)+f1*h; n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]
            n1 = relax(P, T, np.max([br, ck, ring], 0), 12, X=n1); n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]; SKQ, SKX, SKN = Q, X, names; SKP = P; WN, SKT, UV = np.max([br, ck, ring], 0), T, V.get(at["TEXCOORD_0"]).astype(float)
            for t, d, e in zip(p["targets"], D, X):
                if "NORMAL" in t: q = n1+V.get(t["NORMAL"]).astype(float)+(facet(Q+e, T, P)-f1-facet(P+d, T, P)+f0)*w; q = q*(1-ring[:, None])+relax(P, T, ring, 40, X=facet(Q+e, T, P))*ring[:, None]; t["NORMAL"] = V.add(q/np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]-n1)
            at["NORMAL"] = V.add(n1)
        elif nm(p) == "X_FaceParts":      # まつ毛と二重の線は、ならしたまぶたに付いていく
            l = np.arange(len(P)); names = m["extras"]["targetNames"]
            while True:
                a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
                if (q == l).all(): break
                l = q
            cnt = np.bincount(l, minlength=len(P))[l]
            for i in np.flatnonzero(P[:, 1] > 1.55):
                c = P[l[i]:l[i]+2].mean(0) if cnt[i] == 14 else P[i]; w = np.exp(-((LIDP-c)**2).sum(1)/(2*.0016**2))+1e-30; w /= w.sum(); Q[i] += w@LIDD      # まつ毛は 1 本ごとに根元の動きを使う（点ごとだと縮れる）
                for nn, e in SHUT.items(): X[names.index(nn)][i] += w@(e-LIDD)
            jb = names.index("exp-blink"); C_ = SKQ+SKX[SKN.index("exp-blink")]; C_ = C_[SKT]; C_ = C_[(C_[..., 1].min(1) > 1.555) & (C_[..., 1].max(1) < 1.625) & (C_[..., 2].min(1) > .08)]; F = Q+X[jb]
            for i in np.unique(l):      # 閉じたとき：二重の線（80 点の帯）は波打つので、なめらかな弧に置き直して細くする。目尻の覆い（155 点）は浮いて光るので、肌の下へ収める
                h = np.flatnonzero(l == i)
                if len(h) not in (80, 155) or P[h, 1].min() < 1.55: continue
                if len(h) == 155: F[h, 2] = [min(top(C_, a, np.array([b]))[0]-.0012, c) if top(C_, a, np.array([b]))[0] > 0 else c-.002 for a, b, c in F[h]]; continue
                a = np.abs(F[h, 0]); o = np.argsort(a); c = np.empty(len(h)); c[o] = np.convolve(np.pad(F[h, 1][o], 6, mode="edge"), np.ones(13)/13, "valid"); yf = np.polyval(np.polyfit(a-.032, F[h, 1], 2), a-.032); print("二重の線の波 最大mm %.1f" % (np.abs(c-yf).max()*1e3)); F[h, 1] = yf+np.clip(F[h, 1]-c, -.0004, .0004)
                z = np.array([top(C_, u, np.array([v]))[0] for u, v in zip(F[h, 0], F[h, 1])]); g_ = z > 0; F[h, 2] = np.where(g_, z+.0002, F[h, 2])
            X[jb] = F-Q
            tune(X, names, P, (P[:, 1] > 1.55)*1., np.abs(np.where(cnt == 14, P[l, 0], P[:, 0])))
        else:      # 目を閉じたとき、目頭から白目がのぞかないように、目玉を少し奥へ下げる
            uv = V.get(at["TEXCOORD_0"]); eb = (uv[:, 0] < .26) & (uv[:, 1] > .45) & (P[:, 1] > 1.55); names = m["extras"]["targetNames"]
            for n_, only in (("exp-blink", 0), ("exp-blinkLeft", 1), ("exp-blinkRight", -1)): j = names.index(n_); X[j] = X[j]+(eb & (P[:, 0]*only >= 0))[:, None]*np.array([0, 0, -.0030])
            tune(X, names, P, eb*1.); EB = Q[T[eb[T].all(1)]]
        KEEP[nm(p)] = (at, Q, T, X, p); at["POSITION"] = V.add(Q); print(nm(p), "動いた量 最大mm %.1f" % (np.linalg.norm(Q-P, axis=1).max()*1e3))
        for t, e in zip(p["targets"], X): t["POSITION"] = V.add(e)
# まつ毛の根元を、仕上がった目のふちに合わせる：正面から見て、肌が目玉を隠し始める高さを測り、1 本ごとに平行に動かす
at, Q, T, X, p = KEEP["X_FaceParts"]; SKF = SKQ[SKT]; SKF = SKF[(SKF[..., 1].min(1) > 1.555) & (SKF[..., 1].max(1) < 1.605) & (SKF[..., 2].min(1) > .10)]; l = np.arange(len(Q))
while True:
    a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
    if (q == l).all(): break
    l = q
ids, cnt = np.unique(l, return_counts=True); H = ids[cnt == 14][:, None]+np.arange(14); assert (l[H] == H[:, :1]).all(); R0 = Q[H[:, :2]].mean(1); UP = Q[H[:, 12:]].mean(1)[:, 1] > R0[:, 1]; yy = np.arange(1.562, 1.602, .0001)
for sg in (1, -1):
    xs, lo, hi = np.arange(.0150, .0560, .0005), [], []
    for x in xs: e = top(EB, x*sg, yy); v = (e > 0) & (e > top(SKF, x*sg, yy)); lo.append(yy[v].min() if v.any() else np.nan); hi.append(yy[v].max() if v.any() else np.nan)
    lo, hi = np.array(lo), np.array(hi); ok = np.isfinite(lo) & (hi-lo > .0006); print("目のふち", sg, "横 mm", (xs[ok].min()*1e3).round(1), (xs[ok].max()*1e3).round(1), "高さ mm", ((hi-lo)[ok].max()*1e3).round(1))
    for up in (True, False):
        h = np.flatnonzero((R0[:, 0]*sg > 0) & (UP == up)); ax = np.abs(R0[h, 0]); x1 = xs[ok].max(); E = np.polyfit(xs[ok]-.034, (hi if up else lo)[ok], 5); xc = np.clip(ax, xs[ok].min(), x1); y = np.polyval(E, xc-.034)
        yo = R0[h, 1]; cor = R0[(R0[:, 0]*sg > 0) & UP]; cor = cor[np.argmax(np.abs(cor[:, 0]))]; t = ss((ax-x1+.0010)/max(abs(cor[0])-x1+.0010, 1e-4)); y = (y+.0002)*(1-t)+cor[1]*t      # 目尻の角へは、なだらかにつなぐ
        if not up: k_ = ok & (xs < .0410); E = np.polyfit(np.r_[xs[k_], abs(cor[0])]-.034, np.r_[lo[k_], cor[1]], 4, w=np.r_[np.ones(k_.sum()), 12]); y = np.polyval(E, ax-.034)-.0007      # 目尻側は白目が奥へ下がり、ふちが読めないので、上下のまぶたが合う角へ結ぶ
        z = np.array([top(SKF, a*sg, np.array([b, b+(.0004 if up else -.0004)])).max() for a, b in zip(ax, y)]); bad = z < .05; z[bad] = R0[h, 2][bad]; o_ = np.argsort(ax); z[o_] = np.convolve(np.pad(z[o_], 1, mode="edge"), [.25, .5, .25], "valid") if not up else np.polyval(np.polyfit(ax-.034, z, 5), ax-.034)[o_]; z += .0003
        mv_ = np.stack([0*ax, y-yo, z-R0[h, 2]], 1); print("まつ毛", "上" if up else "下", "根元を動かした量 mm 縦", (mv_[:, 1].min()*1e3).round(1), (mv_[:, 1].max()*1e3).round(1), "奥行き", (mv_[:, 2].min()*1e3).round(1), (mv_[:, 2].max()*1e3).round(1)); Q[H[h]] += mv_[:, None]
at["POSITION"] = V.add(Q)
# 髪と眉：頭と同じ式で動かす
for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in ("X_HairBrows_M", "FringeHair", "BrowSoft", "LongHair", "InnerHair"): continue
        at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); Q = face(P) if nm(p) == "BrowSoft" else head(P, True); n = V.get(at["NORMAL"]).astype(float); e = np.array([1e-4, 0, 0]); k_ = (head(P+e, True)-head(P-e, True))[:, 0]/2e-4; n[:, 0] /= np.clip(k_, .3, 1); at["NORMAL"] = V.add(n/np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]); at["POSITION"] = V.add(Q)
        for t in p.get("targets", []):
            d = V.get(t["POSITION"]).astype(float)
            if np.abs(d).max() > 1e-7: t["POSITION"] = V.add((face(P+d) if nm(p) == "BrowSoft" else head(P+d, True))-Q)
        print(nm(p), "横幅 mm %.0f → %.0f" % (np.ptp(P[P[:, 1] > 1.5][:, 0])*1e3, np.ptp(Q[P[:, 1] > 1.5][:, 0])*1e3))
# 眉：濃く、まっすぐ上がる形に置き直す。表情でも、まばたきを重ねたときも、動いた肌のすぐ外に置く
def front(X, x, y):
    c = X[SKT]; c = c[(c[..., 1].min(1) > 1.540) & (c[..., 1].max(1) < 1.670) & (c[..., 2].min(1) > .03)]; a0, a1, a2 = c[:, 0], c[:, 1], c[:, 2]; d = (a1[:, 1]-a2[:, 1])*(a0[:, 0]-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(a0[:, 1]-a2[:, 1]); d = np.where(np.abs(d) < 1e-14, np.nan, d); o = np.full(len(x), np.nan)
    for i, (u, v) in enumerate(zip(x, y)): b0 = ((a1[:, 1]-a2[:, 1])*(u-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(v-a2[:, 1]))/d; b1 = ((a2[:, 1]-a0[:, 1])*(u-a2[:, 0])+(a0[:, 0]-a2[:, 0])*(v-a2[:, 1]))/d; q = np.nan_to_num(np.minimum(np.minimum(b0, b1), 1-b0-b1), nan=-9) > -.02; o[i] = (b0*a0[:, 2]+b1*a1[:, 2]+(1-b0-b1)*a2[:, 2])[q].max() if q.any() else np.nan
    bad = np.isnan(o); assert bad.mean() < .3; o[bad] = [o[~bad][np.argmin((x[~bad]-a)**2+(y[~bad]-b)**2)] for a, b in zip(x[bad], y[bad])]; return o
for m, p in V.prims("BrowSoft"):
    at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); uv = V.get(at["TEXCOORD_0"]).astype(float); u = np.clip((uv[:, 0]-uv[:, 0].min())/np.ptp(uv[:, 0]), 0, 1); v = 1-2*(uv[:, 1]-uv[:, 1].min())/np.ptp(uv[:, 1]); y0, up, dn, hf, xi, xo = C["brows"]; sg = np.sign(P[:, 0]); x = sg*(xi+(xo-xi)*u); y = y0+up*ss(u/.95)-dn*ss((u-.70)/.30)+v*hf*(1-.25*ss((u-.55)/.45))
    def put(X, x, y): z = np.maximum(front(X, x, y), front(X+SKX[SKN.index("exp-blink")], x, y)); e = .0012; g = np.stack([-(front(X, x+e, y)-front(X, x-e, y))/(2*e), -(front(X, x, y+e)-front(X, x, y-e))/(2*e), np.ones(len(x))], 1); g /= np.linalg.norm(g, axis=1)[:, None]; return np.stack([x, y, z], 1)+g*.0010, g
    Q, g = put(SKQ, x, y); at["POSITION"], at["NORMAL"] = V.add(Q), V.add(g)
    for nn, t in zip(m["extras"]["targetNames"], p["targets"]): d = V.get(t["POSITION"]).astype(float); t["POSITION"] = V.add(put(SKQ+SKX[SKN.index(nn)], x+d[:, 0], y+d[:, 1])[0]-Q)
next(m for m in J["materials"] if m["name"] == "BrowSoft")["pbrMetallicRoughness"]["baseColorFactor"] = [*C["ink"], 1.]
# 唇の色：赤みで唇を見分け、淡い色へ置きかえる。輪郭はぼかす
def lips(IM, P, T, UV):
    h, w = IM.shape[:2]; pos = np.full((h, w, 3), np.nan); A = P[T]
    for t in T[((np.abs(A[..., 0]) < .040) & (A[..., 1] > 1.488) & (A[..., 1] < 1.538) & (A[..., 2] > .13)).all(1)]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.05; pos[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*P[t[0]]+b1[..., None]*P[t[1]]+b2[..., None]*P[t[2]])[ok]
    g = np.isfinite(pos[..., 0]); R = IM[..., 0]-IM[..., 1]; s0, s1 = np.median(R[g & (pos[..., 1] < 1.500)]), np.percentile(R[g], 88); M = np.where(g, ss((R-s0-.25*(s1-s0))/(.5*(s1-s0))), 0); n = max(2, int(w/900))
    for ax in (0, 1):
        for _ in range(2): c = np.cumsum(np.concatenate([np.repeat(M.take([0], ax), n+1, ax), M, np.repeat(M.take([-1], ax), n, ax)], ax), ax); q = M.shape[ax]; M = (c.take(np.arange(2*n+1, q+2*n+1), ax)-c.take(np.arange(q), ax))/(2*n+1)
    M = np.where(g, M, 0)[..., None]; m_ = IM[g & (M[..., 0] > .8)].mean(0); new = np.array(C["lip"])+(IM-m_)*.6; X_ = np.nan_to_num(pos); new = new+C["glow"]*(np.exp(-(X_[..., 0]/.0085)**2-((X_[..., 1]-1.5105)/.0022)**2)*g)[..., None]; print("唇の画素", int((M > .5).sum()), "もとの色", m_.round()); return IM*(1-M)+new*M
def uncrease(IM, B, T, UV):      # 上まぶたの肌に描かれた二重の線を消す（目を閉じると引き伸ばされて、ぎざぎざの筋になる）。B は閉じた形。閉じた位置で決まる、なめらかな濃淡で塗り直す
    h, w = IM.shape[:2]; pos = np.full((h, w, 3), np.nan); A = B[T]; ax = np.abs(A[..., 0])
    for t in T[((ax > .006) & (ax < .066) & (A[..., 1] > 1.568) & (A[..., 1] < 1.632) & (A[..., 2] > .08)).all(1)]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.05; pos[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*B[t[0]]+b1[..., None]*B[t[1]]+b2[..., None]*B[t[2]])[ok]
    g = np.isfinite(pos[..., 0]); x, y = np.abs(np.nan_to_num(pos[..., 0])), np.nan_to_num(pos[..., 1]); yc = np.interp(x, [.010, .0165, .032, .042, .048, .056], [1.5750, 1.5745, 1.5752, 1.5768, 1.5800, 1.5835])      # yc：閉じた上まぶたの縁
    base = np.median(IM[g & (x > .018) & (x < .048) & (y > 1.602) & (y < 1.614)], 0); mid = np.median(IM[g & (x > .024) & (x < .040) & (y > yc+.0006) & (y < yc+.0025)], 0); u = y-yc
    sh = .60*np.exp(-(np.maximum(u-.002, 0)/.0085)**2)*ss((x-.010)/.012)*ss((.060-x)/.012); m = ss((x-.009)/.007)*ss((.063-x)/.007)*ss((1.628-y)/.014)*ss((u+.0008+.0025*ss((x-.043)/.005))/.0008)*g; print("まぶたの色 肌", base.round(), "影", mid.round(), "塗った画素", int((m > .5).sum())); new = base+(mid-base)*sh[..., None]; return IM*(1-m[..., None])+new*m[..., None]
def swap(kind, fn):
    m = next(m for m in J["materials"] if m["name"] == "X_Skin"); i = m["normalTexture"]["index"] if kind == "n" else m["pbrMetallicRoughness"]["baseColorTexture"]["index"]; im = J["images"][J["textures"][i]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); d = k.png_write(np.clip(np.rint(fn(k.png_read(bytes(V.B[o:o+v["byteLength"]]))[..., :3].astype(float))), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); im.update({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1})
# 眉間の凹凸の画像も平らにする
H_ = Path(__file__).resolve().parent; sys.path.insert(0, str(H_)); import skin_smooth as sk_; sp = importlib.util.spec_from_file_location("k", H_/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
swap("n", lambda a: sk_.flatten_map(a, UV, SKT, WN, 3)); swap("c", lambda a: uncrease(lips(a, SKP, SKT, UV), SKQ+SKX[SKN.index("exp-blink")], SKT, UV))
next(m for m in J["materials"] if m["name"] == "X_Skin").setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": C["gloss"]}
ex["form_knit"] = 1; V.save(sys.argv[2])