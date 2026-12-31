# ニットの子の髪：まっすぐな長い髪にする（後処理）。頬に沿わせて輪郭を隠し、胸の下まで伸ばす。色は濃い茶
#   python -I blender/girl-knit/scripts/hair_long_knit.py <glam_knit.py の出力> <出力.vrm>      このあと slim_vrm.py
#   元の髪の面は下地として残し（色だけ変える）、その上に、毛を 1 本ずつ描いた長い帯を重ねる
import sys, importlib.util
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent.parent/"girl-street"/"scripts")); import vrm_io; from vrm_io import Vrm, ss
vrm_io.NC["MAT4"] = 16
DK, LT = np.array([37., 25., 20.]), np.array([112., 76., 58.])      # 毛の色（暗い毛・明るい毛）
BOTTOM = 1.120                                                     # 毛先の高さ
INNER, OUTER = 34., 97.                                            # 頬に沿う髪の、いちばん前と後ろの向き（正面からの角度）。前を小さくするほど、顔が細く見える
N_SIDE, N_BACK, N_TOP, N_IN = 70, 120, 60, 44                      # 帯の数（横は片側）。N_IN は、横と後ろの髪の間から見える、内側の毛
V = Vrm(sys.argv[1]); J = V.J; g_ = np.random.default_rng(8); U_ = g_.uniform; unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-12)
sp = importlib.util.spec_from_file_location("k", HERE/"reshape_face_knit.py"); k = importlib.util.module_from_spec(sp); sp.loader.exec_module(k); assert not any(m["name"] == "LongHair" for m in J["materials"]), "すでに直してある"
mesh, p = V.prims("X_HairBrows_M")[0]; A = p["attributes"]; P = V.get(A["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(int); JW, WW = V.get(A["JOINTS_0"]), V.get(A["WEIGHTS_0"]).astype(np.float32); ct = J["accessors"][A["JOINTS_0"]]["componentType"]
key = np.unique(np.round(P*1e5).astype(int), axis=0, return_inverse=True)[1].ravel(); lab = np.arange(key.max()+1); kt = key[T]
while True:
    n = lab.copy(); mn = lab[kt].min(1)
    for j in range(3): np.minimum.at(n, kt[:, j], mn)
    n = n[n]
    if (n == lab).all(): break
    lab = n
lab = lab[key]; c = np.bincount(lab); big = lab == c.argmax(); T = T[big[T[:, 0]]]      # 細い毛束は外し、下地の面だけ残す
def tri(nm, ok): q = V.prims(nm)[0][1]; X = V.get(q["attributes"]["POSITION"]).astype(float); t = V.get(q["indices"]).reshape(-1, 3).astype(int); return X[t][ok(X[t])]
HT = P[T]; SKT = tri("X_Skin", lambda c: (c[:, :, 1].min(1) > 1.40)); OT = tri("X_Outfit_M", lambda c: (c[:, :, 1].min(1) > 1.09) & (np.abs(c[:, :, 0]).max(1) < .20))
def cast(C, D, tr):
    """点 C（複数）から向き D へ測った、面のいちばん外までの長さ"""
    a0, e1, e2 = tr[:, 0], tr[:, 1]-tr[:, 0], tr[:, 2]-tr[:, 0]; out = np.full(len(D), np.nan)
    for i, (o, d) in enumerate(zip(C, D)):
        h = np.cross(d, e2); a = (e1*h).sum(1); a = np.where(np.abs(a) < 1e-14, 1e-14, a); s = o-a0; u = (s*h).sum(1)/a; q = np.cross(s, e1); v = (q @ d)/a; r = (e2*q).sum(1)/a; m = (u >= -.01) & (v >= -.01) & (u+v <= 1.01) & (r > .01)
        if m.any(): out[i] = r[m].max()
    return out
def fill(Z):
    for ax in (0, 1):
        Z = np.moveaxis(Z, ax, 0)
        for j in range(Z.shape[1]):
            m = np.isfinite(Z[:, j])
            if m.any(): Z[:, j] = np.interp(np.arange(len(Z)), np.flatnonzero(m), Z[m, j])
        Z = np.moveaxis(Z, 0, ax)
    return Z
def soft(Z, it):
    for _ in range(it): W = np.pad(Z, 1, mode="edge"); Z = .5*Z+.125*(W[:-2, 1:-1]+W[2:, 1:-1]+W[1:-1, :-2]+W[1:-1, 2:])
    return Z
def look(Z, a, b, x, y): i = np.clip((x-a[0])/(a[1]-a[0]), 0, len(a)-1.001); j = np.clip((y-b[0])/(b[1]-b[0]), 0, len(b)-1.001); i0, j0 = i.astype(int), j.astype(int); f, h = i-i0, j-j0; return (Z[i0, j0]*(1-f)+Z[i0+1, j0]*f)*(1-h)+(Z[i0, j0+1]*(1-f)+Z[i0+1, j0+1]*f)*h
HC = np.array([0, 1.545, .045]); EQ = HC[1]
# 下地：前髪のほかは 5mm 内へ縮め、顔の横と肩から下は外す（残すと、新しい髪を突き抜けて黒いまだらになる）
bang = ss((P[:, 2]-.085)/.02)*ss((.066-np.abs(P[:, 0]))/.008)*ss((1.628-P[:, 1])/.02); o = P-np.stack([0*P[:, 0], np.minimum(P[:, 1], HC[1]), 0*P[:, 0]+HC[2]], 1); P2 = P-unit(o)*.0055*(1-bang)[:, None]; A["POSITION"] = V.add(P2)
c = P[T].mean(1); keep = (c[:, 1] > 1.520) & ~((c[:, 1] < 1.552) & (c[:, 2] > .035)); T = T[keep]; p["indices"] = V.add(T.ravel(), "SCALAR", 5125, 34963); print("残した下地の三角形", len(T))
th, ph = np.radians(np.linspace(0, 180, 31)), np.radians(np.linspace(4, 90, 15)); G = np.stack(np.meshgrid(th, ph, indexing="ij"), 2); D = np.stack([np.sin(G[..., 0])*np.sin(G[..., 1]), np.cos(G[..., 1]), np.cos(G[..., 0])*np.sin(G[..., 1])], 2).reshape(-1, 3)
RS = soft(fill(cast(np.repeat(HC[None], len(D), 0), D, HT).reshape(31, 15)), 3)                                   # 頭の丸み（左右は同じとみなす）
ry = np.linspace(1.42, EQ, 12); G = np.stack(np.meshgrid(th, ry, indexing="ij"), 2).reshape(-1, 2); RN = soft(fill(cast(np.stack([0*G[:, 0], G[:, 1], 0*G[:, 0]+HC[2]], 1), np.stack([np.sin(G[:, 0]), 0*G[:, 0], np.cos(G[:, 0])], 1), HT).reshape(31, 12)), 3)
gx, gy = np.linspace(0, .125, 14), np.linspace(1.10, 1.455, 30); G = np.stack(np.meshgrid(gx, gy, indexing="ij"), 2).reshape(-1, 2); O = np.stack([G[:, 0], G[:, 1], 0*G[:, 0]+.06], 1); ZF = .06+soft(fill(cast(O, np.tile([0, 0, 1.], (len(O), 1)), OT).reshape(14, 30)), 2); ZB = .06-soft(fill(cast(O, np.tile([0, 0, -1.], (len(O), 1)), OT).reshape(14, 30)), 2)
sa, sy = np.radians(np.linspace(30, 105, 26)), np.linspace(1.440, 1.560, 25); G = np.stack(np.meshgrid(sa, sy, indexing="ij"), 2).reshape(-1, 2); RF = soft(fill(cast(np.stack([0*G[:, 0], G[:, 1], 0*G[:, 0]+HC[2]], 1), np.stack([np.sin(G[:, 0]), 0*G[:, 0], np.cos(G[:, 0])], 1), SKT).reshape(26, 25)), 2); RV = np.maximum.accumulate(RF[:, ::-1], 1)[:, ::-1]      # 頬の面（RF）と、頬骨からまっすぐ落ちる面（RV）。前の毛ほどあごの線に沿い、後ろの毛はまっすぐ落ちる

# 画像：毛の帯（6 種類）。毛先は 1 本ずつ長さが違う
CW, H, CO = 128, 1024, 6; al, lu = np.zeros((H, CW*CO)), np.full((H, CW*CO), .30); t_ = (np.arange(H)+.5)/H
for c in range(CO):
    for i in range((150, 140, 130, 120, 60, 34)[c]):
        z = U_(-1, 1); e = U_(.90, .998)-.05*abs(z)*U_(0, 1); q = np.clip(t_/e, 0, 1); x = (c+.5)*CW+CW*.44*z*(1-.35*ss((q-.78)/.22))+U_(.3, 1.6)*np.sin(U_(2, 6)*t_+U_(0, 6.3)); r = U_(.9, 1.7)*(1-.65*ss((q-.86)/.14)); l_ = U_(0, 1)**1.5
        for o in range(-3, 4): xi = np.round(x).astype(int)+o; a = np.clip(r+.5-np.abs(xi-x), 0, 1)*(t_ < e); m = a > 0; yy, xx = np.flatnonzero(m), xi[m]; lu[yy, xx] = lu[yy, xx]*(1-a[m])+l_*a[m]; al[yy, xx] = np.maximum(al[yy, xx], a[m])
def png_image(a, i=None):
    d = k.png_write(np.clip(np.rint(a), 0, 255).astype(np.uint8)); V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(d)}); V.B.extend(d); r = {"mimeType": "image/png", "bufferView": len(J["bufferViews"])-1}
    if i is None: J["images"].append(r); J["textures"].append({"sampler": 0, "source": len(J["images"])-1}); return len(J["textures"])-1
    i.update(r)
tx = png_image(np.dstack((DK+(LT-DK)*lu[..., None], al*255))); SPEC = {"KHR_materials_specular": {"specularFactor": .65}}
J["materials"].append({"name": "LongHair", "alphaMode": "MASK", "alphaCutoff": .4, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": tx}, "metallicFactor": 0., "roughnessFactor": .45}, "extensions": SPEC})
for m in J["materials"]:                                                       # 下地の色も茶にそろえる
    if m["name"] != "X_HairBrows_M": continue
    im = J["images"][J["textures"][m["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); I = k.png_read(bytes(V.B[o:o+v["byteLength"]])).astype(float); L = I[..., :3].mean(2); lo, hi = np.percentile(L, (5, 98)); I[..., :3] = DK+(LT-DK)*.55*np.clip((L-lo)/(hi-lo+1e-6), 0, 1)[..., None]; png_image(I, im)
    m["pbrMetallicRoughness"].pop("metallicRoughnessTexture", None); m["pbrMetallicRoughness"]["roughnessFactor"] = .72

BP, BN, BU, BT = [], [], [], []
def card(c, nor, w, col, v0=0., v1=1.):
    n = len(c); tn = unit(np.gradient(c, axis=0)); side = unit(np.cross(nor, tn)); b = sum(map(len, BP)); z = np.array([-1., 0, 1.]); w = np.broadcast_to(w, n); m_ = 1 if U_(0, 1) < .5 else -1
    q = c[:, None]+side[:, None]*(z[None, :, None]*w[:, None, None]*.5)-nor[:, None]*(z*z*.10)[None, :, None]*w[:, None, None]; nn = unit(nor[:, None]+side[:, None]*(z*.35)[None, :, None]); ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; ln = v0+(v1-v0)*ln/ln[-1]
    BP.append(q.reshape(-1, 3)); BN.append(nn.reshape(-1, 3)); BU.append(np.stack(np.broadcast_arrays(((col+.5+z*m_*.47)/CO)[None], ln[:, None]), 2).reshape(-1, 2)); i = (b+np.arange(n-1)[:, None]*3+np.arange(2)[None]).ravel(); BT.append(np.concatenate([np.stack([i, i+3, i+1], 1), np.stack([i+1, i+3, i+4], 1)]))
def smooth(c, it):
    for _ in range(it): c[1:-1] = .5*c[1:-1]+.25*(c[:-2]+c[2:])
    return c
def dome(a, f0, f1, n, h): f = np.linspace(f0, f1, n); a = np.broadcast_to(a, n); d = np.stack([np.sin(a)*np.sin(f), np.cos(f), np.cos(a)*np.sin(f)], 1); return HC+d*(look(RS, th, ph, a, f)-.0005+h*ss(f/.5))[:, None], d
rnd = lambda c: unit(c-np.stack([0*c[:, 0], np.minimum(c[:, 1], HC[1]), 0*c[:, 0]+HC[2]], 1))
wide = lambda n: .30+.70*ss(np.linspace(0, 1, n)/.22)
for sg in (1, -1):
    for i in range(N_SIDE):                                                    # 横：頭の丸みから頬に沿って下り、肩の前から胸の下へ
        u = np.clip((i+U_(0, 1))/N_SIDE, 0, 1); a = np.radians(INNER+(OUTER-INNER)*u); h = U_(.0008, .0060); c0, d0 = dome(a, np.radians(U_(1, 9)), np.pi/2, 9, h); e = c0[-1]; yb = BOTTOM+U_(-.004, .020)+.012*u; y = np.r_[np.linspace(EQ-.014, 1.44, 7), np.linspace(1.418, yb, 11)]
        r0 = np.hypot(e[0], e[2]-HC[2]); v_ = np.full(len(y), a), np.clip(y, 1.445, 1.56); m_ = .30+.70*ss(u/.45); r1 = look(RF, sa, sy, *v_)*(1-m_)+look(RV, sa, sy, *v_)*m_+.0052+.0028*(1-ss(u/.30))+h; w_ = ss((EQ-y)/.045); r_ = np.maximum(r0*(1-w_)+r1*w_, r1); x, z = r_*np.sin(a), HC[2]+r_*np.cos(a); q = ss((1.462-y)/.050); xc = (.036+.058*u)*(1+.06*ss((1.40-y)/.15)); x = x*(1-q)+xc*q; zc = look(ZF, gx, gy, x, y); zc = np.maximum(zc, look(ZF, gx, gy, x, np.minimum(y+.05, 1.45))-.012)+.0085+h; z = np.where(q > 0, z*(1-q)+np.maximum(zc, z*(1-q)+zc*q)*q, z)
        c = np.concatenate([c0, np.stack([x, y, z], 1)]); c = smooth(c, 3); nor = unit(rnd(c)*(1-.45*ss((1.46-c[:, 1:2])/.08))+np.array([.10, 0, 1.])*.45*ss((1.46-c[:, 1:2])/.08)); card(c*[sg, 1, 1], nor*[sg, 1, 1], U_(.011, .017)*wide(len(c)), int(U_(4, 6)) if i % 7 == 0 else int(U_(0, 4)))
for i in range(N_BACK+N_IN):                                                        # 後ろ
    a = np.radians(90+180*((i*.618034) % 1)); sg = 1 if a <= np.pi else -1; a = a if a <= np.pi else 2*np.pi-a; h = U_(.0006, .0065); inn = i >= N_BACK; a, sg, h = (np.radians(84+42*((i*.618034) % 1)), 1 if i % 2 else -1, U_(-.0045, -.0005)) if inn else (a, sg, h); c0, _ = dome(a, np.radians(U_(1, 9)), np.pi/2, 9, h); yb = BOTTOM+U_(-.006, .018); y = np.r_[np.linspace(EQ-.016, 1.44, 6), np.linspace(1.415, yb, 9)]; r = look(RN, th, ry, np.full(len(y), a), np.clip(y, 1.42, EQ))+h; x, z = r*np.sin(a), HC[2]+r*np.cos(a)
    q = ss((1.475-y)/.055); xc = (.080 if inn else .098)*np.sin(a)**.8*(1-.10*ss((1.40-y)/.2)); x = x*(1-q)+xc*q; zc = np.minimum(look(ZB, gx, gy, x, y), look(ZB, gx, gy, x, np.minimum(y+.05, 1.45))+.006)-.0075-h; z = z*(1-q)+np.minimum(zc, z)*q; c = smooth(np.concatenate([c0, np.stack([x, y, z], 1)]), 3)
    nor = unit(rnd(c)*(1-.5*ss((1.46-c[:, 1:2])/.08))+np.array([0, 0, -1.])*.5*ss((1.46-c[:, 1:2])/.08)); card(c*[sg, 1, 1], nor*[sg, 1, 1], U_(.015, .024)*wide(len(c)), int(U_(4, 6)) if i % 8 == 0 else int(U_(0, 4)))
for i in range(N_TOP):                                                         # 頭頂から前髪へ
    a = np.radians(-60+120*(i+U_(0, 1))/N_TOP); sg = np.sign(a) or 1; a = abs(a); c, d = dome(a, np.radians(U_(1, 8)), np.radians(U_(56, 74)), 9, U_(.0008, .0024)); c[-3:] -= d[-3:]*np.array([.0005, .0012, .0024])[:, None]; card(c*[sg, 1, 1], rnd(c)*[sg, 1, 1], U_(.012, .018)*wide(9), int(U_(0, 5)))
BP, BN, BU, BT = map(np.concatenate, (BP, BN, BU, BT)); assert np.isfinite(BP).all(); ref = np.flatnonzero(big); Q = BP.copy(); Q[:, 1] = np.maximum(Q[:, 1], 1.30); src = ref[np.array([np.argmin(((P[ref]-q)**2).sum(1)) for q in Q])]
JB, WB = JW[src].copy(), WW[src].astype(float); WB /= np.maximum(WB.sum(1, keepdims=True), 1e-9); hj = J["skins"][0]["joints"].index(J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"]); hw = ss((BP[:, 1]-1.425)/.045)      # 頬の高さから上は、頭の骨だけに付ける（胸の骨にも付いていると、首を動かしたとき遅れて、頬が突き抜ける）
WB *= (1-hw)[:, None]; has = JB == hj; sl = np.where(has.any(1), has.argmax(1), WB.argmin(1)); i = np.arange(len(JB)); old = np.where(has.any(1), WB[i, sl], 0); JB[i, sl] = hj; WB[i, sl] = old+hw; WB /= WB.sum(1, keepdims=True)
z0 = V.add(np.zeros_like(BP)); mesh["primitives"].append({"attributes": {"POSITION": V.add(BP), "NORMAL": V.add(unit(BN)), "TEXCOORD_0": V.add(BU, "VEC2"), "JOINTS_0": V.add(JB, "VEC4", ct), "WEIGHTS_0": V.add(WB, "VEC4")}, "indices": V.add(BT.ravel(), "SCALAR", 5125, 34963), "material": len(J["materials"])-1, "mode": 4, "targets": [{"POSITION": z0} for _ in p["targets"]]})
V.save(sys.argv[2]); print("帯の三角形", len(BT))