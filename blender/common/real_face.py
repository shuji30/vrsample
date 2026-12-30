# real_vrm.py の部品：顔の形を、手本の子（水着の子。同じ土台）へ寄せる。後頭部を細くする。
#   体の土台が同じなので、UV（貼り方）の同じ点どうしが対応する。目・まぶた・目玉・表情の動きを同じ割合で混ぜるので、まばたきもずれない。
#   real_vrm.py の中から exec して使う（acc・prims・add_acc などを使う）。
from mathutils import Vector
from mathutils.bvhtree import BVHTree


class Glb:                                                                  # 手本を読むだけの小さな読み手
    def __init__(s, path):
        b = open(path, "rb").read(); n = struct.unpack_from("<I", b, 12)[0]; s.J = json.loads(b[20:20+n]); s.B = b[28+n:]
    def acc(s, i):
        a = s.J["accessors"][i]; v = s.J["bufferViews"][a["bufferView"]]; t = DT[a["componentType"]]; n = NC[a["type"]]; assert not v.get("byteStride")
        return np.frombuffer(s.B, t, a["count"]*n, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(a["count"], n)
    def prim(s, nm):
        k = next(i for i, m in enumerate(s.J["materials"]) if m["name"] == nm); return next((m, p) for m in s.J["meshes"] for p in m["primitives"] if p.get("material") == k)


def boundary(uv, tri):                                                       # 開いた縁の頂点
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1); u, c = np.unique(e, axis=0, return_counts=True); return np.unique(u[c == 1])


def islands(n, tri):                                                         # つながった面ごとの番号
    p = np.arange(n)
    for _ in range(200):
        q = p.copy(); m = p[tri].min(1)
        for k in range(3): np.minimum.at(q, tri[:, k], m)
        q = q[q]
        if (q == p).all(): break
        p = q
    return p


def near(A, B):                                                             # A の各点に、いちばん近い B の番号と距離（升目に分けず、分割して総当たり）
    I = np.empty(len(A), int); D_ = np.empty(len(A))
    for k in range(0, len(A), 1500):
        d = ((A[k:k+1500, None]-B[None])**2).sum(2); i = d.argmin(1); I[k:k+1500] = i; D_[k:k+1500] = np.sqrt(d[np.arange(len(i)), i])
    return I, D_


def fit1(u, v, iso=None):
    """v = k*u + c を、外れた組が混じっていても決める（合う組がいちばん多い直線）。iso を渡すと傾きはその値に固定"""
    g = np.random.default_rng(1); best = (-1, 0, 0)
    for _ in range(3000):
        i, j = g.integers(0, len(u), 2)
        if iso is None:
            if abs(u[i]-u[j]) < .05*np.ptp(u): continue
            k = (v[i]-v[j])/(u[i]-u[j])
        else: k = iso
        c = v[i]-k*u[i]; n = int((np.abs(k*u+c-v) < 2e-4).sum())
        if n > best[0]: best = (n, k, c)
    n, k, c = best; m = np.abs(k*u+c-v) < 3e-4
    if iso is None: k, c = np.polyfit(u[m], v[m], 1)
    else: c = float(np.mean(v[m]-k*u[m]))
    return float(k), float(c), int(m.sum())


def pairs(P1, uv1, P2, uv2):                                                # 同じ位置の頂点の、両方の UV の組（継ぎ目では 1 点に複数）
    d = {}
    for i, q in enumerate(np.round(P2*1e5).astype(int).tolist()): d.setdefault(tuple(q), []).append(i)
    a, b = [], []
    for i, q in enumerate(np.round(P1*1e5).astype(int).tolist()):
        for j in d.get(tuple(q), ()): a.append(uv1[i]); b.append(uv2[j])
    return np.array(a), np.array(b)


def reshape_face(cfg):
    R_ = Glb(os.path.join(ROOT, "blender", "girl-swim", "export", "girl-swim-before-real.vrm"))
    (rm, rs), (_, rl), (_, re_) = R_.prim("X_Skin"), R_.prim("X_Lip"), R_.prim("X_Eye")
    names_r = rm["extras"]["targetNames"]
    def grab(p): return dict(P=R_.acc(p["attributes"]["POSITION"]).astype(float), uv=R_.acc(p["attributes"]["TEXCOORD_0"]).astype(float), t=R_.acc(p["indices"]).reshape(-1, 3).astype(int), M=[R_.acc(q["POSITION"]).astype(float) for q in p["targets"]])
    S_, L_, E_ = grab(rs), grab(rl), grab(re_)
    # 手本の唇の UV は画像いっぱいに広げてある。肌との境目の頂点（同じ位置）から、元の UV へ戻す
    a, c = pairs(L_["P"], L_["uv"], S_["P"], S_["uv"]); X = [fit1(a[:, k], c[:, k]) for k in (0, 1)]; print("lip uv", len(a), [(round(x[0], 4), x[2]) for x in X]); L_["uv"] = np.c_[L_["uv"][:, 0]*X[0][0]+X[0][1], L_["uv"][:, 1]*X[1][0]+X[1][1]]
    n0 = len(S_["P"]); F_ = dict(P=np.r_[S_["P"], L_["P"]], uv=np.r_[S_["uv"], L_["uv"]], t=np.r_[S_["t"], L_["t"]+n0], M=[np.r_[a, b_] for a, b_ in zip(S_["M"], L_["M"])])
    le = E_["P"][E_["P"][:, 0] > 0]; rc = (le.min(0)+le.max(0))/2; sc = EC[0]/rc[0]; T_ = lambda p: (p-[0, rc[1], rc[2]])*sc+[0, EC[1], EC[2]]
    print("scale", round(sc, 3))
    # いまの子の点 → 手本の UV
    mesh = prims("X_Skin")[0][0]; PR = {nm: prims(nm)[0][1] for nm in ("X_Skin", "X_Face", "X_Lips", "X_Eye")}; targ = mesh.get("extras", PR["X_Skin"].get("extras"))["targetNames"]
    D_ = {nm: dict(P=acc(p["attributes"]["POSITION"]).astype(float), uv=acc(p["attributes"]["TEXCOORD_0"]).astype(float), t=acc(p["indices"]).reshape(-1, 3).astype(int), M=[acc(q["POSITION"]).astype(float) for q in p["targets"]]) for nm, p in PR.items()}
    f = D_["X_Face"]; isl = islands(len(f["P"]), f["t"]); ids, cnt = np.unique(isl, return_counts=True); RP = T_(F_["P"]); fuv = np.full_like(f["uv"], 9.0); kk = None; sisl = None; sb = boundary(S_["uv"], S_["t"]); fb = boundary(f["uv"], f["t"])
    for q in ids[np.argsort(-cnt)]:
        m = np.nonzero(isl == q)[0]
        if kk is None:                                                       # 顔の大きな島：体の画像との切れ目の頂点から、倍率と位置を厳密に出す
            a, c = pairs(f["P"][m], f["uv"][m], D_["X_Skin"]["P"], D_["X_Skin"]["uv"]); (k0, c0, m0), (k1, c1, m1) = fit1(a[:, 0], c[:, 0]), fit1(a[:, 1], c[:, 1]); kk = (k0+k1)/2; t0 = np.array([c0, c1]); main = (np.array([k0, k1]), t0)
            fuv[m] = f["uv"][m]*[k0, k1]+t0; print("face island", len(m), "k", round(k0, 5), round(k1, 5), "pairs", len(a), m0, m1)
        elif len(m) > 100:                                                   # 耳など：倍率は同じ。島の縁を手本の縁に重ねる
            if sisl is None: sisl = islands(n0, S_["t"]); scand = [np.nonzero(sisl == z)[0] for z in np.unique(sisl)]; scand = [z for z in scand if len(z) > 25]
            c0 = f["P"][m].mean(0); u = f["uv"][m]; su = np.ptp(u, axis=0); best = None
            for z in scand:
                sv = np.ptp(S_["uv"][z], axis=0); asp = abs(np.log((sv[0]/sv[1])/(su[0]/su[1]))); dz = float(np.linalg.norm(RP[z].mean(0)-c0))
                if asp < .06 and dz < .03 and (best is None or dz < best[0]): best = (dz, z, sv)
            if best is None: print("small island", len(m), "no partner"); continue
            z = best[1]; k_ = best[2]/su; t0 = S_["uv"][z].min(0)-u.min(0)*k_; bu = f["uv"][np.intersect1d(m, fb)]*k_; i, d = near(bu+t0, S_["uv"][np.intersect1d(z, sb)]); e_ = float(np.percentile(d, 80)); print("small island", len(m), "partner", len(z), "k", np.round(k_, 4), "err", round(e_, 5))
            fuv[m] = u*k_+t0
    UV = {"X_Skin": D_["X_Skin"]["uv"], "X_Face": fuv, "X_Lips": D_["X_Lips"]["uv"]*main[0]+main[1], "X_Eye": D_["X_Eye"]["uv"]}
    global FACEUV; FACEUV = fuv
    def look(ref, uv):
        tree = BVHTree.FromPolygons([(x, y, 0) for x, y in ref["uv"]], ref["t"].tolist()); P_ = np.zeros((len(uv), 3)); M_ = np.zeros((len(ref["M"]), len(uv), 3)); dist = np.ones(len(uv))
        for i, (x, y) in enumerate(uv):
            l, n, fi, d = tree.find_nearest((x, y, 0), 0.02)
            if l is None: continue
            t = ref["t"][fi]; a, b_, c = ref["uv"][t]; den = (b_[1]-c[1])*(a[0]-c[0])+(c[0]-b_[0])*(a[1]-c[1])
            if abs(den) < 1e-14: continue
            w0 = ((b_[1]-c[1])*(l.x-c[0])+(c[0]-b_[0])*(l.y-c[1]))/den; w1 = ((c[1]-a[1])*(l.x-c[0])+(a[0]-c[0])*(l.y-c[1]))/den; w = np.array([w0, w1, 1-w0-w1]); P_[i] = w @ ref["P"][t]; dist[i] = d
            for m in range(len(ref["M"])): M_[m, i] = w @ ref["M"][m][t]
        return P_, M_, dist
    # どこをどれだけ寄せるか（目の中心からの位置。単位は目の間隔 3cm を 1 とした K）
    Kc = EC[0]/.030
    def weight(p):
        # 部分ごとに寄せると境目にしわが出る。顔の前全体を同じ割合で寄せ、額の上・首・耳の後ろへ向けて広くぼかす
        x, y, z = np.abs(p[:, 0])/Kc, (p[:, 1]-EC[1])/Kc, (p[:, 2]-EC[2])/Kc
        return cfg["all"]*(1-ss((y-.035)/.055))*ss((y+.150)/.050)*ss((z+cfg["back"]+.045)/.045)
    allP = np.concatenate([D_[n]["P"] for n in ("X_Skin", "X_Face", "X_Lips")]); key = np.unique(np.round(allP*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); nk = key.max()+1; off = {}; o = 0
    for n in ("X_Skin", "X_Face", "X_Lips"): off[n] = o; o += len(D_[n]["P"])
    TRI = np.concatenate([D_[n]["t"]+off[n] for n in off]); KT = key[TRI]; W_ = weight(allP); act = W_ > 1e-3
    uvall = np.concatenate([UV[n] for n in off]); tp = np.zeros_like(allP); tm = np.zeros((len(names_r), len(allP), 3)); dd = np.ones(len(allP)); ia = np.nonzero(act)[0]; tp[ia], tm[:, ia], dd[ia] = look(F_, uvall[ia])
    good = act & (dd < .004); print("verts", int(act.sum()), "matched", int(good.sum()))
    DP = np.where(good[:, None], T_(tp)-allP, 0); far = np.linalg.norm(DP, axis=1) > .03; print("dropped far", int((far & good).sum())); good &= ~far
    ED = np.unique(np.sort(np.concatenate([KT[:, [0, 1]], KT[:, [1, 2]], KT[:, [2, 0]]]), axis=1), axis=0)
    def smooth(v, g, it):                                                     # 頂点の値を、つながりに沿ってならす（対応の取れない点は、まわりから埋める）
        s = np.zeros((nk, v.shape[1])); c = np.zeros(nk); np.add.at(s, key[g], v[g]); np.add.at(c, key[g], 1); has = c > 0; s[has] /= c[has][:, None]; val = has.astype(float)
        for q in range(it):
            a = np.zeros_like(s); n = np.zeros(nk); np.add.at(a, ED[:, 0], s[ED[:, 1]]*val[ED[:, 1], None]); np.add.at(a, ED[:, 1], s[ED[:, 0]]*val[ED[:, 0], None]); np.add.at(n, ED[:, 0], val[ED[:, 1]]); np.add.at(n, ED[:, 1], val[ED[:, 0]])
            m = n > 0; av = np.where(m[:, None], a/np.maximum(n, 1)[:, None], s); s = np.where((val > 0)[:, None], .5*s+.5*av, av); val = np.where((val > 0) | m, 1.0, 0.0)
        return s[key]
    print("move mm by part:", {n: round(float(np.median(np.linalg.norm(DP[off[n]:off[n]+len(D_[n]["P"])][good[off[n]:off[n]+len(D_[n]["P"])]], axis=1))*1000), 1) for n in off}); sm = cfg.get("smooth", 4); 
    for lim in (.004, .002): q = smooth(DP, good, 5); bad = good & (np.linalg.norm(DP-q, axis=1) > lim); good &= ~bad; print("dropped odd", int(bad.sum()))      # まわりと動きがそろわない点（貼り方の継ぎ目で、別の所を拾った点）は使わない
    dsp = smooth(DP, good, sm)*W_[:, None]; newP = allP+dsp
    if cfg.get("jaw"):                                                      # ほお〜えらの横の張り出しを細くする（目の高さより上・口もと・耳・首は動かさない。外へ行くほど強く縮める）
        wd = lambda P_: [round(float(np.abs(P_[(np.abs((P_[:, 1]-EC[1])/Kc-h_) < .006) & (P_[:, 2] > EC[2]-.045), 0]).max()*2000), 1) for h_ in (0, -.03, -.05, -.07)]
        a_ = wd(newP); newP = side_field(newP, cfg["jaw"], cfg["temple"], Kc)(newP)
        dsp = newP-allP; print("cheek width mm", a_, "->", wd(newP))
    # しわを取る：目・小鼻・唇・耳の形は残し、ほお・額・口のまわりの面だけを、縮まないようにならす
    x, y, z = np.abs(newP[:, 0])/Kc, (newP[:, 1]-EC[1])/Kc, (newP[:, 2]-EC[2])/Kc; el = lambda cx, cy, rx, ry: ss((np.sqrt(((x-cx)/rx)**2+((y-cy)/ry)**2)-1)/.35)
    lipk = np.zeros(nk, bool); lipk[key[off["X_Lips"]:]] = True; lp = newP[off["X_Lips"]:]; lc = (lp.min(0)+lp.max(0))/2; lx, ly = np.ptp(lp[:, 0])/2/Kc, np.ptp(lp[:, 1])/2/Kc; cy_ = (lc[1]-EC[1])/Kc
    ms = np.minimum.reduce([el(.030, 0, .0170, .0088), el(0, -.0375, .0150, .0095), el(0, cy_, lx*1.08, ly*1.25), 1-ss((x-.056)/.012)*ss((-z-.030)/.02)*ss((y+.050)/.015), ss((z+.100)/.03)])*np.minimum(1, W_*3)
    kp = np.zeros((nk, 3)); kp[key] = newP; kw = np.ones(nk); np.minimum.at(kw, key, ms); kw[lipk] = 0; bk = np.zeros(nk); np.add.at(bk, ED.ravel(), 1); q0 = kp.copy()
    for it in range(cfg.get("iron", 14)):
        for lam in (.55, -.57):
            a = np.zeros_like(kp); np.add.at(a, ED[:, 0], kp[ED[:, 1]]); np.add.at(a, ED[:, 1], kp[ED[:, 0]]); kp = kp+(lam*kw)[:, None]*(a/np.maximum(bk, 1)[:, None]-kp)
    # 目元のしわ：目の縁のすぐ外から目尻・目の下・まぶたの上まで、もう一段ならす
    kc_ = kp/Kc; er = np.sqrt(((np.abs(kc_[:, 0])-.030)/.0170)**2+((kc_[:, 1]-EC[1]/Kc)/.0088)**2); ew = ss((er-1.02)/.35)*(1-ss((er-2.3)/.8))*(kc_[:, 2] > EC[2]/Kc-.04)*ss((np.abs(kc_[:, 0])-.006)/.006)*kw; q1 = kp.copy()
    for it in range(cfg.get("eye_iron", 60)):
        for lam in (.55, -.565):
            a = np.zeros_like(kp); np.add.at(a, ED[:, 0], kp[ED[:, 1]]); np.add.at(a, ED[:, 1], kp[ED[:, 0]]); kp = kp+(lam*ew)[:, None]*(a/np.maximum(bk, 1)[:, None]-kp)
    print("eye ironed mm", round(float(np.linalg.norm(kp-q1, axis=1).max()*1000), 2))
    # 鼻先：割れて見えるくぼみと角をならして丸くし、低くなった分だけ前へ戻す
    nz_ = np.nonzero((np.abs(kp[:, 0]) < .012*Kc) & (kp[:, 1] < EC[1]-.018*Kc) & (kp[:, 1] > EC[1]-.055*Kc))[0]; tip = kp[nz_[np.argmax(kp[nz_, 2])]].copy(); tip[0] = 0; dn = np.linalg.norm((kp-tip)/Kc, axis=1); nw = 1-ss((dn-.0065)/.0075); near_ = dn < .012; print("nose tip", np.round(tip, 4), "verts", int(near_.sum()), "rough mm before", round(float(np.ptp(kp[dn < .004, 2]) if (dn < .004).any() else 0)*1000, 2))
    for it in range(12):
        a = np.zeros_like(kp); np.add.at(a, ED[:, 0], kp[ED[:, 1]]); np.add.at(a, ED[:, 1], kp[ED[:, 0]]); kp = kp+(.5*nw)[:, None]*(a/np.maximum(bk, 1)[:, None]-kp)
    lost = tip[2]-kp[near_, 2].max(); kp[:, 2] += lost*.9*(1-ss(dn/.014)); print("nose back mm", round(float(lost)*1000, 2))
    newP = kp[key]; dsp = newP-allP; print("ironed: max mm", round(float(np.linalg.norm(kp-q0, axis=1).max()*1000), 2))
    # まぶたの縁の線と、新しい目玉の球（まばたきの作り直しに使う）
    lp_ = next(m_ for m_ in J["meshes"] if m_["name"].startswith("X_LashStrands"))["primitives"][0]; lP = acc(lp_["attributes"]["POSITION"]).astype(float); ia = np.nonzero(W_ > 1e-3)[0]; lP = lP+dsp[ia[near(lP, allP[ia])[0]]]; lid_curve(lash_roots(lP, acc(lp_["indices"]).reshape(-1, 3).astype(int))[0])
    e = D_["X_Eye"]; en = e["P"]+(T_(look(E_, e["uv"])[0])-e["P"])*cfg["all"]; eyes = {}
    for sd in (1, -1): q = en[en[:, 0]*sd > 0]; c = (q.min(0)+q.max(0))/2; r_ = max(np.ptp(q[:, 0]), np.ptp(q[:, 1]))/2; c[2] = q[:, 2].max()-r_; eyes[sd] = (c, r_)
    # 上まぶたの面をならす：元の形にある二重のくぼみを消す（線は画像に 1 本だけ描くので、残すと 2 本に見える）
    ft_ = TRI[(np.abs(newP[TRI][:, :, 1]-EC[1]).max(1) < .05*Kc) & (newP[TRI][:, :, 2].min(1) > EC[2]-.05*Kc)]; tr_ = BVHTree.FromPolygons(newP.tolist(), ft_.tolist()); kz = np.zeros((nk, 3)); kz[key] = newP; dz_ = np.zeros(nk)
    for sd, (lo, hi, cy, cz) in LID.items():
        u = (kz[:, 0]*sd-lo)/(hi-lo); dy = (kz[:, 1]-np.polyval(cy, np.clip(u, 0, 1)))/Kc; c_ = np.nonzero((u > -.15) & (u < 1.15) & (dy > .0008) & (dy < .019) & (kz[:, 2] > EC[2]-.03*Kc))[0]
        fz = np.array([(lambda h: -9. if h is None else h.z)(tr_.ray_cast(Vector((x, y, EC[2]+.2)), Vector((0, 0, -1)))[0]) for x, y, _ in kz[c_]]); c_ = c_[np.abs(fz-kz[c_, 2]) < .0008*Kc]; X_ = np.stack([u[c_]**i*(dy[c_]/.015)**j for i in range(5) for j in range(3)], 1); w_ = np.ones(len(c_))
        for _ in range(4): co = np.linalg.lstsq(X_*w_[:, None], kz[c_, 2]*w_, rcond=None)[0]; rs = kz[c_, 2]-X_ @ co; w_ = 1/(1+(rs/(.0006*Kc))**2)
        dz_[c_] = -rs*ss((dy[c_]-.0008)/.0016)*(1-ss((dy[c_]-.012)/.006))*ss((u[c_]+.12)/.15)*(1-ss((u[c_]-1.0)/.14)); print("lid smoothed", len(c_), "max mm", round(float(np.abs(dz_[c_]).max()*1000), 2))
    newP = newP.copy(); newP[:, 2] += dz_[key]; dsp = newP-allP
    def nrm(p):
        q = np.zeros((nk, 3)); q[key] = p; n = np.cross(q[KT[:, 1]]-q[KT[:, 0]], q[KT[:, 2]]-q[KT[:, 0]]); a = np.zeros((nk, 3)); [np.add.at(a, KT[:, c], n) for c in range(3)]; a /= np.linalg.norm(a, axis=1, keepdims=True)+1e-12; return a[key]
    N0, N1 = nrm(allP), nrm(newP); touched = (np.abs(dsp).max(1) > 1e-6); nb = np.zeros(nk, bool); nb[KT[touched[TRI].any(1)].ravel()] = True; tn = nb[key]
    DM = []                                                                   # 表情の動き
    f4 = np.float32
    for m, tnm in enumerate(targ):
        old = np.concatenate([D_[n]["M"][m] for n in off])
        if tnm in names_r: q = smooth(tm[names_r.index(tnm)]*sc, good, 2); new = old*(1-W_[:, None])+q*W_[:, None]
        else: new = old
        if "blink" in tnm:                                                  # まばたき：額と眉は動かさない／しっかり閉じる／まぶたの上の段（二重の線が 2 本に見える）をならす
            new = close_lid(newP, new, Kc, eyes)
        DM.append((old, new))
    for n in off:
        p = PR[n]; s = slice(off[n], off[n]+len(D_[n]["P"])); A = p["attributes"]; tk = tn[s]
        N = acc(A["NORMAL"]).copy(); N[tk] = N1[s][tk]; A["POSITION"] = add_acc(newP[s].astype(f4), A["POSITION"], True); A["NORMAL"] = add_acc(N.astype(f4), A["NORMAL"])
        for m, q in enumerate(p["targets"]):
            nn = acc(q["NORMAL"]).copy(); nm_ = nrm(newP+DM[m][1]); nn[tk] = (nm_-N1)[s][tk]; q["POSITION"] = add_acc(DM[m][1][s].astype(f4), q["POSITION"], True); q["NORMAL"] = add_acc(nn.astype(f4), q["NORMAL"])
    # 目玉：まぶたと同じ割合で寄せる（1 つの目は 1 つの割合で動かし、丸さを保つ）
    e = D_["X_Eye"]; tp_, _, d_ = look(E_, e["uv"]); we = cfg["all"]; new = e["P"]+(T_(tp_)-e["P"])*we; print("eye match", round(float(np.percentile(d_, 99)), 5), "eye move mm", round(float(np.abs(new-e["P"]).max()*1000), 1))
    PR["X_Eye"]["attributes"]["POSITION"] = add_acc(new.astype(f4), PR["X_Eye"]["attributes"]["POSITION"], True)
    # まつ毛・眉：いちばん近い肌といっしょに動かす / 歯：唇の平均で動かす
    ia = np.nonzero(W_ > 1e-3)[0]
    for m_ in J["meshes"]:
        nm = m_["name"]
        if not nm.startswith(("X_Lash", "X_Brows", "X_Teeth", "X_MouthBag")): continue
        for p in m_["primitives"]:
            A = p["attributes"]; P0 = acc(A["POSITION"]).astype(float)
            if nm.startswith(("X_Teeth", "X_MouthBag")): dv = np.repeat(dsp[off["X_Lips"]:].mean(0)[None], len(P0), 0); i = None; dv[:, 0] += P0[:, 0]*(max(0, .95*lx*Kc/np.abs(P0[:, 0]).max()-1) if nm.startswith("X_Teeth") else 0); print("mouth part", nm, "half width mm", round(float(np.abs(P0[:, 0]).max()*1000), 1), "lips", round(lx*Kc*1000, 1))
            else:
                i, _ = near(P0, allP[ia]); i = ia[i]; dv = dsp[i]
                if nm.startswith("X_Brows"): dv = np.repeat(np.array([dv[P0[:, 0] > 0].mean(0), dv[P0[:, 0] <= 0].mean(0)]), 1, 0)[(P0[:, 0] <= 0).astype(int)]; i = None; bx = np.abs(P0[:, 0])/Kc; dv = dv+np.c_[np.zeros(len(P0)), (cfg["brow"][0]-cfg["brow"][1]*(bx-.030))*Kc, np.zeros(len(P0))]      # 眉を少し上げ、内側の下がりを起こす
            if nm.startswith("X_Brows"):                                    # 眉が額に埋もれないよう、額の面に当てて測り、板のどの所も面の外へ出す（表情で動いたときも）
                bt = acc(p["indices"]).reshape(-1, 3).astype(int); ft = TRI[(np.abs(allP[TRI][:, :, 1]-EC[1]-.025).max(1) < .06) & (allP[TRI][:, :, 2].min(1) > EC[2]-.05)]; bc = np.array([(a, b, 6-a-b) for a in range(7) for b in range(7-a)])/6
                def front(S): t_ = BVHTree.FromPolygons(S.tolist(), ft.tolist()); return lambda q: np.array([(lambda h_: h_[0].z if h_[0] is not None else -9.)(t_.ray_cast(Vector((a, b, EC[2]+.2)), Vector((0, 0, -1)))) for a, b, _ in q])
                # 眉の長さ：目（上まつ毛の幅）より長く。目頭の少し内側から、目尻の外まで
                lsh = np.abs(np.concatenate([acc(k_["attributes"]["POSITION"]) for y_ in J["meshes"] if y_["name"].startswith("X_Lash") and not y_["name"].startswith("X_LashLower") for k_ in y_["primitives"]])[:, 0]); b0_ = np.abs((P0+dv)[:, 0]); i0, i1 = b0_.min(), b0_.max(); t0_, t1_ = cfg["brow_in"]*Kc if cfg.get("brow_in") else min(i0, lsh.min()-.0015*Kc), max(i1, lsh.max()+cfg.get("brow_out", .0045)*Kc)
                nx_ = t0_+(b0_-i0)/(i1-i0)*(t1_-t0_); dv = dv.copy(); dv[:, 0] = np.sign(P0[:, 0])*nx_-P0[:, 0]
                ub_ = (b0_-i0)/(i1-i0); yy = (P0+dv)[:, 1]; cc = np.polyval(np.polyfit(ub_, yy, 3), ub_); dv[:, 1] += np.mean(cc)-cc+(2.6e-3*np.sin(np.pi*.95*ub_**1.15)+1.1e-3*(1-ub_)-1.9e-3)*Kc      # 眉の形：眉頭は低く、外から 3 分の 1 の所が山、眉尻は眉頭と同じ高さ（外へ下がると困り顔に見える）
                print("brow x mm", np.round(np.array([i0, i1, lsh.min(), lsh.max(), t0_, t1_])*1000, 1))
                def clear(q, S):
                    gap_ = float(.0007); g = front(S); q = q.copy(); q[:, 2] = np.maximum(q[:, 2], g(q)+gap_)
                    for _ in range(8):
                        sp = np.einsum("kc,tcx->tkx", bc, q[bt]); sk = (g(sp.reshape(-1, 3)).reshape(sp.shape[:2])+gap_*.8-sp[:, :, 2]).max(1); up = np.zeros(len(q)); [np.maximum.at(up, bt[:, c], np.maximum(sk, 0)) for c in range(3)]
                        if up.max() < 5e-5: break
                        q[:, 2] += up
                    return q
                of = np.clip(P0[:, 2]-front(allP)(P0), .0007, .0018); q0_ = P0+dv; q0_[:, 2] = front(newP)(q0_)+of; q0_ = clear(q0_, newP); dv = q0_-P0; lift = 0
                tns = m_.get("extras", p.get("extras"))["targetNames"]
                for q, tnm in zip(p["targets"], tns):
                    d0 = acc(q["POSITION"]).astype(float)*(0 if "blink" in tnm else 1); d0[:, 1] *= np.where(d0[:, 1] > 0, cfg.get("brow_up", .5), 1); S = newP+DM[targ.index(tnm)][1] if tnm in targ else newP
                    if "blink" not in tnm and np.abs(d0).max() < 1e-6 and np.abs(S-newP)[ft.ravel()].max() < 1e-5: continue
                    d1 = clear(q0_+d0, S)-q0_ if cfg.get("brow_up", .5) or tnm not in ("happy", "exp-happy", "surprised", "exp-surprised") else np.zeros_like(d0); lift = max(lift, float(np.abs(d1-d0).max())); q["POSITION"] = add_acc(d1.astype(f4), q["POSITION"], True)
                print("brows", nm, "z move mm", np.round([dv[:, 2].min()*1000, dv[:, 2].max()*1000], 1), "morph lift mm", round(lift*1000, 1))
            A["POSITION"] = add_acc((P0+dv).astype(f4), A["POSITION"], True)
            if i is not None:
                tns = m_.get("extras", p.get("extras"))["targetNames"]
                for q, tnm in zip(p["targets"], tns):
                    if tnm in targ: o_, n_ = DM[targ.index(tnm)]; q["POSITION"] = add_acc((acc(q["POSITION"])+(n_-o_)[i]).astype(f4), q["POSITION"], True)
            if nm.startswith("X_LashLower"): p["indices"] = add_acc(np.zeros(3, DT[J["accessors"][p["indices"]]["componentType"]]), p["indices"])      # 下まつ毛は、点々の汚れに見えるので描かない
    new_lashes(Kc)
    print("face reshaped: max mm", round(float(np.linalg.norm(dsp, axis=1).max()*1000), 1))


FACEUV = None                                                              # 顔の画像の貼り方を、手本（体の画像）の貼り方に直したもの
LOW = {}
LID = {}                                                                   # まぶたの縁の線（二重の線を描くのに使う）


def crease(p, K):
    """二重の線：まぶたの縁に沿った 1 本のなめらかな線。戻り値は、線の濃さ（0〜1）"""
    out = np.zeros(len(p))
    for sd, (lo, hi, cy, _) in LID.items():
        u = (p[:, 0]*sd-lo)/(hi-lo); uc = np.clip(u, 0, 1.06); wd = .62e-3*K; off = (1.5+2.7*np.sin(np.pi*np.clip(uc*.60+.04, 0, 1)))*1e-3*K; d = p[:, 1]-(np.polyval(cy, np.clip(uc, 0, 1))-.0012*K*np.clip(uc-1, 0, 1)/.06+off)
        out = np.maximum(out, np.exp(-(d/wd)**2)*ss((u-.04)/.22)*(1-ss((u-.96)/.12))*(p[:, 2] > EC[2]-.02*K))
    return out


def side_field(S, jaw, temple, K):
    """顔の横を細くする場。ほお〜えら（jaw）と、目の横（temple）。耳は形を保ってまとめて内へ寄せ、少し寝かせる。S：肌の点"""
    def raw(q):
        y, z = (q[:, 1]-EC[1])/K, (q[:, 2]-EC[2])/K; ax = np.abs(q[:, 0]); s_ = np.zeros(len(q))
        for a_, x0, k_, w in ((jaw, .024, .006, (1-ss((y+.040)/.036))*ss((y+.135)/.050)*ss((z+.085)/.045)), (temple, *CFG.get("bend", (.046, .004)), ss((y+.045)/.040)*(1-ss((y-.022)/.040))*ss((z+.090)/.045))): d = np.maximum(ax-s_-x0*K, 0); s_ = s_+a_*w*d*d/(d+k_*(K if k_ == 0 else 1))
        return s_
    y, z, ax = (S[:, 1]-EC[1])/K, (S[:, 2]-EC[2])/K, np.abs(S[:, 0]); b = (y > -.05) & (y < .045) & (z > -.13) & (z < -.03); eb = CFG.get("earc"); t = b & (ax > ax[b].max()-.011*K); cy, cz = eb or ((y[t].min()+y[t].max())/2, (z[t].min()+z[t].max())/2+.004)
    mk = lambda q: 1-ss((np.sqrt((((q[:, 1]-EC[1])/K-cy)/.037)**2+(((q[:, 2]-EC[2])/K-cz)/.026)**2)-1)/.5)
    m = mk(S)*b; ring = b & (m > .05) & (m < .6) & (ax > .055*K); se = float(np.percentile(raw(S[ring]), 60)); xb = float(np.median(ax[ring])-se); print("ear center", round(float(cy), 3), round(float(cz), 3), "shift mm", round(se*1000, 1), "base", round(xb*1000, 1), "out", round(float(ax[b].max()*1000), 1))
    def f(q):
        m = mk(q); ax = np.abs(q[:, 0]); x = ax-(raw(q)*(1-m)+se*m); x = x-m*CFG.get("tuck", .38)*np.maximum(x-xb, 0); o = q.copy(); o[:, 0] = np.sign(q[:, 0])*np.where(ax > .045*K, x, ax-raw(q)); return o
    return f

def shape_ear(K, lift, relief):
    """耳を元の丸い形のまま張り出させ、頬から耳の付け根までを 1 枚のなめらかな面に張り直す（すじ・しわを消す）。lift：耳の縁を外へ出す量 m、relief：耳の凹凸の倍率"""
    PS = [p for q in CFG["skin"] for _, p in prims(q)]; P = [acc(p["attributes"]["POSITION"]).astype(float) for p in PS]; o = np.r_[0, np.cumsum([len(x) for x in P])]; A_ = np.concatenate(P); N0 = np.concatenate([acc(p["attributes"]["NORMAL"]) for p in PS]).astype(float)
    T = np.concatenate([acc(p["indices"]).reshape(-1, 3).astype(int)+o[i] for i, p in enumerate(PS)]); ky = np.unique(np.round(A_*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); kt = ky[T]
    y, z, ax = (A_[:, 1]-EC[1])/K, (A_[:, 2]-EC[2])/K, np.abs(A_[:, 0]); b = (y > -.05) & (y < .045) & (z > -.13) & (z < -.03); new = A_.copy()
    eb = CFG.get("earc"); t = b & (ax > ax[b].max()-.011*K); cy, cz = eb or ((y[t].min()+y[t].max())/2, (z[t].min()+z[t].max())/2+.004); r_ear = np.hypot((y-cy)/.030, (z-cz)/.021)
    win = lambda e: ss((z-cz+.050+e)/.018)*(1-ss((z-cz-.046-e)/.020))*ss((y-cy+.066+e)/.022)*(1-ss((y-cy-.058-e)/.026))*(ax > .035*K)
    if eb: r_ear = np.hypot((y-cy)/.030, (z-cz)/.021); win = lambda e: ss((z-cz+.062+e)/.020)*(1-ss((z-cz-.034-e)/.020))*ss((y-cy+.066+e)/.022)*(1-ss((y-cy-.072-e)/.018))*(ax > .035*K)      # 耳の位置を指定した子：耳の上の引きつれまで含めて張り直す
    m = win(0.)
    U = lambda a, b_: (lambda d2: .5*d2*np.log(d2+1e-12))(((a[:, None]-b_[None])**2).sum(2)); q2 = np.stack([y-cy, z-cz], 1)/.05
    for sd in (1, -1):
        k = (A_[:, 0]*sd > 0) & (m > 0); g = np.nonzero((A_[:, 0]*sd > 0) & (win(.008) > .02) & (r_ear > 1.22))[0]; g = g[np.unique(np.round(q2[g]*22).astype(int), axis=0, return_index=True)[1]]      # 面の手本：耳を除いた、まわりの肌（ほぼ等間隔に間引く）
        Q = q2[g]; n_ = len(g); Z = np.c_[np.ones(n_), Q]; w = np.ones(n_)
        for _ in range(5):                                                      # なめらかな板を当てはめる。しわ（面から外れた点）は軽く見る
            M_ = np.zeros((n_+3, n_+3)); M_[:n_, :n_] = U(Q, Q)+np.diag(CFG.get("earplate", 2.5)/w); M_[:n_, n_:] = Z; M_[n_:, :n_] = Z.T; so = np.linalg.solve(M_, np.r_[ax[g], 0, 0, 0]); e = ax[g]-(U(Q, Q) @ so[:n_]+Z @ so[n_:]); w = np.maximum(1/(1+(e/(.0020*K))**2), .02)
        S = U(q2[k], Q) @ so[:n_]+np.c_[np.ones(k.sum()), q2[k]] @ so[n_:]; h = ax[k]-S; inn = (1-ss((r_ear[k]-.98)/.22))*(1-ss((z[k]-cz-.010)/.007)); h = np.where(h < 0, h*(1-ss((z[k]-cz-.002)/.007)), h); d = np.clip(cz+.014-z[k], 0, .05)
        ear = inn*ss((h/K-.0004)/.0026); x = S+inn*h*np.where(h > 0, relief, 1)+ear*lift*K*ss(d/.024)
        if eb:                                                                  # 耳の形はそのまま。前の縁だけを、頬の面の高さまでなだらかに下ろす（耳たぶは残す）
            h = ax[k]-S; yy = y[k]-cy; zf = np.interp(yy, [-.026, 0, .017, .029], [.014, .018, .014, .008]); lb = 1-ss((yy+.018)/.010); w_ = ss((zf-(z[k]-cz))/(.013-.007*lb)); inn = 1-ss((r_ear[k]-1.02)/.18); x = S+inn*w_*(h*np.where(h > 0, relief, 1)+lift*K*ss((zf-(z[k]-cz))/.030))
        new[k, 0] = sd*(ax[k]*(1-m[k])+x*m[k])
        print("ear", sd, "plate pts", n_, "residual mm", np.round(np.percentile(np.abs(e), [50, 90, 99])*1000, 2), "relief mm", round(float(h[inn > .5].min()*1000), 1), round(float(h[inn > .5].max()*1000), 1), "->", round(float((x-S)[inn > .5].max()*1000), 1))
    n = np.cross(new[T[:, 1]]-new[T[:, 0]], new[T[:, 2]]-new[T[:, 0]]); a = np.zeros((ky.max()+1, 3)); [np.add.at(a, kt[:, c], n) for c in range(3)]; a /= np.linalg.norm(a, axis=1, keepdims=True)+1e-12; mw = ss(m*3)[:, None]; N1 = N0*(1-mw)+a[ky]*mw; N1 /= np.linalg.norm(N1, axis=1, keepdims=True)+1e-12
    for i, p in enumerate(PS):
        s_ = slice(o[i], o[i+1])
        if (m[s_] > 0).any(): p["attributes"]["POSITION"] = add_acc(new[s_].astype(np.float32), p["attributes"]["POSITION"], True); p["attributes"]["NORMAL"] = add_acc(N1[s_].astype(np.float32), p["attributes"]["NORMAL"])
def slim_sides(jaw, temple):
    """顔の横の張り出しだけを細くする（顔の作り直しをしない子用）。肌・唇・眉を同じ場で動かす"""
    K_ = EC[0]/.030; seen_ = set(); fld = side_field(np.concatenate([acc(p["attributes"]["POSITION"]) for _, p in prims("X_Skin")]).astype(float), jaw, temple, K_)
    for m_ in J["meshes"]:
        for p in m_["primitives"]:
            if J["materials"][p["material"]]["name"] not in ("X_Skin", "X_Lip", "Brow", "X_Brows_M", "X_Lash"): continue
            A = p["attributes"]
            if A["POSITION"] in seen_: continue
            q = fld(acc(A["POSITION"]).astype(float))
            A["POSITION"] = add_acc(q.astype(np.float32), A["POSITION"], True); seen_.add(A["POSITION"])


def smooth_corner(Kc, rim=.0006, it=60):
    """目尻のしわを取る：目尻のすぐ外の折れ目を、形と表情の動きの両方でならす"""
    PS = [p for q in CFG["skin"] for _, p in prims(q)]; P = [acc(p["attributes"]["POSITION"]).astype(float) for p in PS]; o = np.r_[0, np.cumsum([len(x) for x in P])]; al = np.concatenate(P); T = np.concatenate([acc(p["indices"]).reshape(-1, 3).astype(int)+o[i] for i, p in enumerate(PS)]); ky = np.unique(np.round(al*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); nk = ky.max()+1; kt = ky[T]
    E_ = np.unique(np.sort(np.concatenate([kt[:, [0, 1]], kt[:, [1, 2]], kt[:, [2, 0]]]), axis=1), axis=0); W = np.zeros((nk, 3)); W[ky] = al; wt = np.zeros(nk)
    for sd, (lo, hi, cy, cz) in LID.items(): c = np.array([hi, np.polyval(cy, 1.)-.001*Kc]); ax = W[:, 0]*sd; r_ = np.hypot(ax-c[0]-.004*Kc, W[:, 1]-c[1])/Kc; wt = np.maximum(wt, ss((ax-c[0]-rim*Kc)/(.0022*Kc))*(1-ss((r_-.012)/.010))*(W[:, 2] > EC[2]-.045*Kc))
    E_ = E_[(wt[E_] > 0).any(1)]; cn = np.zeros(nk); np.add.at(cn, E_.ravel(), 1)
    def lap(v, it):
        for _ in range(it): a = np.zeros_like(v); np.add.at(a, E_[:, 0], v[E_[:, 1]]); np.add.at(a, E_[:, 1], v[E_[:, 0]]); v = v+(.5*wt)[:, None]*(a/np.maximum(cn, 1)[:, None]-v)
        return v
    def nr(w): n = np.cross(w[kt[:, 1]]-w[kt[:, 0]], w[kt[:, 2]]-w[kt[:, 0]]); a = np.zeros_like(w); [np.add.at(a, kt[:, c], n) for c in range(3)]; return a/(np.linalg.norm(a, axis=1, keepdims=True)+1e-12)
    W1 = lap(W.copy(), it); N1 = nr(W1); hit = np.zeros(nk, bool); hit[E_[(wt[E_] > 0).any(1)].ravel()] = True; f4 = np.float32
    for i, p in enumerate(PS):
        k = ky[o[i]:o[i+1]]; m = hit[k]; A = p["attributes"]; Q = P[i].copy(); Q[m] = W1[k][m]; N = acc(A["NORMAL"]).copy(); N[m] = N1[k][m]; A["POSITION"], A["NORMAL"] = add_acc(Q.astype(f4), A["POSITION"], True), add_acc(N.astype(f4), A["NORMAL"])
    for t in range(len(PS[0]["targets"])):
        D = np.zeros((nk, 3)); ds = [acc(p["targets"][t]["POSITION"]).astype(float) for p in PS]; D[ky] = np.concatenate(ds)
        if np.abs(D[hit]).max() < 1e-6: continue
        D1 = lap(D.copy(), it*2//3); dn = nr(W1+D1)-N1
        for i, p in enumerate(PS): k = ky[o[i]:o[i+1]]; m = hit[k]; q = p["targets"][t]; a = ds[i]; a[m] = D1[k][m]; b = acc(q["NORMAL"]).copy(); b[m] = dn[k][m]; q["POSITION"], q["NORMAL"] = add_acc(a.astype(f4), q["POSITION"], True), add_acc(b.astype(f4), q["NORMAL"])
    print("corner smoothed: max mm", round(float(np.linalg.norm(W1-W, axis=1).max()*1000), 2), "verts", int(hit.sum()))


def put_skin(PS, of_, k_t, Q, N):
    """つないで計算した肌の位置と法線を、部品ごとに書き戻す（k_t：表情の番号。None なら形）"""
    for p, a, b in zip(PS, of_[:-1], of_[1:]): A = p["attributes"] if k_t is None else p["targets"][k_t]; A["POSITION"], A["NORMAL"] = add_acc(Q[a:b].astype(np.float32), A["POSITION"], True), add_acc(N[a:b].astype(np.float32), A["NORMAL"])


def iron_plate(K):
    """目の下・目尻の外・眉間と、口のまわりの肌を、なめらかな面（薄板）に張り直す。まぶたの縁・唇・鼻は動かさない。
    折り畳まれた所も同じ面に乗せ、法線も面から取るので、しわとして見えなくなる。表情で動いた形も、同じように張り直す"""
    PS = [prims(q)[0][1] for q in CFG["skin"]]; of_ = np.r_[0, np.cumsum([J["accessors"][p["attributes"]["POSITION"]]["count"] for p in PS])]; P = np.concatenate([acc(p["attributes"]["POSITION"]) for p in PS]).astype(float); T = np.concatenate([acc(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(PS, of_)]); N0 = np.concatenate([acc(p["attributes"]["NORMAL"]) for p in PS]).astype(float)
    LP = np.concatenate([acc(p["attributes"]["POSITION"]) for q in CFG["lips"] for _, p in prims(q)]).astype(float); lx, ly = np.abs(LP[:, 0]).max(), (LP[:, 1].min()+LP[:, 1].max())/2; ft = T[(np.abs(P[T][:, :, 1]-EC[1]+.03*K).max(1) < .11*K) & (P[T][:, :, 2].min(1) > EC[2]-.06*K)]
    def front(S, q): t = BVHTree.FromPolygons(S.tolist(), ft.tolist()); return np.array([(lambda h: -9. if h is None else h.z)(t.ray_cast(Vector((a, b, EC[2]+.2)), Vector((0, 0, -1)))[0]) for a, b, _ in q])
    x, y = np.abs(P[:, 0])/K, (P[:, 1]-EC[1])/K; vis = np.zeros(len(P), bool); c = np.nonzero((x < .075) & (y > -.10) & (y < .045) & (P[:, 2] > EC[2]-.05*K))[0]; fr = np.full(len(P), 9.); fr[c] = front(P, P[c])-P[c, 2]; vis[c] = fr[c] < .0022*K
    lo, hi, cy, _ = LID[1]; lo, hi = lo/K, hi/K; uu = np.clip((x-lo)/(hi-lo), 0, 1); yu = (np.polyval(cy, uu)-EC[1])/K; global lower_rim_f; lower_rim_f = lower_rim(P, T, K); yl = lower_rim_f(x); de = np.hypot(np.maximum(np.maximum(lo-x, x-hi), 0), np.maximum(np.maximum(y-yu, yl-y), 0)); under = (y < yl) | (x > hi+.0004)
    dl = np.full(len(P), 1.); c = np.nonzero((x < .055) & (np.abs(P[:, 1]-ly) < .035*K))[0]; dl[c] = near(P[c][:, :2], LP[:, :2])[1]/K
    off = .0011*K*((fr > .00025*K) & (fr < .007*K))*ss((x-hi+.004)/.002)*(y > yu-.010)*(y < .010)*(x < hi+.016); under &= True; vis |= off > 0; top = off == 0      # 目尻の外で折り重なった面：表の面のすぐ裏へ沈めて、切れ端が見えないようにする
    th = np.arctan2((LP[:, 1]-ly)/.35, LP[:, 0]); rr = np.hypot(LP[:, 0]/lx, (LP[:, 1]-ly)/np.ptp(LP[:, 1])*2); tb = np.floor((th+np.pi)/(2*np.pi)*90).astype(int); li = np.array([(lambda k: k[np.argmax(rr[k])])(np.nonzero(tb == b)[0]) for b in np.unique(tb)])      # 唇の外周の点：口のまわりの面を、ここへつなぐ
    pa = np.arctan2((P[:, 1]-ly)/.35, P[:, 0]); od = np.argsort(np.arctan2((LP[li, 1]-ly)/.35, LP[li, 0])); lt_, lr_ = np.arctan2((LP[li, 1]-ly)/.35, LP[li, 0])[od], rr[li][od]; behind = np.hypot(P[:, 0]/lx, (P[:, 1]-ly)/np.ptp(LP[:, 1])*2) < np.interp(pa, lt_, lr_, period=2*np.pi)*.995-.002      # 唇の裏に隠れた肌は動かさない（動かすと唇を突き抜ける）
    li = li[np.abs(LP[li, 0]) < .94*lx]                                        # 口角はくぼんでいるので、手本にしない（まわりの面をそのまま通す）
    nose = lambda e: ss((np.hypot(x/(.0165+e), (y+.030)/(.0078+e))-1)/.30)
    W = {}                                                                      # 張り直す範囲（0〜1）と、手本にする点
    for sd in (1, -1):
        s_ = P[:, 0]*sd > 0; box = lambda e: ss((x-.0045+e)/.006)*(1-ss((x-.062-e)/.014))*ss((y+.050+e)/.016)*(1-ss((y-.010-e)/.010)); W["eye%+d" % sd] = (s_*box(0)*ss((de-.0006)/.0012)*under*nose(0), s_ & (box(.006) > .02) & (de > .0004) & under & (nose(0) > .3), CFG["iron"][0])
    yb = np.where(x < lo, np.maximum(yu, .001), yu); bu = lambda e: ss((x-.006+e)/.007)*(1-ss((x-.046-e)/.012))*ss((y-yb-.0022+.4*e)/.0045)*(1-ss((y-.028-e)/.012))
    bx = lambda e: (1-ss((x-.012-e)/.007))*ss((y-.001+e)/.007)*(1-ss((y-.030-e)/.010)); W["brow"] = (bx(0), (bx(.007) > .02), CFG["iron"][1])
    if len(CFG["iron"]) > 3: W["lids"] = (np.maximum(bx(0), bu(0)), ((bx(.007) > .02) & ((x < lo) | (y > yb+.0012))) | ((bu(.006) > .02) & (y > yb+.0012)), CFG["iron"][3])      # 左右のまぶたの上と眉間を 1 枚の面にする（別々に張ると、眉頭の下に縦のつなぎ目が出る）
    bm = lambda e: (1-ss((x-.040-e)/.012))*ss((P[:, 1]/K-ly/K+.026+e)/.010)*(1-ss((P[:, 1]/K-ly/K-.020-e)/.010)); W["mouth"] = (bm(0)*ss(dl/(.0009+.0016*ss((x*K/lx-.86)/.12)))*nose(0)*~behind, (bm(.006) > .02) & (dl > .0030) & (nose(0) > .3), CFG["iron"][2])
    U = lambda a, b: (lambda d2: .5*d2*np.log(d2+1e-12))(((a[:, None]-b[None])**2).sum(2))
    dU = lambda a, b: (lambda d: d*(np.log((d**2).sum(2)+1e-12)+1)[:, :, None])(a[:, None]-b[None])
    pin = ((de > .0003) & (de < .0010) & (x < lo+.88*(hi-lo)) & (x > lo+.14*(hi-lo)))      # まぶたの縁のすぐ外：面をここへぴったりつなぐ
    def fit(C, V, lam, sig=None, pn=None):                                              # C：平面の位置、V：値。sig を渡すと、面から外れた点（しわ）を軽く見る
        n = len(C); Z = np.c_[np.ones(n), C]; w = np.ones(n)
        for _ in range(5 if sig else 1): M_ = np.zeros((n+3, n+3)); M_[:n, :n] = U(C, C)+np.diag(lam/w); M_[:n, n:] = Z; M_[n:, :n] = Z.T; so = np.linalg.solve(M_, np.r_[V, np.zeros((3, V.shape[1]))]); e = np.abs(V-U(C, C) @ so[:n]-Z @ so[n:])[:, 0]; w = np.where(pn, 6., np.maximum(1/(1+(e/(sig or 1))**2), .03)) if pn is not None else np.maximum(1/(1+(e/(sig or 1))**2), .03)
        return so[:n], so[n:], e
    L = .03*K; ctr = np.array([0, EC[1]-.03*K]); pl = {}
    for k, (m, src, lam) in [q for q in W.items() if q[1][2] is not None]:      # 強さが None の所は張り直さない
        m = m*vis; i = np.nonzero((m > 1e-3) | ((dl < .0009) & vis & ~behind & (k == "mouth")))[0]; g = np.nonzero(src & vis & top)[0]; g = g[np.unique(np.round(P[g, :2]/(.0014*K)).astype(int), axis=0, return_index=True)[1]]; pl[k] = (i, g, m[i][:, None], lam); print("iron", k, "verts", len(i), "from", len(g))
    def iron(S, N, D=None, LD=0., nm=""):                                                    # S：形、N：法線。D：表情の動き（横と縦の動きもならす）
        S, N = S.copy(), N.copy(); mx = 0
        for k, (i, g, m, lam) in pl.items():
            if k == ("lids" if "blink" in nm else "brow" if "lids" in pl else ""): continue      # まばたきのまぶたは、別に作った動きのまま（眉間だけ張り直す）
            if D is not None:
                if np.abs(D[i]).max() < 1e-5: continue
                C, V, pn = (P[g, :2]-ctr)/L, D[g, :2]*1e3, pin[g]
                if k == "mouth": C, V, pn = np.r_[C, (LP[li, :2]-ctr)/L], np.r_[V, LD[li, :2]*1e3], np.r_[pn, np.ones(len(li), bool)]
                a, b, _ = fit(C, V, lam*.5, None, pn); q = (P[i, :2]-ctr)/L; S[i, :2] += m*((U(q, C) @ a+np.c_[np.ones(len(i)), q] @ b)*1e-3-D[i, :2])
            X_, pn = S[g], pin[g]
            if k == "mouth": X_, pn = np.r_[X_, (LP+LD)[li]], np.r_[pn, np.ones(len(li), bool)]
            C = (X_[:, :2]-ctr)/L; C = C+np.random.default_rng(3).normal(0, 1e-5, C.shape); a, b, e = fit(C, X_[:, 2:]*1e3, lam, .5*K, pn); q = (S[i, :2]-ctr)/L; z = (U(q, C) @ a+np.c_[np.ones(len(i)), q] @ b)*1e-3-off[i][:, None]; d = np.stack([(dU(q, C)[:, :, h] @ a)[:, 0]+b[1+h, 0] for h in (0, 1)], 1)*1e-3/L; n = np.c_[-d, np.ones(len(i))]; n /= np.linalg.norm(n, axis=1, keepdims=True)
            mx = max(mx, float(np.abs(m*(z-S[i, 2:])).max())); S[i, 2:] += m*(z-S[i, 2:]); v = np.maximum(ss(m*1.6), ((dl[i] < .0009)*~behind[i]*nose(0)[i]*(k == "mouth"))[:, None]); N[i] = N[i]*(1-v)+n*v; N[i] /= np.linalg.norm(N[i], axis=1, keepdims=True)
        return S, N, mx
    m0_, p0_ = prims(CFG["skin"][0])[0]; tn_ = m0_.get("extras", p0_.get("extras"))["targetNames"]; Q, NQ, mx = iron(P, N0); log = [round(mx*1000, 1)]
    for t in range(len(PS[0]["targets"])):
        D = np.concatenate([acc(p["targets"][t]["POSITION"]) for p in PS]).astype(float); B = np.concatenate([acc(p["targets"][t]["NORMAL"]) for p in PS]).astype(float)
        if np.abs(D[np.concatenate([q[0] for q in pl.values()])]).max() < 1e-5: continue
        LD = np.concatenate([acc(p["targets"][t]["POSITION"]) for q in CFG["lips"] for _, p in prims(q)]).astype(float); S, NS, mx = iron(Q+D, NQ+B, D, LD, tn_[t]); log.append(round(mx*1000, 1)); put_skin(PS, of_, t, S-Q, NS-NQ)
    for p, a, b in zip(PS, of_[:-1], of_[1:]):                                 # 沈めた裏の面どうしの三角形は描かない（目尻に細かい白い点が出るため）
        t_ = acc(p["indices"]).reshape(-1, 3); k = ~(off[a:b][t_.astype(int)] > 0).all(1); p["indices"] = add_acc(np.ascontiguousarray(t_[k]).reshape(-1, *([1] if acc(p["indices"]).ndim == 2 else [])), p["indices"]); print("ironed: hidden tris removed", int((~k).sum()))
    put_skin(PS, of_, None, Q, NQ); print("ironed plates: max mm", log)
    TD = [np.concatenate([acc(p["targets"][t]["POSITION"]) for p in PS]).astype(float) for t in range(len(PS[0]["targets"]))]; bc = np.array([(a, b, 6-a-b) for a in range(7) for b in range(7-a)])/6
    if len(CFG["iron"]) > 3: unfold(PS, of_, Q, TD, hi, K)
    for m_ in J["meshes"]:                                                     # 眉：張り直した額の面に、同じ高さで置き直す（板のどの所も面の外へ。表情で動いたときも）
        for p in m_["primitives"]:
            if J["materials"][p["material"]]["name"] not in ("X_Brows_M", "Brow"): continue
            A = p["attributes"]; q0 = acc(A["POSITION"]).astype(float); bt = acc(p["indices"]).reshape(-1, 3).astype(int)
            def seat(S, q):
                t = BVHTree.FromPolygons(S.tolist(), ft.tolist()); g = lambda v: np.array([(lambda h: -9. if h is None else h.z)(t.ray_cast(Vector((a, b, EC[2]+.2)), Vector((0, 0, -1)))[0]) for a, b, _ in v]); q = q.copy(); q[:, 2] = g(q)+.0009*K
                for _ in range(8):
                    sp = np.einsum("kc,tcx->tkx", bc, q[bt]); sk = (g(sp.reshape(-1, 3)).reshape(sp.shape[:2])+.0006*K-sp[:, :, 2]).max(1); up = np.zeros(len(q)); [np.maximum.at(up, bt[:, h], np.maximum(sk, 0)) for h in range(3)]
                    if up.max() < 5e-5: break
                    q[:, 2] += up
                return q
            q1 = seat(Q, q0); A["POSITION"] = add_acc(q1.astype(np.float32), A["POSITION"], True); print("brow seat mm", np.round([(q1-q0)[:, 2].min()*1000, (q1-q0)[:, 2].max()*1000], 1))
            for t, q in enumerate(p["targets"]):
                d = acc(q["POSITION"]).astype(float)
                if np.abs(d).max() < 1e-6 and np.abs(TD[t][ft.ravel()]).max() < 1e-5: continue
                q["POSITION"] = add_acc((seat(Q+TD[t], q0+d)-q1).astype(np.float32), q["POSITION"], True)


def lower_rim(P, T, K):
    """下まぶたの縁の線を、正面から目玉が見える範囲の下端として測る。戻り値：横の位置（K で割った値、左右共通）→ 目の中心からの高さ"""
    ep = prims("X_Eye")[0][1]; EY = acc(ep["attributes"]["POSITION"]).astype(float); te, ts = BVHTree.FromPolygons(EY.tolist(), acc(ep["indices"]).reshape(-1, 3).astype(int).tolist()), BVHTree.FromPolygons(P.tolist(), T.tolist())
    hz = lambda t, a, b: (lambda h: -9. if h is None else h.z)(t.ray_cast(Vector((a, b, EC[2]+.2)), Vector((0, 0, -1)))[0]); lo, hi, cy, _ = LID[1]; r = []
    for sd in (1, -1):
        for a in np.linspace(lo, hi, 40):
            for b in np.arange(EC[1]-.012*K, EC[1]+.004*K, .0002*K):
                if hz(te, a*sd, b) > hz(ts, a*sd, b): r.append((a, b)); break
    r = np.array(r); ends = np.array([[lo, np.polyval(cy, 0.)]]*4+[[hi, np.polyval(cy, 1.)-.0006*K]]*4); q = np.r_[r, ends]; k = np.ones(len(q), bool); u = (q[:, 0]-lo)/(hi-lo)
    for _ in range(3): co = np.polyfit(u[k], q[k, 1], 5); e = np.abs(np.polyval(co, u)-q[:, 1]); k = e <= max(np.percentile(e, 90), 2e-4*K)
    print("lower rim pts", len(r), "fit err mm", round(float(np.percentile(e, 90)*1000), 2), "mid mm", round(float((np.polyval(co, .5)-EC[1])*1000), 1)); return lambda x: (np.polyval(co, np.clip((x*K-lo)/(hi-lo), 0, 1))-EC[1])/K

def flat_corner(Kc):
    """下まぶたと目尻を張り直す。貼り方（UV）の上では、面が目の切れ込みを中心に輪になって並んでいるので、縁をなめらかな曲線に決め、外側の動かさない肌まで、薄板の補間でつなぐ。
    元の形の、縁のでこぼこ・目尻の外で畳み込まれた面（しわ）は使わない。表情の動きも同じ式で張り直す。数字は、目の中心からの mm（Kc 倍して使う）"""
    PS = [prims(q)[0][1] for q in CFG["skin"]]; of_ = np.r_[0, np.cumsum([J["accessors"][p["attributes"]["POSITION"]]["count"] for p in PS])]; P = np.concatenate([acc(p["attributes"]["POSITION"]) for p in PS]).astype(float); uv = np.concatenate([FACEUV if q == "X_Face" else acc(p["attributes"]["TEXCOORD_0"]).astype(float) for q, p in zip(CFG["skin"], PS)]); T = np.concatenate([acc(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(PS, of_)]); V0, V1 = .4745, .4945       # 切れ込みの、目尻の端と目頭の端
    ce = lambda v: np.interp(v, [.4745, .4767, .4788, .4836, .488, .4896, .4945], [.8383, .8392, .8393, .839, .8393, .8402, .8405])          # 切れ込みの中心線
    ky = np.unique(np.round(P*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); nk = ky.max()+1; kt = ky[T]; ED_ = np.unique(np.sort(np.concatenate([kt[:, [0, 1]], kt[:, [1, 2]], kt[:, [2, 0]]]), axis=1), axis=0)
    def nr(q): w = np.zeros((nk, 3)); w[ky] = q; n = np.cross(w[kt[:, 1]]-w[kt[:, 0]], w[kt[:, 2]]-w[kt[:, 0]]); a = np.zeros_like(w); [np.add.at(a, kt[:, c], n) for c in range(3)]; return (a/(np.linalg.norm(a, axis=1, keepdims=True)+1e-12))[ky]
    def dist(q): du = q[:, 0]-ce(q[:, 1]); dv = np.minimum(q[:, 1]-V0, 0)+np.maximum(q[:, 1]-V1, 0); return np.hypot(du, dv), du, dv
    def opened(q, lowside):                                                  # 切れ込みを、実際の目の形（だ円）に開いた座標。閉じたままだと、上下のまぶたが隣どうしと扱われて、面が波打つ
        r_ = np.clip(1-((q[:, 1]-(V0+V1)/2)/((V1-V0)/2+.0006))**2, 0, 1); o = q.copy(); o[:, 0] += np.where(lowside, 1, -1)*.0048*np.sqrt(r_); return o*100
    # 下まぶたの縁の 3 本の線（奥・縁・手前の角）。v：切れ込みに沿う位置 → x、x → y・z
    vs = np.linspace(.4745, .4936, 26); smt = lambda x, a, b, d=5: np.polyval(np.polyfit(a, b, d), x)
    xs = smt(vs, [.4745, .4753, .4769, .4788, .481, .4836, .486, .488, .491, .4936], [16.3, 14.6, 11.4, 8.8, 5.2, -.2, -5.2, -9.6, -15.0, -18.1]); kx = [-18.1, -14, -9, -5, 0, 5, 9, 13, 16.3]
    y1, z1 = smt(xs, kx, [-6.4, -6.35, -6.45, -6.5, -6.1, -5.35, -4.5, -3.55, -2.4]), smt(xs, kx, [14.9, 15.1, 15.5, 16.0, 16.1, 15.0, 13.0, 10.9, 9.9]); en = ss((xs+18.1)/6)*(1-ss((xs-11)/6)); d1 = .0009+.0012*np.clip(np.minimum((vs-.4740)/.0025, (.4945-vs)/.0025), 0, 1)
    tr = [(ce(vs)+d1*.15, y1+.9*en, z1-1.0-4.0*en), (ce(vs)+d1, y1, z1), (ce(vs)+d1*1.9, y1-(.95*d1/.0021), z1+.1+.45*en)]; suv = np.concatenate([np.c_[a, vs] for a, _, _ in tr]); sxyz = np.concatenate([np.c_[xs, b, c] for _, b, c in tr])*1e-3*Kc+[EC[0], EC[1], EC[2]]
    a = np.nonzero((np.abs(uv[:, 0]-.838) < .055) & (uv[:, 1] > V0-.055) & (uv[:, 1] < V1+.03) & (P[:, 0] > 0) & (P[:, 2] > EC[2]-.012*Kc))[0]; sets = []
    for sd in (1, -1):                                                       # 反対側の目は、左右を返した位置で同じ点を探す
        if sd == 1: i, q = a, uv[a]
        else: b = np.nonzero((P[:, 0] < 0) & (np.abs(P[:, 1]-EC[1]) < .06*Kc) & (P[:, 2] > EC[2]-.012*Kc))[0]; j, d = near(P[b]*[-1, 1, 1], P[a]); k = d < .0004*Kc; i, q = b[k], uv[a][j[k]]
        d, du, dv = dist(q); low = np.where((dv == 0) & (d < .0012) & (q[:, 1] < .4886), P[i, 1] < EC[1]-.0015*Kc, du > np.where(dv < 0, .0006, 0)); lat = np.clip(-dv/(d+1e-9), 0, 1); lim = .0150+.0120*lat; tip = ss((q[:, 1]-.4915)/.003); mv = np.where(low, (d < lim*(1-.55*tip)) & (q[:, 1] < V1-.0006), (d > .0032-.0020*lat) & (d < lim) & (q[:, 1] < .4760)); fx = ~mv & (d < lim+.012) & (np.where(low, d > lim*(1-.55*tip), True))
        sets.append((i[mv], i[fx], opened(q[mv], low[mv]), np.r_[opened(q[fx], low[fx]), opened(suv, np.ones(len(suv), bool))], d[mv], sxyz*[sd, 1, 1], d[fx], low[mv], q[mv], q[fx], low[fx], lim[mv])); print("lid refit", sd, int(mv.sum()), "from", int(fx.sum()))
    phi = lambda a, b: (lambda r2: -.5*r2*np.log(r2+1e-12))(((a[:, None]-b[None])**2).sum(2)); allm = np.concatenate([q[0] for q in sets])
    def plate(X, shape):                                                     # 薄板の補間。shape：形（縁は決めた曲線）。表情の動きのときは、縁の動きを近くの点の平均から取る
        w = np.zeros((nk, 3)); w[ky] = X
        for mv, fx, qm, qf, dm, sy, df, lm_, um, uf, lf, limm in sets:
            many = len(fx) > 700                                               # 点が細かい子は、手本の点をほぼ等間隔に間引いて速く解く
            if many: k = np.sort(np.unique(np.round(uf/np.where(df < .006, .0008, .0018)[:, None]).astype(int)*2+lf[:, None], axis=0, return_index=True)[1]); qf = np.r_[qf[:len(fx)][k], qf[len(fx):]]; fx, df, uf, lf = fx[k], df[k], uf[k], lf[k]
            ls = (lambda M, V, rcond=None: (np.linalg.solve(M, V),)) if many else np.linalg.lstsq
            if shape: S_ = sy
            else: ia = np.r_[mv, fx]; g_ = np.exp(-(((qf[len(fx):][:, None]-np.r_[qm, qf[:len(fx)]][None])**2).sum(2))/.12**2)+1e-12; S_ = (g_ @ X[ia])/g_.sum(1, keepdims=True)
            nt = len(S_)//3; val = np.r_[X[fx], S_]; deep = np.r_[df < .0015, np.arange(len(S_)) < nt]
            for use, k in ((np.ones(len(qf), bool), dm <= .0024), (~deep, dm > .0024)):        # 縁の裏側と表側を分ける（裏側の急な傾きが表の面へ伝わると、行き過ぎて折れる）
                qc = qf[use]; n = len(qc); one = np.c_[np.ones(n), qc]; M_ = np.block([[phi(qc, qc)-np.eye(n)*1e-3, one], [one.T, np.zeros((3, 3))]]); co = ls(M_, np.r_[val[use], np.zeros((3, 3))], rcond=None)[0]; w[ky[mv[k]]] = phi(qm[k], qc) @ co[:n]+np.c_[np.ones(int(k.sum())), qm[k]] @ co[n:]
            # 下まぶたと目尻の外：縁から、外側の動かさない肌まで、放射状にまっすぐつなぐ（折れが出ない）
            _, du, dv = dist(um); _, duf, dvf = dist(uf); of = (df > .0125) & (lf | (dvf < 0)); fit_ = lambda C, V, Z: (lambda n, one: (lambda co: phi(Z, C) @ co[:n]+np.c_[np.ones(len(Z)), Z] @ co[n:])(ls(np.block([[phi(C, C)-np.eye(n)*2e-2, one], [one.T, np.zeros((3, 3))]]), np.r_[V, np.zeros((3, 3))], rcond=None)[0]))(len(C), np.c_[np.ones(len(C)), C])
            a_ = np.arctan2(np.maximum(du, 0), np.maximum(-dv, 0)); lat = np.where(dv < 0, 1-a_/(np.pi/2), 0.); d2 = np.interp(um[:, 1], vs, d1)*1.9*(1-lat)+.0017*lat; do_ = limm+.0015; foot = np.c_[ce(um[:, 1]), np.clip(um[:, 1], V0, V1)]; dr = (um-foot)/(dm[:, None]+1e-9); far_ = fit_(opened(uf[of], np.ones(int(of.sum()), bool)), X[fx][of], opened(foot+dr*do_[:, None], np.ones(len(um), bool)))
            T2 = S_[2*nt:]; tipv = np.argmin(np.hypot(uf[:, 0]-.8377, uf[:, 1]-.4729)); rim = np.stack([np.interp(um[:, 1], vs, T2[:, c]) for c in range(3)], 1)*(1-lat)[:, None]+X[fx[tipv]]*lat[:, None]; r = ((dm-d2)/(do_-d2))[:, None]; wr = np.where(dv < 0, ss((du+.0010)/.0035), 1.)*lm_*(dm > .0024)*ss((dm-d2)/.0008+.5); wr = wr[:, None]; new = rim+(far_-rim)*np.clip(r, 0, 1); w[ky[mv]] = w[ky[mv]]*(1-wr)+new*wr
        return w
    dk = np.zeros(nk); dk[ky[allm]] = np.concatenate([q[4] for q in sets])
    def untangle(w):                                                         # まだ折り返している三角形があれば、その点だけを、折れが消えるまで少しずつ隣の平均へ寄せる（まぶたの縁は動かさない）
        ok = dk > .0046; far = np.zeros(nk, bool); far[ky[np.concatenate([q[1][q[6] > .012] for q in sets])]] = True; ok |= far; kf = kt[ok[kt].all(1) & (dk[kt] > 0).any(1)]; E_ = ED_[ok[ED_].any(1)]; cn = np.zeros(nk); np.add.at(cn, E_.ravel(), 1); w0 = w.copy(); log = []
        for it in range(80):
            n_ = np.cross(w[kf[:, 1]]-w[kf[:, 0]], w[kf[:, 2]]-w[kf[:, 0]]); n_ /= np.linalg.norm(n_, axis=1, keepdims=True)+1e-12; fl = n_[:, 0]*np.sign(w[kf].mean(1)[:, 0])*.55-n_[:, 1]*.15+n_[:, 2]*.82 < .10; log.append(int(fl.sum()))
            if not fl.any(): break
            g_ = np.zeros(nk); g_[kf[fl].ravel()] = 1; h_ = g_.copy(); np.maximum.at(h_, ED_[:, 0], .5*g_[ED_[:, 1]]); np.maximum.at(h_, ED_[:, 1], .5*g_[ED_[:, 0]]); h_ *= ok; q = np.zeros_like(w); np.add.at(q, E_[:, 0], w[E_[:, 1]]); np.add.at(q, E_[:, 1], w[E_[:, 0]]); w = w+(.5*h_)[:, None]*(q/np.maximum(cn, 1)[:, None]-w)
        print("  folds", log[0], "->", log[-1], "in", len(log), "max mm", round(float(np.linalg.norm(w-w0, axis=1).max()*1000), 2)); return w
    soft = np.zeros(nk, bool); soft[ky[allm]] = True; soft[ED_[soft[ED_].any(1)].ravel()] = True; near_rim = np.zeros(nk, bool); near_rim[ky[np.concatenate([q[1][q[6] < .012] for q in sets])]] = True; soft &= ~near_rim & ((dk == 0) | (dk > .0060)); soft = np.nonzero(soft)[0]
    E_ = ED_[np.isin(ED_, soft).any(1)]; cn = np.zeros(nk); np.add.at(cn, E_.ravel(), 1)
    def refit(X, shape=False):
        w = plate(X, shape)
        for _ in range(6): q = np.zeros_like(w); np.add.at(q, E_[:, 0], w[E_[:, 1]]); np.add.at(q, E_[:, 1], w[E_[:, 0]]); w[soft] += .5*(q[soft]/cn[soft][:, None]-w[soft])      # 外側の境目もなだらかに
        return (untangle(w) if shape else w)[ky]
    Q = refit(P, True); EY = acc(prims("X_Eye")[0][1]["attributes"]["POSITION"]).astype(float)
    w = np.zeros((nk, 3)); w[ky] = Q
    for sd, q in zip((1, -1), sets):                                         # 下まぶたの面を、目玉の面より必ず手前に
        e_ = EY[EY[:, 0]*sd > 0]; ce_ = (e_.min(0)+e_.max(0))/2; r_ = max(np.ptp(e_[:, 0]), np.ptp(e_[:, 1]))/2; ce_[2] = e_[:, 2].max()-r_; g_ = np.unique(ky[q[0][q[7] & (q[4] > .0016)]]); rr = r_**2-((w[g_, :2]-ce_[:2])**2).sum(1); zs = ce_[2]+np.sqrt(np.maximum(rr, 0))+.0007*Kc; s_ = .0005*Kc; push = np.where(rr > 0, s_*np.logaddexp(0, np.clip((zs-w[g_, 2])/s_, -40, 40)), 0); w[g_, 2] += push; print("  eye clearance push max mm", round(float(push.max()*1000), 2))
    r2 = ((np.abs(w[:, 0])-EC[0]+.0185*Kc)/(.0062*Kc))**2+((w[:, 1]-EC[1]+.0062*Kc)/(.0050*Kc))**2; g_ = np.exp(-r2)*(w[:, 2] > EC[2]+.004*Kc); w[:, 0] -= np.sign(w[:, 0])*CFG.get("canthus", 0)*g_; w[:, 1] -= .25*CFG.get("canthus", 0)*g_      # 目頭の切れ込みを寄せる（＋：鼻のほうへ、−：目のほうへ）
    Q = w[ky]; hit = np.zeros(nk, bool); hit[ky[np.linalg.norm(Q-P, axis=1) > 1e-7]] = True; hit[kt[hit[kt].any(1)].ravel()] = True; m = hit[ky]; N0, N1 = np.concatenate([acc(p["attributes"]["NORMAL"]) for p in PS]), nr(Q); N0[m] = N1[m]; f4 = np.float32; print("lid refit max mm", round(float(np.linalg.norm(Q-P, axis=1).max()*1000), 2))
    put_skin(PS, of_, None, Q, N0)
    for k_t in range(len(PS[0]["targets"])):
        D = np.concatenate([acc(p["targets"][k_t]["POSITION"]) for p in PS]).astype(float)
        if np.abs(D[m]).max() < 1e-6: continue
        E = refit(D); B = np.concatenate([acc(p["targets"][k_t]["NORMAL"]) for p in PS]); B[m] = (nr(Q+E)-N1)[m]; put_skin(PS, of_, k_t, E, B)

def fit_hair(gap):
    """髪のふくらみを頭の形に合わせる：外側の面が、頭の面から gap（頭頂はもう少し）になるよう、向きごとに同じ量だけ内へ寄せる。耳から下は少しずつ弱める"""
    def tree(nms): V, T, o = [], [], 0; [(V.append(acc(p["attributes"]["POSITION"]).astype(float)), T.append(acc(p["indices"]).reshape(-1, 3).astype(int))) for n in nms for _, p in prims(n)]; T = [t+sum(len(v) for v in V[:i]) for i, t in enumerate(T)]; return BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist()), np.concatenate(V)
    ts, S = tree(CFG["skin"]); th_, _ = tree(CFG["hair"]); b = S[(S[:, 1] > EC[1]+.03) & (S[:, 1] < EC[1]+.08)]; C = np.array([0, EC[1]+.030, (b[:, 2].min()+b[:, 2].max())/2]); n, m = 72, 20
    TH = np.arange(n)*2*np.pi/n; PH = np.arange(m)*np.radians(5)
    def table(t): return np.array([[(lambda h: np.linalg.norm(np.array(h)-C) if h is not None else np.nan)(t.ray_cast(Vector(C+.4*d), Vector(-d))[0]) for d in [np.array([np.sin(a)*np.sin(q), np.cos(q), np.cos(a)*np.sin(q)]) for q in PH]] for a in TH])
    RS, RH = table(ts), table(th_); want = gap+.006*np.cos(PH)**2; sh = RH-(RS+want); sh = np.where(np.isnan(sh), np.nanmedian(sh), sh); sh = np.clip(sh, 0, .03); raw_ = sh.copy()
    for _ in range(6): sh[:, 0] = sh[:, 0].mean(); q = np.pad(sh, ((1, 1), (0, 0)), mode="wrap"); q = .5*sh+.25*(q[:-2]+q[2:]); sh = q.copy(); sh[:, 1:-1] = .5*q[:, 1:-1]+.25*(q[:, :-2]+q[:, 2:]); sh[:, -1] = .5*q[:, -1]+.5*q[:, -2]
    sh = np.minimum(sh, np.nan_to_num(np.maximum(RH-RS-.006, 0), nan=.03))
    seen_ = set()
    for nm in CFG["hair"]:
        for _, p in prims(nm):
            A = p["attributes"]
            if A["POSITION"] in seen_: continue
            P = acc(A["POSITION"]).astype(float); d = P-C; L = np.linalg.norm(d, axis=1)+1e-9; ph = np.arccos(np.clip(d[:, 1]/L, -1, 1)); a = (np.arctan2(d[:, 0], d[:, 2]) % (2*np.pi))/(2*np.pi)*n; i = a.astype(int) % n; f = a-np.floor(a); k = np.minimum(ph/np.radians(5), m-1.001); j = k.astype(int); g = k-j; i2 = (i+1) % n
            s_ = (sh[i, j]*(1-g)+sh[i, j+1]*g)*(1-f)+(sh[i2, j]*(1-g)+sh[i2, j+1]*g)*f; s_ = s_*(1-.85*ss((EC[1]-.02-P[:, 1])/.13)); u = d/L[:, None]; h = d*[1, 0, 1]; h /= np.linalg.norm(h, axis=1, keepdims=True)+1e-9; w = ss((ph-np.radians(70))/np.radians(30))[:, None]; dr = u*(1-w)+h*w
            A["POSITION"] = add_acc((P-dr*s_[:, None]).astype(np.float32), A["POSITION"], True); seen_.add(A["POSITION"])
    pr_ = lambda R_: [round(float(np.nanmean(R_[i][:, k])*1000), 1) for i, k in (([0, 1, 71], [0, 1]), ([0, 1, 71], [14, 15]), ([17, 18, 19], [14, 15]), ([53, 54, 55], [14, 15]), ([35, 36, 37], [14, 15]))]; RH2 = table(tree(CFG["hair"])[0]); print("hair gap mm (top front left right back)", pr_(RH-RS), "->", pr_(RH2-RS), "min", round(float(np.nanmin(RH2-RS)*1000), 1))


def lash_roots(P, t):
    """毛の束ごとの、根もとの点と、根もと・毛先の頂点番号"""
    isl = islands(len(P), t); sid = [np.nonzero(isl == i)[0] for i in np.unique(isl)]; ri = np.array([q[np.argsort(P[q, 2])[:3]] for q in sid]); ti = np.array([q[np.argsort(P[q, 2])[-3:]] for q in sid]); return P[ri].mean(1), ri, ti


def lid_curve(roots):
    """根もとの点から、まぶたの縁のなめらかな線（目頭 0 〜 目尻 1）を決める"""
    for sd in (1, -1):
        q = roots[roots[:, 0]*sd > 0]; ax = np.abs(q[:, 0]); lo, hi = np.percentile(ax, [1, 99]); u = (ax-lo)/(hi-lo); cy = np.polyfit(u, q[:, 1], 4); res = np.abs(np.polyval(cy, u)-q[:, 1]); k = res <= np.percentile(res, 85); LID[sd] = (lo, hi, np.polyfit(u[k], q[k, 1], 4), np.polyfit(u[k], q[k, 2], 4))


def close_lid(P, D, K, eyes, low=None):
    """まばたき：上まぶたを、縁の動きから眉の下へ向けてなめらかに弱めて下ろす。目玉の面より内へは入れない。下まぶたは元の動きのまま、額と眉は動かさない"""
    o = D*(1-ss(((P[:, 1]-EC[1])/K-.011)/.008))[:, None]
    for sd, (lo, hi, cy, cz) in LID.items():
        u = (P[:, 0]*sd-lo)/(hi-lo); uc = np.clip(u, 0, 1); dy = P[:, 1]-np.polyval(cy, uc); m = np.abs(dy) < .0011*K; m &= (np.abs(P[:, 2]-np.polyval(cz, uc)) < .003*K) & (u > 0) & (u < 1)
        if m.sum() < 12 or np.abs(D[m]).max() < 1e-4: continue
        c = [np.polyfit(u[m], D[m, k], 4) for k in range(3)]; E = np.stack([np.polyval(c[k], uc) for k in range(3)], 1)*1.13; v = dy/(.0125*K); g = 1-ss(v); near_ = (P[:, 2] > EC[2]-.03*K)*(P[:, 0]*sd > 0)*ss((u+.35)/.3)*(1-ss((u-1.05)/.3)); b = ss((v+.42)/.2)*near_; new = E*g[:, None]
        if low is not None:                                                 # 下まぶたの縁の線が分かる子：上まぶたの縁を、下の縁にちょうど重ねる。下まぶたはいっしょに下げない（下げると目頭・目尻が開いたまま残る）
            lw = low(u); tu = np.r_[-.10, np.linspace(0, 1, 60), LOW["hi"]]; up_ = np.interp(u, tu, np.r_[low(-.10), np.polyval(cy, tu[1:-1]), low(LOW["hi"])]); v = (P[:, 1]-up_)/(.0125*K); g = 1-ss(v); E[:, 1] = lw-up_-(.0006+.0009*(1-ss((u+.05)/.22)))*K; b = near_*ss((P[:, 1]-lw-.25*(up_-lw))/(.35*(up_-lw)+.0003*K)); new = E*g[:, None]; new[:, 1] = np.maximum(new[:, 1], np.minimum(0, lw-.0016*K-P[:, 1]))
        ce, r_ = eyes[sd]; q = P+new; rr = np.maximum(r_**2-((q[:, :2]-ce[:2])**2).sum(1), 0); zs = ce[2]+np.sqrt(rr)+.0007*K; s_ = .0008*K; push = s_*np.logaddexp(0, np.clip((zs-q[:, 2])/s_, -40, 40)); push0 = s_*np.logaddexp(0, np.clip((zs-q[:, 2]-.0)/s_, -40, 40)); new[:, 2] += np.where(rr > 0, push0, 0)*np.sqrt(np.clip(g, 0, 1))
        o = o*(1-b)[:, None]+new*b[:, None]
    return o


def new_lashes(Kc, n=27):
    """上まつ毛を作り直す：まぶたの縁の線に沿って、先細りで上向きの毛を 1 本ずつ並べる。まばたきの動きと骨の重みは、元のまつ毛から写す"""
    g = np.random.default_rng(5)
    for m_ in J["meshes"]:
        for p in m_["primitives"]:
            card = J["materials"][p["material"]]["name"] == "X_Lash"
            if not card and not m_["name"].startswith("X_LashStrands"): continue
            A = p["attributes"]; P0 = acc(A["POSITION"]).astype(float); t0 = acc(p["indices"]).reshape(-1, 3).astype(int); V, NN, T, UT, SHUT = [], [], [], [], []
            if card:                                                        # 画像を貼った板のまつ毛：上の板のうち、肌に接している列が根もと
                sp = prims("X_Skin")[0][1]; SK_ = acc(sp["attributes"]["POSITION"]).astype(float); ey = [q for _, q in prims("X_Eye")][0]; EY = acc(ey["attributes"]["POSITION"]).astype(float); roots = []
                ts, te = BVHTree.FromPolygons(SK_.tolist(), acc(sp["indices"]).reshape(-1, 3).astype(int).tolist()), BVHTree.FromPolygons(EY.tolist(), acc(ey["indices"]).reshape(-1, 3).astype(int).tolist()); hz = lambda t_, x, y: (lambda h: -9. if h is None else h.z)(t_.ray_cast(Vector((x, y, EC[2]+.2)), Vector((0, 0, -1)))[0])
                xs = np.arange(EC[0]-.020*Kc, EC[0]+.022*Kc, .0004*Kc); ys = np.arange(EC[1]-.014*Kc, EC[1]+.013*Kc, .00015*Kc); rows = []          # 正面から見て、目玉が見える範囲のすぐ上と下が、まぶたの縁
                for sd in (1, -1):
                    for x in xs:
                        n_ = np.nonzero([hz(te, x*sd, y) > hz(ts, x*sd, y) for y in ys])[0]
                        if len(n_) > 2: y = ys[n_[-1]]+.00015*Kc; rows.append((x, y, max(hz(ts, x*sd, y+k*Kc) for k in (.0003, .0006, .0009)), ys[n_[0]]))
                if CFG.get("corner"):                                       # 目玉の端から目尻の角までは、角の輪の位置をつなぐ（まつ毛を目尻まで生やす）
                    x0_ = max(r[0] for r in rows)
                    for x, y, z, l_ in np.array([(14.8, .60, 14.2, -3.0), (15.3, .15, 13.7, -2.85), (15.8, -.40, 13.1, -2.7), (16.1, -.85, 12.3, -2.6), (16.4, -1.50, 11.2, -2.5)])*1e-3*Kc+[EC[0], EC[1], EC[2], EC[1]]:
                        if x > x0_: rows.extend([(x, y, z, l_)]*3)
                rows = np.array(rows); lo, hi = rows[:, 0].min(), rows[:, 0].max(); u = (rows[:, 0]-lo)/(hi-lo)
                def fit(v, deg=7):                                          # 左右の点をまとめて 1 本の線に（外れた点は除く）。左右の目で同じ形になる
                    k = np.ones(len(u), bool)
                    for _ in range(3): c = np.polyfit(u[k], v[k], deg); r_ = np.abs(np.polyval(c, u)-v); k = r_ <= max(np.percentile(r_, 92), 1e-5)
                    return c
                cy, cz, lp_ = fit(rows[:, 1]), fit(rows[:, 2], 5), fit(rows[:, 3]); HI_ = 1.02 if CFG.get("corner") else 1.08; LOW["hi"] = HI_; tl = np.r_[-.10, np.linspace(.08, .86, 40), HI_]; tv = np.r_[EC[1]-.0065*Kc, np.polyval(lp_, tl[1:-1]), EC[1]-.0022*Kc]          # 下の縁：両端は目玉が隠れて測れないので、目頭と目尻の角（手本の形で測った位置）へつなぐ
                lc_ = np.polyfit(tl, tv, 6, w=np.r_[6, np.ones(40), 6]); low = lambda q: np.polyval(lc_, np.clip(q, -.10, HI_)); LOW["f"] = low
                LID[1] = LID[-1] = (lo, hi, cy, cz); print("card lash: lid points", len(rows), "x mm", round(lo*1000, 1), round(hi*1000, 1), "fit err mm", round(float(np.percentile(np.abs(np.polyval(cy, u)-rows[:, 1]), 90)*1000), 2))
                us = np.linspace(0, 1, 60); STI = acc(sp["indices"]).reshape(-1, 3).astype(int); SM = {}
                for sd in (1, -1):                                          # 縁のすぐ上の肌の点（三角形と重み）。表情の動きをここから写す
                    L_ = []
                    for s_ in us:
                        h_ = ts.ray_cast(Vector((sd*(lo+(hi-lo)*s_), np.polyval(cy, s_)+.0006*Kc, EC[2]+.2)), Vector((0, 0, -1)))
                        if h_[0] is None: continue
                        v3 = STI[h_[2]]; w3 = np.linalg.lstsq(np.r_[SK_[v3].T, [[1, 1, 1]]], np.r_[np.array(h_[0]), 1], rcond=None)[0]; L_.append((s_, v3, w3))
                    SM[sd] = L_
            else: roots, ri, ti = lash_roots(P0, t0); tips = roots; lid_curve(roots)
            if card:                                                        # まばたきの閉じ方もそろえる
                eyes = {}; tr = acc(sp["indices"]).reshape(-1, 3).astype(int); ky = np.unique(np.round(SK_*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); kt = ky[tr]
                for sd in (1, -1): q = EY[EY[:, 0]*sd > 0]; c = (q.min(0)+q.max(0))/2; r_ = max(np.ptp(q[:, 0]), np.ptp(q[:, 1]))/2; c[2] = q[:, 2].max()-r_; eyes[sd] = (c, r_)
                def nr(P): w = np.zeros((ky.max()+1, 3)); w[ky] = P; n = np.cross(w[kt[:, 1]]-w[kt[:, 0]], w[kt[:, 2]]-w[kt[:, 0]]); a = np.zeros_like(w); [np.add.at(a, kt[:, c], n) for c in range(3)]; a /= np.linalg.norm(a, axis=1, keepdims=True)+1e-12; return a[ky]
                for q, tnm in zip(sp["targets"], m_.get("extras", p.get("extras", {}))["targetNames"]):
                    if "blink" in tnm: D0 = acc(q["POSITION"]).astype(float); D1 = close_lid(SK_, D0, Kc, eyes, low); q["POSITION"] = add_acc(D1.astype(np.float32), q["POSITION"], True); q["NORMAL"] = add_acc((nr(SK_+D1)-nr(SK_)).astype(np.float32), q["NORMAL"])
            def ribbon(pts, wid, side, uu, tv):                             # 点の列に沿う帯
                b0 = len(V)
                for j, (c, w) in enumerate(zip(pts, wid)):
                    for z in (-1, 1): UT.append((sd, uu[j], tv[j])); V.append(c+side*w*z*.5); NN.append((0, .35, .94))
                    if j: a = b0+2*(j-1); T.extend(((a, a+1, a+2), (a+1, a+3, a+2)))
            for sd, (lo, hi, cy, cz) in LID.items():
                rt = lambda s_: np.array([sd*(lo+(hi-lo)*s_), np.polyval(cy, s_), np.polyval(cz, s_)])
                if card:                                                    # 開いたときと閉じたときの毛の向きを、それぞれ作る（SHUT：閉じたときの、根もとからの位置の差）
                    nc = 38; r1 = lambda s_: rt(s_)+[0, .00025*Kc, .00045*Kc]; tt = np.linspace(0, 1, 7)
                    for i in range(nc):
                        s_ = .07+.918*(i+.5+g.uniform(-.22, .22))/nc; L = (2.5+3.6*float(ss((s_-.05)/.70))-.9*float(ss((s_-.88)/.12)))*1e-3*Kc*g.uniform(.86, 1.08); out = -.20+1.05*s_+g.uniform(-.06, .06); r0 = r1(s_)
                        op = [L*np.array([sd*out*(.55*t+.25*t*t), .10*t+.50*t*t, .80*t-.30*t*t]) for t in tt]; sh = [L*np.array([sd*out*(.50*t+.20*t*t), -.52*t+.16*t*t, .70*t-.05*t*t]) for t in tt]
                        ribbon([r0+q for q in op], .80e-3*Kc*(1-tt**1.3*.93), np.array([1., -.25*out*sd, 0]), [s_]*7, tt); SHUT.extend(b-a for a, b in zip(op, sh) for _ in (0, 1))
                    ss_ = np.linspace(.03, .985, 44); wl = (.30+.85*ss((ss_-.05)/.7))*np.minimum(1, ss((ss_-.02)/.12))*(1-.85*ss((ss_-.90)/.085))
                    ribbon([r1(a) for a in ss_], np.maximum(wl, .05)*1e-3*Kc, np.array([0, 1., 0]), ss_, [0]*44); SHUT.extend([np.zeros(3)]*88); continue
                for i in range(n):
                    s_ = np.clip((i+.5+g.uniform(-.3, .3))/n, 0, 1); L = (3.0+3.2*float(ss(s_/.7))-1.0*float(ss((s_-.85)/.15)))*1e-3*Kc*g.uniform(.80, 1.10); out = -.22+1.05*s_+g.uniform(-.10, .10); r0 = rt(s_); tt = np.linspace(0, 1, 7)
                    ribbon([r0+L*np.array([sd*out*(.55*t+.25*t*t), .08*t+.50*t*t, .80*t-.30*t*t]) for t in tt], .85e-3*Kc*(1-tt**1.3*.93), np.array([1., -.25*out*sd, 0]), [s_]*7, tt)
                ss_ = np.linspace(.02, 1.0, 30); ribbon([rt(a)+[0, .35e-3*Kc, .30e-3*Kc] for a in ss_], (.45+.95*ss(ss_/.8))*1e-3*Kc, np.array([0, 1., 0]), ss_, [0]*30)       # 毛の根もとをつなぐ細い線
            V, NN = np.array(V), np.array(NN); T = np.array(T); bk = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]])[:, 2] < 0; T[bk] = T[bk][:, ::-1]; NN /= np.linalg.norm(NN, axis=1, keepdims=True); f4 = np.float32; i1 = near(V, P0)[0]; UT = np.array(UT)
            def mix(a, n_t):                                                     # 表情の動き：根もとと毛先の動きを、目頭から目尻へのなめらかな曲線にして写す（毛ごとのばらつきを出さない）
                D0 = acc(sp["targets"][n_t]["POSITION"] if card else a).astype(float); o = np.zeros((len(V), 3))
                if card:                                                    # 根もとは縁の肌といっしょに動かし、まぶたが下りた割合だけ、毛の向きを閉じた形へ
                    full = float((np.polyval(cy, us)-low(us)).max())
                    for sd in (1, -1):
                        su = np.array([q[0] for q in SM[sd]]); dv = np.array([q[2] @ D0[q[1]] for q in SM[sd]]); m = UT[:, 0] == sd
                        if np.abs(dv).max() < 1e-7: continue
                        o[m] = np.stack([np.polyval(np.polyfit(su, dv[:, c], 7), UT[m, 1]) for c in range(3)], 1)+np.clip(-dv[:, 1].min()/full, 0, 1)*np.array(SHUT)[m]
                    return o.astype(f4)
                dr, dt = D0[ri].mean(1), D0[ti].mean(1)
                for sd, (lo, hi, _, _) in LID.items():
                    k, k2 = roots[:, 0]*sd > 0, tips[:, 0]*sd > 0; u, u2 = (np.abs(roots[k, 0])-lo)/(hi-lo), (np.abs(tips[k2, 0])-lo)/(hi-lo); m = UT[:, 0] == sd
                    for c in range(3): A_ = np.polyval(np.polyfit(u, dr[k][:, c], 4), UT[m, 1]); B_ = np.polyval(np.polyfit(u2, dt[k2][:, c], 4), UT[m, 1]); o[m, c] = A_+(B_-A_)*UT[m, 2]
                return o.astype(f4)
            tg = [{k: (mix(q[k], n_t) if k == "POSITION" else np.zeros((len(V), 3), f4), q[k]) for k in q} for n_t, q in enumerate(p.get("targets", []))]
            p["attributes"] = {k: add_acc(V.astype(f4), a, True) if k == "POSITION" else add_acc(NN.astype(f4), a) if k == "NORMAL" else add_acc(acc(a)[i1], a) for k, a in A.items()}
            if tg: p["targets"] = [{k: add_acc(v_, l_, k == "POSITION") for k, (v_, l_) in q.items()} for q in tg]
            p["indices"] = add_acc(np.array(T).ravel().astype(DT[J["accessors"][p["indices"]]["componentType"]]), p["indices"])
            if card:
                j_, w_ = skin_weights(V, m_, sp, SK_); assert J["accessors"][A["JOINTS_0"]]["componentType"] == J["accessors"][sp["attributes"]["JOINTS_0"]]["componentType"] and J["accessors"][A["WEIGHTS_0"]]["componentType"] == 5126; p["attributes"].update(JOINTS_0=add_acc(j_, A["JOINTS_0"]), WEIGHTS_0=add_acc(w_, A["WEIGHTS_0"])); J["extensionsUsed"] = sorted(set(J.get("extensionsUsed", [])) | {"KHR_materials_unlit"})
                J["materials"].append({"name": "LashStrand", "doubleSided": True, "extensions": {"KHR_materials_unlit": {}}, "pbrMetallicRoughness": {"baseColorFactor": [.016, .011, .009, 1], "metallicFactor": 0.0, "roughnessFactor": .95}}); p["material"] = len(J["materials"])-1
            print("lashes verts", len(P0), "->", len(V))
            if card and CFG.get("corner"): m_["primitives"].append(crease_strip(p, sp, SK_, A, m_, Kc)); break


def skin_weights(V, m_, sp, SK_):
    """いちばん近い肌の点の、骨の番号と重み（部品ごとに骨の並びが違うので、名前の同じ骨へ読み替える）"""
    nd = lambda mesh: J["skins"][next(n for n in J["nodes"] if n.get("mesh") == J["meshes"].index(mesh))["skin"]]["joints"]; a, b = nd(prims("X_Skin")[0][0]), nd(m_); k = np.nonzero(np.abs(SK_[:, 1]-EC[1]) < .06)[0]; i = k[near(V, SK_[k])[0]]
    j, w = acc(sp["attributes"]["JOINTS_0"])[i], acc(sp["attributes"]["WEIGHTS_0"])[i].copy(); mp = np.array([b.index(q) if q in b else -1 for q in a]); r = mp[j]; miss = (r < 0) & (w > 0); print("lash weights: missing joints", int(miss.sum())); r[r < 0] = 0; w[miss] = 0; return r.astype(acc(sp["attributes"]["JOINTS_0"]).dtype), (w/w.sum(1, keepdims=True)).astype(np.float32)


def crease_strip(like, sp, SK_, A, mesh_, K, nu=64, nv=7):
    """二重の線を、肌のすぐ上に沿う半透明の細い帯で作る（画像に描くと、まぶたが伸びたときに画素が引きのばされて、ひきつれて見える）。閉じたときも、なめらかな 1 本の線のまま"""
    T = acc(sp["indices"]).reshape(-1, 3).astype(int); T = T[(np.abs(SK_[T][:, :, 1]-EC[1]).max(1) < .05*K) & (SK_[T][:, :, 2].min(1) > EC[2]-.05*K)]; tree = lambda S: BVHTree.FromPolygons(S.tolist(), T.tolist()); t0 = tree(SK_); f4 = np.float32
    cast = lambda t_, x, y: t_.ray_cast(Vector((x, y, EC[2]+.2)), Vector((0, 0, -1))); V, UV, H, I = [], [], [], []; us = np.linspace(.05, 1.0, nu); vs = np.linspace(-1, 1, nv)
    for sd in (1, -1):
        lo, hi, cy, _ = LID[sd]; b0 = len(V); off = (1.7+2.5*np.sin(np.pi*np.clip(us*.60+.04, 0, 1)))*1e-3*K; y0 = np.polyval(cy, np.minimum(us, 1)); y0 = np.polyval(np.polyfit(us, y0+off, 5), us)
        for a, y in zip(us, y0):
            for v in vs:
                x_, y_ = sd*(lo+(hi-lo)*a), y+v*.0011*K; h = cast(t0, x_, y_); H.append((T[h[2]], np.linalg.lstsq(np.r_[SK_[T[h[2]]].T, [[1, 1, 1]]], np.r_[np.array(h[0]), 1], rcond=None)[0])); V.append((x_, y_, h[0].z+.00030*K)); UV.append(((a-us[0])/(us[-1]-us[0]), v*.5+.5))
        for i in range(nu-1):
            for j in range(nv-1): a = b0+i*nv+j; q = ((a, a+nv, a+1), (a+1, a+nv, a+nv+1)); I.extend(q if sd == 1 else [r[::-1] for r in q])
    V, UV, I = np.array(V), np.array(UV), np.array(I); hv, hw = np.array([h[0] for h in H]), np.array([h[1] for h in H]); jw = skin_weights(V, mesh_, sp, SK_); N = np.einsum("nk,nkc->nc", hw, acc(sp["attributes"]["NORMAL"]).astype(float)[hv]); N /= np.linalg.norm(N, axis=1, keepdims=True); side_ = [np.arange(k*nu*nv, (k+1)*nu*nv) for k in (0, 1)]; ua = np.repeat(us, nv)
    tg = []
    for q, s in zip(like["targets"], sp["targets"]):
        D = acc(s["POSITION"]).astype(float); o = np.einsum("nk,nkc->nc", hw, D[hv])
        if np.abs(o).max() > 1e-6:
            tr = tree(SK_+D)
            for k in side_:
                if np.abs(o[k]).max() < 1e-6: continue
                for c in (0, 1): z = o[k, c].reshape(nu, nv); m = np.polyval(np.polyfit(us, z.mean(1), 6), us); sl = np.polyval(np.polyfit(us, z[:, -1]-z[:, 0], 4), us); o[k, c] = (m[:, None]+sl[:, None]*vs[None]*.5).ravel()
                if o[k, 1].min() < -.006*K:                                # 閉じたとき：閉じたまつ毛の線に沿って、少し上を通す
                    yc = np.polyval(np.polyfit(us, LOW["f"](us)+(2.6+1.5*np.sin(np.pi*np.clip(us*.62+.05, 0, 1)))*1e-3*K, 5), us); o[k, 1] = (yc[:, None]+vs[None]*.0010*K).ravel()-V[k, 1]
                for n in k: h = cast(tr, V[n, 0]+o[n, 0], V[n, 1]+o[n, 1]); o[n, 2] = h[0].z+.00030*K-V[n, 2] if h[0] is not None else o[n, 2]
        tg.append({k: add_acc((o if k == "POSITION" else np.zeros_like(o)).astype(f4), a, k == "POSITION") for k, a in q.items()})
    gx, gy = np.meshgrid((np.arange(128)+.5)/128, (np.arange(32)+.5)/32); al = np.exp(-((gy-.5)/.17)**2)*(1-ss((np.abs(gy-.5)-.34)/.15))*ss(gx/.30)*(1-ss((gx-.80)/.20)); im = np.zeros((32, 128, 4), f4); im[..., :3] = (.50, .31, .27); im[..., 3] = al*.50
    J["materials"].append({"name": "LidCrease", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": add_tex("lid_crease", im, jpg=False)}, "metallicFactor": 0.0, "roughnessFactor": .9}}); print("crease strip", len(V), "verts", [(np.round(V[k].mean(0)-EC, 4).tolist(), round(float(np.cross(V[I[:, 1]]-V[I[:, 0]], V[I[:, 2]]-V[I[:, 0]])[np.isin(I, k).all(1), 2].min()*1e9), 2)) for k in side_])
    at = {k: add_acc(V.astype(f4), a, True) if k == "POSITION" else add_acc(N.astype(f4), a) if k == "NORMAL" else add_acc(UV.astype(f4), a) if k == "TEXCOORD_0" else add_acc(jw[0] if k.startswith("JOINTS") else jw[1], a) for k, a in A.items() if k in ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0")}
    return {"attributes": at, "indices": add_acc(I.ravel().astype(DT[J["accessors"][like["indices"]]["componentType"]]), like["indices"]), "material": len(J["materials"])-1, "targets": tg}


def shrink_head(top, wide, back, all_):
    """頭を小さくする。眉より上の高さ・横幅（こめかみと横の髪も）・後ろを詰め、最後に頭の骨を中心に全体を縮める。目・鼻・口の並びは変えない。
    肌・髪・眉・まつ毛・歯をすべて同じ式で動かすので、すき間は出ない。引数は縮める割合（0〜1）"""
    N_ = J["nodes"]; K = EC[0]/.030; h = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"]; kids = lambda i: [i]+[q for c in N_[i].get("children", []) for q in kids(c)]; hs = set(kids(h)); SK = J["skins"][0]; jo = SK["joints"]; assert len(J["skins"]) == 1
    a = J["accessors"][SK["inverseBindMatrices"]]; ib = np.frombuffer(views[a["bufferView"]], np.float32, a["count"]*16, a.get("byteOffset", 0)).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float).copy(); wm = np.linalg.inv(ib); c = wm[jo.index(h)][:3, 3].copy(); z0 = EC[2]-.075*K; isH = np.array([q in hs for q in jo], float)
    def f(p):
        x, y, z = p[:, 0], (p[:, 1]-EC[1])/K, p[:, 2]; a_ = np.maximum(ss((y-.022)/.05), ss((np.abs(x)/K-.062)/.024)*ss((y+.11)/.06)); hh = np.maximum(y-.03, 0); o = np.stack([x*(1-wide*a_), EC[1]+(np.minimum(y, .03)+hh*(1-top*ss(hh/.045)))*K, z0+(z-z0)*(1-back*ss((z0-z)/(.03*K))*ss((y+.05)/.06))], 1); return c+(o-c)*(1-all_)
    done = set()
    for m in J["meshes"]:
        for p in m["primitives"]:
            A = p["attributes"]; key = (A["POSITION"], A["JOINTS_0"])
            w = (isH[acc(A["JOINTS_0"]).astype(int)]*acc(A["WEIGHTS_0"])).sum(1)[:, None]
            if w.max() < 1e-4: continue
            assert key not in done; done.add(key); P = acc(A["POSITION"]).astype(float); Q = P+w*(f(P)-P); A["POSITION"] = add_acc(Q.astype(np.float32), A["POSITION"], True)
            for q in p.get("targets", []):
                D = acc(q["POSITION"]).astype(float)
                if np.abs(D).max() > 1e-7: X = P+D; q["POSITION"] = add_acc((np.where(np.abs(D).max(1, keepdims=True) > 1e-7, X+w*(f(X)-X)-Q, 0)).astype(np.float32), q["POSITION"], True)
    for i in hs-{h}: N_[i]["translation"] = (np.array(N_[i].get("translation", (0, 0, 0)))*(1-all_)).tolist()
    for k, q in enumerate(jo):
        if q in hs and q != h: M_ = wm[k].copy(); M_[:3, 3] = c+(M_[:3, 3]-c)*(1-all_); ib[k] = np.linalg.inv(M_)
    J["bufferViews"].append({"buffer": 0, "byteLength": ib.size*4}); views.append(ib.transpose(0, 2, 1).astype(np.float32).tobytes()); a["bufferView"] = len(views)-1; a["byteOffset"] = 0
    lk = J["extensions"]["VRMC_vrm"].get("lookAt", {})
    if "offsetFromHeadBone" in lk: lk["offsetFromHeadBone"] = (np.array(lk["offsetFromHeadBone"])*(1-all_)).tolist()
    print("head shrunk", top, wide, back, all_, "prims", len(done))


def unfold(PS, of_, Q, TD, hi, K):
    """目尻の下で、折り返して裏向きになった細い三角形を外す（白い点や線に見える）。無表情と全部の表情で、外しても下に肌があるものだけ"""
    TT = [acc(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(PS, of_)]; T = np.concatenate(TT); c = Q[T].mean(1); x, y = np.abs(c[:, 0])/K-hi, (c[:, 1]-EC[1])/K; box = (np.abs(c[:, :2]-[0, EC[1]]).max(1) < .075*K) & (c[:, 2] > EC[2]-.06*K); near_ = box & (x > -.012) & (x < .014) & (y > -.016) & (y < .006)
    ST = [Q]+[Q+d for d in TD if np.abs(d[T[near_]]).max() > 2e-4]; bad = np.zeros(len(T), bool)
    for S in ST: n = np.cross(S[T[:, 1]]-S[T[:, 0]], S[T[:, 2]]-S[T[:, 0]]); bad |= near_ & (n[:, 2] < .25*np.linalg.norm(n, axis=1))
    n0 = int(bad.sum()); w3 = np.array([(1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4)])/np.array([[3], [6], [6], [6]])
    for S in ST:
        i = np.nonzero(bad)[0]
        if not len(i): break
        t = BVHTree.FromPolygons(S.tolist(), T[box & ~bad].tolist()); q = np.einsum("kc,tcx->tkx", w3, S[T[i]]); ok = np.array([all((lambda h: h is not None and abs(h.z-b[2]) < .0025*K)(t.ray_cast(Vector((b[0], b[1], EC[2]+.2)), Vector((0, 0, -1)))[0]) for b in r) for r in q]); bad[i[~ok]] = False
    k = 0
    for p, t_ in zip(PS, TT): m = ~bad[k:k+len(t_)]; k += len(t_); r = acc(p["indices"]); p["indices"] = add_acc(np.ascontiguousarray(r.reshape(-1, 3)[m]).reshape(-1, *([1] if r.ndim == 2 else [])), p["indices"])
    print("unfold: folded", n0, "removed", int(bad.sum()), "states", len(ST))


def add_crease(K):
    """毛 1 本ずつのまつ毛の子（肌が 2 つの部品に分かれている）にも、二重を細い帯で付ける。肌をつないで 1 つの部品と見なし、crease_strip に渡す"""
    PS = [prims(q)[0][1] for q in CFG["skin"]]; cat = lambda f_: np.concatenate([np.ascontiguousarray(acc(f_(p))) for p in PS]); of_ = np.cumsum([0]+[J["accessors"][p["attributes"]["POSITION"]]["count"] for p in PS]); m_, like = next(((m, p) for m, p in prims("LashStrand") if m["name"].startswith("X_LashStrands")), prims("LashStrand")[0]); names = lambda m, p: m.get("extras", p.get("extras"))["targetNames"]; tn = names(*prims(CFG["skin"][0])[0]); a0 = PS[0]["attributes"]
    it = PS[0]["indices"]; ix = np.concatenate([acc(p["indices"]).reshape(-1, 1).astype(int)+o for p, o in zip(PS, of_)]); assert ix.max() < np.iinfo(DT[J["accessors"][it]["componentType"]]).max
    sp = {"attributes": {k: add_acc(cat(lambda p: p["attributes"][k]), a0[k]) for k in ("POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0")}, "indices": add_acc(ix.astype(DT[J["accessors"][it]["componentType"]]), it), "targets": [{"POSITION": add_acc(cat(lambda p: p["targets"][tn.index(n)]["POSITION"]) if n in tn else np.zeros((of_[-1], 3), np.float32), a0["POSITION"])} for n in names(m_, like)]}
    lo, hi, _, _ = LID[1]; LOW["f"] = lambda u: lower_rim_f((lo+(hi-lo)*np.asarray(u))/K)*K+EC[1]; m_["primitives"].append(crease_strip(like, sp, acc(sp["attributes"]["POSITION"]).astype(float), {**like["attributes"], "TEXCOORD_0": a0["TEXCOORD_0"]}, m_, K))


def shape_brow(x, y, h, color):
    """眉の板を、決めた線に沿って並べ直す（ストリートの子）。額への置き直しは iron_plate がする。u：0 眉頭 〜 1 眉尻、v：0 上"""
    K = EC[0]/.030
    for _, p in prims("X_Brows_M"):
        A = p["attributes"]; P = acc(A["POSITION"]).astype(float); uv = acc(A["TEXCOORD_0"]).astype(float); s = np.sign(P[:, 0]); ax = np.abs(P[:, 0]); u = (ax-ax.min())/np.ptp(ax); up = np.zeros(len(P), bool)
        for a in np.unique(np.round(u, 3)): k = np.abs(u-a) < .002; up[k] = P[k, 1] > (P[k, 1].min()+P[k, 1].max())/2
        c = np.polyfit([0, .62, 1], y, 2); mid = EC[1]+np.polyval(c, u)*K; P[:, 0] = s*(x[0]+(x[1]-x[0])*u)*K; P[:, 1] = mid+np.where(up, .5, -.5)*h*K; print("brow u", round(u.min(), 2), round(u.max(), 2), "upper", int(up.sum()), "of", len(P))
        A["POSITION"] = add_acc(P.astype(np.float32), A["POSITION"], True); A["TEXCOORD_0"] = add_acc(np.c_[u, np.where(up, 0., 1.)].astype(np.float32), A["TEXCOORD_0"])


def slim_back(k, side=0.04):
    """後頭部を前後に k、横に side だけ縮める。頭と髪を同じ場（位置の関数）で動かすので、地肌は出ない。首・耳・顔は動かさない"""
    SK_ = np.concatenate([acc(p["attributes"]["POSITION"]) for q in CFG["skin"] for _, p in prims(q)]); b = SK_[(SK_[:, 1] > EC[1]+.03) & (SK_[:, 1] < EC[1]+.08)]; zc = (b[:, 2].min()+b[:, 2].max())/2
    def f(p):
        d = np.maximum(zc-.004-p[:, 2], 0); w = ss(d/.045)*ss((p[:, 1]-EC[1]+.095)/.085); q = p.copy(); q[:, 2] += d*k*w; q[:, 0] *= 1-side*w; return q
    seen_ = set()
    for nm in list(CFG["skin"])+list(CFG["hair"]):
        for _, p in prims(nm):
            A = p["attributes"]
            if A["POSITION"] in seen_: continue
            P_ = acc(A["POSITION"]).astype(float); A["POSITION"] = add_acc(f(P_).astype(np.float32), A["POSITION"], True); seen_.add(A["POSITION"])
    print("slim back: depth", round(float(np.ptp(b[:, 2])), 3), "->", round(float(np.ptp(f(b.astype(float))[:, 2])), 3))
