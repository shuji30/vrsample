# real_vrm.py の部品：聖子ちゃんカットの段（レイヤー）。丸いボブの殻の上に、顔まわりから後ろへ流れ、毛先が外へ跳ねる毛束を重ねる。
#   real_vrm.py の中から exec して使う（acc・prims・add_acc・joints などを使う）。
def hair_layers(nm, HC, CH, K, style):
    g = np.random.default_rng(21); hd, sw = joints(nm); mesh, pr = prims(nm)[0]; A0 = pr["attributes"]
    t_ = BVHTree.FromPolygons(acc(A0["POSITION"]).astype(float).tolist(), acc(pr["indices"]).reshape(-1, 3).astype(int).tolist())
    def rad(th, y):                                                         # その高さ・向きでの、殻の髪の外側の半径
        d = np.array([np.sin(th), 0, np.cos(th)]); h = t_.ray_cast(Vector((HC[0]+.4*d[0], y, HC[2]+.4*d[2])), Vector(-d))[0]; return np.nan if h is None else float(np.hypot(h.x-HC[0], h.z-HC[2]))
    pv, nv, uvv, idx = [], [], [], []; N, M_ = 20, 7
    kv, ki, ko = [], [], 0                                                  # 肌（耳も含む）の面。頬に沿わせる毛束で使う
    for q in CFG["skin"]:
        for _, p in prims(q): v_ = acc(p["attributes"]["POSITION"]).astype(float); kv.append(v_); ki.append(acc(p["indices"]).reshape(-1, 3).astype(int)+ko); ko += len(v_)
    s_ = BVHTree.FromPolygons(np.concatenate(kv).tolist(), np.concatenate(ki).tolist())
    def hug(th, y, w):                                                      # 頬と耳のすぐ外の半径（毛束の幅の中でいちばん外）。あごから下は、頬の丸みのまま下ろす
        o = []
        for a in np.linspace(-1, 1, 5):
            d = np.array([np.sin(th+a*w), 0, np.cos(th+a*w)]); h = s_.ray_cast(Vector((HC[0]+.16*d[0], max(y, EC[1]-.062*K), HC[2]+.16*d[2])), Vector(-d))[0]
            if h is not None: o.append(np.hypot(h.x-HC[0], h.z-HC[2]))
        return max(o) if o else np.nan
    def rim(sd, a, y):                                                      # 羽の毛束用の殻の半径：前髪より下では、顔の側（殻のない所）へ出ても横の髪の縁の半径を使う
        if a < np.radians(46): return rad(sd*a, max(y, EC[1]+.019*K))         # 前髪の上
        return rad(sd*max(a, np.radians(62)*float(ss((EC[1]+.030*K-y)/(.012*K)))), max(y, CH-.010*K))
    LF = CFG["bob"].get("loft", 1.)                                        # 毛束の浮きと跳ねの倍率（小さいほど頭に沿う）
    def lock(sd, th0, th1, y0, y1, W, flip, up, lift, skin=None):
        if skin is None: flip, up, lift = flip*(LF if flip > 0 else 1), up*LF, lift*(.4+.6*LF)
        t = np.linspace(0, 1, N); th = th0+(th1-th0)*ss(t); y = y0+(y1-y0)*t; r = np.array([rad(sd*a, b) if skin is None else hug(sd*a, b, .16)+skin for a, b in zip(th, y)]); k = ~np.isnan(r); r = np.interp(t, t[k], r[k]) if k.any() else np.full(N, .09*K)
        for _ in range(4): r[1:-1] = .5*r[1:-1]+.25*(r[:-2]+r[2:])
        r = r-.003+(lift+.003)*ss(t/.55)+flip*ss((t-.50)/.50)**1.3; y = y+up*ss((t-.72)/.28)**1.6; w = W*(.70+.30*ss(t/.4))*(1-.86*ss((t-.55)/.45)); ribbon(sd, th, y, r, w)
    def ribbon(sd, th, y, r, w, mix=.28, cup=.0045, flow=False):                          # 中心線（向き・高さ・半径）と幅から、毛束の帯を 1 本作る
        t = np.linspace(0, 1, N); G = np.zeros((N, M_, 3))
        for j, c in enumerate(np.linspace(-1, 1, M_)): a = sd*(th+c*w*.5/r); q = r-cup*c*c; G[:, j] = np.stack([HC[0]+np.sin(a)*q, y-.004*c*sd*0, HC[2]+np.cos(a)*q], 1)
        if flow:                                                               # 横へ流れる毛束：幅を流れと直角に取り、帯のどの点も殻の外に置く
            ta = r*np.gradient(th); ty = np.gradient(y); l_ = np.hypot(ta, ty)+1e-9; ta, ty = ta/l_, ty/l_; b_ = np.array([rim(sd, a, b) for a, b in zip(th, y)])
            for j, c in enumerate(np.linspace(-1, 1, M_)):
                a = th-c*w*.5*ty/r; yy = y+c*w*.5*ta; e_ = np.clip(np.nan_to_num(np.array([rim(sd, u, q) for u, q in zip(a, yy)])-b_), -.010, .010)
                for _ in range(8): e_[1:-1] = .5*e_[1:-1]+.25*(e_[:-2]+e_[2:])
                q = r+e_-cup*c*c; G[:, j] = np.stack([HC[0]+np.sin(sd*a)*q, yy, HC[2]+np.cos(a)*q], 1)
        n_ = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1)); n_ /= np.linalg.norm(n_, axis=2, keepdims=True)+1e-9; o = G-[HC[0], 0, HC[2]]; o[:, :, 1] = 0; n_ *= np.where((n_*o).sum(2, keepdims=True).mean() < 0, -1, 1); rd = np.stack([np.sin(sd*th), np.full(N, .10), np.cos(sd*th)], 1)[:, None]; fw = (np.cross(G[1:, :-1]-G[:-1, :-1], G[:-1, 1:]-G[:-1, :-1])*rd[1:]).sum() < 0; n_ = mix*n_+(1-mix)*rd
        n_ /= np.linalg.norm(n_, axis=2, keepdims=True); b0 = len(pv); u0 = g.uniform(.25, .93); v1 = g.uniform(.955, .980)
        for i in range(N):
            for j in range(M_): pv.append(G[i, j]); nv.append(n_[i, j]); uvv.append((u0+.045*j/(M_-1), .04+(v1-.04)*t[i]))
        for i in range(N-1):
            for j in range(M_-1): a = b0+i*M_+j; idx.extend((a, a+1, a+M_, a+M_, a+1, a+M_+1) if fw else (a, a+M_, a+1, a+M_, a+M_+1, a+1))
    R_ = np.radians; j_ = lambda a: g.uniform(-a, a); E = EC[1]
    def sweep(sd, pts, W, tip=.10, mix=.36):                                    # 通る点（向き 度, 高さ, 殻からの浮き。長さは K 倍）をなめらかにつないだ、長い毛束。先は細く
        P = np.array(pts, float); s = np.r_[0, np.cumsum(np.hypot(np.diff(P[:, 0])*.0016, np.diff(P[:, 1])))]; s /= s[-1]; t = np.linspace(0, 1, N)
        m = np.gradient(P, s, axis=0); k = np.clip(np.searchsorted(s, t, side="right")-1, 0, len(s)-2); h = (s[k+1]-s[k])[:, None]; x = ((t-s[k])[:, None])/h
        q = (2*x**3-3*x*x+1)*P[k]+(x**3-2*x*x+x)*h*m[k]+(3*x*x-2*x**3)*P[k+1]+(x**3-x*x)*h*m[k+1]
        th = R_(q[:, 0]); y = E+q[:, 1]*K; r = np.array([rim(sd, a, b) for a, b in zip(R_(q[:, 0]), y)]); ok = ~np.isnan(r); r = np.interp(t, t[ok], r[ok]) if ok.any() else np.full(N, .09*K)
        for _ in range(8): r[1:-1] = .5*r[1:-1]+.25*(r[:-2]+r[2:])
        ribbon(sd, th, y, r+q[:, 2]*K, W*K*(.12+.88*ss(t/.34))*(1-(1-tip)*ss((t-.60)/.40)), mix, .0025, True)
    if style == "feather":                                                      # 聖子ちゃんカット：前髪の脇から後ろへ流れる羽、ほおの横のふくらみ、肩の上の内巻き
        lo = (CH-E)/K
        for sd in (1, -1):
            for i in range(15):                                                  # 毛先：肩の上で内へ丸く巻く
                f = i/14; a = 60+118*f+j_(3); o = j_(.013); sweep(sd, ((a-4, .030, -.002), (a, -.040, .007), (a+3, lo+.024+o, .012), (a+4, lo+.002+o, .010), (a+4, lo-.016+o, .002), (a+2, lo-.028+o, -.012)), .054, .16)
            for i in range(12):                                                  # 後ろ：上から重なる長い段。根もとの高さをずらして、境目の線を出さない
                f = i/11; a = 100+80*f+j_(4); o = j_(.020); sweep(sd, ((a-6, .104+j_(.012), -.003), (a-2, .040, .005), (a+2, -.020+o, .009), (a+5, -.060+o, .011), (a+6, -.080+o, .012)), .052, .22)
            for i in range(9): f = i/8; lock(sd, R_(56+34*f+j_(1.5)), R_(66+34*f+j_(2)), E+.050*K, E+(-.092-.006*f+j_(.005))*K, .030*K, -.006*K, 0, .0015*K+.0004*(i % 3), .0045*K)      # 顔の横：頬に沿って耳を隠す
            for i in range(9):                                                   # 羽の 3 段目：あごの横から後ろへ。先の位置をばらして、とがらせない
                f = i/8; o = j_(.011); a = 26*f+j_(3); e = j_(9); sweep(sd, ((46+a, .078, -.002), (60+a, .022, .007), (73+a, -.030+o, .013), (90+a+e, -.066+o, .015), (106+a+e, -.080+o, .016)), .050, .11)
            for i in range(10):                                                  # 羽の 2 段目：こめかみから、ほおの横でふくらんで後ろへ
                f = i/9; o = j_(.011); a = 28*f+j_(3); e = j_(9); sweep(sd, ((32+a, .100, -.002), (47+a, .058, .006), (61+a, .010+o, .013), (78+a+e, -.026+o, .017), (97+a+e, -.040+o, .018)), .050, .11)
            for i in range(11):                                                  # 羽の 1 段目：前髪の脇から、目の横を通って後ろへ。先はほんの少し上へ返る
                f = i/10; o = j_(.009); a = 24*f+j_(2); e = j_(8); sweep(sd, ((8+a, .112-.006*f, -.002), (24+a, .084, .005), (41+a, .044+o, .011), (60+a, .016+o, .015), (80+a+e, .004+o, .016), (92+a+e, .006+o, .018)), .044, .10)
            for i in range(9):                                                   # 前髪：まん中から左右へ少し流れる細い束
                f = i/8; o = -.003+j_(.008); a = 1+34*f+j_(1.5); sweep(sd, ((a*.55, .108, .001), (a*.80, .070, .003), (a, .034, .0035), (a+3+6*f, .013-.004*f+o, .003+.004*f)), .013, .10, .30)
    if style == "short":                                                    # ショートカット：頭頂から放射状に重ね、耳が半分隠れる長さ。襟足は首に沿って締める
        for sd in (1, -1):
            for i in range(11): f = i/10; lock(sd, R_(98+80*f+j_(4)), R_(98+80*f+j_(4)), E+.030*K, CH+(.016+j_(.006))*K, .034*K, -.003*K, 0, .0025*K)                               # 襟足
            for i in range(11): f = i/10; lock(sd, R_(54+66*f+j_(4)), R_(68+62*f+j_(4)), E+.074*K, E+(-.052+j_(.008))*K, .030*K, -.001*K, 0, .0035*K)                                # 耳の上：下の段
            for i in range(10): f = i/9; lock(sd, R_(34+80*f+j_(4)), R_(64+66*f+j_(5)), E+(.092+j_(.004))*K, E+(-.022+j_(.010))*K, .030*K, .003*K, .001*K, .0050*K)                   # 耳の上：上の段
            for i in range(10): f = i/9; lock(sd, R_(96+82*f+j_(4)), R_(100+78*f+j_(5)), E+(.094+j_(.004))*K, E+(-.030+j_(.012))*K, .034*K, .002*K, .001*K, .0045*K)                  # 後ろ
            for i in range(4): lock(sd, R_(30+7*i+j_(2)), R_(59+5*i+j_(2)), E+.088*K, E+(-.066+.006*i+j_(.004))*K, .017*K, -.003*K, 0, .0040*K)                                       # ほおへ流れる長めの横髪
    for sd in ((1, -1) if style == "seiko" else ()):
        # 根もとは殻に埋め、途中から浮かせて段差を見せない。引数：始まりの向き・終わりの向き・始まりの高さ・終わりの高さ・幅・外への跳ね・上への返し・浮かせる量
        for i in range(11): f = i/10; lock(sd, R_(62+112*f+j_(4)), R_(70+110*f+j_(4)), E+.030*K, CH+(-.012+j_(.004))*K, .050*K, -.002*K, 0, .0025*K)                                # 毛先：肩の上で内巻き
        for i in range(12): f = i/11; lock(sd, R_(58+108*f+j_(4)), R_(78+100*f+j_(4)), E+.045*K, E+(-.082+j_(.010))*K, .046*K, .006*K, .003*K, .0045*K)                               # 下の段
        for i in range(11): f = i/10; lock(sd, R_(50+90*f+j_(4)), R_(84+80*f+j_(5)), E+.078*K, E+(-.054+j_(.010))*K, .046*K, .010*K, .006*K, .0060*K)                                 # 中の段：ほおの横のふくらみ
        for i in range(9): f = i/8; lock(sd, R_(24+40*f+j_(3)), R_(76+46*f+j_(4)), E+(.092+.004*f)*K, E+(-.012-.022*f+j_(.006))*K, .044*K, .013*K, .009*K, .0070*K)                   # 上の段：前髪の脇から、こめかみを通って後ろへ
        for i in range(9): f = i/8; lock(sd, R_(56+34*f+j_(1.5)), R_(66+34*f+j_(2)), E+.050*K, E+(-.092-.006*f+j_(.005))*K, .030*K, -.006*K, 0, .0015*K+.0004*(i % 3), .0045*K)      # 顔の横：頬に沿って下り、耳を隠す（横の髪は頬から離れているので、無いと正面から耳たぶだけが見える）
        for i in range(8): f = i/7; lock(sd, R_(112+66*f+j_(4)), R_(118+60*f+j_(4)), E+.092*K, E+(-.030+j_(.012))*K, .052*K, .006*K, .003*K, .0050*K)                                  # 後ろの段
    pv = np.array(pv, np.float32); w1 = .30*ss((EC[1]-.005-pv[:, 1])/.09); jn = np.zeros((len(pv), 4), DT[J["accessors"][A0["JOINTS_0"]]["componentType"]]); jn[:, 0] = hd; jn[:, 1] = sw; wn = np.zeros((len(pv), 4), np.float32); wn[:, 0] = 1-w1; wn[:, 1] = w1
    mesh["primitives"].append({"attributes": {"POSITION": add_acc(pv, A0["POSITION"], True), "NORMAL": add_acc(np.array(nv, np.float32), A0["NORMAL"]), "TEXCOORD_0": add_acc(np.array(uvv, np.float32), A0["TEXCOORD_0"]), "JOINTS_0": add_acc(jn, A0["JOINTS_0"]), "WEIGHTS_0": add_acc(wn, A0["WEIGHTS_0"])},
                               "indices": add_acc(np.array(idx, DT[J["accessors"][pr["indices"]]["componentType"]]), pr["indices"]), "material": pr["material"]}); print("hair layers", style, len(idx)//3, "tris")


def part_x(s, K):
    """分け目の横の位置（頭の中心からの向き）。まっすぐな線にならないよう、ゆるく曲げる。s：0 額の生え際 〜 1 後ろ"""
    s = np.asarray(s, float); return CFG["bob"]["part"]*K/.09*(1-.6*s)+.010*np.sin(9*s)*ss(s/.10)


def brow_tex(col, W=2048, H=256):
    """眉の画像：毛を 1 本ずつ描く。眉頭は淡く、毛は上向き。眉尻へ向かって細く、外へ寝る。u：0 眉頭 〜 1 眉尻、v：0 上 〜 1 下（眉の板はおよそ 45×5mm）"""
    g = np.random.default_rng(5); y, x = np.mgrid[0:H, 0:W].astype(np.float32); mm = 45./W, 5./H; u = (np.arange(W)+.5)/W
    mid = lambda u_: np.interp(u_, [0, .30, .66, 1], [.56, .52, .44, .66]); hw = lambda u_: np.interp(u_, [0, .08, .35, .66, 1], [.28, .40, .42, .33, .07])
    d = ((np.arange(H)+.5)/H)[:, None]-mid(u)[None]; al = .46*np.exp(-(d/(hw(u)*.80)[None])**4)*(ss(u/.16)*(1-ss((u-.90)/.10)))[None]; lum = np.ones((H, W), np.float32)
    for _ in range(820):
        a = g.uniform(0, .97)**.92; z = g.uniform(-1, 1); ang = np.radians(np.interp(a, [0, .12, .45, 1], [74, 50, 24, -8])+g.uniform(-9, 9)-14*z*(a > .2)); L = g.uniform(2.0, 3.6)*(1-.45*a); t = np.linspace(0, 1, 22); bend = np.radians(16)*t
        px = (a*45+np.cumsum(np.cos(ang-bend))*L/22)/mm[0]; py = ((mid(a)+hw(a)*(.62*z+.25))*5-np.cumsum(np.sin(ang-bend))*L/22)/mm[1]; x0, x1 = max(int(px.min())-8, 0), min(int(px.max())+9, W); y0, y1 = max(int(py.min())-8, 0), min(int(py.max())+9, H)
        if x1 <= x0 or y1 <= y0: continue
        q = np.full((y1-y0, x1-x0), 9., np.float32); r_ = .055*(1-.75*t**1.5)
        for k in range(22): q = np.minimum(q, np.hypot((x[y0:y1, x0:x1]-px[k])*mm[0], (y[y0:y1, x0:x1]-py[k])*mm[1])/r_[k])
        s_ = np.clip(1.5-q, 0, 1)*g.uniform(.45, .85)*float(.45+.55*ss(a/.14)); l_ = g.uniform(.75, 1.25); lum[y0:y1, x0:x1] = lum[y0:y1, x0:x1]*(1-s_)+l_*s_; al[y0:y1, x0:x1] = 1-(1-al[y0:y1, x0:x1])*(1-s_)
    v = (np.arange(H)+.5)/H; al = al*(ss(v/.05)*ss((1-v)/.05))[:, None]*(ss(u/.012)*ss((1-u)/.012))[None]; im = np.zeros((H, W, 4), np.float32); im[..., :3] = np.array(col)*lum[..., None]; im[..., 3] = al; return im


def arch(t):
    """額の縁を丸いアーチにする量（ラジアン）。分け目からこめかみへまっすぐ下ろすと、額が三角に見える。t：0 分け目 〜 1 こめかみ"""
    return np.radians(CFG["bob"].get("arch", 6.))*np.sin(np.pi*np.clip(t, 0, 1)**.8)


def roots(mesh, A0, pr, HC, K, yh, hit, hd):
    """分け目と額の生え際の、1 本ずつ生えている根もと。半透明の帯に細い毛を描き、髪の面の硬い縁を隠す（縁が見えると、かつらに見える）。帯の v：0 根もと 〜 1 髪の面の上"""
    g = np.random.default_rng(47); W_, H_ = 1024, 256; v = (np.arange(H_)+.5)/H_; al = np.zeros((H_, W_)); lum = np.ones((H_, W_)); xs = np.arange(W_)
    for _ in range(430):                                                        # 根もとの位置をばらつかせ、内側ほど濃くする
        x0, lean, v0 = g.uniform(0, W_), g.uniform(-26, 26), .05+.50*g.uniform(0, 1)**1.5; cx = x0+lean*(v-v0)+5*np.sin(5*v+g.uniform(0, 6)); w = g.uniform(1.0, 2.1); a = np.exp(-(((xs[None]-cx[:, None]+W_/2) % W_-W_/2)/w)**2)*(ss((v-v0)/.12)*g.uniform(.65, .95))[:, None]; l_ = g.uniform(.75, 1.35); lum = lum*(1-a)+l_*a; al = 1-(1-al)*(1-a)
    al *= (1-ss((v-.50)/.50))[:, None]; im = np.zeros((H_, W_, 4), np.float32); im[..., :3] = np.array(CFG["bob"].get("root", (.310, .228, .182)))*lum[..., None]; im[..., 3] = al
    J["materials"].append({"name": "HairRoot", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": add_tex("hair_root", im, jpg=False)}, "metallicFactor": 0.0, "roughnessFactor": .8}}); P, N_, UV, I = [], [], [], []
    def band(G, u1):
        b0, (n_, m_) = len(P), G.shape[:2]
        for i in range(n_):
            for j in range(m_): o = G[i, j]-HC; P.append(G[i, j]); N_.append(o/np.linalg.norm(o)); UV.append((u1*i/(n_-1), j/(m_-1)))
        f = np.cross(G[1, 0]-G[0, 0], G[0, 1]-G[0, 0]) @ (G[0, 0]-HC) > 0
        for i in range(n_-1):
            for j in range(m_-1): a = b0+i*m_+j; q = (a, a+m_, a+1, a+1, a+m_, a+m_+1); I.extend(q if f else (q[0], q[2], q[1], q[3], q[5], q[4]))
    for sd in (1, -1):
        G = np.zeros((48, 9, 3))
        for i, s in enumerate(np.linspace(-.01, .66, 48)):                      # 分け目の左右
            for j, f in enumerate(np.linspace(0, 1, 9)): p_ = np.radians(CFG["bob"]["line"]-112*(s-.03*f)); d = np.array([float(part_x(max(s, 0), K))+sd*(-.004+.092*f), np.cos(p_), np.sin(p_)]); d /= np.linalg.norm(d); G[i, j] = HC+(Rf(np.arctan2(d[0], d[2]), np.arccos(d[1]))+(.0006+.0025*float(ss(f/.6)))*K)*d
        band(G, 3.); xp = CFG["bob"]["part"]*K; G = np.zeros((16, 7, 3))
        for i, a in enumerate(np.linspace(-3, 24, 16)):                         # 額の生え際（分け目の先）：上へ立ち上がってから外へ流れる
            for j, f in enumerate(np.linspace(0, 1, 7)): z = np.radians(a+16*f); y = yh+(-.0040-.0011*max(a, 0)+.014*f)*K; r = hit(sd*z, y)+(.0004+.0060*f**1.5)*K; G[i, j] = (sd*np.sin(z)*r+xp*(1-ss(max(a, 0)/24)), y, HC[2]+np.cos(z)*r)
        band(G, 1.)
    P = np.array(P, np.float32); jn = np.zeros((len(P), 4), DT[J["accessors"][A0["JOINTS_0"]]["componentType"]]); jn[:, 0] = hd; wn = np.zeros((len(P), 4), np.float32); wn[:, 0] = 1
    mesh["primitives"].append({"attributes": {"POSITION": add_acc(P, A0["POSITION"], True), "NORMAL": add_acc(np.array(N_, np.float32), A0["NORMAL"]), "TEXCOORD_0": add_acc(np.array(UV, np.float32), A0["TEXCOORD_0"]), "JOINTS_0": add_acc(jn, A0["JOINTS_0"]), "WEIGHTS_0": add_acc(wn, A0["WEIGHTS_0"])}, "indices": add_acc(np.array(I, DT[J["accessors"][pr["indices"]]["componentType"]]), pr["indices"]), "material": len(J["materials"])-1}); print("hair roots tris", len(I)//3)


def long_hair(nm, HC, K):
    """長い髪（レイヤー）：頭の上の分け目から左右へ斜めに流し、額を出して、こめかみ → ほおの脇 → 胸の上へ下ろす。その上に、長さの違う、毛先が外へはねる毛束を重ねる。
    s：分け目に沿う位置（0 額の生え際 〜 1 後ろ）。t：毛の流れ（0 分け目 〜 1 耳の上の高さ 〜 2 毛先）"""
    B_ = CFG["bob"]; g = np.random.default_rng(31); mesh, pr = prims(nm)[0]; A0 = pr["attributes"]; mi = J["meshes"].index(mesh); sk = J["skins"][next(n for n in J["nodes"] if n.get("mesh") == mi)["skin"]]["joints"]; ns = [J["nodes"][k].get("name") for k in sk]; hd, sw, uc = ns.index("head"), ns.index("hairSwing"), ns.index("upperChest")
    kv, ki, ko = [], [], 0                                                      # 体（肌と服）の面。髪が埋もれないよう、この外に置く
    for q in list(CFG["skin"])+B_["over"]:
        for _, p in prims(q): v_ = acc(p["attributes"]["POSITION"]).astype(float); kv.append(v_); ki.append(acc(p["indices"]).reshape(-1, 3).astype(int)+ko); ko += len(v_)
    body = BVHTree.FromPolygons(np.concatenate(kv).tolist(), np.concatenate(ki).tolist()); TB, YB = np.radians(np.arange(0, 181, 4.)), np.arange(EC[1]-.36*K, HC[1]+.021, .006)
    def hit(th, y): d = np.array([np.sin(th), 0, np.cos(th)]); h_ = body.ray_cast(Vector((HC[0]+.30*d[0], y, HC[2]+.30*d[2])), Vector(-d), .30)[0]; return 0. if h_ is None else float(np.hypot(h_.x-HC[0], h_.z-HC[2]))
    BR = {sd: np.array([[hit(sd*a, b) for b in YB] for a in TB]) for sd in (1, -1)}
    def rb(sd, th, y): a = np.clip(th/np.radians(4), 0, len(TB)-1.001); b = np.clip((y-YB[0])/.006, 0, len(YB)-1.001); i, j = int(a), int(b); fa, fb = a-i, b-j; R_ = BR[sd]; return (R_[i, j]*(1-fb)+R_[i, j+1]*fb)*(1-fa)+(R_[i+1, j]*(1-fb)+R_[i+1, j+1]*fb)*fa
    rd = np.radians; xp = B_["part"]*K; pw = lambda s, a, b: np.interp(s, a, b)
    thE = lambda s: rd(pw(s, [0, .14, .5, 1], [63, 74, 112, 180])); thB = lambda s, back: rd(pw(s, [.40, 1], [128, 180]) if back else pw(s, [0, .6], [21, 58])); yB = lambda s, back: EC[1]+(pw(s, [.4, 1], [-.235, -.262]) if back else pw(s, [0, .25, .6], [-.225, -.275, -.245]))*K
    N1, N2 = 20, 34
    def path(sd, s, back):                                                      # 1 本の流れ。左右の根もとを少し重ねて、地肌の線を出さない。戻り値：点の列（上の N1 点は頭の面、その下は垂らす）
        ph = rd(B_["line"]-112*s); o = np.array([0, np.cos(ph), np.sin(ph)]); o[0] = sd*float(part_x(s, K))-.005-.025*float(ss((s-.60)/.15)); o /= np.linalg.norm(o); pe = rd(pw(s, [0, .16], [102, 90])); e = np.array([np.sin(thE(s))*np.sin(pe), np.cos(pe), np.cos(thE(s))*np.sin(pe)]); w = np.arccos(np.clip(o @ e, -1, 1)); out = []; vf = (.55+.45*float(ss(s/.16)))*(1-.62*float(ss((s-.25)/.40)))      # 後ろは薄く（後頭部が張って見えないように）
        for t in np.linspace(0, 1, N1):
            d = (np.sin((1-t)*w)*o+np.sin(t*w)*e)/np.sin(w); th, p_ = np.arctan2(d[0], d[2]), np.arccos(np.clip(d[1], -1, 1))-float(arch(t))*(1-float(ss(s/.20))); d = np.array([np.sin(th)*np.sin(p_), np.cos(p_), np.cos(th)*np.sin(p_)]); r = Rf(sd*th, p_)+(.0014+.0050*np.sin(np.pi*min(t/.6, 1))**.7*(1-float(ss((s-.30)/.30)))+B_["vol"][0]*float(ss(t/.20))*vf+B_["vol"][1]*float(ss(t/.8))*(1-.5*float(ss((s-.3)/.4))))*K; q_ = HC+r*d; r = max(r, (rb(sd, th, q_[1])+.0030*K)/max(np.sin(p_), .3)) if p_ > 1.2 else r; out.append(HC+r*d*[sd, 1, 1])
        a = out[-1]; r0, t0 = np.hypot(a[0]-HC[0], a[2]-HC[2]), thE(s); y0 = a[1]; y1 = yB(s, back); r = r0; ps = 2.2*s+(1.3 if back else 0)
        for t in np.linspace(0, 1, N2+1)[1:]:
            y = y0+(y1-y0)*t; q = float(ss((t-.12)/.62)); th = t0+(thB(s, back)-t0)*q+.110*np.sin(6.0*t+ps)*float(ss((t-.35)/.3)); want = r0*(1-(.24 if back else .10)*float(ss((t-(.02 if back else .15))/.40)))+.0070*K*np.sin(7.5*t+ps)*float(ss((t-.35)/.3)); dy = (y0-y1)/N2
            r = max(rb(sd, th, y)+(.0065+.004*float(ss((t-.4)/.3)))*K, min(want, r+.5*dy), r-.40*dy); out.append(np.array([HC[0]+sd*np.sin(th)*r, y, HC[2]+np.cos(th)*r]))
        return np.array(out)
    pv, nv, uvv, idx = [], [], [], []
    def sheet(G, u0, u1, v0, v1, sd, keep=None, mix=0.):                        # 格子 G（列 × 流れ）を面にする
        n_, m_ = G.shape[:2]; du, dv = np.gradient(G, axis=0), np.gradient(G, axis=1); N_ = np.cross(dv, du); N_ /= np.linalg.norm(N_, axis=2, keepdims=True)+1e-9; o_ = G-[HC[0], 0, HC[2]]; o_[:, :, 1] = np.maximum(G[:, :, 1]-HC[1], 0); o_ /= np.linalg.norm(o_, axis=2, keepdims=True)+1e-9; sg = np.where((N_*o_).sum(2, keepdims=True) < 0, -1, 1); N_ = N_*sg*(1-mix)+o_*mix; N_ /= np.linalg.norm(N_, axis=2, keepdims=True)+1e-9
        ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2).mean(0))]; ln /= ln[-1]; b0 = len(pv); fl = sg.mean() < 0
        for i in range(n_):
            for j in range(m_): pv.append(G[i, j]); nv.append(N_[i, j]); uvv.append((u0+(u1-u0)*i/(n_-1), v0+(v1-v0)*ln[j]))
        for i in range(n_-1):
            for j in range(m_-1): a = b0+i*m_+j; q = (a, a+1, a+m_, a+m_, a+1, a+m_+1); idx.extend(q if not fl else (q[0], q[2], q[1], q[3], q[5], q[4]))
    SS = {}
    for sd in (1, -1):
        for back, a, b, n_ in ((False, 0, .60, 26), (True, .40, 1., 26)):
            ss_ = np.linspace(a, b, n_); G = np.array([path(sd, s, back) for s in ss_])
            for _ in range(3): Q = G.copy(); Q[1:-1] = .5*G[1:-1]+.25*(G[:-2]+G[2:]); Q[:, 1:-1] = .5*Q[:, 1:-1]+.25*(Q[:, :-2]+Q[:, 2:]); G = Q
            for _ in range(14): G[:, 1:-1] = .5*G[:, 1:-1]+.25*(G[:, :-2]+G[:, 2:])      # こめかみで角ばらないよう、流れに沿ってなだらかに
            SS[sd, back] = (ss_, G); u0 = (.02 if sd > 0 else .50)+(.24 if back else 0); sheet(G, u0, u0+.23, .002, .998, sd, mix=(1-ss(np.linspace(0, 1, G.shape[1])/.26))[None, :, None]*.9)
    n_shell = len(idx)//3
    def tuft(sd, back, s, W, ye, flip, up, lift, away=0.):                     # 毛束：流れに沿って途中まで下り、毛先が外（と顔の反対側）へはねる。ye：毛先の高さ
        ss_, G = SS[sd, back]; m_ = 5; M = 22; cols = []
        c0 = G[int(np.argmin(np.abs(ss_-s)))]; j1 = int(np.argmin(np.abs(c0[:, 1]-ye))); j1 = max(j1, 8); js = np.linspace(g.uniform(1., 5.), j1, M); t = np.linspace(0, 1, M); ps = g.uniform(0, 6.28)
        wd = W*(.12+.88*ss(t/.40))*(1-.97*ss((t-.45)/.55)); H = np.zeros((m_, M, 3))
        def at(sv, j): i = np.clip((sv-ss_[0])/(ss_[1]-ss_[0]), 0, len(ss_)-1.001); a, b = int(i), int(j); b = min(b, G.shape[1]-2); fa, fb = i-a, j-b; return (G[a, b]*(1-fb)+G[a, b+1]*fb)*(1-fa)+(G[a+1, b]*(1-fb)+G[a+1, b+1]*fb)*fa
        for k, j in enumerate(js):
            p = at(s, j); e = at(min(s+.03, ss_[-1]), j)-at(max(s-.03, ss_[0]), j); e /= np.linalg.norm(e)+1e-9; o = p-[HC[0], max(min(p[1], HC[1]), 0), HC[2]]; o /= np.linalg.norm(o)+1e-9; x = float(ss((t[k]-.52)/.48)); p = p+o*((lift*float(ss(t[k]/.4))-.0030*(1-float(ss(t[k]/.25))))*K+flip*K*x**1.4)+e*(away*K*x**1.2+.0022*K*np.sin(5*t[k]+ps)*float(ss(t[k]/.4))); p[1] += up*K*float(ss((t[k]-.78)/.22))**1.5
            for c, z in enumerate(np.linspace(-1, 1, m_)): H[c, k] = p+e*(z*wd[k]*.5*K)-o*(.0030*K*z*z)
        u = g.uniform(.03, .93); sheet(H, u, u+.035, .06, g.uniform(.955, .985), sd, mix=.80)
    j_ = lambda a: g.uniform(-a, a); E = EC[1]
    for sd in (1, -1):
        # 引数：前/後ろ・分け目での位置・幅・毛先の高さ・外へのはね・上への返し・浮き・顔の反対側へ流す量
        for i in range(7): f = i/6; tuft(sd, False, .012+.11*f, .040-.006*f, E+(-.052-.030*f+j_(.004))*K, .014, .008, .0032, .034)              # 顔まわり：ほおの高さで、後ろへはねる
        for i in range(9): f = i/8; tuft(sd, False, .015+.24*f, .038, E+(-.104-.022*f+j_(.006))*K, .015, .009, .0034, .036)            # あごの高さ
        for i in range(12): f = i/11; tuft(sd, False, .02+.52*f, .034, E+(-.155-.015*f+j_(.010))*K, .017, .010, .0036, .030*(1-1.5*f))  # 肩の高さ
        for i in range(13): f = i/12; tuft(sd, False, .02+.55*f, .032, E+(-.208-.025*np.sin(3.14*f)+j_(.012))*K, .017, .014, .0030, .012+j_(.016))       # 胸の上
        for i in range(12): f = i/11; tuft(sd, False, .02+.55*f, .026, E+(-.250-.030*np.sin(3.14*f)+j_(.012))*K, .013, .009, .0020, .008+j_(.014))       # 毛先
        for i in range(12): f = i/11; tuft(sd, True, .43+.56*f, .034, E+(-.185+j_(.014))*K, .010, .005, .0025, j_(.010))
        for i in range(13): f = i/12; tuft(sd, True, .42+.57*f, .030, E+(-.245+j_(.014))*K, .007, .004, .0018, j_(.010))
        for i in range(26): f = i/25; b_ = f > .5; tuft(sd, b_, (.02+1.10*f) if not b_ else .42+1.14*(f-.5), g.uniform(.004, .008), E+(-.24+j_(.05))*K, .006, .002, .0032, j_(.006))      # 細い毛
    def curtain(sd, a0, a1, y0, y1, W, lift, curl):                            # 前髪：分け目の根もとで立ち上がり、額が透ける細い束で左右へ流れ、頬骨の高さで外へ丸くはねる
        M = 26; t = np.linspace(0, 1, M); az = rd(a0+(a1-a0)*ss(t/.74)**.80+curl*ss((t-.70)/.30)**1.4); y = y0+(y1-y0)*(.14*t+.86*t**1.9); y = y+.004*K*ss((t-.88)/.12)**1.5; r = np.array([max(hit(sd*a, b), .02) for a, b in zip(az, y)])
        for _ in range(4): r[1:-1] = np.maximum(r[1:-1], .5*r[1:-1]+.25*(r[:-2]+r[2:]))
        for _ in range(4): r[1:-1] = .5*r[1:-1]+.25*(r[:-2]+r[2:])                # 顔の凹凸で細い毛が折れ曲がらないように
        r = r+(.0012+.0010*ss(t/.2)+lift*(ss(t/.31) if sd > 0 else 1)*np.sin(np.pi*np.clip(t/.62, 0, 1))**.8*(.72 if sd > 0 else 1)+.0030*ss((t-.4)/.3)+.0065*ss((t-.74)/.26)**1.3)*K; x0 = (xp/K*(1-ss(t/.30))*K)
        c0 = np.stack([sd*np.sin(az)*r+x0, y, HC[2]+np.cos(az)*r], 1); T_ = np.gradient(c0, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True)+1e-9; o = np.stack([sd*np.sin(az), np.full(M, .25), np.cos(az)], 1); o /= np.linalg.norm(o, axis=1, keepdims=True); e = np.cross(T_, o); e /= np.linalg.norm(e, axis=1, keepdims=True)+1e-9
        wd = W*(.04+.96*ss(t/.34))*(1-.95*ss((t-.50)/.50)); H = np.stack([c0+e*(z*wd*.5*K)[:, None]-o*(.0016*K*z*z) for z in np.linspace(-1, 1, 3)]); u = g.uniform(.03, .95); sheet(H, u, u+.018, .06, g.uniform(.955, .985), sd, mix=.80)
    yh = HC[1]+np.cos(rd(B_["line"]))*Rf(0, rd(B_["line"]))
    for sd in (1, -1):
        for i in range(13): f = i/12; curtain(sd, 1+6*f, 27+31*f+j_(1.5), yh+(.002+.004*f+j_(.002))*K, E+(.004-.078*f+j_(.006))*K, g.uniform(.0035, .0080)*(.7+.5*f), .0095+j_(.0025), 13+j_(4))        # 透ける細い束（額側ほど短い）
        for i in range(5): f = i/4; curtain(sd, 1.5+5*f, 60+6*f+j_(1.5), yh+(.009+j_(.003))*K, E+(-.060-.035*f+j_(.004))*K, g.uniform(.011, .016), .0095+j_(.0020), 12+j_(3))             # 横の髪へつながる太い束
        curtain(sd, 2, 39, yh+.005*K, E+(-.088+.006*sd)*K, .0062, .0100, 12); curtain(sd, 1, 34, yh+.003*K, E+(-.054+.008*sd)*K, .0022, .0095, 10)      # 顔の両脇へ落ちる、太めの 1 束と細い 1 本
    roots(mesh, A0, pr, HC, K, yh, hit, hd)
    pv = np.array(pv, np.float32); y = pv[:, 1]; wc = .90*ss((E-.110*K-y)/(.075*K)); ws = .28*ss((E-.010*K-y)/(.09*K))*(1-wc); jn = np.zeros((len(pv), 4), DT[J["accessors"][A0["JOINTS_0"]]["componentType"]]); jn[:, 0], jn[:, 1], jn[:, 2] = hd, sw, uc; wn = np.zeros((len(pv), 4), np.float32); wn[:, 0], wn[:, 1], wn[:, 2] = 1-wc-ws, ws, wc      # 肩から下は胸の骨に付け、首を回しても体に埋もれないようにする
    pr["attributes"] = {"POSITION": add_acc(pv, A0["POSITION"], True), "NORMAL": add_acc(np.array(nv, np.float32), A0["NORMAL"]), "TEXCOORD_0": add_acc(np.array(uvv, np.float32), A0["TEXCOORD_0"]), "JOINTS_0": add_acc(jn, A0["JOINTS_0"]), "WEIGHTS_0": add_acc(wn, A0["WEIGHTS_0"])}
    pr["indices"] = add_acc(np.array(idx, DT[J["accessors"][pr["indices"]]["componentType"]]), pr["indices"]); J["materials"][pr["material"]]["doubleSided"] = True; print("long hair verts", len(pv), "tris", len(idx)//3, "shell", n_shell, "y", round(float(y.min()), 3), "index type", J["accessors"][pr["indices"]]["componentType"])


def scalp(p):
    """長い髪の子の、髪に隠れる地肌（0〜1）。髪の色をぼかして塗り、分け目や生え際のすき間から白い肌が見えないようにする。p：肌の点"""
    K_ = EC[0]/.030; q = np.concatenate([acc(a["attributes"]["POSITION"]) for n in CFG["skin"] for _, a in prims(n)]); b = q[(q[:, 1] > EC[1]+.03) & (q[:, 1] < EC[1]+.08)]; hc = np.array([0, EC[1]+.030, (b[:, 2].min()+b[:, 2].max())/2]); d = p-hc; d = d/(np.linalg.norm(d, axis=1, keepdims=True)+1e-9); az = np.abs(np.arctan2(d[:, 0], d[:, 2])); ph = np.arccos(np.clip(d[:, 1], -1, 1)); out = np.zeros(len(p))
    for sd in (1, -1):
        l_ = np.radians(CFG["bob"]["line"]); o = np.array([sd*CFG["bob"]["part"]*K_/.09, np.cos(l_), np.sin(l_)]); o /= np.linalg.norm(o); e = np.array([np.sin(np.radians(62))*np.sin(np.radians(102)), np.cos(np.radians(102)), np.cos(np.radians(62))*np.sin(np.radians(102))]); w = np.arccos(o @ e); t = np.linspace(0, 1, 40)[:, None]; g = (np.sin((1-t)*w)*o+np.sin(t*w)*e)/np.sin(w); a = np.arctan2(g[:, 0], g[:, 2]); f = np.arccos(g[:, 1])-arch(t[:, 0]); s_ = np.argsort(a)
        cv = np.interp(az, a[s_], f[s_]); cv = np.where(az > np.radians(62), np.radians(np.interp(np.degrees(az), [62, 74], [102, 84])), cv); k = d[:, 0]*sd >= 0; out[k] = (1-ss((ph-cv+np.radians(3.5))/np.radians(5)))[k]
    s_ = (np.radians(CFG["bob"]["line"])-np.arctan2(d[:, 2], d[:, 1]))/np.radians(112); ln = np.exp(-((d[:, 0]-part_x(np.clip(s_, 0, 1), K_))/.022)**2)*(1-ss((s_-.55)/.15))*ss((s_-.01)/.10)      # 分け目：地肌の色を細く残す
    return out*(1-.12*ln)*ss((p[:, 1]-EC[1]-.016*K_)/(.016*K_))
