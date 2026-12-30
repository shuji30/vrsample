# ストリートの子の髪：厚みのある板（チョコレートのように見える）を、毛を 1 本ずつ描いた薄い帯に置き換える（後処理）
#   python -I blender/girl-street/scripts/hair_street.py <元.vrm> <出力.vrm>      元は mouth_street.py の出力
#   髪型（ポニーテール・前髪・顔の両脇の束）は変えない。元の板の並びから毛の流れを読み取り、それに沿って帯を置く
import sys, json, zlib, struct
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); from vrm_io import Vrm, ss
NM = "X_HairPony_M"; DARK, LIGHT = np.array((.190, .138, .112)), np.array((.480, .350, .265))      # 毛の色（暗い毛・明るい毛。sRGB）
PONY, SLICK, LOCK, BANG = 11, 4, 5, 136                                                              # 元の板 1 枚あたりの帯の数（BANG は全体の数）
POLE0, POLE = np.array([0, 1.627, -.011]), np.array([0, 1.588, -.050])      # 結び目：元の位置（頭のてっぺん寄り）と、新しい位置（後頭部の上寄り）
SKULL = dict(c=(0, 1.555, .045), side=.0755, up=.087, down=.098, front=.099, back=.092)      # 髪を含めた頭の丸み：中心と、横・上・下・前・後ろの半径
HAIRLINE = [(0, 1.598), (18, 1.594), (29, 1.584), (38, 1.571), (45, 1.558), (52, 1.548), (60, 1.5445), (67, 1.5435), (73, 1.5436), (79, 1.5436), (85, 1.5438), (91, 1.5438), (97, 1.5425), (101.5, 1.534), (103.5, 1.518), (105.5, 1.502), (111, 1.4905), (122, 1.4810), (139, 1.4728), (157, 1.4655), (180, 1.4635)]      # 生え際（前からの角度、高さ）：額→こめかみ→もみ上げ→耳の上→耳の裏→うなじ
COLS = 10; g = np.random.default_rng(12); U_ = g.uniform
unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-12); lin = lambda c: np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4); srgb = lambda c: np.where(c <= .0031308, c*12.92, 1.055*np.clip(c, 0, None)**(1/2.4)-.055)
V = Vrm(sys.argv[1]); assert V.J["materials"] and not any(m["name"] == "HairStrand" for m in V.J["materials"]), "すでに置き換えてある。元から作り直す"
mesh, pr = V.prims(NM)[0]; A = pr["attributes"]; P = V.get(A["POSITION"]).astype(float); U = V.get(A["TEXCOORD_0"]).astype(float); T = V.get(pr["indices"]).reshape(-1, 3).astype(int); JO, WE = V.get(A["JOINTS_0"]), V.get(A["WEIGHTS_0"]); N0 = V.get(A["NORMAL"]).astype(float)
SM, SP = V.prims("X_Skin")[0]
SH = .005                                                                   # 耳を後ろへ移す量。もみ上げと生え際の位置も、これに合わせて動く
CHEEK, RIDGE = .0040, .0                                                  # 頬を細くする量と、耳の前の盛り上がりを下げる量
NARROW = .0070                                                              # 目尻より外側（こめかみ・頬の横・耳）を内へ寄せる量。片側
def narrow(ax, y): return NARROW*ss((ax-.049)/.030)*ss((y-1.438)/.034)
def lift_ear(lift=.0050, tilt=5., front=.20):
    """耳の付き方：頭に貼り付いたように平らな耳の、後ろの縁を外へ起こし、上を後ろへ傾け（tilt 度）、前の縁の余分な盛り上がりを頬へなじませる（front）。耳たぶと頭の面は動かさない"""
    a = SP["attributes"]; X = V.get(a["POSITION"]).astype(float); N = V.get(a["NORMAL"]).astype(float); t = V.get(SP["indices"]).reshape(-1, 3).astype(int); ax, y, z = np.abs(X[:, 0]), X[:, 1], X[:, 2]; r = np.hypot((y-1.512)/.030, (z-.042)/.018)
    k = (r > 1.25) & (r < 2.1) & (ax > .045); f = lambda i: np.stack([np.ones(i.sum()), (y[i]-1.51)*50, (z[i]-.04)*50, ((y[i]-1.51)*50)**2, ((z[i]-.04)*50)**2, (y[i]-1.51)*(z[i]-.04)*2500], 1); w = np.ones(k.sum())
    for _ in range(8): c_ = np.linalg.lstsq(f(k)*w[:, None], ax[k]*w, rcond=None)[0]; w = 1/(1+((ax[k]-f(k) @ c_)/.002)**2)**.5                       # まわりの頭の面
    e = (r < 1.35) & (ax > .045); h = ax[e]-f(e) @ c_; m = ss((h-.0008)/.0040)*(1-ss((r[e]-1.10)/.25)); dx = np.zeros(len(X)); dx[e] = lift*m*ss((.055-z[e])/.030)*ss((y[e]-1.484)/.016); low = np.zeros(len(X)); low[e] = front*np.clip(h, 0, None)*ss((z[e]-.0505)/.0045)*(1-ss((r[e]-1.10)/.25))*ss((y[e]-1.492)/.008); X[:, 0] += np.sign(X[:, 0])*(dx-low)
    g_ = (1-ss((r-1.0)/.75))*(ax > .045)*ss((y-1.488)/.022); a_ = np.radians(tilt)*g_; dy, dz = y-1.490, z-.048; X[:, 1], X[:, 2] = 1.490+dy*np.cos(a_)+dz*np.sin(a_), .048+dz*np.cos(a_)-dy*np.sin(a_)
    w2 = (1-ss((r-1.05)/1.45))*ss((ax-.038)/.014); pl = lambda y_, z_: f_(y_, z_) @ c_; f_ = lambda y_, z_: np.stack([np.ones(len(y_)), (y_-1.51)*50, (z_-.04)*50, ((y_-1.51)*50)**2, ((z_-.04)*50)**2, (y_-1.51)*(z_-.04)*2500], 1); nz = X[:, 2]-SH*w2; X[:, 0] += np.sign(X[:, 0])*np.clip(pl(X[:, 1], nz)-pl(X[:, 1], X[:, 2]), -.006, .003)*w2; X[:, 2] = nz      # 頭の面に沿って後ろへ
    ax, y, z = np.abs(X[:, 0]), X[:, 1], X[:, 2]; ck = CHEEK*ss((1.526-y)/.044)*ss((y-1.430)/.040)*ss((z-.050)/.060)*ss((ax-.021)/.046) + RIDGE*ss((1.538-y)/.022)*ss((y-1.462)/.030)*ss((z-.048)/.014)*(1-ss((z-.066)/.050))*ss((ax-.040)/.012); X[:, 0] -= np.sign(X[:, 0])*ck
    wl = np.unique(np.round(V.get(a["POSITION"])*2e5).astype(int), axis=0, return_inverse=True)[1].ravel(); nw = wl.max()+1; cn = np.bincount(wl, minlength=nw)[:, None]; to_w = lambda Q: np.stack([np.bincount(wl, Q[:, j], nw) for j in range(3)], 1)/cn; ed = np.unique(np.sort(wl[np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])], 1), axis=0); ed = np.r_[ed, ed[:, ::-1]]; dg = np.bincount(ed[:, 0], minlength=nw).clip(1)[:, None]
    W0 = to_w(X); W1 = W0.copy(); ws = (ss((1.497-y)/.018)*ss((y-1.440)/.018)*ss((z-.056)/.016)*ss((ax-.029)/.012))*((z > .100) | (ax > .045)); ws = np.bincount(wl, ws, nw)[:, None]/cn*(np.bincount(ed[:, 0], minlength=nw) > 0)[:, None]
    wt = ss((y-1.502)/.014)*ss((1.622-y)/.020)*ss((z-.058)/.012)*(1-ss((z-.108)/.014))*ss((ax-.054)/.008); wt = np.bincount(wl, wt, nw)[:, None]/cn*(np.bincount(ed[:, 0], minlength=nw) > 0)[:, None]      # こめかみの縦の筋
    for ws_, n_ in ((ws, 7), (wt, 30)):
      for _ in range(n_): W1 += .6*ws_*(np.stack([np.bincount(ed[:, 0], W1[ed[:, 1], j], nw) for j in range(3)], 1)/dg-W1)
    X += (W1-W0)[wl]; ck = ck+(ws+wt)[wl, 0]*1e-3; print("頬をならした最大 mm", round(float(np.linalg.norm(W1-W0, axis=1).max()*1e3), 1))     # 頬：耳の前の盛り上がりを下げ、口の横まで張った面を、前へ行くほど細くする（口・目は動かさない）
    ax, y, z = np.abs(X[:, 0]), X[:, 1], X[:, 2]; hp = np.where((np.hypot((y-1.512)/.030, (z-.042+SH)/.018) < 1.35) & (ax > .045), np.minimum(ax, pl(y, z)), ax); nd = narrow(hp, y); X[:, 0] -= np.sign(X[:, 0])*nd; ck = ck+nd      # 顔の幅：耳は形を変えずに、付け根ごと寄せる
    for nm in ("X_Brows_M", "LashStrand", "LidCrease"):
        for _, bp in V.prims(nm): Q = V.get(bp["attributes"]["POSITION"]).astype(float); Q[:, 0] -= np.sign(Q[:, 0])*narrow(np.abs(Q[:, 0]), Q[:, 1]); bp["attributes"]["POSITION"] = V.add(Q)
    G0 = V.get(a["POSITION"]).astype(float)
    for _, gp in V.prims("ST_Gold"):                                            # 耳飾りも、耳たぶといっしょに動かす
        Q = V.get(gp["attributes"]["POSITION"]).astype(float); k = (np.abs(Q[:, 0]) > .05) & (Q[:, 1] > 1.455) & (Q[:, 1] < 1.50)
        for sg in (1, -1):
            j = k & (Q[:, 0]*sg > 0)
            if j.any(): c0 = (Q[j].min(0)+Q[j].max(0))/2+[0, .006, 0]; n8 = np.argsort(((G0-c0)**2).sum(1))[:12]; mv = (X-G0)[n8].mean(0)+[0, .0040, 0]; Q[j] += mv; print("耳飾り mm", (mv*1e3).round(1))
        gp["attributes"]["POSITION"] = V.add(Q)
    wk = np.unique(np.round(V.get(a["POSITION"])*2e5).astype(int), axis=0, return_inverse=True)[1].ravel(); n = np.cross(X[t[:, 1]]-X[t[:, 0]], X[t[:, 2]]-X[t[:, 0]]); q = np.stack([np.bincount(wk[t].ravel(), np.repeat(n[:, j], 3), wk.max()+1) for j in range(3)], 1); touched = np.zeros(len(X), bool); touched[t[((dx+low+a_+w2*SH+ck)[t] > 1e-5).any(1)].ravel()] = True
    N[touched] = unit(q)[wk[touched]]; a["POSITION"], a["NORMAL"] = V.add(X), V.add(N); print("耳を起こした点", int((dx > 1e-4).sum()), "最大 mm", round(float(dx.max()*1e3), 1), "耳の高さ mm", round(float(h.max()*1e3), 1))
lift_ear(); SK = V.get(SP["attributes"]["POSITION"]).astype(float); SN = V.get(SP["attributes"]["NORMAL"]).astype(float); k_ = SK[:, 1] > 1.44; SK, SN = SK[k_], SN[k_]

# 1) 板ごとに分ける
c = np.arange(len(P))
while True:
    b = c.copy(); mn = c[T].min(1)
    for j in range(3): np.minimum.at(b, T[:, j], mn)
    b = b[b]
    if (b == c).all(): break
    c = b
def grid(q):
    """1 枚の板 → 流れ × 横 の格子（表と裏のまん中）と、そのいちばん近い元の点"""
    v, u = np.unique(np.round(U[q, 1], 4), return_inverse=True)[1].ravel(), np.unique(np.round(U[q, 0], 4), return_inverse=True)[1].ravel(); n, m = v.max()+1, u.max()+1; k = v*m+u; cnt = np.bincount(k, minlength=n*m)
    G = np.stack([np.bincount(k, P[q, j], n*m)/np.maximum(cnt, 1) for j in range(3)], 1).reshape(n, m, 3); s = np.zeros(n*m, int); s[k] = q; s = s.reshape(n, m)
    for i, j in zip(*np.nonzero(cnt.reshape(n, m) == 0)): o = j-1 if j else j+1; G[i, j], s[i, j] = G[i, o], s[i, o]                     # 欠けている角は、となりで埋める
    return G, s
ids, num = np.unique(c, return_counts=True); part = {n: [np.flatnonzero(c == i) for i, x in zip(ids, num) if x == n] for n in (970, 328, 232, 548, 3534, 240)}; assert sum(len(x)*n for n, x in part.items()) == len(P)

# 2) 画像：毛の帯（8 種類を横に並べる）と、頭にかぶさる面（横に繰り返す）
def png(im):
    im = np.clip(im*255+.5, 0, 255).astype(np.uint8); h, w, n = im.shape; ch = lambda t, d: struct.pack(">I", len(d))+t+d+struct.pack(">I", zlib.crc32(t+d)); return b"\x89PNG\r\n\x1a\n"+ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, {3: 2, 4: 6}[n], 0, 0, 0))+ch(b"IDAT", zlib.compress(np.concatenate([np.zeros((h, 1), np.uint8), im.reshape(h, -1)], 1).tobytes(), 7))+ch(b"IEND", b"")
m_ = V.J["materials"][pr["material"]]; OLD = [i for i in (m_["pbrMetallicRoughness"].get("baseColorTexture"), m_.get("normalTexture"), m_["pbrMetallicRoughness"].get("metallicRoughnessTexture")) if i]; OLD = [i["index"] for i in OLD]; OLD = [i for i in OLD if json.dumps(V.J["materials"]).count('"index": %d}' % i) == 1]      # ほかで使っていない、元の髪の画像。新しい画像と入れ替える
def tex(name, im):
    d = png(im); V.B.extend(b"\0"*(-len(V.B) % 4)); V.J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d)
    if OLD: i = OLD.pop(0); V.J["images"][V.J["textures"][i]["source"]] = {"name": name, "mimeType": "image/png", "bufferView": len(V.J["bufferViews"])-1}; return i
    V.J["images"].append({"name": name, "mimeType": "image/png", "bufferView": len(V.J["bufferViews"])-1}); V.J["textures"].append({"sampler": 0, "source": len(V.J["images"])-1}); return len(V.J["textures"])-1
def nmap(h, a): d = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*a; x = np.clip(-d, -.6, .6); return np.dstack((x*.5+.5, np.full_like(x, .5), np.sqrt(1-x*x)*.5+.5))
def cards(CW=256, H=1024):
    W = CW*COLS; al, lu, hi = np.zeros((H, W)), np.full((H, W), .40), np.zeros((H, W)); y = np.arange(H); t = (y+.5)/H
    for k in range(COLS):
        n_ = (210, 190, 175, 160, 140, 105, 60, 26, 64, 34)[k]; sp = .36 if k < 6 else .40; edge = k >= 8      # 8・9 は生え際用：束にまとまらず、細い毛がまばらに消える
        for i in range(n_):
            z = np.clip(g.normal(0, .48), -1, 1)*(1 if k < 6 else 1.) if i % 3 else U_(-1, 1); e = U_(.80, .985)-.20*abs(z)*U_(0, 1)-(.18*U_(0, 1)**2); s = .004+.13*U_(0, 1)**1.3; q = np.clip((t-s)/(e-s), 0, 1)
            x = (k+.5)*CW+CW*sp*z*(1-.42*ss((q-.30)/.70))+U_(1, 4)*np.sin(U_(3, 8)*t+U_(0, 6.3))+CW*.05*U_(-1, 1)*q**2; r = U_(1.0, 2.1)*(1-.72*ss((q-.45)/.55))*(.35+.65*ss(q/.07)); on = (t > s) & (t < e); l_ = np.clip(U_(0, 1)**1.35*.85+(.12 if U_(0, 1) > .9 else 0), 0, 1)*(.82+.30*q)
            if edge: z = U_(-1, 1); e = 1-.62*U_(0, 1)**1.2; q = np.clip((t-s)/(e-s), 0, 1); on = (t > s) & (t < e); x = (k+.5)*CW+CW*.45*z+CW*.05*U_(-1, 1)*q**2+2*np.sin(U_(2, 5)*t+U_(0, 6.3)); r = U_(1.7, 2.9)*(1-.55*q)*(.35+.65*ss(q/.07)); l_ = np.clip(U_(0, 1)**1.35*.85, 0, 1)*(.82+.30*q)
            for o in range(-4, 5):
                xi = np.round(x).astype(int)+o; a = np.clip(r+.5-np.abs(xi-x), 0, 1)*on; m = a > 0; yy, xx = y[m], xi[m] % W; a = a[m]; f = 1-.35*np.abs(xi[m]-x[m])/r[m].clip(.6)
                lu[yy, xx] = lu[yy, xx]*(1-a)+l_[m]*f*a; hi[yy, xx] = hi[yy, xx]*(1-a)+(U_(.4, 1)*f)*a; al[yy, xx] = np.maximum(al[yy, xx], a)
    return al, lu, hi
def tone(l): return srgb(lin(DARK)+(lin(LIGHT)-lin(DARK))*l[..., None])
def noise(n, W): a = g.random(n); x = np.arange(W)/W*n; i = x.astype(int); f = x-i; f = f*f*(3-2*f); return a[i % n]*(1-f)+a[(i+1) % n]*f
al, lu, hi = cards(); W = H = 1024; v, u = np.mgrid[0:H, 0:W]/1024.; h = sum(w*noise(n, 4096)[(((u+a*np.sin(6.283*v*f+n)) % 1)*4096).astype(int) % 4096] for n, w, a, f in ((13, .22, .006, 1), (47, .25, .005, 1), (120, .30, .003, 2), (260, .35, .002, 2), (420, .30, .001, 1))); h = (h-h.mean())/h.std()
MAT = len(V.J["materials"]); pb = lambda a, r: {"baseColorTexture": {"index": a}, "metallicFactor": 0., "roughnessFactor": r}
V.J["materials"].append({"name": "HairStrand", "alphaMode": "MASK", "alphaCutoff": .42, "doubleSided": True, "pbrMetallicRoughness": pb(tex("hair_strand", np.dstack((tone(lu), al))), .86), "normalTexture": {"index": tex("hair_strand_n", nmap(hi, .30)[::2, ::2])}})
base = V.J["materials"][pr["material"]]; base.update(alphaMode="OPAQUE", doubleSided=True, pbrMetallicRoughness=pb(tex("hair_base", tone(np.clip(.27+.15*h, 0, 1))), .90), normalTexture={"index": tex("hair_base_n", nmap(h, .16)[::2, ::2])}); base.pop("alphaCutoff", None)

# 3) 頭にかぶさる面：生え際をぐるりと一周する曲線（HAIRLINE）から結び目まで、1 枚の丸い面を張る。元の面は頭頂が平らで、額の側に穴があるので使わない
q = part[3534][0]; HC = np.array([0, 1.560, .040])
def ring_line(n):
    """生え際の曲線：前から右回りに一周する、角度と高さ"""
    H = np.array(HAIRLINE, float); d = np.r_[0, np.cumsum(np.hypot(np.diff(H[:, 0])*.0014, np.diff(H[:, 1])))]; x = np.linspace(0, d[-1], n); a, y = np.interp(x, d, H[:, 0]), np.interp(x, d, H[:, 1])
    for _ in range(int(n*.22)): a[1:-1] = .5*a[1:-1]+.25*(a[:-2]+a[2:]); y_ = np.r_[y[1], y, y[-2]]; y = .5*y+.25*(y_[:-2]+y_[2:])
    return np.r_[a, 360-a[-2::-1]], np.r_[y, y[-2::-1]]
ear = (((SK[:, 1]-1.508)/.036)**2+((SK[:, 2]-.043+SH)/.021)**2 < 1) & (np.abs(SK[:, 0]) > .058)
ti = V.get(SP["indices"]).reshape(-1, 3).astype(int); rn = np.full(len(k_), -1); rn[k_] = np.arange(k_.sum()); ti = rn[ti]; fi = ti[(ti >= 0).all(1)]; tc = fi[~ear[fi].any(1)]
def ray3(D, tri, Y, o):
    """点 o から向き D（複数）へ測った、面のいちばん外までの長さ"""
    a0, e1_, e2_ = Y[tri[:, 0]], Y[tri[:, 1]]-Y[tri[:, 0]], Y[tri[:, 2]]-Y[tri[:, 0]]; s = o-a0; q = np.cross(s, e1_); w = (e2_*q).sum(1); c_, k0 = np.cross(e2_, s), np.cross(e1_, e2_); out = np.full(len(D), np.nan)
    a, u, v = -(D @ k0.T), D @ c_.T, D @ q.T; a = np.where(np.abs(a) < 1e-14, 1e-14, a); u, v, r = u/a, v/a, w/a; r = np.where((u >= -.01) & (v >= -.01) & (u+v <= 1.01) & (r > .02), r, -1).max(1); return np.where(r > 0, r, np.nan)
ha, hy = ring_line(121); NC_, NR = len(ha), 26; hd = np.stack([np.sin(np.radians(ha)), 0*ha, np.cos(np.radians(ha))], 1); HL0 = np.zeros((NC_, 3))
for i in range(NC_): o = np.array([0, hy[i], .04]); r = ray3(hd[i:i+1], tc, SK, o)[0]; HL0[i] = o+hd[i]*r
k = np.isnan(HL0[:, 0]); r = np.linalg.norm(HL0-np.stack([0*hy, hy, 0*hy+.04], 1), axis=1); r[k] = np.interp(np.flatnonzero(k), np.flatnonzero(~k), r[~k])
for _ in range(4): r = np.r_[r[0], .5*r[1:-1]+.25*(r[:-2]+r[2:]), r[-1]]
HL0 = np.stack([0*hy, hy, 0*hy+.04], 1)+hd*r[:, None]; ax = unit(POLE-HC); a = unit(HL0-HC); wa = np.arccos(np.clip(a @ ax, -1, 1)); g_ = np.linspace(0, 1, NR)**1.25; gw = g_[None, :, None]*wa[:, None, None]; CD = (np.sin(wa[:, None, None]-gw)*a[:, None]+np.sin(gw)*ax)/np.sin(wa)[:, None, None]
rs = np.concatenate([ray3(x, tc, SK, HC) for x in CD.reshape(-1, 3)[None].reshape(-1, 3)[np.arange(NC_*NR)].reshape(NC_, NR, 3)]).reshape(NC_, NR); bad = np.isnan(rs); rs = np.where(bad, np.nanmean(rs), rs); wrap = lambda Z: np.pad(np.concatenate([Z[-2:-1], Z, Z[1:2]]), ((0, 0), (1, 1)), mode="edge"); avg = lambda Z: (lambda W_: .25*(W_[:-2, 1:-1]+W_[2:, 1:-1]+W_[1:-1, :-2]+W_[1:-1, 2:]))(wrap(Z))
for _ in range(400): rs = np.where(bad, avg(rs), rs)                          # 耳の所は、まわりの頭の面でならして埋める
K = SKULL; o = HC-np.array(K["c"]); ab = np.stack([np.full((NC_, NR), K["side"]), np.where(CD[..., 1] > -.1, K["up"], K["down"]), np.where(CD[..., 2] > 0, K["front"], K["back"])], 2); A_, B_, C_ = ((CD/ab)**2).sum(2), (CD*o/ab**2).sum(2), ((o/ab)**2).sum(2)-1; el = (-B_+np.sqrt(B_*B_-A_*C_))/A_
yy_ = HC[1]+CD[..., 1]*rs; up_ = ss(g_[None]*wa[:, None]/.62)*ss((yy_-1.470)/.080); full = np.clip(el, rs+.0030, rs+.0120-.0055*ss((.02-HC[2]-CD[..., 2]*rs)/.04)); want = rs+.0010+(full-rs-.0010)*up_; floor_ = rs+.0010+.0018*ss(g_/.25)
for _ in range(14): want = np.maximum(np.where(g_ == 0, want, .5*want+.5*avg(want)), floor_); want[:, -1] = want[:-1, -1].mean()
CP = HC+CD*want[..., None]; print('結び目の移動 mm', ((CP[0, -1]-ax*.003-POLE)*1e3).round(1)); POLE = CP[0, -1]-ax*.003; print("殻：地肌からの浮き mm", np.round(np.percentile((want-rs)*1e3, (0, 50, 100)), 1), "欠けを埋めた点", int(bad.sum()))
X = CP.reshape(-1, 3); i = (np.arange(NC_-1)[:, None]*NR+np.arange(NR-1)[None]).ravel(); t = np.concatenate([np.stack([i, i+NR, i+1], 1), np.stack([i+1, i+NR, i+NR+1], 1)]); src = q[np.array([int(np.argmin(((P[q]-p)**2).sum(1))) for p in X])]
f = np.cross(X[t[:, 1]]-X[t[:, 0]], X[t[:, 2]]-X[t[:, 0]]); flip = (f*(X[t].mean(1)-HC)).sum() < 0; t = t[:, [0, 2, 1]] if flip else t; f = -f if flip else f; XN = np.stack([np.bincount(t.ravel(), np.repeat(f[:, j], 3), len(X)) for j in range(3)], 1).reshape(NC_, NR, 3); XN[0] = XN[-1] = XN[0]+XN[-1]; XN[:, -1] = ax; XN = unit(XN).reshape(-1, 3)
rnd_ = lambda p: unit(p-np.stack([0*p[:, 0], np.minimum(HC[1], p[:, 1]-.004), 0*p[:, 0]+HC[2]], 1)); XN = unit(XN*.6+rnd_(X)*.5)      # 面の小さなでこぼこが、灰色の光に見えないように
e1 = np.array([1., 0, 0]); eb = np.cross(ax, e1); az = np.unwrap(np.arctan2(a @ eb, a @ e1))/(2*np.pi); assert (np.diff(az)*np.sign(az[-1]-az[0]) > 0).all(), '生え際が結び目から見て折り返している。面が重なる'; az = np.repeat(az, NR); po = np.arccos(np.clip(unit(X-HC) @ ax, -1, 1))
SHELL = dict(P=X, N=XN, U=np.stack([az*9, po/2.4], 1), C=(.62+.38*ss((po-.10)/.45))*(1-.22*ss((X[:, 1]-1.52)/-.04)), S=src, T=t)

# 4) 帯を置く
B = dict(P=[], N=[], U=[], C=[], S=[], T=[])
def card(cen, side, w, nor, col, s, shade, v0=.0, v1=1., tilt=.40, m=3):
    """中心線・横の向き・幅・面の向きから、帯を 1 本作る。画像の縦が毛の流れ（v0 が根もと）"""
    n = len(cen); b0 = sum(map(len, B["P"])); z = np.linspace(-1, 1, m); side = unit(side-(side*nor).sum(1, keepdims=True)*nor*.0); ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(cen, axis=0), axis=1))]; ln /= ln[-1]
    p = cen[:, None]+side[:, None]*(z[None, :, None]*w[:, None, None]*.5)-nor[:, None]*(z*z*.10)[None, :, None]*w[:, None, None]; nn = unit(nor[:, None]+side[:, None]*(z*tilt)[None, :, None]); m_ = U_(0, 1) < .5; x = (z if m_ else -z)*.46+.5
    B["P"].append(p.reshape(-1, 3)); B["N"].append(nn.reshape(-1, 3)); B["U"].append(np.stack(np.broadcast_arrays(((col+x)/COLS)[None, :], (v0+(v1-v0)*ln)[:, None]), 2).reshape(-1, 2)); B["C"].append(np.repeat(shade, m)); B["S"].append(np.repeat(s, m))
    i = (b0+np.arange(n-1)[:, None]*m+np.arange(m-1)[None]).ravel(); f = np.stack([np.stack([i, i+1, i+m], 1), np.stack([i+1, i+m+1, i+m], 1)], 1).reshape(-1, 3)
    fl = (np.cross(p[1:, 1]-p[:-1, 1], p[:-1, -1]-p[:-1, 0])*nor[:-1]).sum() > 0; B["T"].append(f[:, [0, 2, 1]] if fl else f)
def along(G, s, a, t0, t1, n):
    """格子の横の位置 a（-1〜1）の線を、t0〜t1 で n 点に"""
    R, m = G.shape[:2]; x = np.linspace(t0, t1, n)*(R-1); i = np.clip(x.astype(int), 0, R-2); f = (x-i)[:, None]; y = (np.broadcast_to(a, n)+1)/2*(m-1); j = np.clip(y.astype(int), 0, m-2); h = (y-j)[:, None]
    p = (G[i, j]*(1-h)+G[i, j+1]*h)*(1-f)+(G[i+1, j]*(1-h)+G[i+1, j+1]*h)*f; sd = unit((G[i, -1]-G[i, 0])*(1-f)+(G[i+1, -1]-G[i+1, 0])*f); return p, sd, s[i, j]
def smooth(G, it):
    G = G.copy()
    for _ in range(it): G[1:-1] = .5*G[1:-1]+.25*(G[:-2]+G[2:])
    return G
def onto(p, V_, N_, h, lim):
    """点を、いちばん近い面の h だけ上へ"""
    k = ((p[:, None]-V_[None])**2).sum(2); i = np.argsort(k, 1)[:, :4]; w = 1/(np.take_along_axis(k, i, 1)+1e-7); w /= w.sum(1, keepdims=True); n = unit((N_[i]*w[..., None]).sum(1)); q = (((p[:, None]-V_[i])*n[:, None]).sum(2)*w).sum(1); return p-n*np.clip(q-h, -lim, lim)[:, None], n
rot = lambda sd, n, a: sd*np.cos(a)+n*np.sin(a)

# ポニーテール
R_ = [(smooth(G, 10)+(POLE-POLE0), s) for G, s in map(grid, part[970])]; al_ = np.concatenate([G.reshape(-1, 3) for G, _ in R_]); yb = np.linspace(al_[:, 1].min(), al_[:, 1].max(), 40); ctr = np.array([al_[np.abs(al_[:, 1]-y) < .02][:, [0, 2]].mean(0) for y in yb]); rad = np.array([np.percentile(np.linalg.norm(al_[np.abs(al_[:, 1]-y) < .02][:, [0, 2]]-o, axis=1), 90) for y, o in zip(yb, ctr)])
for G, s in R_:
    for i in range(PONY):
        thin = i >= PONY-2; n = 26; t1 = U_(.80, 1.); p, sd, sr_ = along(G, s, U_(-.95, .95)+U_(-.35, .35)*np.linspace(0, 1, n), 0, t1, n); x = np.linspace(0, 1, n); tn = unit(np.gradient(p, axis=0)); o = np.stack([p[:, 0]-np.interp(p[:, 1], yb, ctr[:, 0]), np.zeros(n), p[:, 2]-np.interp(p[:, 1], yb, ctr[:, 1])], 1); rr = np.linalg.norm(o, axis=1)/np.interp(p[:, 1], yb, rad); o = unit(o); top = ss((p[:, 1]-1.56)/.05)[:, None]; o = unit(o*(1-top)+unit(p-HC)*top)
        k = np.where(o[:, 2] > 0, .25, 1.)*ss(x/.25); lat = unit(np.cross(tn, o)); p = p+o*(U_(-.002, .010)*k)[:, None]+lat*(U_(.001, .005)*np.sin(U_(4, 9)*x+U_(0, 6.3))*ss(x/.3))[:, None]; fl = unit(np.cross(sd, tn)); fl *= np.sign((fl*o).sum(1).mean()); p = POLE+(p-POLE)*(.22+.78*ss((x+.02)/.15))[:, None]
        w = (U_(.004, .008) if thin else U_(.017, .030))*(.34+.66*ss(x/.22)); nor = unit(fl*.30+o*.70); e_ = unit(lat*.55*np.sign((lat*sd).sum())+sd*.45); card(p, rot(e_, o, np.radians(U_(-38, 38))), w, nor, int(U_(6, 8)) if thin else int(U_(0, 6)), sr_, (.50+.50*ss((rr-.10)/.75))*U_(.86, 1.12)*(.78+.22*ss(x/.12)), v0=.07)
# 顔の両脇の束と前髪
def ray_r(p, tri, Y):
    """頭の縦の軸（z=.04）から、点 p の向きへ水平に測った、面 (Y, tri) のいちばん外までの長さ"""
    d = np.array([p[0], 0, p[2]-.04]); d /= np.linalg.norm(d); o = np.array([0, p[1], .04]); a0, e1_, e2_ = Y[tri[:, 0]], Y[tri[:, 1]]-Y[tri[:, 0]], Y[tri[:, 2]]-Y[tri[:, 0]]; h = np.cross(d, e2_); a = (e1_*h).sum(1); a = np.where(np.abs(a) < 1e-14, 1e-14, a); s = o-a0; u = (s*h).sum(1)/a; q = np.cross(s, e1_); v = (q @ d)/a; r = (e2_*q).sum(1)/a; k = (u >= -.01) & (v >= -.01) & (u+v <= 1.01) & (r > .01); return r[k].max() if k.any() else np.nan
ft_ = V.get(SP["indices"]).reshape(-1, 3).astype(int); q = np.full(len(k_), -1); q[k_] = np.arange(k_.sum()); ft_ = q[ft_]; ft_ = ft_[(ft_ >= 0).all(1)]; ft_ = ft_[(SK[ft_][:, :, 2].min(1) > .06) & (SK[ft_][:, :, 1].min(1) > 1.50)]      # 額
FS = np.flatnonzero((SK[:, 2] > .06) & (np.abs(SK[:, 0]) < .095) & (SK[:, 1] > 1.44))
def front(G, s, a, t1, w, shade, col, h, roll, n, wave, v1=1., brow=None):
    x = np.linspace(0, 1, n); p, sd, sr_ = along(G, s, a, 0, t1, n); o = unit(p-HC-np.array([0, 1, 0])*np.minimum(p[:, 1]-HC[1], 0)[:, None]); tn = unit(np.gradient(p, axis=0)); lat = unit(np.cross(tn, o)); p = p+o*(h*ss(x/.3)-.0012*(1-ss(x/.12)))[:, None]+lat*(wave*np.sin(U_(3, 7)*x+U_(0, 6.3))*ss(x/.4))[:, None]
    V2, N2 = np.r_[X, SK[FS]], np.r_[XN, SN[FS]]; k = ((p[:, None]-V2[None])**2).sum(2); i4 = np.argsort(k, 1)[:, :4]; w4 = 1/(np.take_along_axis(k, i4, 1)+1e-6); w4 /= w4.sum(1, keepdims=True); m4 = unit((N2[i4]*w4[..., None]).sum(1)); sd4 = (((p[:, None]-V2[i4])*m4[:, None]).sum(2)*w4).sum(1); lo = .0005+(h+.0015)*ss(x/.15)-.0020*(1-ss(x/.08)); to = np.maximum(np.where(sd4 > .004, .004+(sd4-.004)*.22, sd4)*ss(x/.30), lo); p = smooth(p+m4*(to-sd4)[:, None], 3)      # 頭と額の面からの浮きをそろえる
    if brow is not None:                                                    # 額に埋もれないよう、肌の面から brow だけ外へ
        for q in p: r = ray_r(q, ft_, SK); l = np.hypot(q[0], q[2]-.04); r = l if np.isnan(r) else max(l, r+brow); q[[0, 2]] = np.array([q[0], q[2]-.04])*r/l+[0, .04]
        p = smooth(p, 2)
    fl = unit(np.cross(sd, tn)); fl *= np.sign((fl*o).sum(1).mean()); card(p, rot(unit(lat*np.sign((lat*sd).sum())+sd*.6), o, np.radians(roll)), w*(.45+.55*ss(x/.25)), unit(o*.7+fl*.3), col, sr_, shade*(.80+.20*ss(x/.2)), v1=v1)
for G, s in map(grid, part[328]):
    G = smooth(G, 6)
    for i in range(LOCK): thin = i == LOCK-1; front(G, s, U_(-1.2, 1.2), U_(.74, 1.), U_(.003, .006) if thin else U_(.009, .015), U_(.80, 1.12), int(U_(6, 8)) if thin else int(U_(1, 6)), U_(-.001, .003), U_(-28, 28), 22, U_(.0005, .0025))
G, s = grid(part[548][0]); G = smooth(G, 3)[:7]; tip = G[-1]*[1.14, 1, 1]; tip[:, 1] = 1.5275-.012*np.abs(np.linspace(-1, 1, G.shape[1]))**2; tip[:, 2] += .004; k = np.linspace(0, 1, 10)[1:, None, None]; G = smooth(np.concatenate([G, G[-1]*(1-k)+tip*k]), 3); s = np.concatenate([s[:7], np.repeat(s[6:7], 9, 0)])      # 元の板は毛先が内へ折り返して上を向いているので、その手前から眉の上まで素直に下ろす
for i in range(BANG):                                                       # 前髪：額が透ける薄い束。長さと流れる向きをばらし、毛先はまばらに消す。中央は短め、両端は長めで横の束へつなぐ
    a = np.clip(-1+2*(i % (BANG//2)+U_(0, 1))/(BANG//2), -1, 1); under = i < BANG//2; n = 18; x = np.linspace(0, 1, n); T1 = (U_(.82, .92) if under else U_(.90, 1.)); fan = a*(1+.10*x**2)+(U_(-.10, .10)+.07*np.sign(a))*x**2.2; kind = i % 6; col = int(U_(6, 8)) if kind == 5 else (int(U_(8, 10)) if kind < 2 else int(U_(2, 6)))
    front(G, s, np.clip(fan, -1.25, 1.25), T1, U_(.0035, .006) if kind == 5 else U_(.008, .013), U_(.80, 1.10), col, U_(0, .0016) if under else U_(.0008, .0032), U_(-12, 12), n, U_(.0003, .0014), brow=U_(.0022, .0036) if under else U_(.0034, .0055))
# 生え際ともみ上げ（ブラウスコーデの子と同じ考え方）：耳の上をかすめて後ろへ流し、耳の裏からうなじまで生え際を下ろす。
#   毛先を肌の側に向けて並べ、長さをばらして、ふちを 1 本ずつの毛でぼかす（面のふちが線に見えると、かつらに見える）
ear = (((SK[:, 1]-1.508)/.036)**2+((SK[:, 2]-.043+SH)/.021)**2 < 1) & (np.abs(SK[:, 0]) > .058); HK, HN = SK[~ear], SN[~ear]      # 肌の面（耳を除く）
ti = V.get(SP["indices"]).reshape(-1, 3).astype(int); rn = np.full(len(k_), -1); rn[k_] = np.arange(k_.sum()); ti = rn[ti]; ti = ti[(ti >= 0).all(1)]; ti = ti[~(ear[ti].any(1) & (SK[ti][:, :, 2].mean(1) > .024-SH)) & (SK[ti][:, :, 1].max(1) < 1.56)]; ta, t1_, t2_ = SK[ti[:, 0]], SK[ti[:, 1]]-SK[ti[:, 0]], SK[ti[:, 2]]-SK[ti[:, 0]]
def skin_r(p):
    """頭の縦の軸（z=.04）から、点 p の向きへ水平に測った、肌の外側までの長さ（耳を除く）"""
    d = np.array([p[0], 0, p[2]-.04]); d /= np.linalg.norm(d); o = np.array([0, p[1], .04]); h = np.cross(d, t2_); a = (t1_*h).sum(1); a = np.where(np.abs(a) < 1e-14, 1e-14, a); s = o-ta; u = (s*h).sum(1)/a; q = np.cross(s, t1_); v = (q @ d)/a; r = (t2_*q).sum(1)/a; k = (u >= -.01) & (v >= -.01) & (u+v <= 1.01) & (r > .01); return r[k].max() if k.any() else None
in_ear = lambda p: (((p[:, 1]-1.505)/.030)**2+((p[:, 2]-.042+SH)/.0135)**2 < 1) & (np.abs(p[:, 0]) > .055)
def march(p, w_, L, n, h, turn=0., side=False):
    """肌の上を、向き w_ へ長さ L だけ進む"""
    o, m_ = [], []; p = p.copy()
    for i in range(n):
        q_, nn = onto(p[None], HK, HN, h, .008); q_, nn = q_[0], nn[0]
        if side:
            y_ = (q_[1]-1.506)/.036
            if abs(q_[0]) > .045 and abs(y_) < 1 and q_[2] > .041-SH-.0140*np.sqrt(1-y_*y_): q_[2] = .041-SH-.0140*np.sqrt(1-y_*y_)          # 耳の裏の付け根に沿って下ろす
            r = skin_r(q_); a = q_-[0, q_[1], .04]; l = np.linalg.norm(a)
            if r is not None and abs(r+h-l) < .012: q_ = q_+a/l*(r+h-l)
        o.append(q_); m_.append(nn); w_ = unit(w_-nn*(w_ @ nn)); w_ = unit(w_+np.array([0, 0, turn])/n); p = q_+w_*L/(n-1)
    return np.array(o), np.array(m_)
fill = lambda R: np.array([np.where(np.isnan(x), np.interp(np.arange(len(x)), np.flatnonzero(~np.isnan(x)), x[~np.isnan(x)]), x) if (~np.isnan(x)).any() else x for x in R])
i = np.arange(NC_-1)*NR; loop = np.stack([i, i+NR], 1); mid = X[loop].mean(1); L_ = np.linalg.norm(X[loop[:, 0]]-X[loop[:, 1]], axis=1); nb = 0; ang = lambda p: np.degrees(np.arctan2(np.abs(p[..., 0]), p[..., 2]-.04))
AX, AN, AS = X, XN, src
def comb(p0, L, n, h, spread=0.):
    """面の上を、結び目へ向かって長さ L だけなで上げる（結び目は通り越さない）"""
    o, m_ = [], []; p = p0.copy(); L = min(L, .93*np.linalg.norm(p0-POLE))
    for i in range(n): q_, nn = onto(p[None], AX, AN, h*np.sin(np.pi*min((i+.6)/(n-.2), 1))+.0004, .012); q_, nn = q_[0], nn[0]; o.append(q_); m_.append(nn); w_ = unit(POLE-q_); w_ = unit(w_-nn*(w_ @ nn)); w_ = unit(w_+np.cross(nn, w_)*spread*(1-i/n)); p = q_+w_*L/(n-1)
    return np.array(o), np.array(m_)
HL = CP[(ha > 99) & (ha < 261), 0]; hs = np.r_[0, np.cumsum(np.linalg.norm(np.diff(HL, axis=0), axis=1))]
def at_line(x): return np.array([np.interp(x, hs, HL[:, j]) for j in range(3)])
for i in range(150):                                                        # なで上げた毛：生え際から結び目の手前まで。面の継ぎ目もこれで隠れる
    p0 = at_line((i+U_(0, 1))/150*hs[-1]); p, nn = comb(p0+unit(POLE-p0)*U_(0, .012), U_(.075, .125), 13, U_(.0012, .0022), U_(-.05, .05)); j = int(np.argmin(((AX-p0)**2).sum(1))); x = np.linspace(0, 1, 13)
    card(p, np.cross(nn, np.gradient(p, axis=0)), U_(.007, .014)*(.8+.2*ss(x/.3))*(1-.35*ss((x-.6)/.4)), nn, int(U_(0, 4)), np.full(13, AS[j]), np.full(13, U_(.80, .96)), v0=1., v1=.03, tilt=.2, m=2); nb += 1
# 顔まわりから後ろへなでつけた毛：こめかみ・耳の上・額から、丸い頭に沿って結び目まで。少しずつ浮かせて、ふわっとさせる
fr = np.flatnonzero(ang(mid) < 116)
for i in fr:
    for _ in range(int(L_[i]/.0019*SLICK/4+U_(0, 1))):
        p0 = X[loop[i, 0]]+(X[loop[i, 1]]-X[loop[i, 0]])*U_(0, 1); p0 = p0+(POLE-p0)*U_(0, .07); a, b = unit(p0-HC), unit(POLE+np.array([U_(-.012, .012), U_(-.010, .012), 0])-HC); w_ = np.arccos(np.clip(a @ b, -1, 1)); n = 15; x = np.linspace(0, 1, n); T1 = U_(.55, .97); k = x[:, None]*T1; d = (np.sin((1-k)*w_)*a+np.sin(k*w_)*b)/np.sin(w_); p, nn = onto(HC+d*.105, AX, AN, 0., .06); p, nn = onto(p, AX, AN, 0., .03); lat = unit(np.cross(nn, np.gradient(p, axis=0))); thin = U_(0, 1) < .22
        p = p+nn*(U_(.0010, .0042)*np.sin(np.pi*np.clip(x*1.02, 0, 1))**.7-.0004)[:, None]+lat*(U_(.0005, .0025)*np.sin(U_(2, 6)*x+U_(0, 6.3))*np.sin(np.pi*x))[:, None]; j = src[loop[i, 0]]
        card(p, lat, (U_(.003, .006) if thin else U_(.010, .018))*(.7+.3*ss(x/.2))*(1-.45*ss((x-.6)/.4)), nn, int(U_(6, 8)) if thin else int(U_(0, 5)), np.full(n, j), np.full(n, U_(.80, 1.10))*(1-.2*ss((x-.8)/.2)), v0=1., v1=.03, tilt=.25)
for i in range(260):                                                        # 生え際のぼかし：毛の流れに沿って、細い毛が肌の上で短く消える
    p0 = at_line((i+U_(0, 1))/260*hs[-1]); a_, na = comb(p0, .016, 4, .0008); aw = unit(p0-POLE); lat = np.cross(na[0], aw); b_, n2 = march(p0, unit(aw+lat*U_(-.25, .25)), U_(.0045, .0095), 5, .0008, side=True); p = np.r_[a_[:0:-1], b_]; nn = np.r_[na[:0:-1], n2]; j = int(np.argmin(((AX-p0)**2).sum(1)))
    if in_ear(p).any(): continue
    card(p, np.cross(nn, np.gradient(p, axis=0)), np.full(8, U_(.006, .010)), nn, int(U_(8, 10)), np.full(8, AS[j]), np.full(8, U_(.74, 1.)), v0=.0, v1=1., tilt=.1, m=2); nb += 1
for i in range(9):                                                          # こぼれた産毛：数本だけ、うなじへ細く落とす
    p0 = at_line(U_(.12, .88)*hs[-1]); p, nn = march(p0, np.array([U_(-.3, .3), -1, 0]), U_(.014, .026), 9, .0012, side=True); j = int(np.argmin(((AX-p0)**2).sum(1)))
    if not in_ear(p).any(): card(p, np.cross(nn, np.gradient(p, axis=0)), np.full(9, .0035), nn, 7, np.full(9, AS[j]), np.full(9, .85), v0=.1, v1=1., tilt=.1, m=2); nb += 1
# こめかみと耳の上：短い毛を流れに沿って並べる。耳の上は、耳の先に少しかぶせる
fi = V.get(SP["indices"]).reshape(-1, 3).astype(int); fi = rn[fi]; fi = fi[(fi >= 0).all(1)]; fi = fi[SK[fi][:, :, 1].max(1) < 1.56]
for i in range(len(loop)):
    p0 = mid[i]
    if ang(p0) > 102: continue
    over = float(ss((p0[1]-1.524)/.006)*ss((p0[2]-.018+SH)/.006)*ss((.064-SH-p0[2])/.006)); n0 = unit(XN[loop[i]].sum(0))
    for _ in range(int(L_[i]/.0013+U_(0, 1))):
        q0 = X[loop[i, 0]]+(X[loop[i, 1]]-X[loop[i, 0]])*U_(0, 1); aw = unit(q0-POLE); aw = unit(aw-n0*(aw @ n0)); lat = np.cross(n0, aw); aw = unit(aw+lat*U_(-.22, .22)); x = np.linspace(-.022, 0, 5)[:-1]; a_, na = onto(q0+aw*x[:, None], X, XN, .0012, .02)
        if over > .3:
            x = np.linspace(0, 1, 10); p = q0+np.stack([0*x, .004*(1-x)-U_(.002, .0085)*np.sin(np.pi*x)+.003*x, (.55-x)*U_(.022, .034)], 1); p[:, 1] = np.maximum(p[:, 1], 1.5415+U_(0, .0030)); lift_ = U_(.0014, .0028)*np.sin(np.pi*x)
            for q, z in zip(p, lift_): r = np.nanmax([ray_r(q, fi, SK), ray_r(q, t, X), 0]); l = np.hypot(q[0], q[2]-.04); r = np.clip(r+.0008+z, l-.006, l+.0005+z*3.2); q[[0, 2]] = np.array([q[0], q[2]-.04])*r/l+[0, .04]
            p = smooth(p, 3); nn = np.repeat(n0[None], 10, 0); card(p, np.cross(nn, np.gradient(p, axis=0)), U_(.004, .008)*(.6+.4*np.sin(np.pi*x)), nn, int(U_(2, 7)), np.full(10, src[loop[i, 0]]), np.full(10, U_(.76, 1.0)), v0=.0, v1=1., tilt=.2, m=2); nb += 1; continue
        b_, n2 = march(q0, aw, .003+.013*U_(0, 1)**2, 6, .0009)
        p = smooth(np.r_[a_, b_], 2); nn = np.r_[na, n2]; nn[4:] = unit(nn[4:]+n0*(1-np.linspace(0, 1, 6))[:, None]); card(p, np.cross(nn, np.gradient(p, axis=0)), np.full(10, U_(.0045, .0080)), nn, int(U_(8, 10)), np.full(10, src[loop[i, 0]]), np.full(10, U_(.72, 1.0)), v0=.0, v1=1., tilt=.1, m=2); nb += 1
# もみ上げ：耳の前へふわっと引き出した細い毛。肌に沿う短い毛と、少し浮いて耳たぶの高さまで落ちる毛を混ぜる
for sg in (1, -1):
    for i in range(90):
        f_ = ((i+U_(0, 1))/90)**.8; long = i % 6 == 0 and f_ > .55; th = 56+18*f_; q0 = np.array([np.interp(th, ha, CP[:, 2, j]) for j in range(3)])*[sg, 1, 1]; n = 16; p, nn = march(q0, np.array([0, -1., U_(-.15, .10)]), U_(.045, .072) if long else U_(.006, .014)+.032*f_**2, n, .0010, U_(-.10, .12)); x = np.linspace(0, 1, n); j = int(np.argmin(((X-q0)**2).sum(1)))
        if long: p = p+nn*(U_(.0015, .0050)*np.sin(np.pi*np.clip(x*.9, 0, 1)))[:, None]; p[:, 2] += U_(.001, .004)*np.sin(U_(3, 5)*x)*x
        if in_ear(p).any(): continue
        card(p, np.cross(nn, np.gradient(p, axis=0)), np.full(n, U_(.0045, .0070) if long else U_(.005, .008))*(1-.3*x), nn, 7 if long else int(U_(8, 10)), np.full(n, src[j]), np.full(n, U_(.74, 1.0)), v0=.0, v1=1., tilt=.1, m=2); nb += 1
# 5) 書き込む：面（元の材質）・帯（新しい材質）・結び目のゴム（元の形のまま）
ring = np.concatenate(part[240]); rt = T[np.isin(T[:, 0], ring)]; k = np.zeros(len(P), int); k[ring] = np.arange(len(ring))+len(SHELL["P"]); D = {a: np.concatenate(b) for a, b in B.items()}
rc = P[ring].mean(0); a = np.linalg.svd(P[ring]-rc, full_matrices=False)[2][2]; b = unit(np.array([0, .30, -.95])); a = a*np.sign(a @ b); v = np.cross(a, b); M = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); M = np.eye(3)+M+M @ M/(1+a @ b); P[ring] = POLE+b*.005+((P[ring]-rc)*.44) @ M.T; N0[ring] = N0[ring] @ M.T      # 取っ手のように大きい輪を、毛束に合う大きさへ
SHELL = dict(P=np.r_[SHELL["P"], P[ring]], N=np.r_[SHELL["N"], N0[ring]], U=np.r_[SHELL["U"], np.stack([P[ring, 0]*20, P[ring, 1]*0+.5], 1)], C=np.r_[SHELL["C"], np.full(len(ring), .75)], S=np.r_[SHELL["S"], ring], T=np.r_[SHELL["T"], k[rt]])
def prim(d, mat):
    s = d["S"]; ct = V.J["accessors"][A["JOINTS_0"]]["componentType"]; col = np.repeat(np.clip(d["C"], 0, 1.)[:, None], 3, 1)
    return {"attributes": {"POSITION": V.add(d["P"]), "NORMAL": V.add(unit(d["N"])), "TEXCOORD_0": V.add(d["U"], "VEC2"), "COLOR_0": V.add(col), "JOINTS_0": V.add(JO[s], "VEC4", ct), "WEIGHTS_0": V.add(WE[s], "VEC4")}, "indices": V.add(d["T"].ravel(), "SCALAR", 5125, 34963), "material": mat, "mode": 4}
i = mesh["primitives"].index(pr); mesh["primitives"][i:i+1] = [prim(SHELL, pr["material"]), prim(D, MAT)]
for d in (SHELL, D): assert np.isfinite(d["P"]).all() and np.isfinite(d["N"]).all()
V.save(sys.argv[2]); print("三角形 面", len(SHELL["T"]), "帯", len(D["T"]), "（元", len(T), "） うぶ毛", nb, "wrote", sys.argv[2])
