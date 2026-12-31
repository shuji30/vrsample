# 頬・あご・首と、眉頭から目頭の間の肌をなめらかにする（glam_knit.py から使う）
#   refine：面の粗い所だけ細かく割り、割った点を丸みに乗せる（輪郭が多角形に見えるのを防ぐ）
#   smooth：細かい凹凸だけをならす（大きな形は縮めない）。動かすのは肌の面に垂直な向きだけなので、模様はずれない
import numpy as np
def ss(x): x = np.clip(x, 0, 1); return x*x*(3-2*x)
unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-12)
weld = lambda P: np.unique(np.round(P*1e5).astype(int), axis=0, return_inverse=True)[1].ravel()
def geo(X, T, key): f = np.cross(X[T[:, 1]]-X[T[:, 0]], X[T[:, 2]]-X[T[:, 0]]); return unit(np.stack([np.bincount(key[T].ravel(), np.repeat(f[:, c], 3), minlength=key.max()+1) for c in range(3)], 1))[key]
def jaw(P):
    """頬・あご・首の範囲（直す前の形の座標）。口・鼻・耳は外す"""
    x, y, z = P.T; ax = np.abs(x); m = np.sqrt((np.clip(ax-.012, 0, None)/.016)**2+((y-1.489)/.020)**2); mouth = (1-ss((m-.75)/.6))*ss((z-.095)/.01)
    nose = (1-ss((ax-.018)/.008))*ss((y-1.499)/.006)*ss((z-.110)/.01); ear = ss((ax-.054)/.005)*ss((y-1.490)/.010)
    return ss((1.540-y)/.035)*ss((y-1.400)/.020)*ss((z+.035)/.03)*(1-mouth)*(1-nose)*(1-ear)
def brow(P):
    """眉頭と目頭の間。まぶたのふちは外す"""
    x, y, z = P.T; ax = np.abs(x); d = np.sqrt(((ax-.0085)/.0125)**2+((y-1.5550)/.0145)**2); lid = ss((ax-.0115)/.003)*ss((1.5525-y)/.003); return (1-ss((d-.55)/.45))*(1-lid)*ss((z-.115)/.01)
def nose(P):
    """鼻筋の範囲（小鼻、鼻の穴、目頭は外す）"""
    x, y, z = P.T; return (1-ss((np.abs(x)-.0095)/.0045))*ss((y-1.513)/.009)*ss((1.568-y)/.012)*ss((z-.120)/.008)
def ear_box(P): x, y, z = P.T; return (1-ss((np.sqrt(((z-.055)/.020)**2+((y-1.535)/.030)**2)-.9)/.25))*ss((np.abs(x)-.050)/.004)
def refine(P, T, A, passes=2, long=.0058):
    """A は点ごとの値の一覧（割った点では平均になる）。戻り値は P, T, A"""
    for _ in range(passes):
        key = weld(P); n = geo(P, T, key); eb = ear_box(P); dm = dome_area(P); w = np.maximum(np.maximum(jaw(P), eb), dm); n0 = len(P); E = np.sort(T[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1); ue, inv = np.unique(E, axis=0, return_inverse=True); inv = inv.reshape(-1, 3); a, b = ue.T
        cut = (np.linalg.norm(P[a]-P[b], axis=1) > np.where(eb[a]+eb[b] > 1, .0032, np.where(dm[a]+dm[b] > 1, .0095, long))) & (w[a]+w[b] > .05); a, b = a[cut], b[cut]; id_ = np.full(len(ue), -1); id_[cut] = n0+np.arange(cut.sum()); m = (P[a]+P[b])/2; q = lambda i: m-n[i]*((m-P[i])*n[i]).sum(1, keepdims=True); ok = ((n[a]*n[b]).sum(1) > .5)[:, None]
        P = np.concatenate([P, m+np.where(ok, .75*((q(a)+q(b))/2-m), 0)]); A = [np.concatenate([v, (v[a]+v[b])/2]) for v in A]; o = []
        for t, e in zip(T, id_[inv]):
            c = (e >= 0).sum()
            if c == 0: o.append(t); continue
            if c == 3: o += [[t[0], e[0], e[2]], [e[0], t[1], e[1]], [e[2], e[1], t[2]], [e[0], e[1], e[2]]]; continue
            k = int(np.flatnonzero(e >= 0)[0]) if c == 1 else int((np.flatnonzero(e < 0)[0]+1) % 3); t = np.roll(t, -k); e = np.roll(e, -k)
            o += [[t[0], e[0], t[2]], [e[0], t[1], t[2]]] if c == 1 else [[e[0], t[1], e[1]], [t[0], e[0], e[1]], [t[0], e[1], t[2]]]
        T = np.array(o)
    return P, T, A
def smooth(R, T, P, w, n=40, lam=.5, mu=-.52):
    key = weld(P); K = key.max()+1; cnt = np.bincount(key); X = np.stack([np.bincount(key, R[:, c])/cnt for c in range(3)], 1); X0 = X.copy(); W = np.bincount(key, w)/cnt; t = key[T]; e = np.unique(np.sort(t[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; i = np.concatenate([e[:, 0], e[:, 1]]); j = np.concatenate([e[:, 1], e[:, 0]]); id_ = np.arange(K)
    for _ in range(n):
        for s in (lam, mu):
            l = 1/np.maximum(np.linalg.norm(X[i]-X[j], axis=1), 5e-4); sw = np.bincount(i, l, minlength=K); L = np.stack([np.bincount(i, l*X[j, c], minlength=K) for c in range(3)], 1)/np.maximum(sw, 1e-9)[:, None]-X; g = geo(X, t, id_); X = X+g*((L*g).sum(1)*s*W)[:, None]
    return (X-X0)[key]
def soft(N, T, P, w, n=24):
    """陰影の向きを、範囲の中だけ周りとならす（頬の明暗の境目をやわらげる）"""
    key = weld(P); K = key.max()+1; cnt = np.bincount(key); X = unit(np.stack([np.bincount(key, N[:, c]) for c in range(3)], 1)); W = (np.bincount(key, w)/cnt)[:, None]; t = key[T]; e = np.unique(np.sort(t[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; i = np.concatenate([e[:, 0], e[:, 1]]); j = np.concatenate([e[:, 1], e[:, 0]])
    for _ in range(n): X = unit(X*(1-.5*W)+.5*W*unit(np.stack([np.bincount(i, X[j, c], minlength=K) for c in range(3)], 1)))
    return X[key]
def flatten_map(IM, UV, T, w, r=8):
    """凹凸の画像から、古い粗い形に合わせた大きなむらを引き、毛穴などの細かい所だけ残す"""
    h, wd = IM.shape[:2]; M = np.zeros((h, wd))
    for t in T[w[T].max(1) > .02]:
        a = UV[t]*[wd, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-2, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+3, [wd, h]); dd = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
        if abs(dd) < 1e-9 or (hi <= lo).any() or (hi-lo).max() > 600: continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/dd; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/dd; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.12; m = M[lo[1]:hi[1], lo[0]:hi[0]]; m[ok] = np.maximum(m[ok], np.clip(b0*w[t[0]]+b1*w[t[1]]+b2*w[t[2]], 0, 1)[ok])
    v = IM[..., :2]/127.5-1; L = v.copy()
    for _ in range(2):
        for ax in (0, 1): p = np.concatenate([np.repeat(L.take([0], ax), r+1, ax), L, np.repeat(L.take([-1], ax), r, ax)], ax).cumsum(ax); n = L.shape[ax]; L = (p.take(np.arange(2*r+1, n+2*r+1), ax)-p.take(np.arange(n), ax))/(2*r+1)
    v = v-L*M[..., None]; o = IM.copy(); o[..., :2] = (v+1)*127.5; o[..., 2] = (np.sqrt(np.clip(1-(v**2).sum(2), 0, 1))+1)*127.5; return o
def skull(P):
    """髪に隠れる頭の横と後ろの範囲（角ばりをならす）"""
    x, y, z = P.T; return ss((.062-z)/.022)*ss((y-1.480)/.025)*(1-ear_box(P))
def dome_area(P):
    """頭の丸みを卵形に張り直す範囲（額と首は外す）"""
    x, y, z = P.T; return ss((.112-z)/.040)*ss((y-1.502)/.034)*(1-ss((z-.058)/.012)*ss((1.566-y)/.014))      # 耳のまわりと前は動かさない（動かすと、耳の際に切れ込みが入る）
def dome(R, P, W, half=.0575, cy=1.570, cz=.058, up=.0590, down=.0800, back=.0500, front=.0920):
    """頭を卵形に：いちばん広い所は耳の上、頭頂は丸く、耳から首へすぼまる。half は横幅の半分。耳（W）は動かさない"""
    d = R-[0, cy, cz]; a = np.stack([np.full(len(R), half), np.where(d[:, 1] > 0, up, down), np.where(d[:, 2] > 0, front, back)], 1); s = 1/np.maximum(np.linalg.norm(d/a, axis=1), .2); return np.clip(d*(s-1)[:, None], -.012, .012)*(dome_area(P)*(1-W))[:, None]
def cheek(P):
    """頬の前面（下まぶたと鼻は外す）"""
    x, y, z = P.T; return ss((np.abs(x)-.018)/.008)*ss((1.5290-y)/.007)*ss((y-1.488)/.012)*ss((z-.085)/.012)
def walk(X, nb, src, ok):
    """src から、ok の点だけを通って皮の上をたどった道のり"""
    import heapq
    D = np.full(len(X), np.inf); Q = [(0., int(i)) for i in src]
    for _, i in Q: D[i] = 0
    heapq.heapify(Q)
    while Q:
        d, i = heapq.heappop(Q)
        if d > D[i]: continue
        for j in nb[i]:
            e = d+np.linalg.norm(X[i]-X[j])
            if ok[j] and e < D[j]: D[j] = e; heapq.heappush(Q, (e, int(j)))
    return D
def side_area(P):
    """目と耳の間の、横の面（細かいでこぼこをならす）"""
    x, y, z = P.T; return ss((np.abs(x)-.043)/.007)*ss((.114-z)/.016)*ss((z-.066)/.010)*ss((y-1.498)/.014)*ss((1.605-y)/.02)
def ear(R, T, P, top, lobe, side, back, temple, small, plump):
    """耳の付き方：前の付け根を軸に、上の後ろを外へ開き（top）、耳たぶを頭へ寄せる（lobe）。
    頭の横を狭め（side）、耳の後ろはさらに狭める（back）。目と耳の間の面も内へ寄せる（temple）。耳は形を保ったまま、付け根ごと内へ寄せる。
    耳と頭の面はつながっているので、裏に隠れた点がある範囲を耳の輪郭とみなし、その内側だけを動かす"""
    key = weld(P); K = key.max()+1; cnt = np.bincount(key); X = np.stack([np.bincount(key, P[:, c])/cnt for c in range(3)], 1); t = key[T]; W = np.zeros(K); G = np.zeros(K); box = np.sqrt(((X[:, 2]-.055)/.026)**2+((X[:, 1]-1.535)/.036)**2) < 1
    e = np.unique(np.sort(t[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1), axis=0); nb = [[] for _ in range(K)]
    for a, b in e:
        if a != b and box[a] and box[b]: nb[a].append(b); nb[b].append(a)
    for sg in (1, -1):
        I = np.flatnonzero(box & (X[:, 0]*sg > .045)); q = X[t]; q = q[(q[..., 0]*sg > .04).all(1) & (np.abs(q[..., 2]-.055) < .04).all(1) & (np.abs(q[..., 1]-1.535) < .05).all(1)]; a, b, c = q[:, 0], q[:, 1], q[:, 2]; dd = (b[:, 1]-c[:, 1])*(a[:, 2]-c[:, 2])+(c[:, 2]-b[:, 2])*(a[:, 1]-c[:, 1]); dd = np.where(np.abs(dd) < 1e-13, 1e-13, dd); hid = np.zeros(K, bool); xf = np.zeros(K)
        for i in I:
            y, z = X[i, 1:]; u = ((b[:, 1]-c[:, 1])*(z-c[:, 2])+(c[:, 2]-b[:, 2])*(y-c[:, 1]))/dd; v = ((c[:, 1]-a[:, 1])*(z-c[:, 2])+(a[:, 2]-c[:, 2])*(y-c[:, 1]))/dd; m = np.minimum(np.minimum(u, v), 1-u-v) > 1e-6; xf[i] = ((u*a[:, 0]+v*b[:, 0]+(1-u-v)*c[:, 0])[m]*sg).max() if m.any() else -1; hid[i] = xf[i] > X[i, 0]*sg+.0004
        o = I[~hid[I]]; y, z = X[I, 1]-1.535, X[I, 2]-.055; an, rr = np.arctan2(y, z), np.hypot(y, z); hi = hid[I]; bn = np.linspace(-np.pi, np.pi, 37)[:-1]; far = np.array([rr[hi & (np.abs((an-b+np.pi) % (2*np.pi)-np.pi) < .16)].max(initial=0) for b in bn]); ok = far > .010; far = np.interp(bn, bn[ok], far[ok], period=2*np.pi)      # 耳の輪郭：裏に隠れた点がある、いちばん外の半径
        W[I] = np.where(hi, 0, 1-ss((rr-np.interp(an, bn, far, period=2*np.pi)-.0012)/.0016)); H = I[hid[I]]
        ok_ = np.zeros(K, bool); ok_[I[~hi]] = True; seed = I[~hi][np.argmin(rr[~hi])]; dg = walk(X, nb, [seed], ok_); far_ = dg[I] > 1.45*np.linalg.norm(X[I]-X[seed], axis=1)+.004      # 耳の面なら中心からまっすぐ届く。縁を回り込まないと届かない点は、頭の面
        W[I] = np.where(~hi & far_, 0, W[I]); print("縁の外で外した点", int((~hi & far_ & (rr < np.interp(an, bn, far, period=2*np.pi)+.0028)).sum()))
        G[H] = 1; hm = np.zeros(K, bool); hm[H] = True; vis = I[~hi]; de = walk(X, nb, vis[W[vis] > .5], hm)[H]; dh = walk(X, nb, vis[W[vis] <= .5], hm)[H]; fi = np.isfinite(dh); q = np.where(fi, dh, 1)/(np.where(fi, np.minimum(de, 1e3), 0)+np.where(fi, dh, 1)+1e-9); W[H] = q**1.5      # 裏の皮：耳の縁から頭まで、皮の上の道のりに沿ってなだらかに伸ばす。頭へ届かない点（耳の穴の中）は、耳といっしょに動かす
        for _ in range(6):
            for i in H: W[i] = .5*W[i]+.5*np.mean(W[nb[i]]) if nb[i] else W[i]
        print("耳", sg, "表の点", int((W[o] > .5).sum()), "裏の点", len(H))
    y, z = X[:, 1], X[:, 2]; L = -lobe+(top+lobe)*ss((y-1.516)/.026); L = L*(1-.30*ss((y-1.547)/.009)); nr = (side*ss((.102-z)/.032)+back*ss((.062-z)/.028))*ss((y-1.468)/.034)*ss((np.abs(X[:, 0])-.018)/.034); dx = np.sign(X[:, 0])*(L*np.clip((.075-z)/.032, 0, 1.2)*W-(nr+temple*ss((.122-z)/.034)*ss((z-.060)/.024)*ss((y-1.488)/.030)*ss((np.abs(X[:, 0])-.026)/.026))*(1-W)-side*W); h = np.zeros((K, 3)); h[:, 0] = dx; h[:, 1] = -(small*np.clip(y-1.518, 0, None)+plump*ss((1.523-y)/.014))*(1-ss((np.sqrt(((z-.055)/.020)**2+((y-1.535)/.030)**2)-1.2)/1.1))*ss((np.abs(X[:, 0])-.025)/.015)      # 耳を縦に縮める。まわりの肌もなだらかに連れていく
    for sg in (1, -1):                                                         # 後ろから見た耳の外側の線：上端の角と小さな粒を、なめらかな線まで下げる
        x2 = (X[:, 0]+dx)*sg; a = t[(X[t][..., 0]*sg > .03).all(1) & (np.abs(X[t][..., 2]-.055) < .022).all(1)]; e = a[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2); i, j = e.T; yb = np.arange(1.490, 1.585, .0005); M = np.zeros(len(yb))
        for b, v in enumerate(yb): c = (X[i, 1]-v)*(X[j, 1]-v) < 0; q = (v-X[i[c], 1])/(X[j[c], 1]-X[i[c], 1]); M[b] = (x2[i[c]]+(x2[j[c]]-x2[i[c]])*q).max(initial=0)
        kn = np.exp(-(np.arange(-24, 25)*.0005/.0045)**2/2); S = np.convolve(np.pad(M, 24, "edge"), kn/kn.sum(), "valid"); d = np.convolve(np.pad(np.clip(S-M, -.0030, .0006), 2, "edge"), np.ones(5)/5, "valid"); m = (W > .02) & (X[:, 0]*sg > .03); near = ss((x2-np.interp(y, yb, M)+.0045)/.0035); c = np.interp(y, yb, d)*near*W*m; h[:, 0] += sg*c; print("耳の外側の線 最大mm", (c.min()*1e3).round(2), (c.max()*1e3).round(2))
    G = (1-ss((np.sqrt(((z-.055)/.020)**2+((y-1.535)/.030)**2)-1.45)/.55))*(1-W)*(np.abs(X[:, 0]) > .025); return h[key], W[key], G[key]      # G：耳のまわりの肌（1 枚の面に張り直す範囲）
