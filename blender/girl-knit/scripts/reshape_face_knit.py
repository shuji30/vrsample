# 完成したニットの子の VRM の、顔の形と目元・口元を直す（後処理）。体・服は変えない。画像は、肌の凹凸の画像の目尻だけを平らにする。髪は、目の上の前後だけ肌に合わせる。
#   使い方：python blender/girl-knit/scripts/reshape_face_knit.py <元.vrm> <出力.vrm>
#   元は必ず控え（blender/girl-knit/export/girl-knit-before-face.vrm）を使う。二度掛けすると、直しが 2 倍かかる
#   形はすべて「位置の関数」で動かす。表情の動きも、動いたあとの形に同じ式を掛けて作り直すので、表情で崩れない
import sys, json, struct, zlib
import numpy as np

# 長さは m。モデルの置かれた座標（Y が上、+Z が前）
EYE = np.array([.0283, 1.5437, .1266])       # 左の目玉の中心（目の骨）。右は x の符号が逆
BALL = EYE-[0, 0, .0014]                      # 直したあとの目玉の中心。まぶたとほぼ同じ面にあって飛び出して見えるので、奥へ下げる
MOUTH_Y = 1.4890                             # 唇の合わせ目
C = dict(
    mid=.0015,                               # 目から下をつめる量（中顔面を短くする）
    jaw=([1.440, 1.458, 1.478, 1.496, 1.515, 1.545, 1.565, 1.600], [0, .005, .005, -.040, -.095, -.080, -.050, 0]),    # 高さごとに横へ広げる割合（負は細く）。ほお骨を細く。口の横を広げすぎると、丸顔で幼く見える
    nose=.20, nose_up=.0006,                 # 鼻の出っぱりを減らす割合、鼻先を上げる量
    eye=.04, open=0., tilt=0.,              # 目を大きくする割合、まぶたを開く量（まばたきの逆向き）、目尻を下げる角度（度）
    eye_line=(.0118, 1.5416), eye_tail=(.0464, 1.5456), eye_arc=(.0049, .0040, .90, 1.0),     # 目の輪郭：目頭、目尻の位置と、上下の弧の高さ・丸み（小さいほど四角く、大きいほど尖る）
    smile=.78,                               # 笑ったときの、口のまん中の開き（元に対する割合）
    gasp=.64,                                # 驚いたときの、口の開き（元に対する割合）
    wink=.0027,                              # ウインクで、閉じた目の線のまん中を持ち上げる量（笑った目の形にする）
    mouth=.05, corner=.0004,                 # 口を小さくする割合、口角を上げる量
    teeth=1.12,                              # 歯の並びを横へ広げる割合（笑ったとき、口の端に黒い穴が出るのを防ぐ）
)
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def eye_part(P):
    d = np.zeros_like(P)
    for s in (1, -1):
        c = EYE*[s, 1, 1]; v = P-c; w = (1-ss((np.hypot(v[:, 0], v[:, 1])-.017)/.013))*ss((P[:, 2]-.085)/.02); d += v*(C["eye"]*w)[:, None]; a = -s*np.radians(C["tilt"])*w; d[:, 0] += v[:, 0]*(np.cos(a)-1)-v[:, 1]*np.sin(a); d[:, 1] += v[:, 0]*np.sin(a)+v[:, 1]*(np.cos(a)-1)
    return d


def warp(P):
    Q = P+eye_part(P); x, y, z = P.T; ax = np.abs(x); front = ss((z-.03)/.05); neck = ss((y-1.425)/.035)
    # 鼻：顔の面からの出っぱりを減らし、鼻先を少し上げる
    base = np.interp(y, [1.495, 1.500, 1.545, 1.556], [.1485, .1485, .1470, .1475]); Q[:, 2] -= C["nose"]*np.maximum(z-base, 0)*(1-ss((ax-.006)/.014))*ss((y-1.497)/.006)*ss((1.556-y)/.012)
    Q[:, 1] += C["nose_up"]*np.exp(-(x**2+(y-1.5157)**2)/.009**2)*ss((z-.145)/.012)
    # 口：まん中へ向かって小さくする
    w = (1-ss((np.hypot(x, (y-MOUTH_Y)*1.2)-.018)/.016))*ss((z-.10)/.02); Q[:, 0] -= x*C["mouth"]*w; Q[:, 1] -= (y-MOUTH_Y)*C["mouth"]*w
    # ほお・あご：細くする。目から下：上へつめる
    h = np.linspace(1.43, 1.62, 191); k = np.convolve(np.pad(np.interp(h, *C["jaw"]), 6, "edge"), np.hanning(15)[1:-1]/np.hanning(15).sum(), "valid"); Q[:, 0] *= 1+np.interp(y, h, k)*ss((ax-.010-.040*ss((y-1.520)/.014))/(.028-.008*ss((y-1.520)/.014)))*np.maximum(front, ss((z+.02)/.05)*ss((y-1.490)/.02))
    Q[:, 1] += C["mid"]*ss((1.537-y)/.034)*neck*front
    return Q


def wink_lift(S, side):                                                         # ウインク：閉じた目を、下向きの弧から笑った目の弧（山なり）にする。閉じたあとの位置に掛ける
    v = S-EYE*[side, 1, 1]; u = v[:, 0]*side+.0010; w = (1-ss((np.abs(u)-.002)/.0165))*(1-ss((np.abs(v[:, 1]+.0030)-.0040)/.0130))*ss((S[:, 2]-.118)/.006); return np.c_[0*w, C["wink"]*w, .0012*w]


def png_read(b):                                                                # 8 ビットの PNG だけを読む（画像用の部品を入れなくて済むように）
    w, h, bit, col, _, _, il = struct.unpack(">IIBBBBB", b[16:29]); assert bit == 8 and il == 0 and col in (2, 6); c = 3 if col == 2 else 4; o, z = 8, b""
    while o < len(b): n, k = struct.unpack(">I4s", b[o:o+8]); z += b[o+8:o+8+n] if k == b"IDAT" else b""; o += 12+n
    R = np.frombuffer(zlib.decompress(z), np.uint8).reshape(h, 1+w*c); I = np.zeros((h, w*c), np.uint8); up = np.zeros(w*c, np.uint8)
    for y in range(h):
        k, r = R[y, 0], R[y, 1:]
        if k == 0: q = r
        elif k == 1: q = np.cumsum(r.reshape(w, c), axis=0, dtype=np.uint8).ravel()
        elif k == 2: q = r+up
        else:
            q = bytearray(r.tobytes()); u = up.tobytes()
            for i in range(len(q)):
                a = q[i-c] if i >= c else 0; v = u[i]
                if k == 3: p = (a+v) >> 1
                else:
                    e = u[i-c] if i >= c else 0; pa, pb, pc = abs(v-e), abs(a-e), abs(a+v-2*e); p = a if pa <= pb and pa <= pc else v if pb <= pc else e
                q[i] = (q[i]+p) & 255
            q = np.frombuffer(bytes(q), np.uint8)
        I[y] = up = q
    return I.reshape(h, w, c)


def png_write(I):
    h, w, c = I.shape; r = I.reshape(h, -1); d = np.zeros_like(r); d[0] = r[0]; d[1:] = r[1:]-r[:-1]; z = zlib.compress(np.c_[np.full((h, 1), 2, np.uint8), d].tobytes(), 9)
    k = lambda n, b: struct.pack(">I", len(b))+n+b+struct.pack(">I", zlib.crc32(n+b)); return b"\x89PNG\r\n\x1a\n"+k(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2 if c == 3 else 6, 0, 0, 0))+k(b"IDAT", z)+k(b"IEND", b"")


def clear_eye(S):                                                               # 目玉の表面すれすれにある下まぶたの肌を、外へ出す（白目が点になって突き抜けるのを防ぐ）
    S = S.copy(); R = .0148*(1+C["eye"])
    for s in (1, -1): v = S-EYE*[s, 1, 1]; r = np.linalg.norm(v, axis=1); k = (r > R-.0022) & (r < R+.0009) & (v[:, 1] < -.004) & (v[:, 2] > .004); S[k] += v[k]*((R+.0009)/r[k]-1)[:, None]
    return S


def ribbon_hairs(root, droot, n, length, fan, width, up, seed, names):
    """まつ毛。まぶたの縁の折れ線 root に、先の細い帯を 1 本ずつ植える。droot は表情ごとの縁の動き。目を閉じる動きでは、毛先を下へ向ける"""
    rng = np.random.default_rng(seed); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(root, axis=0), axis=1))]; s /= s[-1]; at = lambda V, u: np.stack([np.interp(u, s, V[:, i]) for i in range(3)], -1)
    u = (np.arange(n)+.5+rng.uniform(-.35, .35, n))/n; L = np.interp(u, *length)*rng.uniform(.78, 1.08, n); a = np.radians(np.interp(u, *fan)+rng.normal(0, 5, n)); ts = np.array([0, .36, .70, 1.]); P, F, D, C_ = [], [], {k: [] for k in names}, []
    def shape(up_): return np.stack([np.stack([L*np.sin(a)*(.5*t+.5*t*t), L*up_*(.25*t+.75*t*t), L*.62*(1.5*t-.5*t*t)], -1) for t in ts], 1)
    base = shape(np.full(n, up)); r = at(root, u)[:, None]; side = np.stack([np.cos(a), -np.sin(a)*np.sign(up), np.zeros(n)], -1)[:, None]*(width*np.array([1, .8, .48, 0.]))[None, :, None]*rng.uniform(.8, 1.15, n)[:, None, None]
    pts = lambda q: np.stack([q-side, q+side], 2)[:, :, :].reshape(n, 8, 3)[:, :7]
    P = pts(r+base); o = np.arange(n)[:, None, None]*7; F = (o+np.array([[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]])).reshape(-1, 3)
    for k in names:
        d = at(droot[k], u)[:, None]; sh = np.clip(-d[..., 0, 1]/.0085, 0, 1) if up > 0 else np.zeros(n); D[k] = (pts(r+d+shape(up-(up+.22)*sh))-P).reshape(-1, 3)
    return P.reshape(-1, 3), F, D


def liner(root, droot, names):                                                  # まつ毛の付け根の細い線。両端は細く消える
    n = 25; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(root, axis=0), axis=1))]; s /= s[-1]; u = np.linspace(0, 1, n); at = lambda V: np.stack([np.interp(u, s, V[:, i]) for i in range(3)], -1)
    h = .00085*np.interp(u, [0, .12, .6, .9, 1], [0, .55, 1, 1, 0]); r = at(root)+[0, 0, .0003]; P = np.stack([r-np.c_[0*h, h*.35, 0*h], r+np.c_[0*h, h*.65, -h*.1]], 1).reshape(-1, 3); i = np.arange(n-1)[:, None]*2
    return P, np.concatenate([i+[0, 2, 1], i+[1, 2, 3]]), {k: np.repeat(at(droot[k]), 2, 0) for k in names}


def curve(V, deg=5):                                                            # 折れ線の高さを、なめらかな 1 本の曲線に合わせる
    V = V.copy(); t = np.linspace(-1, 1, len(V)); V[:, 1] = np.polyval(np.polyfit(t, V[:, 1], deg), t); return V


def lid_line(Q, T, Dn, names, raw_=False, low=False, fit=True):
    """左の上まぶたの、目玉が見えはじめる縁を測る。肌の三角形に結び付けて、表情ごとの動きも返す"""
    c = Q[T].mean(1); T = T[(c[:, 0] > .004) & (c[:, 0] < .060) & (np.abs(c[:, 1]-EYE[1]) < .024) & (c[:, 2] > .112)]; A, B, C_ = Q[T[:, 0]], Q[T[:, 1]], Q[T[:, 2]]; R = .0148*(1+C["eye"]); X = np.arange(.0125, .0453, .0005); Y = np.arange(EYE[1]-.013, EYE[1]+.017, .0001)
    d = (B[:, 1]-C_[:, 1])*(A[:, 0]-C_[:, 0])+(C_[:, 0]-B[:, 0])*(A[:, 1]-C_[:, 1]); ok = np.abs(d) > 1e-13; T, A, B, C_, d = T[ok], A[ok], B[ok], C_[ok], d[ok]; out = []
    for x in X:
        a = ((B[:, 1]-C_[:, 1])*(x-C_[:, 0])+(C_[:, 0]-B[:, 0])*(Y[:, None]-C_[:, 1]))/d; b = ((C_[:, 1]-A[:, 1])*(x-C_[:, 0])+(A[:, 0]-C_[:, 0])*(Y[:, None]-C_[:, 1]))/d; g = 1-a-b
        z = np.where((a >= 0) & (b >= 0) & (g >= 0), a*A[:, 2]+b*B[:, 2]+g*C_[:, 2], -9.); i = z.argmax(1); z = z.max(1); q = R*R-(x-EYE[0])**2-(Y-EYE[1])**2; e = EYE[2]+np.sqrt(np.maximum(q, 0)); o = np.nonzero((z < e) & ((q > 0) | ((x < .0452) & (np.abs(Y-EYE[1]-.001) < .0035))))[0]                    # 目玉のある所だけ（外は、こめかみの肌が奥にあるので開いて見える）
        if len(o) == 0 or o[-1]+3 >= len(Y): continue
        k = max(o[0]-3, 0) if low else o[-1]+3; W = np.array([a[k, i[k]], b[k, i[k]], g[k, i[k]]]); t = T[i[k]]; out.append((np.array([x, Y[k], z[k]]), {n: W @ Dn[n][t] for n in names}, Y[o[0]]))
    P = np.array([o[0] for o in out]); D = {n: np.array([o[1][n] for o in out]) for n in names}
    def sm(V):
        for _ in range(4): V = np.r_[V[:1], (V[:-2]+2*V[1:-1]+V[2:])/4, V[-1:]]
        return V
    if raw_: return P, np.array([o[2] for o in out])
    if not fit: return P, D
    print("lid", len(P), np.round(P[::8], 4).tolist(), "blink dy mm", np.round(D["exp-blink"][::8, 1]*1e3, 1).tolist()); B0 = curve(sm(P)); return B0, {n: curve(sm(P+D[n]))-B0 for n in names}


def almond(Q, T):
    """目の輪郭をなめらかなアーモンド形にする。いまの縁を測り、目標の曲線との差を、縁から離れるほど弱めて足す式を返す"""
    U, lo_ = lid_line(Q, T, {}, [], True); W, _ = lid_line(Q, T, {}, [], True, True); X = np.linspace(.0125, .0452, 80); u = np.interp(X, U[:, 0], U[:, 1]); l = np.interp(X, W[:, 0], W[:, 1]); (xi, yi), (xo, yo), hu, hl, pu, pl = C["eye_line"], C["eye_tail"], *C["eye_arc"]
    t = np.clip((X-xi)/(xo-xi), 0, 1); b = yi+(yo-yi)*t; q = 4*t*(1-t); du = b+hu*q**pu-u; g = t**.8; dl = b-hl*(4*g*(1-g))**pl-l; du *= ss((X-.0125)/.004)*ss((.0475-X)/.008); dl *= ss((X-.0135)/.012)*ss((.0455-X)/.008); R = .0148*(1+C["eye"])
    for v in (du, dl):
        for _ in range(6): v[1:-1] = (v[:-2]+2*v[1:-1]+v[2:])/4
    print("eye x", np.round(X[::8]*1e3, 1).tolist(), "\n  upper", np.round((u[::8]-1.5)*1e3, 1).tolist(), "add", np.round(du[::8]*1e3, 1).tolist(), "\n  lower", np.round((l[::8]-1.5)*1e3, 1).tolist(), "add", np.round(dl[::8]*1e3, 1).tolist())
    def h(P):
        ax, y = np.abs(P[:, 0]), P[:, 1]; a, b_, c, d = (np.interp(ax, X, v) for v in (u, l, du, dl)); k = np.clip((y-b_)/np.maximum(a-b_, 1e-4), 0, 1); m = (d+(c-d)*k)*(1-ss((y-a)/.0085))*(1-ss((b_-y)/.0100))*(1-ss((X[0]-ax)/.004))*(1-ss((ax-X[-1])/.007))*ss((P[:, 2]-.105)/.008)
        e = lambda y_: np.sqrt(np.maximum(R*R-(ax-EYE[0])**2-(y_-EYE[1])**2, 1e-6)); o = np.zeros_like(P); o[:, 1] = m; o[:, 2] = np.clip(e(y+m)-e(y), -.0006, .0010)*(np.abs(m) > 0); return o
    return h


def crease(L0, Q, T, Dn, names):
    """二重の線。上まぶたの縁の少し上を、目頭から目尻まで通る細い帯。肌の三角形に結び付け、まぶたと一緒に動かす"""
    n = 40; s = np.linspace(0, 1, n); x = np.interp(s, [0, 1], [L0[0, 0]+.0004, L0[-1, 0]+.0010]); up = np.interp(s, [0, .2, .55, .85, 1], [.0010, .0021, .0029, .0027, .0021]); y = np.interp(x, L0[:, 0], L0[:, 1])+up; h = .00030*np.interp(s, [0, .15, .6, .9, 1], [0, .7, 1, .8, 0]); P, D = [], {k: [] for k in names}
    c = Q[T].mean(1); T = T[(c[:, 0] > .004) & (c[:, 0] < .060) & (np.abs(c[:, 1]-EYE[1]) < .024) & (c[:, 2] > .112)]; A, B, C_ = Q[T[:, 0]], Q[T[:, 1]], Q[T[:, 2]]; d = (B[:, 1]-C_[:, 1])*(A[:, 0]-C_[:, 0])+(C_[:, 0]-B[:, 0])*(A[:, 1]-C_[:, 1]); ok = np.abs(d) > 1e-13; T, A, B, C_, d = T[ok], A[ok], B[ok], C_[ok], d[ok]
    for i in range(n):
        for e in (-1, 1):
            q = (x[i], y[i]+e*h[i]*.5); a = ((B[:, 1]-C_[:, 1])*(q[0]-C_[:, 0])+(C_[:, 0]-B[:, 0])*(q[1]-C_[:, 1]))/d; b = ((C_[:, 1]-A[:, 1])*(q[0]-C_[:, 0])+(A[:, 0]-C_[:, 0])*(q[1]-C_[:, 1]))/d; g = 1-a-b; z = np.where((a >= -1e-6) & (b >= -1e-6) & (g >= -1e-6), a*A[:, 2]+b*B[:, 2]+g*C_[:, 2], -9.); k = z.argmax(); w = np.array([a[k], b[k], g[k]]); P.append((*q, z[k]+.00028))
            for m in names: D[m].append(w @ Dn[m][T[k]])
    i = np.arange(n-1)[:, None]*2; P = np.array(P); D = {k: np.array(v) for k, v in D.items()}
    for V in (P, *D.values()):
        for _ in range(5): V[2:-2] = (V[:-4]+2*V[2:-2]+V[4:])/4                    # 三角形の角で折れないように
    def flat(V): c = (V[::2]+V[1::2])/2; V = V.copy(); V[:, 1] += np.repeat(curve(c, 4)[:, 1]-c[:, 1], 2); return V
    B0 = flat(P); return B0, np.concatenate([i+[0, 2, 1], i+[1, 2, 3]]), {k: flat(P+v)-B0 for k, v in D.items()}


def iron_lid(Q, T, Dn, names):
    """上まぶたの縁の波打ちを取る。names が空なら、いつもの形そのもの、あれば表情ごとに、縁の高さをなめらかな曲線に合わせる"""
    P, D = lid_line(Q, T, Dn, names, fit=False); ax = np.abs(Q[:, 0]); s = np.where(Q[:, 0] >= 0, 1, -1); yu = np.interp(ax, P[:, 0], P[:, 1]); w = ss((Q[:, 1]-yu+.0022)/.0012)*(1-ss((Q[:, 1]-yu-.001)/.008))*(Q[:, 2] > .112)*ss((ax-P[0, 0]+.003)/.003)*(1-ss((ax-P[-1, 0])/.004))
    add = lambda V: np.interp(ax, P[:, 0], curve(V)[:, 1]-V[:, 1])*w
    if not names: r = add(P); print("iron base mm", round(float(np.abs(r).max()*1e3), 2)); return r
    for k in names:
        r = add(P+D["exp-blink" if "blink" in k else k]); r = r-.0002*w*("blink" in k); r = r*(s > 0) if k == "exp-blinkLeft" else r*(s < 0) if k == "exp-blinkRight" else r; m = np.linalg.norm(Dn[k], axis=1) > 1e-6; Dn[k][m, 1] += r[m]; print("iron", k, round(float(np.abs(r).max()*1e3), 2), end="  ")
    print()


def close_lid(Q, T, Dn, front_):
    """まばたきで目尻側に残るすき間を閉じる。閉じた形で開いている所を測り、上まぶたをその分だけ下ろす"""
    U, lo_ = lid_line(Q, T, {}, [], True); ax = np.abs(Q[:, 0]); s = np.where(Q[:, 0] >= 0, 1, -1); yu = np.interp(ax, U[:, 0], U[:, 1]); mid = np.interp(ax, U[:, 0], U[:, 1]*.6+lo_*.4); R = .0148*(1+C["eye"])
    w = ss((Q[:, 1]-mid)/.0008)*(1-ss((Q[:, 1]-yu-.001)/.009))*(Q[:, 2] > .112)*(ax > .008)*(ax < .052)*(np.abs(Q[:, 1]-EYE[1]) < .02); d = Dn["exp-blink"].copy(); g0 = None
    for it in range(5):
        try: V, l = lid_line(Q+d, T, {}, [], True)
        except (IndexError, ValueError): break
        if len(V) == 0: break
        g = V[:, 1]-l+.0002; print("  open mm", len(V), round(float(g.max()*1e3), 2), end=""); x = np.r_[V[0, 0]-.0015, V[:, 0], V[-1, 0]+.0015]; add = np.interp(ax, x, np.r_[0, g, 0], left=0, right=0)*w; d[:, 1] -= add
        S = Q+d; v = S-EYE*np.c_[s, np.ones((len(Q), 2))]; e = np.sqrt(np.maximum(R*R-v[:, 0]**2-v[:, 1]**2, 0)); k = front_ & (w > .35) & (add > 1e-5) & (e > 0); d[k, 2] += np.clip(e[k]+.0005-v[k, 2], 0, .003)
    d[:, 1] -= .0009*w*ss((ax-.036)/.004)                                      # 目尻は斜めから白目がのぞくので、少し余分に閉じる
    print(); a = d-Dn["exp-blink"]; Dn["exp-blink"] = d; Dn["exp-blinkLeft"] = Dn["exp-blinkLeft"]+a*(s > 0)[:, None]; Dn["exp-blinkRight"] = Dn["exp-blinkRight"]+a*(s < 0)[:, None]


def hair_out(P, Q, T):
    """ほおの横で肌に埋まった髪を外へ出す。高さ・前後ごとに肌の横の張り出しを測り、内側に入った髪だけを、重なりの順を保って動かす"""
    y0, z0, h = 1.42, -.03, .001; ny, nz = 200, 180; c = Q[T].mean(1); t = T[(c[:, 0] > .02) & (c[:, 1] > 1.41) & (c[:, 1] < 1.63) & (c[:, 2] > -.035)]; A, B, C_ = Q[t[:, 0]], Q[t[:, 1]], Q[t[:, 2]]; X = np.full((ny, nz), -1.); Z = z0+h*np.arange(nz)
    d = (B[:, 2]-C_[:, 2])*(A[:, 1]-C_[:, 1])+(C_[:, 1]-B[:, 1])*(A[:, 2]-C_[:, 2]); ok = np.abs(d) > 1e-13; A, B, C_, d = A[ok], B[ok], C_[ok], d[ok]
    for i in range(ny):
        y = y0+h*i; k = (np.minimum(np.minimum(A[:, 1], B[:, 1]), C_[:, 1]) <= y) & (np.maximum(np.maximum(A[:, 1], B[:, 1]), C_[:, 1]) >= y); a_, b_, c_, dd = A[k], B[k], C_[k], d[k]
        if not k.any(): continue
        a = ((b_[:, 2]-c_[:, 2])*(y-c_[:, 1])+(c_[:, 1]-b_[:, 1])*(Z[:, None]-c_[:, 2]))/dd; b = ((c_[:, 2]-a_[:, 2])*(y-c_[:, 1])+(a_[:, 1]-c_[:, 1])*(Z[:, None]-c_[:, 2]))/dd; g = 1-a-b
        X[i] = np.where((a >= 0) & (b >= 0) & (g >= 0), a*a_[:, 0]+b*b_[:, 0]+g*c_[:, 0], -1).max(1)
    for ax_ in (0, 1): X = np.max([np.roll(X, s, ax_) for s in range(-3, 4)], axis=0)                            # 三角形の角が出ないよう、少し広めに取る
    for ax_ in (0, 1): X = np.mean([np.roll(X, s, ax_) for s in range(-3, 4)], axis=0)
    i = np.clip(np.rint((P[:, 1]-y0)/h).astype(int), 0, ny-1); k = np.clip(np.rint((P[:, 2]-z0)/h).astype(int), 0, nz-1); xs = X[i, k]; a = np.abs(P[:, 0]); lo, hi, out = xs-.022, xs+.007, xs+.0022; q = out+(a-lo)/(hi-lo)*(hi-out)
    e = (xs > .03) & (a > lo) & (a < hi) & (P[:, 1] > 1.425) & (P[:, 1] < 1.600); w = e*ss((.114-P[:, 2])/.014)*ss((P[:, 1]-1.425)/.03)*ss((1.600-P[:, 1])/.03); R = P.copy(); R[:, 0] += np.sign(P[:, 0])*(q-a)*w; print("hair out", int((e & (a < xs)).sum()), "inside, max mm", round(float(((q-a)*w).max()*1e3), 1)); return R


def inner_corner():
    """目頭の奥。目玉が丸く引っ込んで、斜めから見ると横にすき間が見えるので、白目の続きから粘膜の色へ変わる面で埋める（動かない）"""
    n, m = 6, 6; R = .0220; P, K = [], []
    for i in range(n):
        dx = -.0086-.0084*i/(n-1)
        for j in range(m): dy = -.0070+.0140*j/(m-1); P.append((EYE[0]+dx, EYE[1]-.0010+dy, BALL[2]-.0083+np.sqrt(R*R-dx*dx-dy*dy))); t = ss((-dx-.0100)/.0038); K.append(np.array([.70, .70, .72])*(1-t)+np.array([.50, .29, .26])*t)
    F = [q for i in range(n-1) for j in range(m-1) for a in [i*m+j] for q in ((a, a+1, a+m), (a+1, a+m+1, a+m))]; return np.array(P), np.array(F), np.array(K)


def front(S, T, xy):
    """正面から見て一番手前の肌。各点の z、三角形、重みを返す"""
    A, B, C_ = S[T[:, 0]], S[T[:, 1]], S[T[:, 2]]; d = (B[:, 1]-C_[:, 1])*(A[:, 0]-C_[:, 0])+(C_[:, 0]-B[:, 0])*(A[:, 1]-C_[:, 1]); ok = np.abs(d) > 1e-13; T, A, B, C_, d = T[ok], A[ok], B[ok], C_[ok], d[ok]; x, y = xy[:, :1], xy[:, 1:2]
    a = ((B[:, 1]-C_[:, 1])*(x-C_[:, 0])+(C_[:, 0]-B[:, 0])*(y-C_[:, 1]))/d; b = ((C_[:, 1]-A[:, 1])*(x-C_[:, 0])+(A[:, 0]-C_[:, 0])*(y-C_[:, 1]))/d; g = 1-a-b
    z = np.where((a >= -1e-6) & (b >= -1e-6) & (g >= -1e-6), a*A[:, 2]+b*B[:, 2]+g*C_[:, 2], -9.); i = z.argmax(1); r = np.arange(len(xy)); return z[r, i], T[i], np.stack([a[r, i], b[r, i], g[r, i]], 1)


def outer_corner(L0, DL, L1, D1, Q, T, Dn, names, UV, M, img):
    """目尻の覆い。元の肌は目尻で折れ込んで段になっているので、なめらかな面をかぶせ、上下のまぶたの縁を 1 点に集める。外側の縁は肌に沿わせて少し沈める。表情ごとに、肌より手前に来るように作り直す"""
    n, m = 61, 13; TAIL = np.array([.0425, 1.5460, .1378]); c = Q[T].mean(1); T2 = T[(c[:, 0] < -.026) & (c[:, 0] > -.056) & (np.abs(c[:, 1]-1.5455) < .017) & (c[:, 2] > .112)]; T = T[(c[:, 0] > .026) & (c[:, 0] < .056) & (np.abs(c[:, 1]-1.5455) < .017) & (c[:, 2] > .112)]
    ix = np.array([.0372, .0388, .0402, .0414, .0422, .0425, .0422, .0414, .0402, .0385, .0360, .0335]); oc = np.array([[.0372, 0], [.0395, 1.5486], [.0420, 1.5490], [.0445, 1.5489], [.0465, 1.5478], [.0473, 1.5460], [.0466, 1.5441], [.0446, 1.5424], [.0420, 1.5411], [.0390, 1.5403], [.0358, 1.5401], [.0335, 0]]); k = np.linspace(0, 1, 12); s = np.linspace(0, 1, n); t = np.linspace(0, 1, m)
    def soft(V, it=6):
        V = V.copy()
        for _ in range(it): V[1:-1] = (V[:-2]+2*V[1:-1]+V[2:])/4
        return V
    def edge(U, L, tail):
        # 目を細めて上下の縁が重なる所では、目尻の点を内側へ寄せて閉じる。下の縁は少し上げて、下まぶたの縁の白い帯を細く見せる
        x = np.arange(.0408, tail[0], .0001); hy = lambda V, i, x: np.interp(x, V[:, 0], V[:, i]); j = np.nonzero(hy(U, 1, x)-hy(L, 1, x) < .0007)[0]
        if len(j): x = x[j[0]]; tail = np.array([x, max(hy(U, 1, x), hy(L, 1, x)), max(hy(U, 2, x), tail[2]-.001)])
        L = L.copy(); L[:, 1] += .0008*ss((L[:, 0]-.0335)/.004)*np.clip((hy(U, 1, .038)-hy(L, 1, .038))/.003, 0, 1)
        a = np.r_[U[U[:, 0] < .0416], tail[None]]; b = L[L[:, 0] < .0385]; b = np.r_[b, (b[-1]*.5+tail*.5+[0, -.00015, 0])[None], tail[None]]; h = len(ix)//2; w = lambda V, x: np.stack([np.interp(x, V[:, 0], V[:, i]) for i in range(3)], 1); dx = tail[0]-TAIL[0]
        return np.r_[w(a, ix[:h]+dx*np.linspace(0, 1, h)), w(b, ix[h:]+dx*np.linspace(1, 0, len(ix)-h))]
    fine = lambda V: soft(np.stack([np.interp(s, k, V[:, i]) for i in range(V.shape[1])], 1))
    I0 = edge(L0, L1, TAIL); oc[0, 1] = I0[0, 1]+.0002; oc[-1, 1] = I0[-1, 1]-.0002; O = fine(oc); oz, ot, ow = front(Q, T, O); at = lambda V: np.einsum("ij,ijk->ik", ow, V[ot])
    def build(S, S2, I, Oe):
        e = t[None, :, None]; P = I[:, None]*(1-e)+Oe[:, None]*e; xy = P.reshape(-1, 3)[:, :2]; z = np.maximum(front(S, T, xy)[0], front(S2*[-1, 1, 1], T2, xy)[0]).reshape(n, m); need = np.maximum(z+.00045-P[..., 2], 0); need[z < 0] = 0; need[:, -1] = 0; big = need.copy()
        for a_ in (0, 1, 0, 1):
            pad = np.pad(big, 1, "edge"); big = np.maximum(np.maximum(pad[:-2, 1:-1], pad[2:, 1:-1]), big) if a_ == 0 else np.maximum(np.maximum(pad[1:-1, :-2], pad[1:-1, 2:]), big)
        for _ in range(5): pad = np.pad(big, 1, "edge"); big = (pad[:-2, 1:-1]+pad[2:, 1:-1]+pad[1:-1, :-2]+pad[1:-1, 2:]+4*big)/8
        P[..., 2] += np.minimum(big, .004)*(1-ss((t-.8)/.2))[None]; P[..., 2] -= .00012*ss((t-.85)/.15)[None]; return P.reshape(-1, 3), float(need.max())
    E0 = soft(at(Q), 3); P, g = build(Q, Q, fine(I0), E0); D = {}; print("outer corner raise mm", round(g*1e3, 2), end=" ")
    for q in names:
        i = names.index(q); tl = TAIL+(DL[q][-1]+D1[q][min(len(D1[q])-1, int(np.searchsorted(L1[:, 0], .0412)))])/2; U, L = L0+DL[q], L1+D1[q]; I = fine(edge(U, L, tl)); up = np.arange(n) <= n//2; lo = np.interp(I[:, 0], I[n//2:][::-1, 0], I[n//2:][::-1, 1]); I[up, 1] = np.maximum(I[up, 1], lo[up]); R, g = build(Q+Dn[q], Q+Dn[{'exp-blinkLeft': 'exp-blinkRight', 'exp-blinkRight': 'exp-blinkLeft'}.get(q, q)], I, soft(at(Q+Dn[q]), 3)); D[q] = R-P; print(q[4:], round(g*1e3, 2), end=" ")
    print(); a, b = np.meshgrid(np.arange(n-1), np.arange(m-1), indexing="ij"); a = (a*m+b).ravel(); F = np.concatenate([np.c_[a, a+m, a+1], np.c_[a+1, a+m, a+m+1]]); f = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]])
    if f[:, 2].sum() < 0: F = F[:, ::-1]
    N = at(M); tn = ss(t/.75)[None, :, None]; N = soft(N, 9)[:, None]*tn+(N.mean(0)[None, None]*.4+soft(N, 10)[:, None]*.6)*(1-tn); N = N.reshape(-1, 3); N /= np.linalg.norm(N, axis=1, keepdims=True)
    uv = at(UV); r = 6; K = np.array([np.median(img[int(v*2048)-r:int(v*2048)+r+1, int(u*2048)-r:int(u*2048)+r+1].reshape(-1, 3), 0) for u, v in uv])/255.; K = soft(np.where(K <= .04045, K/12.92, ((K+.055)/1.055)**2.4), 12)/.85; K = K[:, None]*(1-np.array([.16, .30, .30])*(1-ss(t/.16))[None, :, None]); K = K.reshape(-1, 3)
    # 細かく計算してから間引く（三角形の合計を 5 万以下に保つ）。まつ毛の付け根には、間引く前の縁を使う
    a, b = np.arange(0, n, 2), np.array([0, 2, 5, 8, 12]); g = (a[:, None]*m+b).ravel(); a, b = np.meshgrid(np.arange(len(a)-1), np.arange(len(b)-1), indexing="ij"); a = (a*5+b).ravel(); F2 = np.concatenate([np.c_[a, a+5, a+1], np.c_[a+1, a+5, a+6]]); F2 = F2[:, ::-1] if f[:, 2].sum() < 0 else F2
    return P, D, n, m, (P[g], F2, {q: v[g] for q, v in D.items()}, K[g]), N[g]


def tongue(dteeth, names):                                                      # 舌。下の歯の動きに合わせて下がる（歯より小さく動かし、口を開けると下の歯の上に見える）
    R, S = 11, 16; P = []
    for i in range(R):
        t = i/(R-1); z = .1000+.0325*t; w = .0112*np.sqrt(max(1-max((t-.45)/.55, 0)**2.4, 0)); h = .0042*np.sqrt(max(1-max((t-.55)/.45, 0)**2.6, 0)); cy = 1.4812+.0012*np.sin(np.pi*min(t*1.1, 1))-.0022*max(t-.7, 0)/.3
        for j in range(S): a = 2*np.pi*j/S; x = w*np.cos(a); y = h*np.sin(a); P.append((x, cy+y-(.0009*np.exp(-(x/.0022)**2)*(w/.0112) if y > 0 else 0), z))
    P = np.array(P); F = [q for i in range(R-1) for j in range(S) for a, b, c, d in [(i*S+j, i*S+(j+1) % S, (i+1)*S+j, (i+1)*S+(j+1) % S)] for q in ((a, b, c), (b, d, c))]
    return P, np.array(F), {k: np.tile(dteeth[k]*[1, .52, .9], (len(P), 1)) for k in names}


def reshape(src, dst):
    raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); bl = struct.unpack_from("<I", raw, 20+jl)[0]; BIN = bytearray(raw[28+jl:28+jl+bl])
    assert not any("COLOR_0" in p["attributes"] for m in J["meshes"] for p in m["primitives"]), "すでに直したモデル。控えから作り直す"
    def raw_view(v, off, ct, nc, n): b = J["bufferViews"][v]; assert b.get("byteStride", nc*np.dtype(DT[ct]).itemsize) == nc*np.dtype(DT[ct]).itemsize; return np.frombuffer(BIN, DT[ct], n*nc, b.get("byteOffset", 0)+off).reshape(n, nc)
    def acc(i):
        a = J["accessors"][i]; n = NC[a["type"]]; out = raw_view(a["bufferView"], a.get("byteOffset", 0), a["componentType"], n, a["count"]).copy() if "bufferView" in a else np.zeros((a["count"], n), DT[a["componentType"]])
        if "sparse" in a: s = a["sparse"]; k = raw_view(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), s["indices"]["componentType"], 1, s["count"]).ravel(); out[k] = raw_view(s["values"]["bufferView"], s["values"].get("byteOffset", 0), a["componentType"], n, s["count"])
        return out
    done = set()
    def put(i, d):                                                              # 同じ場所へ書き戻す（容量は増えない）
        a = J["accessors"][i]; assert i not in done, "同じ配列を 2 か所で使っている"; done.add(i); d = d.astype(np.float32)
        if "bufferView" in a: raw_view(a["bufferView"], a.get("byteOffset", 0), 5126, 3, a["count"])[:] = d
        if "sparse" in a: s = a["sparse"]; k = raw_view(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), s["indices"]["componentType"], 1, s["count"]).ravel(); raw_view(s["values"]["bufferView"], s["values"].get("byteOffset", 0), 5126, 3, s["count"])[:] = d[k]
        if "min" in a: f = acc(i); a["min"] = f.min(0).tolist(); a["max"] = f.max(0).tolist()
    mat = lambda p: J["materials"][p["material"]]["name"]
    body = next(m for m in J["meshes"] if any(mat(p) == "X_Skin" for p in m["primitives"])); names = body["extras"]["targetNames"]

    for p in body["primitives"]:
        skin = mat(p) == "X_Skin"; A = p["attributes"]; P = acc(A["POSITION"]).astype(float); T = acc(p["indices"]).reshape(-1, 3).astype(int)
        D = {n: acc(t["POSITION"]).astype(float) for n, t in zip(names, p["targets"])}; Q = warp(P); aa = D["exp-aa"]
        fix = -C["open"]*(warp(P+D["exp-blink"])-Q)                             # ── 表情には掛けない、いつもの顔だけの直し ──
        x, y, z = P.T; ax = np.abs(x)
        if skin:
            near = ss((z-.125)/.006)
            w = ss((ax-.0095)/.0035)*(1-ss((ax-.0152)/.0022))*(1-ss((MOUTH_Y-y-.0015)/.0055))*ss(-aa[:, 1]/.004)*near; fix[:, 1] += .0013*w; fix[:, 2] += .0014*w         # 下唇の端を上げて、口角のすき間を閉じる
            fix[:, 1] += .0006*(1-ss((ax-.0095)/.0045))*(1-ss((MOUTH_Y-y-.001)/.005))*ss(-aa[:, 1]/.004)*near                      # いつもの顔で、唇の間から歯がのぞかないように
            fix[:, 1] += C["corner"]*np.exp(-((ax-.0165)**2+(y-MOUTH_Y)**2)/.006**2)*near
        Dn = {n: warp(P+d)-Q for n, d in D.items()}; Dn["exp-blink"] *= 1+C["open"]
        for n in ("exp-blinkLeft", "exp-blinkRight"): Dn[n] *= 1+C["open"]
        Dn["exp-surprised"] *= (1-(1-C["gasp"])*ss((1.522-y)/.012))[:, None]      # 驚きの口が縦に長い四角になるので、開きを減らす
        if skin: e = np.hypot(x/.024, (y-MOUTH_Y+.004)/.017); Dn["exp-surprised"][:, 1] *= 1-(1-np.sqrt(np.clip(1-(ax/.0205)**2, .04, 1)))*(1-ss((e-.9)/.7))*ss(-aa[:, 1]/.003)*(z > .10)*.75      # 下唇の両端を浅くして、丸い口にする
        else: Dn["exp-surprised"][:, 1] -= .0050*ss((ax-.005)/.007)*(y < 1.4885)*(np.abs(acc(A["TEXCOORD_0"])[:, 1]-.375) < .002)*(np.abs(acc(A["TEXCOORD_0"])[:, 0]-.06) < .002)      # 下の歯の両端が、唇の上にのぞかないように
        if skin: Dn["exp-surprised"][:, 0] -= x*.10*(1-ss((np.hypot(x, (y-MOUTH_Y)*.7)-.018)/.016))*(z > .10)
        if skin: k = 1-(1-C["smile"])*(1-ss((ax-.008)/.007))*(1-ss((np.abs(y-MOUTH_Y)-.010)/.012))*(z > .10); Dn["exp-happy"][:, 1] *= k
        if not skin:                                                            # ── 歯 ──
            uv = acc(A["TEXCOORD_0"]); t = (np.abs(uv[:, 0]-.06) < .002) & (np.abs(uv[:, 1]-.375) < .002) & (ax < .02); assert t.sum() == 240
            bag = (np.abs(uv[:, 0]-.06) < .002) & (np.abs(uv[:, 1]-.125) < .002) & (z > .108); fix[bag, 2] -= (.80*(1-ss((ax-.012)/.008))*(z-.108))[bag]       # 口の奥の黒い球：前の面を奥へへこませ、舌を置く場所を空ける
            low = t & (y < 1.4885); dteeth = {n: D[n][low].mean(0)*(C["gasp"] if n == "exp-surprised" else 1) for n in names}; bagv = np.nonzero((np.abs(uv[:, 0]-.06) < .002) & (np.abs(uv[:, 1]-.125) < .002))[0]
            g = lambda S: np.c_[S[:, 0]*(C["teeth"]-1), np.zeros(len(S)), -.35*S[:, 0]**2/.0134]; fix[t] += g(Q[t]); fix[t & (y >= 1.4885), 1] -= .0012                                    # 上の歯を少し下げる（軽く微笑んだとき、唇の間が黒いすき間に見えないように）
            eb = np.linalg.norm(Q-EYE*np.c_[np.where(x < 0, -1, 1), np.ones((len(x), 2))], axis=1) < .0185; eb &= uv[:, 0] < .2; ec = EYE*np.c_[np.where(x < 0, -1, 1), np.ones((len(x), 2))]; fix[eb] += ((Q-ec)*(1/(1+C["eye"])-1)+BALL-EYE)[eb];      # 大きさは元のまま、奥へ
            print("eyeball verts", int(eb.sum()))
        Q += fix
        if skin:                                                                # ── 目尻：折り畳まれた肌を、まわりとならして広げる ──
            ky = np.unique(np.round(P*1e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); n = ky.max()+1
            E = np.unique(np.sort(np.concatenate([ky[T[:, [0, 1]]], ky[T[:, [1, 2]]], ky[T[:, [2, 0]]]]), axis=1), axis=0); E = E[E[:, 0] != E[:, 1]]
            first = np.zeros(n, int); first[ky] = np.arange(len(P)); lid = np.zeros(n, bool); UV = acc(A["TEXCOORD_0"])
            np.logical_or.at(lid, ky, (UV[:, 0] < .2) | (np.linalg.norm(D["exp-blink"], axis=1) > 3e-4))                 # まぶたの裏と、まばたきで動く所は動かさない
            w = (1-ss((np.hypot((ax-.0530)/.0100, (y-1.5455)/.0095)-.75)/.25))*(z > .12); wt = (1-ss((np.hypot((ax-.0495)/.0140, (y-1.5455)/.0095)-.75)/.25))*(z > .12); deg = np.bincount(E.ravel(), minlength=n).clip(1)[:, None]
            def smooth(S, m, it):
                V = S[first].copy()
                for _ in range(it): a = np.zeros_like(V); np.add.at(a, E[:, 0], V[E[:, 1]]); np.add.at(a, E[:, 1], V[E[:, 0]]); V += m[:, None]*(a/deg-V)
                return np.where(m[ky][:, None] > 1e-4, V[ky], S)
            m = np.zeros(n); m[ky] = w; m[lid] = 0
            de = np.hypot((ax-.0283)/.021, (y-EYE[1])/.0125); me = np.zeros(n); me[ky] = ss((de-.90)/.25)*(1-ss((de-1.9)/.5))*ss((ax-.0015)/.004)*(z > .118)*(1-ss((y-1.556)/.004)); mg = me.copy(); mg[lid] = 0     # 目のまわり（目頭の溝・下まぶた・目尻のしわ）
            ml = np.zeros(n); ml[ky] = (1-ss((de-1.3)/.5))*(1-ss((y-1.5445-.0025*ss((ax-.036)/.008))/.002))*(z > .118)                                   # 下まぶた。表情で動いたときの折れをならす
            dm = np.hypot(ax/.0225, np.where(y > 1.4875, (y-1.4875)/.0115, (y-1.4875)/.0135)); mw = np.zeros(n); mw[ky] = ss((dm-.95)/.22)*(1-ss((dm-2.2)/.9))*(z > .09)                 # 唇のまわり。大きく開けたときのしわをならす
            j = np.zeros(n); j[ky] = .5*ss((ax-.020)/.015)*ss((1.535-y)/.02)*ss((y-1.435)/.012)*ss((z-.015)/.02); Q0 = Q            # あごの線：形は変えず、面の向きだけをならす（白い筋を消す）
            Q = clear_eye(smooth(smooth(Q, m, 10), mg*.7, 14)); print("canthus", int((m > 0).sum()), "jaw", int((j > 0).sum()), "max mm", round(float(np.linalg.norm(Q-Q0, axis=1).max()*1e3), 2))
            for k in Dn: Dn[k] = smooth(Dn[k] if "blink" in k else smooth(smooth(Dn[k], ml*.8, 14), mw*.85, 40), np.maximum(m, mg*.7), 10)
            h = almond(Q, T); q = h(Q); Dn = {k: v+h(Q+v)-q for k, v in Dn.items()}; Q = clear_eye(Q+q); Q[:, 1] += iron_lid(Q, T, {}, [])
            # 目頭と鼻の間：引っぱられてできた溝をならして埋める（まぶたの縁は動かさない）
            qa = np.abs(Q[:, 0]); cy = 1-ss((np.abs(Q[:, 1]-1.5405)-.0055)/.0065); cx = ss((qa-.0035)/.0020)*(1-ss((qa-.0112-.0030*ss((1.5385-Q[:, 1])/.002))/.0022))*cy*(Q[:, 2] > .1405)*(UV[:, 0] > .6); mc = np.zeros(n); mc[ky] = cx; q = Q; Q = smooth(Q, mc, 60); print("inner hollow", int((mc > 0).sum()), "max mm", round(float(np.linalg.norm(Q-q, axis=1).max()*1e3), 2))
            for k in Dn: Dn[k] = smooth(Dn[k], mc, 30)
            # まぶたの裏の袋：目尻の外で肌を突き抜けて白く見えるので、縁（肌とつながる所）を残して奥へ下げる
            edge = np.zeros(n, bool); edge[ky[UV[:, 0] > .6]] = True; back = (UV[:, 0] < .2) & ~edge[ky] & (z > .10) & (y > 1.53) & (y < 1.57); Q[back, 2] -= np.maximum(.0045*ss((ax[back]-.036)/.006), .0035*ss((1.5425-y[back])/.002)); Q[back, 0] -= np.sign(x[back])*.0015*ss((ax[back]-.038)/.006); print("lid back", int(back.sum()))
            # 目尻の画像の座標もならす（つぶれていると、凹凸の画像の向きが決まらず白く光る）
            e = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1), axis=0); q = np.nonzero((m[ky] > 0) & (UV[:, 0] > .6))[0]; inq = np.zeros(len(P), bool); inq[q] = True; dg = np.bincount(e.ravel(), minlength=len(P)).clip(1)[:, None]; V = UV.astype(float)
            for _ in range(40): a = np.zeros_like(V); np.add.at(a, e[:, 0], V[e[:, 1]]); np.add.at(a, e[:, 1], V[e[:, 0]]); V[inq] += (m[ky][:, None]*(a/dg-V))[inq]
            ua = J["accessors"][A["TEXCOORD_0"]]; raw_view(ua["bufferView"], ua.get("byteOffset", 0), 5126, 2, ua["count"])[:] = V.astype(np.float32)
            def nrm(S): f = np.cross(S[T[:, 1]]-S[T[:, 0]], S[T[:, 2]]-S[T[:, 0]]); a = np.zeros((n, 3)); [np.add.at(a, ky[T[:, c]], f) for c in range(3)]; return (a/(np.linalg.norm(a, axis=1, keepdims=True)+1e-12))[ky]
            N = acc(A["NORMAL"]).astype(float); g0, g1 = nrm(P), nrm(Q); mv = np.linalg.norm(Q-P, axis=1) > 1e-6; M = N.copy(); M[mv] += (g1-g0)[mv]; mt = np.zeros(n); mt[ky] = wt; mt[lid] = 0; mn = np.maximum(np.maximum(mt, me), mc); g = smooth(smooth(g1, mn, 25), j, 16); k = ss(np.maximum(mn, j*2)[ky]*2)[:, None]; M = M*(1-k)+g*k; M /= np.linalg.norm(M, axis=1, keepdims=True)
            # 目頭のすぐ脇は、縁の内側の面と混ざって向きが急に変わり、溝に見える。鼻の斜面からなだらかにつなぐ
            kn_ = (ss((qa-.0070)/.0030)*(1-ss((qa-.0132)/.0012))*cy*(Q[:, 2] > .1418)*(UV[:, 0] > .6))[:, None]*.85; M = M*(1-kn_)+np.c_[np.sign(x)*.36, .10+0*x, .93+0*x]*kn_; M /= np.linalg.norm(M, axis=1, keepdims=True)
            # 目尻の縁の折り返し：頬と同じ明るい色で、面の向きもばらばらなので白く光る。向きをそろえ、下で陰の色を塗る
            rl = (Q[:, 0] > .0425) & (Q[:, 0] < .0449) & (Q[:, 1] > 1.5437) & (Q[:, 1] < 1.5466) & (z > .124) & (UV[:, 0] > .6) & (V[:, 1] > .4742); rim = np.isin(ky, ky[rl]) & (UV[:, 0] > .6); rp = P[rl]*[-1, 1, 1]; rim |= (x < 0) & (UV[:, 0] > .6) & (np.array([np.abs(rp-v_).sum(1).min() if v_[0] < -.040 and v_[2] > .12 else 1 for v_ in P]) < 8e-4); print("rim", int((rim & (x > 0)).sum()), int((rim & (x < 0)).sum()))
            M[rim] = np.c_[np.sign(x[rim])*.41, np.full(rim.sum(), -.2), np.full(rim.sum(), .89)]; put(A["NORMAL"], M)
            # 凹凸の画像：目尻に焼き付いた筋を平らにする（白く光る点の原因）
            pbr = J["materials"][p["material"]]; w_ = h_ = 2048; k = np.zeros((h_, w_)); r_ = 26; yy, xx = np.mgrid[-r_:r_+1, -r_:r_+1]; blob = 1-ss((np.hypot(xx, yy)/r_-.45)/.55)
            for i in np.nonzero((wt > .15) & (ax > .0425) & (UV[:, 0] > .6))[0]:
                for uv in (UV[i], V[i]): cx, cy = int(uv[0]*w_), int(uv[1]*h_); b = k[cy-r_:cy+r_+1, cx-r_:cx+r_+1]; np.maximum(b, blob, out=b)
            k2 = np.zeros((h_, w_))
            for i in np.nonzero((me[ky] > .3) & (UV[:, 0] > .6))[0]: cx, cy = int(V[i, 0]*w_), int(V[i, 1]*h_); b = k2[cy-r_:cy+r_+1, cx-r_:cx+r_+1]; np.maximum(b, blob*.8, out=b)
            # 画像に描かれた二重の線（目の真ん中で終わっている）を消す。線は、あとで目頭から目尻まで 1 本で作る
            U, _ = lid_line(Q, T, {}, [], True); ey = np.interp(np.abs(Q[:, 0]), U[:, 0], U[:, 1]); kc = np.zeros((h_, w_)); rc = 15; yy, xx = np.mgrid[-rc:rc+1, -rc:rc+1]; bc = 1-ss((np.hypot(xx, yy)/rc-.5)/.5); aq = np.abs(Q[:, 0])
            for i in np.nonzero((aq > .011) & (aq < .047) & (Q[:, 1] > ey+.0010) & (Q[:, 1] < ey+.0075) & (Q[:, 2] > .125) & (UV[:, 0] > .6))[0]: cx, cy = int(V[i, 0]*w_), int(V[i, 1]*h_); b = kc[cy-rc:cy+rc+1, cx-rc:cx+rc+1]; np.maximum(b, bc, out=b)
            kn = np.maximum(k, k2)
            ring = V[(ax > .052) & (ax < .060) & (y > 1.532) & (y < 1.552) & (UV[:, 0] > .6)]
            for tex, col in ((pbr["normalTexture"], (128, 128, 255)), (pbr["pbrMetallicRoughness"]["baseColorTexture"], None)):
                bv = J["bufferViews"][J["images"][J["textures"][tex["index"]]["source"]]["bufferView"]]; o = bv.get("byteOffset", 0); I = png_read(bytes(BIN[o:o+bv["byteLength"]]))[..., :3]; assert I.shape[:2] == (h_, w_)
                if col is None: col = np.median([I[int(b*h_), int(a*w_)] for a, b in ring], axis=0); kn = np.maximum(k, kc)*.92
                J_ = I*(1-kn[..., None])+np.array(col)*kn[..., None]
                if tex is not pbr["normalTexture"]:
                    kr = np.zeros((h_, w_)); yy, xx = np.mgrid[-4:5, -4:5]
                    for i in np.nonzero(rim)[0]: cx, cy = int(V[i, 0]*w_), int(V[i, 1]*h_); b = kr[cy-4:cy+5, cx-4:cx+5]; np.maximum(b, 1-ss((np.hypot(xx, yy)-.6)/2.0), out=b)
                    J_ = J_*(1-.7*kr[..., None])+np.array((160, 122, 108))*.7*kr[..., None]
                b = png_write(np.rint(J_).astype(np.uint8))
                while len(BIN) % 4: BIN.append(0)
                bv["byteOffset"] = len(BIN); bv["byteLength"] = len(b); BIN.extend(b); print("texture", col, len(b))            # 目尻に残った、裏向き・つぶれた三角形を外す（白く光る点になる）
            f = np.cross(Q[T[:, 1]]-Q[T[:, 0]], Q[T[:, 2]]-Q[T[:, 0]]); ar = np.linalg.norm(f, axis=1); c = np.einsum("ij,ij->i", f/(ar[:, None]+1e-15), M[T].mean(1)); e1, e2 = V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]; ua_ = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]
            zone = (w[T] > 0).all(1) & (UV[T][:, :, 0] > .6).all(1); sg = np.sign(np.median(ua_[zone & (P[T][:, :, 0] > 0).all(1)])); bad = zone & (c < .25); flip = zone & (ua_*sg <= 1e-9)
            print("zone tris", int(zone.sum()), "back-facing", int(bad.sum()), "uv-flipped", int(flip.sum()), "both", int((bad & flip).sum()))
            T2 = T.copy(); out_ = bad & ~rim[T].any(1); T2[out_] = T2[out_][:, :1]; print("removed", int(out_.sum())); ti = J["accessors"][p["indices"]]; raw_view(ti["bufferView"], ti.get("byteOffset", 0), ti["componentType"], 3, len(T))[:] = T2
            close_lid(Q, T2, Dn, UV[:, 0] > .6); iron_lid(Q, T2, Dn, ["exp-blink", "exp-blinkLeft", "exp-blinkRight", "exp-relaxed", "exp-angry", "exp-sad", "exp-surprised"])
            for q, sd in (("exp-blinkLeft", 1), ("exp-blinkRight", -1)): Dn[q] = Dn[q]+wink_lift(Q+Dn[q], sd)
            for name, t in zip(names, p["targets"]):
                if "NORMAL" in t:
                    # 元の surprised は鼻の下の数点だけ法線の差分が裏返っていて、横じわに見えた。口のまわりは形から計算した差分に全部置き換える
                    o = acc(t["NORMAL"]).astype(float); a = np.linalg.norm(D[name], axis=1) > 1e-6; mx = np.maximum(np.maximum(me, ml), mw); e_ = np.maximum(mx[ky], (1-ss((dm-2.2)/.9))*(z > .09))[:, None]; o[a] += ((nrm(Q+Dn[name])-g1)-(nrm(P+D[name])-g0))[a]; s = smooth(nrm(Q+Dn[name])-g1, mx, 24); o[a] = (o*(1-e_)+s*e_)[a]
                    if "blink" in name:                                         # 閉じたとき、目尻の縁が上を向いて白く光るのを防ぐ：頬と同じ向きにする
                        kz = (ss((ax-.0355)/.003)*(1-ss((ax-.0465)/.003))*(1-ss((np.abs(Q[:, 1]+Dn[name][:, 1]-1.5430)-.0030)/.002))*(z > .120)*(np.linalg.norm(Dn[name], axis=1) > 3e-4))[:, None]; tn = np.c_[np.sign(x)*.45, np.full(len(x), -.25), np.full(len(x), .86)]; o[a] = (o*(1-kz)+(tn-M)*kz)[a]
                    else: o[rim & a] = 0                                        # 目尻の縁は、いつもの顔の向きのまま
                    put(t["NORMAL"], o)
        for name, t in zip(names, p["targets"]): put(t["POSITION"], Dn[name])
        if skin: skinQ, skinT, skinD, skinV, skinM, skinI = Q, T2, Dn, V, M, np.rint(J_).astype(np.uint8)
        else: bagQ, bagT = Q, T
        put(A["POSITION"], Q); print(mat(p), "max mm", round(float(np.linalg.norm(Q-P, axis=1).max()*1e3), 1))

    # ── 髪と眉：目の上の肌が前へ出た分だけ、前へ出す ──
    for m in J["meshes"]:
        for p in m["primitives"]:
            if mat(p) != "X_HairBrows_M": continue
            P = acc(p["attributes"]["POSITION"]).astype(float); P[:, 2] += np.maximum(eye_part(P)[:, 2], 0); P = hair_out(P, skinQ, skinT); put(p["attributes"]["POSITION"], P)

    # ── まつ毛と舌：板に絵を貼ったまつ毛を外し、1 本ずつの毛に替える。舌を足す。材質はつやのないもの 1 つ（X_FaceParts）で、色は頂点に持たせる ──
    q = next(p for p in body["primitives"] if mat(p) == "X_EyeLash_M"); T = acc(q["indices"]).reshape(-1, 3); old = (acc(q["attributes"]["TEXCOORD_0"])[:, 0] > .5)[T].all(1); assert old.sum() == 368
    def view(b, target=None):
        while len(BIN) % 4: BIN.append(0)
        v = {"buffer": 0, "byteOffset": len(BIN), "byteLength": len(b)}; v.update({"target": target} if target else {}); J["bufferViews"].append(v); BIN.extend(b); return len(J["bufferViews"])-1
    def add(a, ty, ct=5126, mm=False, target=34962):
        a = np.ascontiguousarray(a, DT[ct]); d = {"bufferView": view(a.tobytes(), target), "componentType": ct, "count": a.size if ty == "SCALAR" else len(a), "type": ty}
        if mm: d["min"] = a.min(0).tolist(); d["max"] = a.max(0).tolist()
        J["accessors"].append(d); return len(J["accessors"])-1
    isb = np.isin(T, bagv).all(1); assert isb.sum() > 100; q["indices"] = add(T[~old & ~isb].astype(np.uint16).ravel(), "SCALAR", 5123, target=34963)
    parts = []; BLACK, PINK = (.010, .007, .006), (.60, .17, .18); L0, DL = lid_line(skinQ, skinT, skinD, names); L0 = L0+[0, .0001, .0002]
    L1, D1 = lid_line(skinQ, skinT, skinD, names, low=True); oc = outer_corner(L0, DL, L1, D1, skinQ, skinT, skinD, names, skinV, skinM, skinI); C0, CL = L0, DL
    e_ = lambda V: V.reshape(oc[2], oc[3], 3)[:, 0]; h_ = oc[2]//2; q_ = L0[:, 0] < .0372; L0 = np.r_[L0[q_], e_(oc[0])[1:h_+1]+[0, 0, .0003]]; DL = {k: np.r_[v[q_], e_(oc[1][k])[1:h_+1]] for k, v in DL.items()}          # まつ毛の付け根は、覆いの縁につなぐ
    q_ = (L1[:, 0] > .0185) & (L1[:, 0] < .0335); L1 = np.r_[L1[q_], e_(oc[0])[h_+5:-1][::-1]]+[0, 0, .0003]; D1 = {k: np.r_[v[q_], e_(oc[1][k])[h_+5:-1][::-1]] for k, v in D1.items()}                                    # 下まつ毛：短く、細く、目尻側を少し長く
    made = [(*ribbon_hairs(L1, D1, 34, ([0, .5, 1], [.0014, .0021, .0029]), ([0, .4, 1], [-20, 6, 42]), .00011, -.62, 5, names), (.022, .014, .011)),
            (*ribbon_hairs(L0, DL, 66, ([0, .25, .75, 1], [.0024, .0036, .0056, .0060]), ([0, .4, 1], [-26, 6, 50]), .00016, .72, 3, names), BLACK), (*liner(L0, DL, names), BLACK), (*crease(C0, skinQ, skinT, skinD, names), (.46, .265, .205))]
    ic = inner_corner(); made.append((ic[0], ic[1], {k: np.zeros_like(ic[0]) for k in names}, ic[2]))
    made.append(oc[4]); S = [-1, 1, 1]
    for P, F, D, col in made: parts += [(P, F, D, col), (P*S, F[:, ::-1], {k: d*S for k, d in D.items()}, col)]               # 左右のまばたきは、下で入れ替える
    for i in range(1, len(parts), 2): d = parts[i][2]; d["exp-blinkLeft"], d["exp-blinkRight"] = d["exp-blinkRight"], d["exp-blinkLeft"]
    parts.append((*tongue(dteeth, names), PINK)); re = np.full(len(bagQ), -1); re[bagv] = np.arange(len(bagv)); B = bagQ[bagv]; deep = ss((B[:, 2]-.088)/.040)[:, None]
    parts.append((B, re[bagT[isb]], {k: np.zeros_like(B) for k in names}, np.array([.20, .022, .024])*(1-deep)+np.array([.46, .100, .100])*deep))                           # 口の中：黒一色をやめ、奥ほど暗い粘膜の色にする
    o = np.r_[0, np.cumsum([len(a[0]) for a in parts])]; P = np.concatenate([a[0] for a in parts]); F = np.concatenate([a[1]+o[i] for i, a in enumerate(parts)]); col = np.concatenate([np.broadcast_to(np.asarray(a[3], float), (len(a[0]), 3)) for a in parts]); D = {k: np.concatenate([a[2][k] for a in parts]) for k in names}
    Q, Dn = P.copy(), D; s = slice(o[-3], o[-2]); Q[s] = warp(P[s]); [Dn[k].__setitem__(s, warp(P[s]+D[k][s])-Q[s]) for k in names]                      # まぶたの縁は直したあとの形で測ってあるので、舌だけに式を掛ける
    for q, sd in (("exp-blinkLeft", 1), ("exp-blinkRight", -1)): wl = wink_lift(Q[:o[-3]]+Dn[q][:o[-3]], sd); wl[:, 2] += wl[:, 1]*.25; Dn[q][:o[-3]] += wl
    assert all(np.isfinite(v).all() for v in (Q, *Dn.values())) and max(np.abs(v).max() for v in Dn.values()) < .03, "数値の異常"
    f = np.cross(Q[F[:, 1]]-Q[F[:, 0]], Q[F[:, 2]]-Q[F[:, 0]]); N = np.zeros_like(Q); [np.add.at(N, F[:, c], f) for c in range(3)]; N /= np.linalg.norm(N, axis=1, keepdims=True)+1e-15; c = EYE*np.c_[np.sign(Q[:, :1]), np.ones((len(Q), 2))]; r = Q-c-[0, 0, -.004]; N[:o[-3]] = (r/np.linalg.norm(r, axis=1, keepdims=True))[:o[-3]]; N[o[-2]:] = [0, -1, 0]; N[o[-5]:o[-4]] = oc[5]; N[o[-4]:o[-3]] = oc[5]*S
    head = J["skins"][next(n["skin"] for n in J["nodes"] if n.get("mesh") == J["meshes"].index(body))]["joints"].index(J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"]); n = len(Q)
    J["materials"].append({"name": "X_FaceParts", "doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": [.85, .85, .85, 1], "metallicFactor": 0, "roughnessFactor": .92}})        # 歯の材質はつやが強く、まつ毛や口の奥が白く光るので分ける
    r = {"attributes": {"POSITION": add(Q, "VEC3", mm=True), "NORMAL": add(N, "VEC3"), "TEXCOORD_0": add(np.tile([.06, .375], (n, 1)), "VEC2"), "COLOR_0": add(col, "VEC3"), "JOINTS_0": add(np.tile([head, 0, 0, 0], (n, 1)), "VEC4", 5121), "WEIGHTS_0": add(np.tile([1, 0, 0, 0], (n, 1)), "VEC4")},
         "indices": add(F.astype(np.uint16).ravel(), "SCALAR", 5123, target=34963), "material": len(J["materials"])-1, "mode": 4, "targets": [{"POSITION": add(Dn[k], "VEC3", mm=True)} for k in names]}
    q = next(p for p in body["primitives"] if mat(p) == "X_Skin"); q["indices"] = add(skinT[(skinT[:, 0] != skinT[:, 1]) | (skinT[:, 1] != skinT[:, 2])].ravel(), "SCALAR", J["accessors"][q["indices"]]["componentType"], target=34963)        # つぶした三角形は、数からも外す
    body["primitives"].append(r); print("lash+tongue verts", n, "tris", len(F), "(old lash", int(old.sum()), ")")
    new = bytearray()                                                           # 使わなくなった分を詰める
    for v in J["bufferViews"]:
        while len(new) % 4: new.append(0)
        o = v.get("byteOffset", 0); v["byteOffset"] = len(new); new.extend(BIN[o:o+v["byteLength"]])
    BIN = new
    while len(BIN) % 4: BIN.append(0)
    J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode("utf-8"); js += b" "*(-len(js) % 4)
    with open(dst, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN)
    print("wrote", dst, round(len(BIN)/1e6, 1), "MB")


if __name__ == "__main__": reshape(sys.argv[1], sys.argv[2])
