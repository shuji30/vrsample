# ニットの子の顔立ちと前髪の仕上げ（後処理）。元は必ず控え export/girl-knit-before-glam.vrm を使う。このあと slim_vrm.py で軽くする
#   python -I blender/girl-knit/scripts/glam_knit.py blender/girl-knit/export/girl-knit-before-glam.vrm <出力.vrm>
#   目を大きく開く、目から口までを詰める、頬からあごを細く、前髪を軽く（額と眉が透ける）、唇と目元の色、髪の灰色の照りを弱く
#   形は「位置の関数」で動かし、表情で動いたあとの形にも同じ式を掛ける
import sys, importlib.util
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent.parent/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss
vrm_io.NC["MAT4"] = 16
K = dict(
    eye=.86, near=.0025, drop=.0015, fwd=.0013, lid=-.08,      # 目の倍率、左右の目を内へ寄せる量（m）、眼球だけを下げる量（目尻を下げたまぶたに合わせる）と前へ出す量（縮めると奥へ下がって見える）、まぶたの開き（まばたきの動きを逆へ進める割合）
    iris=.95, iris_g=.65, iris_d=1.10,      # 黒目の大きさの倍率（目の画像の中で縮める）、灰色に寄せる割合、明るさ
    vline=.0024, round=.0032,      # あごの線を卵形にする量（片側。口より下だけ。.007 ではとがった）、あご先の横に丸みを足す量
    inner=.0016, outer=.0040,      # 目頭、目尻を下げる量（m）
    bridge=.0040,                 # 目と目の間の鼻筋を下げる量（m。鼻先は変えない）
    under=.0112,                  # あごの裏を首へ向かって持ち上げる量（m。平らに垂れていると、横から二重あごに見える）
    hollow=.0034, under_lid=.0016,                # 目の下の外側のくぼみを埋める量、下まぶたを目玉に合わせて前へ出す量（m）
    # 福相（人相学で幸福の顔とされる特徴）：smile 口角を上げる、tip 鼻先を丸く、full 頬をふっくら、round あごを丸く、brow 眉間を広めに弧を描く、ear の最後 耳たぶを大きく
    malar=(.0010, .0036), under_malar=.0, contour=(.04, .0), smile=.0030, tip=.13, wink=.0006,      # 頬骨の丸み：目尻の下を外と前へ張り出す量（斜めから見た輪郭のえぐれを埋める）、頬骨の下をくぼませる量、頬骨の下の影と上の明るさの濃さ、閉じたまぶたを前へ出す量（m）
    ear=(.0100, .0012, .0050, .0010, .0050, .14, .0035), nape=.0028,      # 耳：上の縁を外へ起こす量、耳たぶを頭へ寄せる量。頭：横を狭める量、耳の後ろをさらに狭める量（片側、m。.0065 では耳の裏が崖になり、突起に見えた）。あごの角から首への段を埋める量
    lash=(.60, .80), crease=.50,   # まつ毛の長さの倍率（上、下）、二重の線の濃さ
    short=.0050,                   # 目から口までを詰める量（m）
    jaw=.0010, full=.0022, chin=.0015, mouth=1.,      # 頬からあごを片側で細くする量（.007 では頬がこけた）、頬をふっくらさせる量、あごを短くする量、口の幅の倍率
    rise=(.0070, .0056),           # 前髪の下のふちを上げる量（まん中、両端）
    bang=(270, 1.5593, .0012),     # 足す毛束の数、切りそろえた毛先の高さ、両端で下げる量（m）
    lip=(196., 104., 108.), lip_a=.60, shade=(150., 104., 92.), shade_a=.42,      # 唇と目元の色、濃さ
    brow=(1.5578, .0029, .0024), brow_c=(134., 100., 80.),      # 眉：眉頭の高さ、山の高さ、太さ（片側）、色
    spec=.60)                      # 髪の照りの強さ（1 で元のまま）
V = Vrm(sys.argv[1]); J = V.J; g_ = np.random.default_rng(5); U_ = g_.uniform; unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-12)
assert not any(m["name"] == "BangStrand" for m in J["materials"]), "すでに直してある。控えから作り直す"
sp = importlib.util.spec_from_file_location("k", HERE/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
hb = {n: x["node"] for n, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; S = J["skins"][0]; jo = S["joints"]; I = V.get(S["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); B = {q: np.linalg.inv(I[i]) for i, q in enumerate(jo)}
E0 = B[hb["leftEye"]][:3, 3].copy(); EC = np.array([.0290, 1.5440, E0[2]])
def eye(P):
    Q = P.copy()
    for sg in (1, -1): c = EC*[sg, 1, 1]; g = (1-ss((np.linalg.norm((P-c)/[1.15, 1, 1], axis=1)-.020)/.017))*(P[:, 0]*sg > 0)*ss(np.abs(P[:, 0])/.010); Q += (P-c)*((K["eye"]-1)*g)[:, None]; Q[:, 0] -= sg*K["near"]*g
    ax = np.abs(P[:, 0]); Q[:, 1] -= K["inner"]*np.exp(-(np.clip(ax-.0145, 0, None)/.0060)**2-(np.clip(.0145-ax, 0, None)/.0045)**2-((P[:, 1]-1.5405)/.0065)**2)*ss((P[:, 2]-.100)/.015)      # 目頭
    Q[:, 1] -= K["outer"]*np.exp(-((ax-.0400)/.0115)**2-((P[:, 1]-1.5470)/.0100)**2)*ss((P[:, 2]-.095)/.015)      # 目尻
    Q[:, 2] -= K["bridge"]*np.exp(-(ax/.0095)**2)*ss((1.572-P[:, 1])/.022)*ss((P[:, 1]-1.520)/.022)*ss((P[:, 2]-.115)/.015)      # 鼻筋
    return Q
def ball(P):
    """眼球と目の骨：まぶたの変形は掛けず、丸いまま縮めて寄せる（掛けると黒目がゆがむ）"""
    s_ = np.sign(P[:, :1]); c = EC*np.concatenate([s_, np.ones((len(P), 2))], 1); return c+(P-c)*K["eye"]-s_*[K["near"], 0, 0]+[0, -K["drop"], K["fwd"]]
def lower(P):
    Q = P.copy(); x, y, z = P.T; ax = np.abs(x); f = ss((z-.030)/.050); up = ss((1.5300-y)/.030)*ss((y-1.415)/.035)*f
    Q[:, 0] -= np.sign(x)*K["jaw"]*ss((1.520-y)/.045)*ss((y-1.425)/.030)*ss((ax-.022)/.034)*ss((z-.010)/.050)
    Q[:, 0] -= np.sign(x)*K["vline"]*ss((1.496-y)/.030)*ss((y-1.440)/.030)*ss((ax-.007)/.024)*ss((z-.030)/.045); Q[:, 0] += np.sign(x)*K["round"]*ss((1.480-y)/.020)*ss((y-1.432)/.014)*np.exp(-((ax-.018)/.010)**2)*f; b = K["full"]*np.exp(-((ax-.041)/.016)**2-((y-1.494)/.020)**2)*ss((z-.040)/.030); Q[:, 0] += np.sign(x)*b*.6; Q[:, 2] += b*.8      # 頬の丸み
    m = np.exp(-(np.clip(ax-.012, 0, None)/.009)**2-((y-1.491)/.013)**2)*ss((z-.080)/.020); Q[:, 0] -= x*(1-K["mouth"])*m; Q[:, 1] += K["short"]*up+K["chin"]*ss((1.480-y)/.022)*ss((y-1.415)/.030)*f; Q[:, 1] += K["smile"]*np.exp(-((ax-.0165)/.0050)**2-((y-1.491)/.0060)**2)*ss((z-.110)/.010)
    Q[:, 1] += K["under"]*ss((.130-z)/.040)*ss((z-.045)/.030)*ss((1.484-y)/.027)*ss((y-1.425)/.018)*(1-.65*ss((ax-.008)/.018))*(1-ss((ax-.030)/.018)); qx, qy = np.abs(Q[:, 0]), Q[:, 1]; Q[:, 2] += K["hollow"]*np.exp(-((qx-.0385)/.0125)**2-((qy-1.5290)/.0085)**2)*ss((1.5395-qy)/.007)*ss((z-.080)/.020)+K["under_lid"]*np.exp(-(np.clip(np.abs(qx-.0255)-.006, 0, None)/.0075)**2-(np.clip(np.abs(qy-1.5325)-.003, 0, None)/.0060)**2)*ss((1.5420-qy)/.006)*ss((z-.100)/.015); g = np.exp(-((qx-.0385)/.0145)**2-((qy-1.5255)/.0125)**2)*ss((1.5420-qy)/.010)*ss((z-.080)/.020); Q[:, 0] += np.sign(x)*K["malar"][0]*g; Q[:, 2] += K["malar"][1]*g; Q[:, 0] += x*K["tip"]*np.exp(-((qy-1.5180)/.0070)**2-(qx/.0120)**2)*ss((z-.132)/.012); g = np.exp(-((qx-.0400)/.0110)**2-((qy-1.5035)/.0095)**2)*ss((z-.080)/.020); Q[:, 0] -= np.sign(x)*.4*K["under_malar"]*g; Q[:, 2] -= K["under_malar"]*g; Q[:, 0] += np.sign(x)*K["nape"]*np.exp(-(np.clip(qy-1.4800, 0, None)/.0075)**2-(np.clip(1.4800-qy, 0, None)/.0130)**2)*ss((ax-.012)/.014)*ss((z-.010)/.020)*ss((.108-z)/.026); return Q      # あごの裏（口の中の袋も同じ式で動くので、突き抜けない）
face = lambda P: lower(eye(P))
par = {c: i for i, n in enumerate(J["nodes"]) for c in n.get("children", [])}
for n, sg in (("leftEye", 1), ("rightEye", -1)):                               # 目の骨も、目玉といっしょに動かす
    q = hb[n]; M = B[q].copy(); M[:3, 3] = ball(M[None, :3, 3])[0]; I[jo.index(q)] = np.linalg.inv(M); H_ = B[par[q]]; J["nodes"][q]["translation"] = (H_[:3, :3].T @ (M[:3, 3]-H_[:3, 3])).tolist(); print(n, "骨の移動 mm", ((M[:3, 3]-B[q][:3, 3])*1e3).round(2))
S["inverseBindMatrices"] = V.add(I.transpose(0, 2, 1).reshape(-1, 16), "MAT4"); J["bufferViews"][-1].pop("target", None)
nm = lambda p: J["materials"][p["material"]]["name"]
def geo(X, T, key): f = np.cross(X[T[:, 1]]-X[T[:, 0]], X[T[:, 2]]-X[T[:, 0]]); return unit(np.stack([np.bincount(key[T].ravel(), np.repeat(f[:, c], 3), minlength=key.max()+1) for c in range(3)], 1))[key]
weld = lambda P: np.unique(np.round(P*1e5).astype(int), axis=0, return_inverse=True)[1].ravel()
def lashes(P, T):
    """まつ毛 1 本（7 点の部品）ごとの点の番号。先頭が根もと（目の中心に最も近い点）"""
    key = weld(P); lab = np.arange(key.max()+1); kt = key[T]
    while True:
        n = lab.copy(); mn = lab[kt].min(1)
        for j in range(3): np.minimum.at(n, kt[:, j], mn)
        n = n[n]
        if (n == lab).all(): break
        lab = n
    l = lab[key]; o = []
    for c in np.flatnonzero(np.bincount(l) == 7): i = np.flatnonzero(l == c); o.append(i[np.argsort(np.linalg.norm(P[i]-EC*[np.sign(P[i, 0].mean()), 1, 1], axis=1))])
    return np.array(o)
def trim(X, L, m): X = X.copy(); r = X[L[:, :1]]; X[L] = r+(X[L]-r)*m[:, None, None]; return X
sys.path.insert(0, str(HERE)); import skin_smooth as sk_
def split_skin(p):
    """肌の粗い面を割り、点の値・骨の重み・表情の動きも作り直す"""
    A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); n = len(P); JO = V.get(A["JOINTS_0"]).astype(int); W = V.get(A["WEIGHTS_0"]).astype(float); W = W/W.sum(1, keepdims=True); nj = JO.max()+1; F = np.zeros((n, nj))
    for c in range(4): np.add.at(F, (np.arange(n), JO[:, c]), W[:, c])
    vals = [V.get(A["NORMAL"]).astype(float), V.get(A["TEXCOORD_0"]).astype(float), F]+[V.get(t[k_]).astype(float) for t in p["targets"] for k_ in sorted(t)]; ct = J["accessors"][A["JOINTS_0"]]["componentType"]; nt = len(T); P, T, vals = sk_.refine(P, T, vals); F = vals[2]; o = np.argsort(-F, 1)[:, :4]; w = np.take_along_axis(F, o, 1); w /= w.sum(1, keepdims=True); o = np.where(w > 0, o, 0)
    A["POSITION"], A["NORMAL"], A["TEXCOORD_0"], A["JOINTS_0"], A["WEIGHTS_0"] = V.add(P), V.add(unit(vals[0])), V.add(vals[1], "VEC2"), V.add(o.astype({5121: np.uint8, 5123: np.uint16}[ct]), "VEC4", ct), V.add(w.astype(np.float32), "VEC4"); i = 3
    for t in p["targets"]:
        for k_ in sorted(t): t[k_] = V.add(vals[i]); i += 1
    p["indices"] = V.add(T.ravel(), "SCALAR", 5125, 34963); print("肌の三角形", nt, "->", len(T))
body = J["meshes"][0]; names = body["extras"]["targetNames"]; ib = names.index("exp-blink")
for p in body["primitives"]:
    if nm(p) == "X_Skin": split_skin(p)
    A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); N = V.get(A["NORMAL"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); D = [V.get(t["POSITION"]).astype(float) for t in p["targets"]]; Q = face(P); FN = []; E = [face(P+d) for d in D]; EB = np.zeros(len(P), bool)
    # 左の眼球は、右の鏡写しにそろえる（元は左だけ小さく 2mm 奥にあり、見開くと目頭に隙間が見えた）
    if nm(p) == "X_EyeLash_M": tx_ = V.get(A["TEXCOORD_0"]); EB = (tx_[:, 0] < .26) & (tx_[:, 1] > .45) & (P[:, 1] > 1.525); print("眼球の点", EB.sum(), P[EB].min(0).round(4), P[EB].max(0).round(4), "表情での動き", max(np.abs(d[EB]).max() for d in D)); lo_, hi_ = [np.array([f_(P[EB & (P[:, 0]*q > 0)]*[q, 1, 1], 0) for f_ in (np.min, np.max)]) for q in (1, -1)]; i_ = EB & (P[:, 0] > 0); P[i_] = (P[i_]-lo_[0])/(lo_[1]-lo_[0])*(hi_[1]-hi_[0])+hi_[0]; print("左の眼球を右にそろえた mm", ((hi_-lo_)*1e3).round(2).tolist()); Q[EB] = ball(P[EB]); E = [np.where(EB[:, None], Q+d, e) for d, e in zip(D, E)]
    b = E[ib]-Q; L = np.linalg.norm(b, axis=1); s = np.zeros_like(P); mv = L > 1e-5
    for sg in (1, -1):                                                         # まぶたは、目玉に沿って開く
        q = mv & (P[:, 0]*sg > 0) & (P[:, 1] > 1.52); c = EC*[sg, 1, 1]-[sg*K["near"], 0, 0]; a, e = Q[q]-c, b[q]+Q[q]-c; m = a+K["lid"]*(e-a); r = (1-K["lid"])*np.linalg.norm(a, axis=1)+K["lid"]*np.linalg.norm(e, axis=1); s[q] = m*(r/np.maximum(np.linalg.norm(m, axis=1), 1e-9))[:, None]-a
    print(nm(p), "動いた最大 mm %.1f まぶた %.1f" % (np.linalg.norm(Q+s-P, axis=1).max()*1e3, np.linalg.norm(s, axis=1).max()*1e3)); R = Q+s; w_ = np.zeros(len(P))
    if nm(p) == "X_Skin": wj, wb, wn = np.maximum(sk_.jaw(P), sk_.cheek(P)), sk_.brow(P), sk_.nose(P); w_ = np.maximum(np.maximum(wj, wb), wn); h = sk_.smooth(R, T, P, wj)+sk_.smooth(R, T, P, wn, 40, .5, -.42)+sk_.smooth(R, T, P, wb, 25, .5, -.35); he, we, wg = sk_.ear(R, T, P, *K["ear"]); h = h+he; h = h+sk_.dome(R+h, P, we); h = h+sk_.smooth(R+h, T, P, wg, 50, .5, -.12); ws = sk_.side_area(P)*(1-we); h = h+sk_.smooth(R+h, T, P, ws, 60, .5, -.47); wk = sk_.skull(P); h = h+sk_.smooth(R+h, T, P, wk, 30, .5, -.38); w_ = np.maximum(w_, np.maximum(np.maximum(wg, wk), ws)); h = h+sk_.smooth(R+h, T, P, we*ss((P[:, 1]-1.538)/.008), 6, .5, -.30); print("ならした量 最大mm %.1f" % (np.linalg.norm(h, axis=1).max()*1e3)); R = R+h; Q = Q+h; E = [e+h for e in E]
    else: h = .0025*sk_.ss((1.466-P[:, 1])/.010)*(P[:, 1] > 1.44)*(np.abs(P[:, 0]) < .035)*(P[:, 2] > .03); R[:, 1] += h; Q[:, 1] += h; E = [e+h[:, None]*[0, 1, 0] for e in E]      # 口の中の袋を、ならした肌の内側に保つ
    LS = lashes(P, T) if nm(p) == "X_FaceParts" else None; bb = np.maximum((b*b).sum(1), 1e-12); key = weld(P); g0, g1 = geo(P, T, key), geo(R, T, key); gs = sk_.soft(g1, T, P, w_) if w_.any() else g1; M = unit((N+g1-g0)*(1-w_)[:, None]+gs*w_[:, None]) if nm(p) != "X_FaceParts" else N
    if LS is not None: up_ = P[LS[:, 0], 1] > 1.5385+.18*np.clip(np.abs(P[LS[:, 0], 0])-.018, 0, None)+.0015; LM = np.where(up_, *K["lash"]); ROOT = P[LS[up_, 0]]; R0 = R; R = trim(R, LS, LM); print("まつ毛 上", up_.sum(), "下", (~up_).sum())
    for t, d, e, nt_ in zip(p["targets"], D, E, names):
        if "blink" in nt_: e = e+(K["wink"]*np.exp(-((np.abs(e[:, 0])-.027)/.010)**2-((e[:, 1]-1.5395)/.005)**2)*(e[:, 2] > .100)*~EB)[:, None]*[0, 0, 1]      # 閉じたまぶたから黒目が出ないように
        o = e-Q; F = Q+o+s*(1-np.clip((o*b).sum(1)/bb, 0, 1))[:, None]; F = F if LS is None else trim(F, LS, LM); t["POSITION"] = V.add(F-R); FN.append(F)
        if "NORMAL" in t and nm(p) == "X_Skin": dn = V.get(t["NORMAL"]).astype(float); gF = geo(F, T, key); t["NORMAL"] = V.add(unit((N+dn+gF-geo(P+d, T, key))*(1-w_)[:, None]+(M+gF-g1)*w_[:, None])-M)
    A["POSITION"], A["NORMAL"] = V.add(R), V.add(M)
    if nm(p) == "X_Skin": SKIN = (p, P, T); WN = w_; SK0, SKF = R, FN

# 肌の色：唇と、目のまわり。直す前の形の上で、画素ごとの顔の位置を求めて塗る
p, P, T = SKIN; im = J["images"][J["textures"][J["materials"][p["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); IM = k.png_read(bytes(V.B[o:o+v["byteLength"]]))[..., :3].astype(float); h, w, _ = IM.shape; UV = V.get(p["attributes"]["TEXCOORD_0"]).astype(float); X = np.full((h, w, 3), np.nan)
c = P[T]; T2 = T[((np.abs(c[..., 0]) < .060) & (c[..., 1] > 1.470) & (c[..., 1] < 1.575) & (c[..., 2] > .100)).all(1)]
for t in T2:
    a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-1, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+2, [w, h]); d = (a[1, 1]-a[2, 1])*(a[0, 0]-a[2, 0])+(a[2, 0]-a[1, 0])*(a[0, 1]-a[2, 1])
    if abs(d) < 1e-9 or (hi-lo).max() > 200: continue
    gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b0 = ((a[1, 1]-a[2, 1])*(gx-a[2, 0])+(a[2, 0]-a[1, 0])*(gy-a[2, 1]))/d; b1 = ((a[2, 1]-a[0, 1])*(gx-a[2, 0])+(a[0, 0]-a[2, 0])*(gy-a[2, 1]))/d; b2 = 1-b0-b1; ok = np.minimum(np.minimum(b0, b1), b2) > -.03
    X[lo[1]:hi[1], lo[0]:hi[0]][ok] = (b0[..., None]*P[t[0]]+b1[..., None]*P[t[1]]+b2[..., None]*P[t[2]])[ok]
g = np.isfinite(X[..., 0]); q = X[g]; col = IM[g]; ax, y = np.abs(q[:, 0]), q[:, 1]; MO = 1.4910
def lip_line(ax, y): W_ = .0166; u = np.clip(ax/W_, 0, 1); top = MO+.0004+(.0056+.0011*np.exp(-((ax-.0042)/.0026)**2)-.0004*np.exp(-(ax/.0018)**2))*(1-u**2.3)**.9; bot = MO+.0004-.0080*(1-u**2.4)**.85; return np.minimum(np.minimum(top-y, y-bot), (W_-ax)*.7)
n = (ss((lip_line(ax, y)+.0002)/.0012)*K["lip_a"])[:, None]; col = col*(1-n)+np.array(K["lip"])*n
u = (ax-EC[0])/.0185; n = (np.exp(-u**4)*ss((y-1.5440)/.004)*(1-ss((y-1.5500-.0020*np.clip(u, -1, 1))/.0100))*K["shade_a"]*(.75+.25*np.clip(u, -1, 1)))[:, None]; col = col*(1-n)+np.array(K["shade"])*n
u = (y-1.5030-.60*(ax-.040)); e = ss((ax-.024)/.012)*(1-ss((ax-.043)/.007)); n = (np.exp(-(u/.0085)**2)*e*K["contour"][0])[:, None]; col = col*(1-n)+col*np.array([.62, .50, .46])*n; n = (np.exp(-((u-.0185)/.0060)**2)*e*K["contour"][1])[:, None]; col = col*(1-n)+np.array([255., 238., 228.])*n      # 頬骨：下に影、上に明るさ
i = np.argsort(np.abs(ROOT[:, 0])); xr = np.abs(ROOT[i, 0]); cf = np.polyfit(xr, ROOT[i, 1], 4); a_ = np.clip(ax, xr[0], xr[-1]); cy = np.polyval(cf, a_)+.0014+.0016*ss((a_-xr[0])/.010)      # 二重の線：まつ毛の根もとから一定の高さ。目頭側は狭い
n = (np.exp(-((y-cy)/.00042)**2)*ss((ax-xr[0]+.001)/.004)*(1-ss((ax-xr[-1])/.003))*K["crease"])[:, None]; col = col*(1-n)+np.array([112., 72., 60.])*n; IM[g] = col
def png_image(a, i=None):
    d = k.png_write(np.clip(np.rint(a), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); r = {"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1}
    if i is None: J["images"].append(r); J["textures"].append({"sampler": 0, "source": len(J["images"])-1}); return len(J["textures"])-1
    i.update(r)
png_image(IM, im)
im = J["images"][J["textures"][J["materials"][p["material"]]["normalTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); NM = k.png_read(bytes(V.B[o:o+v["byteLength"]]))[..., :3].astype(float); print("凹凸の画像", NM.shape); png_image(sk_.flatten_map(NM, UV, T, WN, max(4, NM.shape[0]//256)), im)
im = J["images"][J["textures"][next(m for m in J["materials"] if m["name"] == "X_EyeLash_M")["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); E_ = k.png_read(bytes(V.B[o:o+v["byteLength"]])).astype(float); h_, w_ = E_.shape[:2]
for x0, x1 in ((.018, .052), (.198, .236)):                                     # 左右の目玉の画像：黒目の範囲を暗さで見つけ、中心へ縮める
    a = slice(int(.56*h_), int(.70*h_)), slice(int(x0*w_), int(x1*w_)); F = E_[a]; yy, xx = np.nonzero(F[..., :3].min(2) < 150); lo, hi = np.array([yy.min(), xx.min()]), np.array([yy.max(), xx.max()]); c_, R_ = (lo+hi)/2, (hi-lo)/2+1; assert (lo > 2).all() and (hi < np.array(F.shape[:2])-3).all(), "黒目の範囲が切れている"; print("黒目の画素", (c_+[a[0].start, a[1].start]).round(), R_)
    gy_, gx_ = np.mgrid[0:F.shape[0], 0:F.shape[1]]; d_ = np.stack([gy_, gx_], 2)-c_; rho = np.linalg.norm(d_/R_, axis=2); RM = min(1.7, (min(c_[1], F.shape[1]-1-c_[1])-1)/R_[1]); s_ = np.where(rho < K["iris"], rho/K["iris"], np.where(rho < RM, 1+(rho-K["iris"])*(RM-1)/(RM-K["iris"]), rho)); q = c_+d_*(s_/np.maximum(rho, 1e-6))[..., None]; q = np.clip(q, 0, np.array(F.shape[:2])-1.001); i_ = q.astype(int); e = q-i_; ey, ex = e[..., :1], e[..., 1:]; iy, ix = i_[..., 0], i_[..., 1]
    E_[a] = (F[iy, ix]*(1-ex)+F[iy, ix+1]*ex)*(1-ey)+(F[iy+1, ix]*(1-ex)+F[iy+1, ix+1]*ex)*ey
    c3 = E_[a][..., :3]; l_ = c3.mean(2, keepdims=True); m_ = ((1-ss((rho/K["iris"]-.94)/.10))[..., None])*(1-ss((l_-150)/50)); E_[a][..., :3] = c3*(1-m_)+m_*K["iris_d"]*(c3*(1-K["iris_g"])+l_*np.array([1.08, 1., .95])*K["iris_g"])      # 黒目を灰がかった茶色へ
png_image(E_, im)

# 前髪：厚い板のふちを上げ、透ける毛束を足す
mesh, p = V.prims("X_HairBrows_M")[0]; A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); D = [V.get(t["POSITION"]).astype(float) for t in p["targets"]]; brow = np.max([np.abs(d).max(1) for d in D], 0) > 1e-5; print("眉の点", int(brow.sum()), P[brow].min(0).round(4), P[brow].max(0).round(4))
key = weld(P); lab = np.arange(key.max()+1); kt = key[T]
while True:
    n = lab.copy(); mn = lab[kt].min(1)
    for j in range(3): np.minimum.at(n, kt[:, j], mn)
    n = n[n]
    if (n == lab).all(): break
    lab = n
lab = lab[key]; brow = np.isin(lab, np.unique(lab[brow])); ht = T[~brow[T[:, 0]]]; ft = ht[(P[ht][:, :, 2].max(1) > .09) & (P[ht][:, :, 1].min(1) > 1.50) & (np.abs(P[ht][:, :, 0]).min(1) < .08)]; a0, a1, a2 = P[ft[:, 0]], P[ft[:, 1]], P[ft[:, 2]]; dd = (a1[:, 1]-a2[:, 1])*(a0[:, 0]-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(a0[:, 1]-a2[:, 1]); dd = np.where(np.abs(dd) < 1e-12, 1e-12, dd)
def surf(x, y):
    """正面から見た、元の前髪のいちばん手前の z"""
    b0 = ((a1[:, 1]-a2[:, 1])*(x-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(y-a2[:, 1]))/dd; b1 = ((a2[:, 1]-a0[:, 1])*(x-a2[:, 0])+(a0[:, 0]-a2[:, 0])*(y-a2[:, 1]))/dd; b2 = 1-b0-b1; q = np.minimum(np.minimum(b0, b1), b2) > -.02
    return (b0*a0[:, 2]+b1*a1[:, 2]+b2*a2[:, 2])[q].max() if q.any() else np.nan
gx, gy = np.linspace(-.066, .066, 45), np.linspace(1.550, 1.632, 42); Z = np.array([[surf(x, y) for x in gx] for y in gy])
for i in range(len(gy)): q = np.isfinite(Z[i]); Z[i] = np.interp(gx, gx[q], Z[i][q]) if q.sum() > 20 and gy[i] > 1.5575 else np.nan
for i in range(len(gy)-2, -1, -1):      # 欠けた段は、上の段から下へ、傾きをゆるめながら延ばす
    if np.isnan(Z[i]).any(): Z[i] = Z[i+1]+.6*np.clip(Z[i+1]-Z[i+2], -.0010, .0010)
for _ in range(3): Z[:, 1:-1] = .5*Z[:, 1:-1]+.25*(Z[:, :-2]+Z[:, 2:]); Z[1:-1] = .5*Z[1:-1]+.25*(Z[:-2]+Z[2:])
def zf(x, y): fx = np.clip((x-gx[0])/(gx[1]-gx[0]), 0, 43.999); fy = np.clip((y-gy[0])/(gy[1]-gy[0]), 0, 40.999); i, j = fy.astype(int), fx.astype(int); fy, fx = fy-i, fx-j; return (Z[i, j]*(1-fx)+Z[i, j+1]*fx)*(1-fy)+(Z[i+1, j]*(1-fx)+Z[i+1, j+1]*fx)*fy
HEM, TOP = 1.5535, 1.6200; low = np.full(lab.max()+1, 9.); np.minimum.at(low, lab, P[:, 1]); front = ~brow & (P[:, 2] > zf(P[:, 0], np.clip(P[:, 1], 1.55, 1.63))-.022) & (np.abs(P[:, 0]) < .062) & (P[:, 1] < TOP) & (P[:, 1] > 1.545) & (P[:, 2] > .085)
ax = np.abs(P[:, 0]); r = K["rise"][1]+(K["rise"][0]-K["rise"][1])*(1-np.clip(ax/.052, 0, 1)**2.2); dy = r*(1-ss((P[:, 1]-HEM)/(TOP-HEM)))*(1-ss((ax-.050)/.010))*front; Q = P.copy(); Q[:, 1] += dy; Q[:, 2] += np.where(dy > 1e-6, zf(P[:, 0], Q[:, 1])-zf(P[:, 0], np.maximum(P[:, 1], 1.5545)), 0); print("前髪の板を上げた点", int((dy > 1e-4).sum()))
Q[brow] = face(P[brow]); N = V.get(A["NORMAL"]).astype(float)
for t, d in zip(p["targets"], D):
    e = np.zeros_like(P); e[brow] = face((P+d)[brow])-Q[brow]; t["POSITION"] = V.add(e)
A["POSITION"] = V.add(Q)

# 毛束の画像（4 種類）と、毛束
CW, H, CO = 128, 512, 4; al, lu = np.zeros((H, CW*CO)), np.full((H, CW*CO), .35); HB = 128; t_ = (np.arange(H)+.5)/H
for c in range(CO):
    for i in range((64, 50, 38, 20)[c]):
        z = U_(-1, 1); b_ = U_(0, .30); e = 1.-.02*U_(0, 1)*U_(0, 1); q = np.clip(t_/e, 0, 1); x = (c+.5)*CW+CW*.42*z*(1-.55*ss((q-.35)/.65))+U_(.5, 2)*np.sin(U_(2, 5)*t_+U_(0, 6.3)); r = U_(.8, 1.5)*(1-.2*ss((q-.5)/.5)); l_ = U_(0, 1)**1.4
        for o in range(-3, 4): xi = np.round(x).astype(int)+o; a = np.clip(r+.5-np.abs(xi-x), 0, 1)*(t_ < e)*(t_ > b_); m = a > 0; yy, xx = np.flatnonzero(m), xi[m]; lu[yy, xx] = lu[yy, xx]*(1-a[m])+l_*a[m]; al[yy, xx] = np.maximum(al[yy, xx], a[m])
DK, LT = np.array([37., 25., 20.]), np.array([112., 76., 58.]); im = np.dstack((DK+(LT-DK)*lu[..., None], al*255)); bw = np.zeros((HB, CW*CO))      # 眉の画像は、毛束の下の段に置く。左が眉頭
for i in range(330):
    x0 = U_(0, 1)**.92; c_ = U_(-1, 1); wd = (.75+.25*ss(x0/.18))*(1-.62*ss((x0-.60)/.40)); L_ = U_(26, 46)*(1-.25*x0); up = (1.15-1.25*ss(x0/.35))*(1 if c_ < .3 else .2)-.35*c_; q = np.linspace(0, 1, 90); xx = 14+x0*(CW*CO-70)+q*L_; yy = HB/2+c_*HB*.33*wd-up*q*L_*.45+q*q*3; rr = 1.25*(1-.6*q)
    for px, py, ra in zip(xx, yy, rr):
        ix, iy = np.meshgrid(np.arange(int(px)-2, int(px)+4), np.arange(int(py)-2, int(py)+4)); ok = (ix >= 0) & (ix < CW*CO) & (iy >= 1) & (iy < HB-1); a = np.clip(ra+.5-np.hypot(ix-px, iy-py), 0, 1); bw[iy[ok], ix[ok]] = np.maximum(bw[iy[ok], ix[ok]], a[ok])
iy, ix = np.mgrid[0:HB, 0:CW*CO]; x0 = (ix-14)/(CW*CO-44); wd = (.60+.40*ss(x0/.24))*(1-.72*ss((x0-.60)/.40)); rg = np.convolve(U_(-1, 1, CW*CO+8), np.ones(5)/5, "same")[:CW*CO]; core = 1-ss((np.abs(iy-HB/2)/(HB*.33*wd+1e-6)-.15)/.95); fade = ss((x0+.01)/.22)*(1-ss((x0-.86)/.13)); bw = np.clip(core*.74+bw*.10*ss(core/.35), 0, .80)*fade      # 芯：毛だけだと、遠くで途切れて見える
sh = (.97+.03*np.convolve(U_(-1, 1, CW*CO+8), np.ones(3)/3, "same")[:CW*CO])[None, :, None]; K["brow_c"] = np.broadcast_to(np.array(K["brow_c"]), (HB, CW*CO, 3))*sh
tx = png_image(np.concatenate([im, np.dstack((np.broadcast_to(np.array(K["brow_c"]), (HB, CW*CO, 3)), bw*255))])); VS = H/(H+HB)
J["materials"].append({"name": "BangStrand", "alphaMode": "MASK", "alphaCutoff": .4, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": tx}, "metallicFactor": 0., "roughnessFactor": .8}})
BP, BN, BU, BT = [], [], [], []; n = 10; NB, Y0, Y1 = K["bang"]
for i in range(NB):
    a = -1+2*((i*.618034) % 1); x1 = a*.055+U_(-.002, .002); x0 = x1*U_(.72, .86); tip = Y0-Y1*(x1/.055)**2+U_(-.0002, .0002); y = np.linspace(1.602+U_(0, .016), tip, n); u = np.linspace(0, 1, n); x = x0+(x1-x0)*u**1.2+U_(-.0035, .0035)*u**2; w_ = U_(.0060, .0110)*(1-.25*u); lift = U_(.0006, .0024)*ss(u/.2)-.0010*(1-ss(u/.2)); c = int(U_(0, CO)); m = U_(0, 1) < .5
    b = len(BP)*3*n; zc = zf(x, y)+lift; pts = np.zeros((n, 3, 3)); uv = np.zeros((n, 3, 2))
    for j, s_ in enumerate((-.5, 0, .5)): xx = x+w_*s_; pts[:, j] = np.stack([xx, y, zf(xx, y)+lift], 1); uv[:, j] = np.stack([np.full(n, (c+.5+(s_ if m else -s_)*.94)/CO), (u*.98+.01)*VS], 1)
    dz = (zf(x+.002, y)-zf(x-.002, y))/.004; dyz = (zf(x, np.minimum(y+.003, 1.63))-zf(x, y-.003))/.006; nn = unit(np.stack([-dz, -dyz, np.ones(n)], 1)); nn = np.repeat(nn[:, None], 3, 1); nn[:, 0, 0] -= .3; nn[:, 2, 0] += .3; BP.append(pts); BN.append(unit(nn)); BU.append(uv)
    for r_ in range(n-1):
        for j in range(2): f = b+r_*3+j; BT += [[f, f+3, f+1], [f+1, f+3, f+4]]
BP, BN, BU = np.concatenate(BP).reshape(-1, 3), np.concatenate(BN).reshape(-1, 3), np.concatenate(BU).reshape(-1, 2); BT = np.array(BT); JW = V.get(A["JOINTS_0"]); WW = V.get(A["WEIGHTS_0"]); ref = np.flatnonzero(front); src = ref[np.array([np.argmin(((P[ref]-q)**2).sum(1)) for q in BP])]; ct = J["accessors"][A["JOINTS_0"]]["componentType"]
# 眉：毛を描いた細い帯を、肌のすぐ外に置く。表情では元の眉の動きを写し、動いた肌の外へ出す
OB = np.flatnonzero(brow); BY, BA, BH = K["brow"]
def skin_z(X, x, y):
    c = X[ST]; a0, a1, a2 = c[:, 0], c[:, 1], c[:, 2]; d = (a1[:, 1]-a2[:, 1])*(a0[:, 0]-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(a0[:, 1]-a2[:, 1]); d = np.where(np.abs(d) < 1e-12, 1e-12, d); o = np.zeros(len(x))
    for i, (u, v) in enumerate(zip(x, y)): b0 = ((a1[:, 1]-a2[:, 1])*(u-a2[:, 0])+(a2[:, 0]-a1[:, 0])*(v-a2[:, 1]))/d; b1 = ((a2[:, 1]-a0[:, 1])*(u-a2[:, 0])+(a0[:, 0]-a2[:, 0])*(v-a2[:, 1]))/d; b2 = 1-b0-b1; q = np.minimum(np.minimum(b0, b1), b2) > -.02; o[i] = (b0*a0[:, 2]+b1*a1[:, 2]+b2*a2[:, 2])[q].max()
    return o
ST = SKIN[2]; c = SK0[ST]; ST = ST[(c[:, :, 1].min(1) > 1.535) & (c[:, :, 1].max(1) < 1.60) & (c[:, :, 2].min(1) > .09)]
nu, nv = 16, 5; bn = len(BP); bt = [[] for _ in D]; XB, XN_, XU = [], [], []
def outside(X, x, y): z = skin_z(X, x, y); sx = (skin_z(X, x+.0015, y)-skin_z(X, x-.0015, y))/.003; sy = (skin_z(X, x, y+.0015)-skin_z(X, x, y-.0015))/.003; m = unit(np.stack([-sx, -sy, np.ones(len(x))], 1)); return np.stack([x, y, z], 1)+m*.0008, m
for sg in (1, -1):
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(1, -1, nv), indexing="ij"); u, v = u.ravel(), v.ravel(); x = sg*(.0098+.0365*u); y = BY+BA*np.sin(np.pi*np.clip(u/1.25, 0, 1)**1.35)-.0008*u-.0022*ss((u-.55)/.45)+v*BH*1.5; q, m = outside(SK0, x, y); XB.append(q); XN_.append(m); XU.append(np.stack([u, VS+(1-VS)*(.5-v*.5)*.98+.002], 1))
    i4 = np.argsort(((q[:, None, :2]-Q[OB][None, :, :2])**2).sum(2), 1)[:, :4]
    for j, (t, nme) in enumerate(zip(D, J["meshes"][1]["extras"]["targetNames"])): d = t[OB][i4].mean(1); d = d.reshape(nu, nv, 3).mean(1, keepdims=True).repeat(nv, 1); d[1:-1] = (d[:-2]+d[1:-1]+d[2:])/3; d = d.reshape(-1, 3); F = SKF[names.index(nme)]; e, _ = outside(F, x+d[:, 0], y+d[:, 1]); bt[j].append(e-q)
    b = bn+(nu*nv if sg < 0 else 0)
    for r_ in range(nu-1):
        for j in range(nv-1): f = b+r_*nv+j; tr = [[f, f+1, f+nv], [f+1, f+nv+1, f+nv]]; BT = np.concatenate([BT, tr if sg > 0 else [z[::-1] for z in tr]])
BP, BN, BU = np.concatenate([BP, *XB]), np.concatenate([BN, *XN_]), np.concatenate([BU, *XU]); src = np.concatenate([src, np.repeat(OB[:1], nu*nv*2)]); TG = [np.concatenate([np.zeros((bn, 3)), *q]) for q in bt]; J["materials"].append({**J["materials"][-1], "name": "BrowSoft", "alphaMode": "BLEND"}); J["materials"][-1].pop("alphaCutoff"); print("眉の動き 最大mm", [round(float(np.abs(q).max()*1e3), 1) for q in TG]); p["indices"] = V.add(ht.ravel(), "SCALAR", 5125, 34963)
for a, b, tr, mt in ((0, bn, BT[BT[:, 0] < bn], len(J["materials"])-2), (bn, len(BP), BT[BT[:, 0] >= bn]-bn, len(J["materials"])-1)):      # 毛束（切り抜き）と、眉（ふちをぼかす）は材質を分ける
    mesh["primitives"].append({"attributes": {"POSITION": V.add(BP[a:b]), "NORMAL": V.add(BN[a:b]), "TEXCOORD_0": V.add(BU[a:b], "VEC2"), "JOINTS_0": V.add(JW[src[a:b]], "VEC4", ct), "WEIGHTS_0": V.add(WW[src[a:b]].astype(np.float32), "VEC4")}, "indices": V.add(tr.ravel(), "SCALAR", 5125, 34963), "material": mt, "mode": 4, "targets": [{"POSITION": V.add(q[a:b])} for q in TG]})
for m in J["materials"]:
    if m["name"] == "X_EyeLash_M": q = m["pbrMetallicRoughness"]; print("目の材質", q.get("roughnessFactor"), m.get("extensions"), q.get("metallicRoughnessTexture")); m.setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": .15}      # 窓の形がはっきり映ると、黒目が欠けて見える
    if m["name"] in ("X_HairBrows_M", "BangStrand", "BrowSoft"): m.setdefault("extensions", {})["KHR_materials_specular"] = {"specularFactor": K["spec"]}
if "KHR_materials_specular" not in J.setdefault("extensionsUsed", []): J["extensionsUsed"].append("KHR_materials_specular")
V.save(sys.argv[2]); print("足した三角形", len(BT))