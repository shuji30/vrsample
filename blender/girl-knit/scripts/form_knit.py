# ニットの子の鼻とあご（後処理）。retry_knit.py の出力に 1 度だけ掛ける。このあと slim_vrm.py
#   python -I blender/girl-knit/scripts/form_knit.py <retry_knit.py の出力> <出力.vrm>
#   鼻：上を向いた鼻先を下ろして長くし、出すぎを抑える。あご：短くし、頬からあごへなだらかに細くする。眉間のしわを取る。つやの光の線を消す
#   頭：髪の横幅を狭めて、てっぺんを高くする（縦長の丸い頭にする）
import sys, json, importlib.util
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss, facet
vrm_io.NC["MAT4"] = 16
C = dict(
    tip=.0062, back=.0020, base=.0010, ala=.0028, slim=.05,      # 鼻先を下げる量、奥へ戻す量、鼻の下のまん中と小鼻を下げる量、小鼻を細くする割合
    mouth=.0006, lips=.0010,                          # 口を上げる量、奥へ戻す量
    narrow=.08, corner=.0006, full=.0010, lip=(212., 88., 90.), glow=16.,      # 唇：口の幅を狭める割合、口角を下げる量、下唇をふくらませる量、色、下唇の明るみ
    bite=(.0006, .0014, .0010),                       # 受け口を直す：上唇を前へ出す量、下唇を奥へ戻す量、下唇の下の段を埋める量
    nose2=(.0044, .52, .0008, .0010, .0008), ridge=.0030,          # 鼻を短く細く：鼻先と小鼻を上げる量、横幅を縮める割合、鼻先を奥へ戻す量、鼻先だけをさらに上げる量、小鼻をふくらませる量
    hem=((.0168, 0), (.0176, .0450)),                 # まつ毛の生える範囲：上（目頭側の端、0 は目尻側をそのまま）、下（目頭側、目尻側の端）
    mouth2=(.0006, .0008, .0004, .0042, .0006), seal=.0024,       # 口の形：合わせ目のまん中を上げる量、口角を下げる量、下唇を薄くする量、下唇の輪郭を口角へ向けて細くする量、上唇の山を下げる量
    plump=.0030,                                      # 口の横の頬をふくらませる量（こけて見えるのを防ぐ）
    bow=((0, 5.7, 7.3), (.10, 6.0, 7.3), (.22, 6.5, 7.2), (.40, 5.8, 6.7), (.60, 4.5, 5.7), (.80, 2.8, 4.1), (.93, 1.4, 2.6), (1.04, .4, 1.0)),      # 唇の輪郭：口角までの割合ごとの、合わせ目から上と下の高さ（mm）
    blush=(.0365, 1.5580, .0150, .0100, .18), rouge=(236., 128., 134.), iris=(.40, .36, .38),      # 頬紅：中心、横と縦の広がり、濃さ、色。黒目の色に掛ける割合
    mood=(.42, .08, .20, .0010), frown=.55,                      # 驚きの目の開きを残す割合、悲しみで伏せるまぶた（全体、目尻側に足す分）、口角を下げる量。怒り・悲しみの口の動きを残す割合
    bridge=((1.538,0),(1.544,-.0010),(1.549,-.0016),(1.555,-.0008),(1.562,.0004),(1.569,.0014),(1.577,.0024),(1.585,.0020),(1.593,.0010),(1.602,.0002),(1.610,0)), slope=.0058,      # 鼻筋：高さごとの、前へ出す量（目の間から鼻先までをまっすぐにする）、横の広がり
    rise=.0024, pale=.16,                             # 口全体を上げる量（最後に掛ける）、肌を明るくする割合
    calm=(12, 60, 40),                                # ならす回数：口のまわりの形、口の表情の動き、目尻の下
    pit=(.0484, 1.5821, .0043, .0048),                # 閉じた目尻のくぼみ：中心と、横・縦の半径。まわりの肌からなめらかにつないだ面で埋める
    chin=.0108, fore=.0012,                           # あごを短くする量、前へ出す量
    jaw=((1.440, 1.), (1.478, .73), (1.496, .75), (1.506, .77), (1.520, .80), (1.540, .86), (1.560, .92), (1.590, 1.)),      # 高さごとの、頬からあごの横幅の割合（中心から 22mm より外）
    head=((1.420, 62, 1.), (1.452, 62, .86), (1.520, 56, .68), (1.550, 54, .62), (1.580, 54, .62), (1.600, 54, .60), (1.637, 40, .72), (1.685, 25, .76), (1.705, 18, .74), (1.720, 12, .74)),
    hair=((1.420, 0), (1.452, .07), (1.520, .43), (1.600, .46), (1.637, .40), (1.660, .30), (1.685, .10)), top=.0065,      # head は高さごとの頭の横幅：ここ（mm）より外を、この割合に縮める。hair は、髪の外側だけ戻して広げる割合。てっぺんを上げる量
    brows=(1.6005, .0024, .0042, .0050, .0042, .0610), ink=(.42, .36, .35),      # 眉：眉頭の高さ、山までの上がり、眉尻の下がり、太さ（片側）、内と外の端。色の濃さ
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
def tab(y, name, c, G=np.arange(1.40, 1.76, .001), s=7.):      # 高さの表を、なめらかにつないで読む
    t = np.array(C[name]); w = np.exp(-(np.arange(-20, 21)/s)**2/2); v = np.interp(G, t[:, 0], t[:, c]); return np.interp(y, G, np.convolve(np.pad(v, 20, mode="edge"), w/w.sum(), "valid"))
def over(d, w): return np.where(d > w, d, np.where(d < -w, 0, (d+w)**2/(4*w)))      # 境目を丸めた max(d, 0)
def head(P, hair=False):      # 頭の横幅と高さ。髪も同じ式で縮めてから、外側だけ広げる（顔との間にすき間を作らない）
    Q = P.copy(); x, y = np.abs(P[:, 0]), P[:, 1]; Q[:, 0] -= np.sign(P[:, 0])*((1-tab(y, "head", 2))*over(x-tab(y, "head", 1)*1e-3, .007)-(tab(y, "hair", 1)*over(x-.074, .006) if hair else 0)); Q[:, 1] += C["top"]*ss((y-1.635)/.075); return Q
def bite(P):      # 口元の前後。閉じた口の位置で決めた量を、どの表情でもそのまま使う
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; a, b, c = C["bite"]; Q = P.copy(); g = lambda m, up, dn: np.exp(-((y-m)/np.where(y > m, up, dn))**2); Q[:, 2] += ss((.031-x)/.026)*ss((z-.125)/.030)*(a*g(1.5255, .0050, .0040)-b*g(1.5125, .0048, .0050)+c*g(1.5055, .0030, .0040)); return Q
def refine(P, seal=True):      # 鼻を短く細く、口の合わせ目を平らに、下唇を薄くする。閉じた顔の位置で決めた量を、どの表情でもそのまま使う
    Q = P.copy(); x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; up, thin, back, lift, wing = C["nose2"]; mid, cor, lo, tp, ul = C["mouth2"]; f = ss((z-.155)/.018)
    Q[:, 1] += up*f*ss((.044-x)/.030)*ss((y-1.5270)/.0085)*ss((1.592-y)/.036)
    Q[:, 0] -= np.sign(P[:, 0])*thin*f*over(x-.0045, .0035)*ss((.036-x)/.022)*ss((y-1.5285)/.007)*ss((1.578-y)/.026); Q[:, 2] -= back*f*ss((.020-x)/.016)*ss((y-1.534)/.008)*ss((1.572-y)/.024)
    Q[:, 2] -= C["ridge"]*np.exp(-((x-.0120)/.0056)**2)*ss((y-1.547)/.010)*ss((1.602-y)/.018)*ss((z-.165)/.012)      # 鼻筋の両わきを落として、筒のように見えるのを防ぐ
    Q[:, 1] += lift*np.exp(-(x/.0085)**2)*ss((z-.182)/.012)*ss((1.574-y)/.018); a = np.exp(-((x-.0150)/.0042)**2-((y-1.5400)/.0048)**2)*ss((z-.165)/.012); Q[:, 2] += wing*a; Q[:, 0] += np.sign(P[:, 0])*wing*.5*a; Q[:, 1] -= wing*.4*a
    g = np.exp(-((x-.040)/.0135)**2-((y-1.5290)/.0190)**2)*ss((z-.080)/.040); Q[:, 2] += C["plump"]*g; Q[:, 0] += np.sign(P[:, 0])*C["plump"]*.35*g
    m = ss((z-.125)/.030)*ss((.034-x)/.013)*ss((y-1.494)/.012); e = ss(x/SC/.018); Q[:, 1] += m*ss((1.5335-y)/.007)*(mid*(1-e)-cor*e*ss((y-1.508)/.006))
    u = np.clip((1.5175+.0028*e-y)/.0088, 0, 1); t = .7*u+.3*ss(u); Q[:, 1] += m*t*(lo+tp*ss((x-.002)/.0155)*ss((.0265-x)/.0085)); Q[:, 2] -= (not seal)*.0022*m; Q[:, 2] += seal*m*C["seal"]*np.exp(-((y-1.5195-.0028*e)/.0030)**2)*(1-.75*ss((x-.006)/.014));      # 合わせ目を前へ出して、閉じた口に見せる
    Q[:, 1] -= m*ul*(1-.65*np.exp(-(x/.0032)**2))*ss((.021-x)/.014)*ss((y-1.5185)/.0085)*ss((1.5360-y)/.0085); return Q
SC = (1-C["narrow"])/.71; PAD = .0016; HW = .0118*SC+.0034      # 口幅の倍率（口の式は、幅を .71 に縮めた形で合わせてある）、口角の x
def lift(P): Q = P.copy(); x, y = np.abs(P[:, 0]), P[:, 1]; Q[:, 1] += C["rise"]*ss((y-1.476)/.022)*ss((1.5425-y)/.0105)*ss((.050-x)/.022)*ss((P[:, 2]-.080)/.040); return Q
def straight(P):      # 鼻筋をまっすぐにし、鼻先を低く丸くする
    Q = P.copy(); x, y = np.abs(P[:, 0]), P[:, 1]; d = tab(y, "bridge", 1, s=3.); w = C["slope"]*(1+.5*ss((1.558-y)/.010)); Q[:, 2] += d*np.exp(-(x/w)**2)*ss((P[:, 2]-.165)/.012); return Q
def around(P):      # 口のまわりの肌（唇は含めない）
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; cx = HW; cy = 1.5212+.0026*np.minimum(x/cx, 1.1)**2; tt, up, dn = np.array(C["bow"]).T; r = np.minimum(x/cx, 1.04); e = np.where(y > cy, y-cy-np.interp(r, tt, up)*1e-3, cy-np.interp(r, tt, dn)*1e-3-y); d = np.hypot(np.maximum(x-cx, 0), np.maximum(e, 0))
    return ss((d-.0002)/.0012)*(1-ss((d-.0100)/.0070))*ss((1.5375-y)/.0035)*ss((z-.125)/.025)*np.where((x > .008*SC) & (y > cy), ss((z-.1890+1.17*x/SC)/.0015), 1)
face = lambda P: head(move(P))
def tune(X, names, P, eye=None, x=None):      # 表情の手直し。片目つぶりは、両目を閉じた形の片側を使う（別に作った形は、線が山なりに曲がった）
    x = np.abs(P[:, 0]) if x is None else x; y = P[:, 1]; skin = eye is None; eye = 1-ss((np.hypot(x-.034, (y-1.582)*1.2)-.026)/.014) if skin else eye; j = names.index; bl = X[j("exp-blink")]; wide, half, droop, corner = C["mood"]
    for n_, sg in (("exp-blinkLeft", 1), ("exp-blinkRight", -1)): m = (eye*(P[:, 0]*sg > 0))[:, None]; X[j(n_)] = X[j(n_)]*(1-m)+bl*m
    X[j("exp-surprised")] = X[j("exp-surprised")]*(1-(1-wide)*eye)[:, None]; X[j("exp-sad")] = X[j("exp-sad")]+bl*((half+droop*ss((x-.032)/.014))*eye)[:, None]
    for n_ in ("exp-angry", "exp-sad"): X[j(n_)] = X[j(n_)]*(1-(1-C["frown"])*ss((1.545-y)/.010)*ss((P[:, 2]-.100)/.030))[:, None]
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
def fill_pit(G, T, sg):      # 目を閉じた形 G の、目尻のくぼみを埋める。返すのは、直した形・効かせた割合・まわりの点
    cx, cy, rx, ry = C["pit"]; h = .00025; gx, gy = np.arange(cx-.008, cx+.008, h), np.arange(cy-.010, cy+.010, h); A = G[T]*[sg, 1, 1]; A = A[(A[..., 0].max(1) > gx[0]) & (A[..., 0].min(1) < gx[-1]) & (A[..., 1].max(1) > gy[0]) & (A[..., 1].min(1) < gy[-1]) & (A[..., 2].min(1) > .08)]
    Z = np.stack([top(A, x, gy) for x in gx]); hole = np.hypot((gx[:, None]-cx)/rx, (gy[None]-cy)/ry) < 1; assert (Z[~hole] > 0).all(); Z0 = Z.copy(); Z[hole] = np.median(Z[~hole])
    for _ in range(3000): W = Z.copy(); W[1:-1, 1:-1] = .25*(Z[:-2, 1:-1]+Z[2:, 1:-1]+Z[1:-1, :-2]+Z[1:-1, 2:]); Z = np.where(hole, W, Z)
    for _ in range(6): W = np.pad(Z, 1, mode="edge"); Z = .5*Z+.125*(W[:-2, 1:-1]+W[2:, 1:-1]+W[1:-1, :-2]+W[1:-1, 2:])
    i, j = (G[:, 0]*sg-gx[0])/h, (G[:, 1]-gy[0])/h; ok = (i >= 0) & (i < len(gx)-1.01) & (j >= 0) & (j < len(gy)-1.01); i, j = np.where(ok, i, 0), np.where(ok, j, 0); a, b = i.astype(int), j.astype(int); u, v = i-a, j-b; at_ = lambda M: (M[a, b]*(1-u)+M[a+1, b]*u)*(1-v)+(M[a, b+1]*(1-u)+M[a+1, b+1]*u)*v
    z = at_(Z); r = np.hypot((G[:, 0]*sg-cx)/rx, (G[:, 1]-cy)/ry); d = z-G[:, 2]; w = ss((1.12-r)/.22)*ok*(d < .0140)*(d > -.006); Q = G.copy(); Q[:, 2] += (d-.04*np.clip(d, 0, None))*w; print("目尻のくぼみ 深さ 最大mm %.1f" % ((Z-Z0)[hole].max()*1e3), "動かした点", int((w > .01).sum())); return Q, w, ok*(np.abs(at_(Z0)-G[:, 2]) < .0006)*(r > 1.10)*(r < 2.0)*1.
def carry(q, P, w, rim):      # 埋めた面の陰影：まわりの陰影（rim の点）を、位置の 1 次式で引き継ぐ
    c = P[rim > 0].mean(0); M = np.c_[np.ones(len(P)), (P-c)[:, :2]*1e3]; q = q/np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]; k_ = np.linalg.lstsq(M[rim > 0], q[rim > 0], rcond=None)[0]; print("陰影を引き継いだ点", int((rim > 0).sum())); n = np.where(w[:, None] > 0, M@k_, 0); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; return q*(1-w[:, None])+n*w[:, None]
KEEP = {}
for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in ("X_Skin", "X_FaceParts", "X_EyeLash_M"): continue
        at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); Q0 = face(P); D = [V.get(t["POSITION"]).astype(float) for t in p["targets"]]; X = [np.where(np.abs(d).max(1, keepdims=True) > 1e-7, face(P+d)-Q0, 0) for d in D]; Q = refine(bite(Q0), nm(p) == "X_Skin")
        if nm(p) == "X_Skin":
            x, y, z = np.abs(Q[:, 0]), Q[:, 1], Q[:, 2]; jl = ss((1.497-y)/.010)*ss((y-1.452)/.010)*ss((z-.042)/.030)*ss((.062-x)/.012); ns = ss(1.8*(1-np.hypot(x/.021, (y-1.551)/np.where(y > 1.551, .034, .011))))*ss((z-.180)/.010); ch = ss((.038-x)/.016)*ss((1.5040-y)/.007)*ss((y-1.468)/.010)*ss((z-.105)/.030); R = relax(relax(Q, T, jl*.7, 10), T, jl, C["line"], -1); R = relax(R, T, ch, 22); R = relax(R, T, ns, C["nose"]); ll = .85*ss((.028-x)/.008)*np.exp(-((y-1.5085-.0055*ss(x/.019))/.0040)**2)*ss((z-.135)/.020); R = flat(R, T, ll, 14); xe, ye = np.abs(P[:, 0])-.0340, P[:, 1]-1.5800; rr = np.hypot(xe/.0205, ye/np.where(ye > 0, .0105, .0085)); br = ss((.021-x)/.010)*ss((rr-1.15)/.45)*ss((P[:, 1]-1.574)/.012)*ss((1.650-P[:, 1])/.020)*ss((z-.150)/.020); R = relax(R, T, br, C["brow"]); x0, y0, z0 = np.abs(P[:, 0]), P[:, 1], P[:, 2]; ck = ss((x0-.024)/.012)*ss((y0-1.480)/.016)*ss((1.5700-y0-.10*np.clip(.050-x0, 0, 1))/.022)*ss((z0-.045)/.025)*np.where(y0 < 1.532, ss((x0-.029)/.010), 1); R = relax(R, T, ck, C["cheek"]); ey = ss((2.6-rr)/.9)*ss((P[:, 2]-.095)/.030)*ss((x0-.012)/.008); ring = ey*ss((rr-1.10)/.35); un = ss((x0-.0400)/.006)*ss((1.5755-y0)/.0025)*ss((y0-1.552)/.007)*ss((.070-x0)/.009)*ss((z0-.08)/.02); R = relax(R, T, un, C["calm"][2]); old = R; R = flat(R, T, ring*.9, C["lid"]); LIDP, LIDD = P[ey > .01], (R-old)[ey > .01]; print("まぶたをならした量 最大mm %.1f" % (np.linalg.norm(LIDD, axis=1).max()*1e3)); names = m["extras"]["targetNames"]; SHUT = {}; CORN = {}; FLAT = {}
            for j, nn in enumerate(names):      # 閉じたまぶたは、閉じた形そのものをならす
                if "blink" in nn:
                    F = old+X[j]; G = flat(F, T, ring, C["shut"]); SHUT[nn] = (G-F)[ey > .01]; FLAT[j] = G-R      # FLAT：くぼみを埋める前の形。まわりの陰影はこちらで計算する（埋めた内側の面の向きが混ざると、へこんで見える）
                    for sg in ((1, -1) if nn == "exp-blink" else (1,) if nn == "exp-blinkLeft" else (-1,)): G, w_, n_ = fill_pit(G, T, sg); CORN.setdefault(j, []).append((w_, n_))
                    X[j] = G-R
            jw = ss((1.500-y0)/.012)*ss((y0-1.400)/.020)*ss((z0-.010)/.030)*np.maximum(ss((x0-.012)/.012), ss((1.482-y0)/.010))      # 口を開くとあごの横に段ができるので、動く量のほうをならす（唇のまわりはそのまま）
            for j, nn in enumerate(names):
                if nn in ("exp-aa", "exp-ih", "exp-ou", "exp-ee", "exp-oh", "exp-happy", "exp-surprised"): e_ = X[j]; X[j] = relax(P, T, jw, C["open_"], X=e_); print(nn, "あごの動きを直した量 最大mm %.1f" % (np.linalg.norm(X[j]-e_, axis=1).max()*1e3))
            ar = around(R); R = relax(R, T, ar*.8*(1-.85*ss((1.5185-R[:, 1])/.006)*ss((.0190-np.abs(R[:, 0]))/.006)), C["calm"][0]); R = lift(straight(R))
            for j, nn in enumerate(names):
                if "blink" not in nn and np.abs(X[j][ar > .5]).max() > 2e-4: X[j] = relax(P, T, ar*.8, C["calm"][1], X=X[j])
            tune(X, names, P); print("ならした量 最大mm %.1f" % (np.linalg.norm(R-Q, axis=1).max()*1e3)); Q = R
            n = V.get(at["NORMAL"]).astype(float); w = ss(np.linalg.norm(Q-P, axis=1)/.0002)[:, None]; f0, f1 = facet(P, T, P), facet(Q, T, P); n1 = n+(f1-f0)*w; h = np.max([jl, .8*ns, ll, br, ck, ring, ch, ar, un], 0)[:, None]; n1 = n1*(1-h)+f1*h; n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]
            xr, yr = np.abs(R[:, 0]), R[:, 1]; ph = ss((.036-xr)/.012)*ss((yr-1.5265)/.0025)*ss((1.5400+.012*ss((xr-.017)/.006)-yr)/.0025)*ss((R[:, 2]-.155)/.010); ph = np.maximum(ph, ss((.0085-np.hypot(xr-.0090, yr-1.5415))/.0030)*ss((R[:, 2]-.155)/.010)); n1 = relax(P, T, np.max([br, ck, ring, un], 0), 12, X=n1); n1 = relax(P, T, ar, 30, X=n1); n1 = relax(P, T, ph, 22, X=n1);      # ph：鼻の下。鼻の穴のふちが光を拾うのと、細かい毛羽のような陰影を消す
            n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]; SKQ, SKX, SKN = Q, X, names; SKP = P; WF = ss((.066-xr)/.010)*ss((1.5450+.018*ss((xr-.017)/.008)-yr)/.005)*ss((yr-1.462)/.015)*ss((R[:, 2]-.050)/.03); WN, SKT, UV = np.max([br, ck, ring, ph, un, WF], 0), T, V.get(at["TEXCOORD_0"]).astype(float)
            for j, (t, d, e) in enumerate(zip(p["targets"], D, X)):
                if "NORMAL" in t:
                    e_ = FLAT.get(j, e)
                    q = n1+V.get(t["NORMAL"]).astype(float)+(facet(Q+e_, T, P)-f1-facet(P+d, T, P)+f0)*w; q = q*(1-ring[:, None])+relax(P, T, ring, 40, X=facet(Q+e_, T, P))*ring[:, None]; q = q*(1-ar[:, None])+relax(P, T, ar, 30, X=facet(Q+e_, T, P))*ar[:, None]
                    for w_, n_ in CORN.get(j, []): q = carry(q, Q+e, w_, n_)
                    t["NORMAL"] = V.add(q/np.maximum(np.linalg.norm(q, axis=1), 1e-9)[:, None]-n1)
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
            jb = names.index("exp-blink"); C_ = SKQ+SKX[SKN.index("exp-blink")]; C_ = C_[SKT]; C_ = C_[(C_[..., 1].min(1) > 1.555) & (C_[..., 1].max(1) < 1.625) & (C_[..., 2].min(1) > .08)]; F = Q+X[jb]; O_ = SKQ[SKT]; O_ = O_[(O_[..., 1].min(1) > 1.555) & (O_[..., 1].max(1) < 1.625) & (O_[..., 2].min(1) > .08)]
            for i in np.unique(l):      # 閉じたとき：二重の線（80 点の帯）は波打つので、なめらかな弧に置き直して細くする。目尻の覆い（155 点）は浮いて光るので、肌の下へ収める
                h = np.flatnonzero(l == i)
                if len(h) not in (80, 155) or P[h, 1].min() < 1.55: continue
                if len(h) == 155: F[h, 2] = [min(top(C_, a, np.array([b]))[0]-.0012, c) if top(C_, a, np.array([b]))[0] > 0 else c-.002 for a, b, c in F[h]]; continue
                a = np.abs(F[h, 0]); o = np.argsort(a); c = np.empty(len(h)); c[o] = np.convolve(np.pad(F[h, 1][o], 6, mode="edge"), np.ones(13)/13, "valid"); yf = np.polyval(np.polyfit(a-.032, F[h, 1], 2), a-.032); print("二重の線の波 最大mm %.1f" % (np.abs(c-yf).max()*1e3)); F[h, 1] = yf+np.clip(F[h, 1]-c, -.0004, .0004)
                z = np.array([top(O_, u, np.array([v]))[0] for u, v in zip(Q[h, 0], Q[h, 1])]); print("二重の線が埋もれた深さ 最大mm %.1f" % ((z-Q[h, 2]).max()*1e3)); Q[h, 2] = np.where(z > 0, z+.0003, Q[h, 2])
                z = np.array([top(C_, u, np.array([v]))[0] for u, v in zip(F[h, 0], F[h, 1])]); g_ = z > 0; F[h, 2] = np.where(g_, z+.0002, F[h, 2])
            X[jb] = F-Q
            tune(X, names, P, (P[:, 1] > 1.55)*1., np.abs(np.where(cnt == 14, P[l, 0], P[:, 0])))
        else:      # 目を閉じたとき、目頭から白目がのぞかないように、目玉を少し奥へ下げる
            uv = V.get(at["TEXCOORD_0"]); eb = (uv[:, 0] < .26) & (uv[:, 1] > .45) & (P[:, 1] > 1.55); names = m["extras"]["targetNames"]
            for n_, only in (("exp-blink", 0), ("exp-blinkLeft", 1), ("exp-blinkRight", -1)): j = names.index(n_); X[j] = X[j]+(eb & (P[:, 0]*only >= 0))[:, None]*np.array([0, 0, -1.])*(.0030+.0060*ss((np.abs(Q[:, :1])-.0405)/.0040))
            Q = np.where(P[:, 1:2] < 1.55, lift(Q), Q)
            Q[:, 2] -= eb*.0014*ss((np.abs(Q[:, 0])-.0370)/.0050)*ss((1.5800-Q[:, 1])/.0025); tune(X, names, P, eb*1.); EB = Q[T[eb[T].all(1)]]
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
        xo = ax; a0, a1 = C["hem"][0 if up else 1]; a1 = a1 or ax.max(); ax = a0+(ax-ax.min())/np.ptp(ax)*(a1-a0); xc = np.clip(ax, xs[ok].min(), x1); y = np.polyval(E, xc-.034)      # 目頭まで生えるように、横に広げる
        yo = R0[h, 1]; cor = R0[(R0[:, 0]*sg > 0) & UP]; cor = cor[np.argmax(np.abs(cor[:, 0]))]; t = ss((ax-x1+.0010)/max(abs(cor[0])-x1+.0010, 1e-4)); y = (y+.0002)*(1-t)+cor[1]*t      # 目尻の角へは、なだらかにつなぐ
        if not up: u_ = np.r_[xs[ok], abs(cor[0])]; v_ = np.r_[lo[ok], cor[1]]; G_ = np.arange(.0150, .0500, .0001); v_ = np.interp(G_, u_, v_); v_ = np.convolve(np.pad(v_, 10, mode="edge"), np.ones(21)/21, "valid"); y = np.interp(ax, G_, v_)-.0002      # 測ったふちをそのままなぞり、最後は上下のまぶたが合う角へ結ぶ
        else:      # 目頭側へ寄せた毛は、閉じるときに動く量も減らす
            yc = lambda a: np.interp(a, [.010, .0165, .032, .042, .048, .056], [1.5750, 1.5745, 1.5752, 1.5768, 1.5800, 1.5835]); hy = lambda a: np.polyval(E, np.clip(a, xs[ok].min(), x1)-.034); r_ = np.clip((hy(ax)-yc(ax))/np.maximum(hy(xo)-yc(xo), 1e-3), .3, 1)**.4
            for e in X: e[H[h]] *= r_[:, None, None]
        z = np.array([top(SKF, a*sg, np.array([b, b+.0004] if up else [b, b-.0008, b-.0016, b-.0024])).max() for a, b in zip(ax, y)]); bad = z < .05; z[bad] = R0[h, 2][bad]; o_ = np.argsort(ax); z[o_] = np.convolve(np.pad(z[o_], 1, mode="edge"), [.25, .5, .25], "valid") if not up else np.polyval(np.polyfit(ax-.034, z, 5), ax-.034)[o_]; z += .0003+(.0016*ss((ax-ax.max()+.0030)/.0030) if up else 0)
        mv_ = np.stack([(ax-xo)*sg, y-yo, z-R0[h, 2]], 1); print("まつ毛", "上" if up else "下", "根元を動かした量 mm 縦", (mv_[:, 1].min()*1e3).round(1), (mv_[:, 1].max()*1e3).round(1), "奥行き", (mv_[:, 2].min()*1e3).round(1), (mv_[:, 2].max()*1e3).round(1)); Q[H[h]] += mv_[:, None]
at["POSITION"] = V.add(Q)
for t, e in zip(p["targets"], X): t["POSITION"] = V.add(e)
A_ = J["accessors"][at["COLOR_0"]]; ty_, ct_ = A_["type"], A_["componentType"]; c_ = V.get(at["COLOR_0"]).copy(); g_ = {5121: 255., 5123: 65535., 5126: 1.}[ct_]; v = c_[:, :3]/g_; h = (v.mean(1) > .30) & (Q[:, 1] > 1.55); print("目尻の覆いの色を明るくした点", int(h.sum()), v[h].mean(0).round(2) if h.any() else ""); v = np.where(h[:, None], ((v**(1/2.2))*(1-C["pale"])+C["pale"])**2.2, v); c_[:, :3] = np.clip(v*g_, 0, g_).astype(c_.dtype); at["COLOR_0"] = V.add(c_, ty_, ct_)
if ct_ != 5126: J["accessors"][-1]["normalized"] = True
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
    at = p["attributes"]; P = V.get(at["POSITION"]).astype(float); uv = V.get(at["TEXCOORD_0"]).astype(float); u = np.clip((uv[:, 0]-uv[:, 0].min())/np.ptp(uv[:, 0]), 0, 1); v = 1-2*(uv[:, 1]-uv[:, 1].min())/np.ptp(uv[:, 1]); y0, up, dn, hf, xi, xo = C["brows"]; sg = np.sign(P[:, 0]); x = sg*(xi+(xo-xi)*u); y = y0+up*ss(u/.75)-dn*ss((u-.70)/.30)+v*hf*(.72+.28*ss(u/.35))*(1-.45*ss((u-.45)/.55))
    def put(X, x, y): z = np.maximum(front(X, x, y), front(X+SKX[SKN.index("exp-blink")], x, y)); e = .0012; g = np.stack([-(front(X, x+e, y)-front(X, x-e, y))/(2*e), -(front(X, x, y+e)-front(X, x, y-e))/(2*e), np.ones(len(x))], 1); g /= np.linalg.norm(g, axis=1)[:, None]; return np.stack([x, y, z], 1)+g*.0010, g
    Q, g = put(SKQ, x, y); at["POSITION"], at["NORMAL"] = V.add(Q), V.add(g)
    for nn, t in zip(m["extras"]["targetNames"], p["targets"]): d = V.get(t["POSITION"]).astype(float); t["POSITION"] = V.add(put(SKQ+SKX[SKN.index(nn)], x+d[:, 0], y+d[:, 1])[0]-Q)
next(m for m in J["materials"] if m["name"] == "BrowSoft")["pbrMetallicRoughness"]["baseColorFactor"] = [*C["ink"], 1.]
# 唇の色：赤みで唇を見分け、淡い色へ置きかえる。輪郭はぼかす
def lips(IM, P, T, UV):
    h, w = IM.shape[:2]; pos = np.full((h, w, 3), np.nan); best = np.full((h, w), -9.); A = P[T]
    for t in T[((np.abs(A[..., 0]) < .046) & (A[..., 1] > 1.494) & (A[..., 1] < 1.5405) & (A[..., 2] > .13)).all(1)]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; b_ = np.minimum(np.minimum(b0, b1), b2); w_ = best[lo[1]:hi[1], lo[0]:hi[0]]; ok = (b_ > -.05) & (np.minimum(b_, 0) > w_); w_[ok] = np.minimum(b_, 0)[ok]; pos[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*P[t[0]]+b1[..., None]*P[t[1]]+b2[..., None]*P[t[2]])[ok]
    g = np.isfinite(pos[..., 0]); R = IM[..., 0]-IM[..., 1]; s0, s1 = np.median(R[g & (pos[..., 1] < 1.5035)]), np.percentile(R[g], 88); M = np.where(g, ss((R-s0-.25*(s1-s0))/(.5*(s1-s0))), 0); n = max(2, int(w/900))
    for ax in (0, 1):
        for _ in range(2): c = np.cumsum(np.concatenate([np.repeat(M.take([0], ax), n+1, ax), M, np.repeat(M.take([-1], ax), n, ax)], ax), ax); q = M.shape[ax]; M = (c.take(np.arange(2*n+1, q+2*n+1), ax)-c.take(np.arange(q), ax))/(2*n+1)
    X_ = np.nan_to_num(pos); x, y, z = np.abs(X_[..., 0]), X_[..., 1], X_[..., 2]; M = np.where(g, M, 0); m_ = IM[g & (M > .8)].mean(0); sk = np.median(IM[g & (M < .03) & (y < 1.533)], 0)
    ys = seam(x); tt, up, dn = np.array(C["bow"]).T; G_ = np.linspace(0, 1.04, 209); sm = lambda v: np.convolve(np.pad(np.interp(G_, tt, v), 12, mode="edge"), np.ones(25)/25, "valid"); t = x/MOUTH[0]; hi, lo = np.interp(t, G_, sm(up))*1e-3, np.interp(t, G_, sm(dn))*1e-3; inner = (x > .008*SC) & (y > ys+.0005) & (z < .1895-1.17*x/SC)      # inner は口の内側の面。塗り替えない
    N = ss((ys+hi-y)/.0009+.5)*ss((y-ys+lo)/.0009+.5)*ss((1.05-t)/.03)*g; N = np.where(inner, M, N); old = ss(M/.16)*(~inner); base = IM*(1-old[..., None])+sk*old[..., None]
    lipc = np.array(C["lip"])+(IM-m_)*.5*ss((M-.5)/.4)[..., None]; lipc = lipc*(1-.04*ss((y-ys)/.002))[..., None]*(1-.16*np.exp(-((y-ys)/.0011)**2))[..., None]+C["glow"]*(np.exp(-(x/.0085)**2-((y-ys+.0050)/.0020)**2)*g)[..., None]      # 上唇は少し暗く、合わせ目は影、下唇のまん中は明るく
    global BASE; BASE = base; print("唇の画素", int((N > .5).sum()), "もとの色", m_.round(), "肌", sk.round(), "口角 mm", np.round(np.array(MOUTH)*1e3, 1)); return base*(1-N[..., None])+lipc*N[..., None]
def uncrease(IM, B, T, UV):      # 上まぶたの肌に描かれた二重の線を消す（目を閉じると引き伸ばされて、ぎざぎざの筋になる）。B は閉じた形。閉じた位置で決まる、なめらかな濃淡で塗り直す
    h, w = IM.shape[:2]; pos = np.full((h, w, 3), np.nan); A = B[T]; ax = np.abs(A[..., 0])
    for t in T[((ax > .006) & (ax < .066) & (A[..., 1] > 1.568) & (A[..., 1] < 1.632) & (A[..., 2] > .08)).all(1)]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.05; pos[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*B[t[0]]+b1[..., None]*B[t[1]]+b2[..., None]*B[t[2]])[ok]
    g = np.isfinite(pos[..., 0]); x, y = np.abs(np.nan_to_num(pos[..., 0])), np.nan_to_num(pos[..., 1]); yc = np.interp(x, [.010, .0165, .032, .042, .048, .056], [1.5750, 1.5745, 1.5752, 1.5768, 1.5800, 1.5835])      # yc：閉じた上まぶたの縁
    base = np.median(IM[g & (x > .018) & (x < .048) & (y > 1.602) & (y < 1.614)], 0); mid = np.median(IM[g & (x > .024) & (x < .040) & (y > yc+.0006) & (y < yc+.0025)], 0); u = y-yc
    sh = .60*np.exp(-(np.maximum(u-.002, 0)/.0085)**2)*ss((x-.010)/.012)*ss((.060-x)/.012); m = ss((x-.009)/.007)*ss((.063-x)/.007)*ss((1.628-y)/.014)*ss((u+.0008+.0025*ss((x-.043)/.005))/.0008)*g; print("まぶたの色 肌", base.round(), "影", mid.round(), "塗った画素", int((m > .5).sum())); new = base+(mid-base)*sh[..., None]; return IM*(1-m[..., None])+new*m[..., None]
def rouge(IM, P, T, UV):      # 頬紅：目のすぐ下に、丸くぼかしてのせる
    h, w = IM.shape[:2]; A = np.zeros((h, w)); cx, cy, rx, ry, a_ = C["blush"]; q = np.exp(-((np.abs(P[:, 0])-cx)/rx)**2-((P[:, 1]-cy)/ry)**2)*ss((P[:, 2]-.10)/.03)
    for t in T[q[T].max(1) > .01]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.05; A[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0*q[t[0]]+b1*q[t[1]]+b2*q[t[2]])[ok]
    A = np.clip(A, 0, 1)[..., None]*a_; print("頬紅の画素", int((A > .05).sum())); return IM*(1-A)+np.array(C["rouge"])*A
def fuzz(IM, P, T, UV, n=4):      # 頬から口のまわりの、毛羽のような細かい濃淡をぼかす。唇と鼻の穴は混ぜない
    h, w = IM.shape[:2]; x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; tt, up, dn = np.array(C["bow"]).T; r = np.minimum(x/MOUTH[0], 1.04); ys = seam(x); e = np.where(y > ys, y-ys-np.interp(r, tt, up)*1e-3, ys-np.interp(r, tt, dn)*1e-3-y); d = np.hypot(np.maximum(x-MOUTH[0], 0), np.maximum(e, 0))
    q = ss((.072-x)/.010)*ss((1.566-y)/.008)*ss((y-1.465)/.015)*ss((z-.05)/.03)*ss((d-.0015)/.0015)*(1-(1-ss((x-.0120)/.004))*ss((y-1.5325)/.002)*ss((1.550-y)/.002)); A = np.zeros((h, w))
    for t in T[q[T].max(1) > .01]:
        a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi-lo).max() > 200 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.05; A[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0*q[t[0]]+b1*q[t[1]]+b2*q[t[2]])[ok]
    A = np.clip(A, 0, 1)[..., None]; Z = np.concatenate([IM*A, A], 2)
    for ax in (0, 1):
        for _ in range(3): c = np.cumsum(np.concatenate([np.repeat(Z.take([0], ax), n+1, ax), Z, np.repeat(Z.take([-1], ax), n, ax)], ax), ax); m = Z.shape[ax]; Z = (c.take(np.arange(2*n+1, m+2*n+1), ax)-c.take(np.arange(m), ax))/(2*n+1)
    B = Z[..., :3]/np.maximum(Z[..., 3:], 1e-6); print("ぼかした肌の画素", int((A > .5).sum()), "濃淡の差", np.abs(B-IM)[A[..., 0] > .5].mean().round(2)); return IM*(1-A)+B*A
def darken(IM):      # 黒目を黒に近づける。白目と光の点はそのまま
    h, w = IM.shape[:2]; g = np.zeros((h, w)); g[int(h*.45):, :int(w*.26)] = 1; L = IM.mean(2); m = (g*ss((190-L)/60))[..., None]; print("黒目の画素", int((m > .5).sum())); return IM*(1-m)+IM*np.array(C["iris"])*m
def swap(kind, fn, mat="X_Skin"):
    m = next(m for m in J["materials"] if m["name"] == mat); i = m["normalTexture"]["index"] if kind == "n" else m["pbrMetallicRoughness"]["baseColorTexture"]["index"]; im = J["images"][J["textures"][i]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); d = k.png_write(np.clip(np.rint(fn(k.png_read(bytes(V.B[o:o+v["byteLength"]]))[..., :3].astype(float))), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); im.update({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1})
# 口の合わせ目：口を開けると上と下へ分かれる点の境で測る。(口角の x、合わせ目の高さ)
dy_ = SKX[SKN.index("exp-aa")][:, 1]; mq = (np.abs(SKQ[:, 0]) < .022*SC) & (SKQ[:, 1] > 1.508+C["rise"]) & (SKQ[:, 1] < 1.531+C["rise"]) & (SKQ[:, 2] > .165); us, ds = SKQ[mq & (dy_ > .0012)], SKQ[mq & (dy_ < -.0070)]; MOUTH = (float(np.abs(us[:, 0][us[:, 1] < 1.5265+C["rise"]]).max())+PAD, float((us[np.abs(us[:, 0]) < .004][:, 1].min()+ds[np.abs(ds[:, 0]) < .004][:, 1].max())/2))
xb_ = np.arange(0, MOUTH[0]-PAD, .0012); yb_ = []
for a in xb_:      # 口角へ向かって上がる合わせ目の曲線。唇の輪郭はこれに沿わせる
    q = [e[np.abs(np.abs(e[:, 0])-a) < .0009][:, 1] for e in (us, ds)]; v = [e for e in ([q[0].min()] if len(q[0]) else [])+([q[1].max()] if len(q[1]) else []) if 0 <= e-MOUTH[1]+.0003 < .0030]; yb_.append(v[0] if v else np.nan)      # 上唇の下のふち。無ければ下唇の上のふち
yb_ = np.array(yb_); ok_ = np.isfinite(yb_); cf_ = np.linalg.lstsq(np.stack([xb_[ok_]**2, xb_[ok_]**4], 1), yb_[ok_]-MOUTH[1], rcond=None)[0]; print("合わせ目 mm", np.round((yb_-MOUTH[1])*1e3, 1))
def seam(x): x = np.minimum(x, MOUTH[0]-PAD+.0010); return MOUTH[1]+cf_[0]*x**2+cf_[1]*x**4
# 眉間の凹凸の画像も平らにする
H_ = Path(__file__).resolve().parent; sys.path.insert(0, str(H_)); import skin_smooth as sk_; sp = importlib.util.spec_from_file_location("k", H_/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
swap("n", lambda a: sk_.flatten_map(sk_.flatten_map(a, UV, SKT, WN, 3), UV, SKT, WF*.9, 0)); swap("c", darken, "X_EyeLash_M"); swap("c", lambda a: uncrease(lips(rouge(fuzz(a+(255-a)*C["pale"], SKQ, SKT, UV), SKQ, SKT, UV), SKQ, SKT, UV), SKQ+SKX[SKN.index("exp-blink")], SKT, UV))
next(m for m in J["materials"] if m["name"] == "X_Skin").setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": C["gloss"]}
# 唇のまわりは、専用の細かい絵に分ける（肌の絵の中では縦 20 画素しかなく、輪郭が毛羽立つ）。絵は、閉じた口を正面から見た位置で貼る
def lip_patch():
    x0, y0, pw, ph_ = -.0260, 1.5345+C["rise"], .0520, .0325; W_, H__ = 832, 520; q = (np.abs(SKQ[:, 0]) < .0255) & (SKQ[:, 1] < y0-.0002) & (SKQ[:, 1] > y0-ph_+.0002) & (SKQ[:, 2] > .150); A = SKQ[SKT]; n = np.cross(A[:, 1]-A[:, 0], A[:, 2]-A[:, 0]); c = A.mean(1); ax = np.abs(c[:, 0]); n = n/np.maximum(np.linalg.norm(n, axis=1), 1e-15)[:, None]
    f = q[SKT].all(1) & (n[:, 2] > .10) & ~((ax > .008*SC) & (c[:, 1] > seam(ax)+.0005) & (c[:, 2] < .1895-1.17*ax/SC)) & (c[:, 2] > np.interp(ax/SC, [0, .010, .016, .026], [.1765, .1715, .1660, .1560]) - .010*ss((1.512+C["rise"]-c[:, 1])/.006))
    uv = np.stack([(SKQ[:, 0]-x0)/pw, (y0-SKQ[:, 1])/ph_], 1); col, got = np.zeros((H__, W_, 3)), np.full((H__, W_), -9.); zb = np.full((H__, W_), -9.); h, w = BASE.shape[:2]
    for t in SKT[f]:      # もとの肌の色を写す
        a = uv[t]*[W_, H__]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-2, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+3, [W_, H__]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(d) < 1e-9 or (hi <= lo).any(): continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b = np.stack([b0, b1, 1-b0-b1], 2); m = np.minimum(b.min(2), 0); g = got[lo[1]:hi[1], lo[0]:hi[0]]; ok = (m > -.6) & (m > g); g[ok] = m[ok]; p_ = (b @ UV[t])*[w, h]-.5; px, py = np.clip(p_[..., 0], 0, w-1.001), np.clip(p_[..., 1], 0, h-1.001); i, j = px.astype(int), py.astype(int); fx, fy = (px-i)[..., None], (py-j)[..., None]; v = (BASE[j, i]*(1-fx)+BASE[j, i+1]*fx)*(1-fy)+(BASE[j+1, i]*(1-fx)+BASE[j+1, i+1]*fx)*fy; col[lo[1]:hi[1], lo[0]:hi[0]][ok] = v[ok]
    col[got < -1] = np.median(col[got > -1e-6], 0); gy, gx = np.mgrid[0:H__, 0:W_]; x, y = np.abs(x0+(gx+.5)/W_*pw), y0-(gy+.5)/H__*ph_; sx = x0+(gx+.5)/W_*pw; ys = seam(x); tt, up, dn = np.array(C["bow"]).T; G_ = np.linspace(0, 1.04, 209); sm = lambda v: np.convolve(np.pad(np.interp(G_, tt, v), 12, mode="edge"), np.ones(25)/25, "valid"); r = x/MOUTH[0]; hi, lo = np.interp(r, G_, sm(up))*1e-3, np.interp(r, G_, sm(dn))*1e-3
    N = ss((ys+hi-y)/.0010+.5)*ss((y-ys+lo)/.0014+.5)*ss((1.07-r)/.06); k_ = np.where(y > ys, (y-ys)/np.maximum(hi, 1e-4), (ys-y)/np.maximum(lo, 1e-4)); line = .5+.5*np.sin(sx*1e3*4.2+1.7*np.sin(sx*1e3*.9)+.6*np.sin(sx*1e3*9.7)); c_ = np.array(C["lip"])*(1-.04*ss((y-ys)/.002))[..., None]*(1-.16*np.exp(-((y-ys)/.0011)**2))[..., None]*(1-.07*ss((k_-.72)/.28))[..., None]*(1-.030*line*ss(k_/.3)*ss((1-k_)/.3))[..., None]+C["glow"]*(np.exp(-(x/.0085)**2-((y-ys+.0050)/.0020)**2))[..., None]      # ふちは少し濃く、縦の細いしわをごく薄く
    I = np.clip(np.rint(col*(1-N[..., None])+c_*N[..., None]), 0, 255).astype(np.uint8); d = k.png_write(I); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); J["images"].append({"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1}); J["textures"].append({"sampler": 0, "source": len(J["images"])-1})
    M_ = json.loads(json.dumps(next(m for m in J["materials"] if m["name"] == "X_Skin"))); M_["name"] = "X_LipSkin"; M_.pop("normalTexture", None); M_["extensions"] = {"KHR_materials_specular": {"specularFactor": 0.}};  M_["pbrMetallicRoughness"]["baseColorTexture"] = {"index": len(J["textures"])-1}; J["materials"].append(M_); m, p = V.prims("X_Skin")[0]; e = json.loads(json.dumps(p)); e["material"] = len(J["materials"])-1; e["attributes"]["TEXCOORD_0"] = V.add(uv, "VEC2"); e["indices"] = V.add(SKT[f].ravel(), "SCALAR", 5125, 34963); A = (SKQ+SKX[SKN.index("exp-blink")])[SKT]; c = A.mean(1); back = (np.cross(A[:, 1]-A[:, 0], A[:, 2]-A[:, 0])[:, 2] < 0) & (np.hypot((np.abs(c[:, 0])-C["pit"][0]+.0008)/(C["pit"][2]+.0008), (c[:, 1]-C["pit"][1])/C["pit"][3]) < 1.05) & (c[:, 2] > .1600); print("目尻で裏返る面を外した", int(back.sum()))      # 目を閉じると表に出て、影のかけらに見える
    p["indices"] = V.add(SKT[~f & ~back].ravel(), "SCALAR", 5125, 34963); m["primitives"].append(e); print("唇の面", int(f.sum()), "絵", W_, H__)
lip_patch(); ex["form_knit"] = 1; V.save(sys.argv[2])