# ストリートの子の顔を、かわいい系にする（後処理。eye_street.py の出力から作る）
#   blender -b --factory-startup -P blender/girl-street/scripts/cute_street.py -- <元.vrm> <出力.vrm>
#   口と鼻を小さく、鼻から下を短く、眉を目に近づけて内へ寄せる。唇は桃色に、鼻の赤みは取り、頬に淡い赤みを差す
import sys, tempfile
from pathlib import Path
import bpy
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); from vrm_io import Vrm, ss, facet, NC as nc
SRC, OUT = sys.argv[sys.argv.index("--")+1:][:2]; V = Vrm(SRC); J = V.J; nm = lambda p: J["materials"][p["material"]]["name"]
C = dict(
    mouth=(.84, .82), up=.0060, smile=.0007,    # 口の幅と厚みの倍率、口とあごを上げる量（鼻も少し上がる）、口角を上げる量
    nose=.82, tip=.0038,                        # 小鼻の幅の倍率、鼻先を低くする量
    brow=(.0035, .0015, .0046, .0026),          # 眉頭と眉尻を内へ寄せる量、眉頭と眉尻を下げる量
    iris=(1.14, .070),                          # 黒目の倍率、黒目を下げる角度（黒目の下の白目が多いと、悲しそうに見える）
    lip=(.86, .49, .49), lip_k=.85,             # 唇の色と、その色に寄せる割合
    blush=.28,                                  # 頬の赤みの強さ
    bang=.0100,                                # 前髪（まん中）を伸ばす量
    side=(.82, .0085, 1.398, .0670, .108),     # 左右へ流れる前髪：減らす割合、ウェーブの振れ幅、毛先の高さ（あごの下）、垂らす位置の横と奥行き
    jowl=.0050, bone=.0026,                    # 頬骨の下からあごの横までの肉付け、頬骨を引っ込める量
    canthus=.0034, groove=1.)                   # 目尻の皮膚を目玉へ寄せる量、目の下の溝を埋める割合
assert not J["asset"].setdefault("extras", {}).get("cute_street"), "すでに直してある。元から作り直す"
SL = np.tan(np.radians(J["asset"]["extras"]["eye_street"][3]))      # eye_street.py が目尻を下げた傾き
FACE = ("X_Skin", "X_Lip", "MouthInner", "Teeth", "X_Tongue")


def move(P):      # 顔の中の場所だけで決まる動き。口の中や表情の動きにも同じ式を使うので、突き抜けない
    Q = P.copy(); front = ss((P[:, 2]-.055)/.035)
    x, y = Q[:, 0], Q[:, 1]; g = ss((1.9-np.hypot(x/.026, (y-1.4633)/.020))/.9)*front; Q[:, 0] = x*(1+(C["mouth"][0]-1)*g); Q[:, 1] = y+(y-1.4633)*(C["mouth"][1]-1)*g
    x, y = Q[:, 0].copy(), Q[:, 1].copy(); g = ss((1.7-np.hypot(x/.015, (y-1.492)/.014))/.7)*ss((P[:, 2]-.125)/.015); Q[:, 0] = x*(1+(C["nose"]-1)*g)
    Q[:, 2] -= C["tip"]*ss(1.2*(1-np.hypot(x/.020, (y-1.493)/.024)))*ss((P[:, 2]-.125)/.015); Q[:, 1] += C["up"]*ss((1.512-y)/.045)*ss((y-1.400)/.028)*front+C["smile"]*ss((np.abs(P[:, 0])-.006)/.014)*ss((.036-np.abs(P[:, 0]))/.014)*ss(1.5*(1-np.abs(P[:, 1]-1.4633)/.022))*front
    return Q


def jowl(Q):      # 頬骨の下をなだらかに肉付けする。頬骨だけをふくらませると、下がこけて骨が出っ張って見える
    x = np.abs(Q[:, 0]); w = ss(1.35*(1-np.hypot((x-.050)/.034, (Q[:, 1]-1.460)/.036)))*ss((Q[:, 2]-.030)/.045)*ss((x-.014)/.036); b = ss(1.3*(1-np.hypot((x-.058)/.032, (Q[:, 1]-1.497)/.030)))*ss((Q[:, 2]-.045)/.040)*ss((1.519-Q[:, 1])/.014)*ss((x-.026)/.018); return (C["jowl"]*w-C["bone"]*b)[:, None]*np.stack([np.sign(Q[:, 0])*.80, 0*x, 0*x+.60], 1)


def bary(a, X):      # 2 次元の三角形 a (n,3,2) の中での、点 X の重み
    e = (a[:, 1, 1]-a[:, 2, 1])*(a[:, 0, 0]-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(a[:, 0, 1]-a[:, 2, 1]); e = np.where(np.abs(e) < 1e-14, np.nan, e); u = ((a[:, 1, 1]-a[:, 2, 1])*(X[0]-a[:, 2, 0])+(a[:, 2, 0]-a[:, 1, 0])*(X[1]-a[:, 2, 1]))/e; v = ((a[:, 2, 1]-a[:, 0, 1])*(X[0]-a[:, 2, 0])+(a[:, 0, 0]-a[:, 2, 0])*(X[1]-a[:, 2, 1]))/e; return np.stack([u, v, 1-u-v], 1)
def slits(P, T):      # 下まぶたの下にある、肌の網目の細い切れ目を探す（奥が透けて、白い線に見えていた）。両岸を、目頭側の端から目尻側の端までの 2 本の線で返す
    _, f, w = np.unique(np.rint(P*1e5), axis=0, return_index=True, return_inverse=True); w = w.ravel(); W = w[T]; C = P[f]; e = np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]]); e = e[e[:, 0] != e[:, 1]]; _, i, n = np.unique(np.sort(e, 1), axis=0, return_index=True, return_counts=True); nx = {a: b for a, b in e[i[n == 1]]}; out, seen = [], set()
    for a in list(nx):
        if a in seen: continue
        o = [a]; seen.add(a)
        while nx.get(o[-1]) is not None and nx[o[-1]] not in seen: o.append(nx[o[-1]]); seen.add(o[-1])
        q = C[o]
        if nx.get(o[-1]) != a or not 3 < len(o) < 13 or np.ptp(q[:, 1]) > .005 or q[:, 2].min() < .12 or np.abs(q[:, 0]).min() < .030 or q[:, 1].max() > 1.522 or q[:, 1].min() < 1.500: continue
        s = int(np.abs(q[:, 0]).argmin()); o = o[s:]+o[:s]; m = int(np.abs(C[o][:, 0]).argmax()); out.append((o[:m+1], [o[0]]+o[m:][::-1])); print("切れ目", len(o), "点")
    return f, w, out
def fill(P, T, S):      # 目尻側の端の、すき間が開いている所だけを面でふさぐ。両岸が重なっている所まで張ると、裏返った面が黒い筋になる
    f, _, out = S; C = P[f]; new = []
    for A, B in out:
        o = A+B[-2:0:-1]
        while len(o) > 2: j = min(range(len(o)), key=lambda j: np.linalg.norm(C[o[j-1]]-C[o[(j+1) % len(o)]])); new.append([o[(j+1) % len(o)], o[j], o[j-1]]); o.pop(j)
    new = np.array(new); q = C[new]; ok = (np.cross(q[:, 1]-q[:, 0], q[:, 2]-q[:, 0])[:, 2] > 0) & (np.abs(q[..., 0]).max(1) > .0490); print("ふさいだ面", int(ok.sum())); return np.concatenate([T, f[new[ok]]])
def outward(n, P, S):      # 切れ目の縁の面の向きを、すぐ外の肌にそろえる
    f, w, out = S; n = n.copy(); e = np.zeros(len(f), bool)
    for A, B in out: e[A+B] = True
    e = e[w]
    for i in np.flatnonzero(e): o = ~e & (np.abs(P[:, 1]-P[i, 1]+.004) < .002) & (np.linalg.norm(P-P[i], axis=1) < .008) & (n[:, 2] > .3) & (n[:, 0]*P[i, 0] > 0); n[i] = n[o].mean(0) if o.any() else n[i]
    return n
def surface(Q, tri):      # 正面から見た、顔のいちばん手前の面の奥行き
    A = Q[tri[(Q[tri][..., 1].min(1) > 1.470) & (Q[tri][..., 1].max(1) < 1.60) & (Q[tri][..., 2].min(1) > .06)]]
    def at(x, y): w = bary(A[..., :2], (x, y)); k = np.nanmin(np.where(np.isfinite(w), w, -9), axis=1) > -1e-4; return (w[k]*A[k][..., 2]).sum(1).max() if k.any() else np.nan
    return at
def eyes(Q, tri):      # 下まぶたの下の溝を埋め、目尻の皮膚を目玉へ寄せる
    at = surface(Q, tri); R = Q.copy(); w = np.zeros(len(Q)); ax = np.abs(Q[:, 0]); top = 1.5188-SL*(ax-.0324); bot = 1.4990
    for i in np.flatnonzero((ax > .018) & (ax < .060) & (Q[:, 1] < top) & (Q[:, 1] > bot) & (Q[:, 2] > .09)):
        x = Q[i, 0]; a, b, z = at(x, top[i]), at(x, bot), at(x, Q[i, 1])
        if np.isfinite([a, b, z]).all() and z-Q[i, 2] < .003:
            v = (Q[i, 1]-bot)/(top[i]-bot); w[i] = C["groove"]*ss((ax[i]-.018)/.007)*ss((.060-ax[i])/.008); R[i, 2] += max(b+(a-b)*v+.0008*4*v*(1-v)-Q[i, 2], 0)*w[i]
    e = np.stack([ax-.0508, Q[:, 1]-1.5304+SL*.0184, (Q[:, 2]-.137)*.8], 1); g = ss(1.6*(1-np.linalg.norm(e, axis=1)/.013)); R[:, 0] -= np.sign(Q[:, 0])*C["canthus"]*g; print("溝を埋めた量 最大mm %.1f" % ((R-Q)[:, 2].max()*1e3)); return R, np.maximum(w, g)
def closed(Q0, Q, tri, p, names):      # 目を閉じた形：寄せた分を上まぶただけ戻し、目尻のよれをならす。戻さないと、閉じたとき目尻にすき間が出る。上まぶたまでならすと縁が縮んで穴が開く
    b = V.get(p["targets"][names.index("exp-blink")]["POSITION"]).astype(float); L = np.linalg.norm(b, axis=1); back = (Q0-Q)*[1, 0, 0]*ss((L-.0035)/.0030)[:, None]
    _, first, k = np.unique(np.rint(P*1e5), axis=0, return_index=True, return_inverse=True); k = k.ravel(); Z = (Q+b+back)[first]; e = np.unique(np.sort(k[np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])], 1), axis=0); e = e[e[:, 0] != e[:, 1]]; e = np.r_[e, e[:, ::-1]]
    q = np.stack([np.abs(Z[:, 0])-.0510, Z[:, 1]-1.5244+SL*.0186, (Z[:, 2]-.136)*.8], 1); w = ss(1.7*(1-np.linalg.norm(q, axis=1)/.011))[:, None]*ss((Z[:, 2]-.122)/.006)[:, None]*(1-ss((L[first]-.0030)/.0025))[:, None]; cnt = np.bincount(e[:, 0], minlength=len(Z))[:, None]
    for _ in range(15): a = np.zeros_like(Z); np.add.at(a, e[:, 0], Z[e[:, 1]]); Z += (a/np.maximum(cnt, 1)-Z)*w*.6
    F = Z[k]; at = surface(F, tri[(L[tri] < .0022).all(1)]); ax = np.abs(F[:, 0]); hid = []      # 動かない肌より前へ飛び出した上まぶたの端を、肌の内側へ収める（目尻に白い線が出ていた）
    for i in np.flatnonzero((L > .0022) & (ax > .0485) & (ax < .056) & (np.abs(F[:, 1]-1.5215) < .0065) & (F[:, 2] > .12)):
        z = at(*F[i, :2])
        if np.isfinite(z) and z-.0004 < F[i, 2] < z+.006: d = (F[i, 2]-z+.0004)*ss((ax[i]-.0485)/.0015); F[i, 2] -= d; hid.append(d)
    print("目尻で収めた上まぶたの点", len(hid), "最大mm %.1f" % (max(hid, default=0)*1e3))
    best = (1e9, F)
    for turn in range(8):      # 裏返った面がいちばん手前に出ている所は、その後ろの表の面より奥へ沈める（白い点に見える）
        push = np.zeros(k.max()+1); bad = 0
        for sg in (1, -1):
            A = F[tri]; c = A.mean(1); A = A[q := np.flatnonzero((np.abs(c[:, 0]*sg-.0495) < .009) & (np.abs(c[:, 1]-1.5205) < .010) & (c[:, 2] > .12))]; face = np.cross(A[:, 1]-A[:, 0], A[:, 2]-A[:, 0])[:, 2]
            for x in np.arange(.0450, .0545, .00013):
                for y in np.arange(1.5145, 1.5265, .00013):
                    j = np.flatnonzero((A[..., 0].min(1) <= x*sg) & (A[..., 0].max(1) >= x*sg) & (A[..., 1].min(1) <= y) & (A[..., 1].max(1) >= y))
                    if not len(j) or not (face[j] < 0).any(): continue
                    w = np.nan_to_num(bary(A[j][..., :2], (x*sg, y)), nan=-9); g = w.min(1) >= 0; j, z = j[g], (w*A[j][..., 2]).sum(1)[g]
                    if not len(j) or face[j[z.argmax()]] >= 0: continue
                    bad += 1; o = z[face[j] > 0]
                    if len(o) and z.max()-o.max() < .006: v = k[tri[q[j[z.argmax()]]]]; push[v] = np.maximum(push[v], z.max()-o.max()+.0002)
        best = min(best, (bad, F.copy()), key=lambda b: b[0])
        if not push.any(): break
        F[:, 2] -= push[k]
    F = best[1]; print("裏返った面が手前に出ている所 残り", best[0]); fix = F-(Q+b); amount = []
    for t in p["targets"]:
        d = V.get(t["POSITION"]).astype(float)
        for sg in (1, -1):
            h = (L > .005) & (Q[:, 0]*sg > 0); c = np.clip(np.median((d[h]*b[h]).sum(1)/(L[h]**2)), 0, 1); d[Q[:, 0]*sg > 0] += fix[Q[:, 0]*sg > 0]*(c if c > .02 else 0); amount.append((t, sg, c if c > .02 else 0))
        if np.abs(d).max() > 1e-7: t["POSITION"] = V.add(d)
    return F, L, amount
def shade(n, F, L, amount):      # 目を閉じたときの目尻の面の向きを、まわりの肌にそろえる。まぶたの内側の向きのままだと、合わせ目が白く光る
    ax = np.abs(F[:, 0]); g = ss((ax-.0445)/.003)*ss((.0555-ax)/.002)*ss((F[:, 1]-1.5145)/.0015)*ss((1.5265-F[:, 1])/.002)*ss((F[:, 2]-.128)/.002)
    for t, sg, c in amount:
        if not c or "NORMAL" not in t: continue
        h = F[:, 0]*sg > 0; o = h & (L < .0015) & (np.abs(ax-.0545) < .003) & (np.abs(F[:, 1]-1.520) < .005) & (n[:, 0]*sg > .5); a = n[o].mean(0); o = h & (L < .0015) & (np.abs(ax-.044) < .003) & (np.abs(F[:, 1]-1.511) < .004) & (n[:, 2] > .5); b = n[o].mean(0)
        k = ss((ax[h]-.044)/.010)[:, None]; w = b*(1-k)+a*k; w /= np.linalg.norm(w, axis=1)[:, None]; d = V.get(t["NORMAL"]).astype(float); d[h] += (c*(w-n[h])-d[h])*g[h][:, None]; t["NORMAL"] = V.add(d)


skin = None
for m in J["meshes"]:
    for p in m["primitives"]:
        if nm(p) not in FACE: continue
        P = V.get(p["attributes"]["POSITION"]).astype(float)
        if nm(p) == "X_Skin": S = slits(P, V.get(p["indices"]).reshape(-1, 3).astype(int)); p["indices"] = V.add(fill(P, V.get(p["indices"]).reshape(-1, 3).astype(int), S).ravel(), "SCALAR", 5125, 34963)
        Q = move(P)
        for t in p.get("targets", []):
            d = V.get(t["POSITION"]).astype(float)
            if np.abs(d).max() > 1e-7: t["POSITION"] = V.add(move(P+d)-Q)
        tri = V.get(p["indices"]).reshape(-1, 3).astype(int); lid = np.zeros(len(P))

        if nm(p) == "X_Skin": Q = Q+jowl(Q); names = m.get("extras", {}).get("targetNames") or p["extras"]["targetNames"]; Q0 = Q; Q, lid = eyes(Q, tri); shut = closed(Q0, Q, tri, p, names)
        n = V.get(p["attributes"]["NORMAL"]).astype(float); k = ss(np.linalg.norm(Q-P, axis=1)/.0003)[:, None]; n = n+(facet(Q, tri, P)-facet(P, tri, P))*k; h = ss(lid/.4)[:, None]; n = n*(1-h)+facet(Q, tri, P)*h
        n = outward(n, P, S) if nm(p) == "X_Skin" else n; n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; p["attributes"]["NORMAL"] = V.add(n); p["attributes"]["POSITION"] = V.add(Q); print(nm(p), "動いた量 最大mm %.1f" % (np.linalg.norm(Q-P, axis=1).max()*1e3))
        if nm(p) == "X_Skin": shade(n, *shut); skin = (Q, tri, V.get(p["attributes"]["TEXCOORD_0"]).astype(float), p)


# 目玉：面の向きを球に合わせ、外へ反ったふちは前へ向ける（白目の端が白い線に光っていた）
V_ = J["skins"][0]; hb = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]; nc["MAT4"] = 16; I4 = V.get(V_["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
for m, p in V.prims("X_Eye"):
    P = V.get(p["attributes"]["POSITION"]).astype(float); n = np.zeros_like(P); U = V.get(p["attributes"]["TEXCOORD_0"]).astype(float); W = U.copy()
    for k in ("leftEye", "rightEye"): c = np.linalg.inv(I4[V_["joints"].index(hb[k]["node"])])[:3, 3]; h = P[:, 0]*c[0] > 0; n[h] = P[h]-c; d = n[h]/np.linalg.norm(n[h], axis=1)[:, None]; M = np.c_[d[:, :2], np.ones(len(d))]; k = d[:, 2] > .75; A = np.linalg.lstsq(M[k], U[h][k], rcond=None)[0]; mid = A[2]; low = np.array([0, -C["iris"][1], 1])@A; W[h] = mid+(U[h]-low)/C["iris"][0]; print("黒目の中心", mid.round(3), "あてはめの誤差", np.abs(M[k]@A-U[h][k]).max().round(4))
    q = np.linalg.norm(n, axis=1); k = ss((q-.0146)/.0012)[:, None]; n = (n/q[:, None])*(1-.7*k)+np.array([0, 0, 1])*k
    p["attributes"]["NORMAL"] = V.add(n/np.linalg.norm(n, axis=1)[:, None]); p["attributes"]["TEXCOORD_0"] = V.add(W, "VEC2")
# 眉：肌からの浮きを保ったまま、肌の面に沿って動かす。0.9mm 前へ出すのは、驚きで眉が上がったとき、肌に埋もれて欠けるのを防ぐため
Q, tri, UV, sp = skin; surf = surface(Q, tri)
for m, p in V.prims("X_Brows_M"):
    P = V.get(p["attributes"]["POSITION"]).astype(float); ax = np.abs(P[:, 0]); u = np.clip((ax-ax.min())/np.ptp(ax), 0, 1); R = P.copy(); R[:, 0] -= np.sign(P[:, 0])*(C["brow"][0]*(1-u)+C["brow"][1]*u); R[:, 1] -= C["brow"][2]*(1-u)+C["brow"][3]*u
    z0 = np.array([surf(*q[:2]) for q in P]); z1 = np.array([surf(*q[:2]) for q in R]); dz = z1-z0; print("眉 面が見つからない点", int(np.isnan(dz).sum()), "奥行きの差mm", np.nanmin(dz)*1e3, np.nanmax(dz)*1e3); R[:, 2] += np.where(np.isnan(dz), 0, dz)+.0009; p["attributes"]["POSITION"] = V.add(R)

# 前髪：まん中の毛を下へ伸ばす。おでこに埋まらないよう、肌より 3mm 手前に保つ
for m, p in V.prims("HairStrand")+V.prims("X_HairPony_M"):
    P = V.get(p["attributes"]["POSITION"]).astype(float); ax = np.abs(P[:, 0]); g = ss((1.606-P[:, 1])/.034)*ss((.046-ax)/.016)*ss((P[:, 2]-.105)/.015); mid = (ax < .028) & (P[:, 2] > .12); R = P.copy(); R[:, 1] -= C["bang"]*g
    if not (g > .01).any(): continue
    for i in np.flatnonzero((g > .01) & (R[:, 1] < 1.598)):
        z = surf(*R[i, :2])
        if np.isfinite(z): R[i, 2] = max(R[i, 2], min(z+.0030, R[i, 2]+.006))
    print(nm(p), "前髪の毛先の高さ", P[mid][:, 1].min().round(4), "→", R[mid][:, 1].min().round(4), "動いた点", int((g > .01).sum())); p["attributes"]["POSITION"] = V.add(R)

# 左右へ流れる前髪：毛束を間引いて薄くし、毛先へ向かってゆるく波打たせる（画像の縦の位置 v が、根元 0・毛先 1）
m, p = V.prims("HairStrand")[0]; P = V.get(p["attributes"]["POSITION"]).astype(float); T = V.get(p["indices"]).reshape(-1, 3).astype(np.int64); v = V.get(p["attributes"]["TEXCOORD_0"]).astype(float)[:, 1]; l = np.arange(len(P))
while True:
    a = l[T].min(1); q = l.copy(); np.minimum.at(q, T.ravel(), np.repeat(a, 3)); q = q[q]
    if (q == l).all(): break
    l = q
_, k = np.unique(l, return_inverse=True); cnt = np.bincount(k); low = np.full(len(cnt), 9.); np.minimum.at(low, k, P[:, 1]); front = np.full(len(cnt), -9.); np.maximum.at(front, k, P[:, 2]); lock = np.flatnonzero((cnt == 66) & (low < 1.515) & (front > .10)); rng = np.random.default_rng(7)
drop = np.zeros(len(cnt), bool); drop[lock[(np.arange(len(lock))*C["side"][0]) % 1 < C["side"][0]-1e-9]] = True; ph = np.zeros(len(cnt)); ph[lock] = rng.normal(0, .30, len(lock)); on = np.isin(k, lock) & ~drop[k]; print("左右の前髪", len(lock), "束 →", len(lock)-int(drop.sum()), "束")
# 残す毛束の節を 3 倍に細かくする（22 段のままでは、ウェーブが角ばって折れて見える）
at = p["attributes"]; AT = {q: V.get(j) for q, j in at.items()}; new = {q: [] for q in at}; tris = []; nv = len(P); kk = []; f = np.arange(64)/3; a0 = np.minimum(f.astype(int), 20); h = f-a0
for j in lock[~drop[lock]]:
    i = np.flatnonzero(k == j); i = i[np.lexsort((AT["TEXCOORD_0"][i, 0], np.rint(v[i]*1000)))].reshape(22, 3); assert np.ptp(v[i], axis=1).max() < 1e-3, "毛束の段の並びが違う"
    for q in at:
        x = AT[q][i].astype(float); y = np.concatenate([2*x[:1]-x[1:2], x, 2*x[-1:]-x[-2:-1]]); c = [y[a0+n] for n in range(4)]; e = h[:, None, None]
        if q == "POSITION": o = .5*(2*c[1]+(c[2]-c[0])*e+(2*c[0]-5*c[1]+4*c[2]-c[3])*e**2+(3*c[1]-c[0]-3*c[2]+c[3])*e**3)
        elif q == "JOINTS_0": o = c[1]; assert (np.ptp(x, axis=(0, 1)) == 0).all(), "毛束の途中で骨が変わる"
        else: o = c[1]*(1-e)+c[2]*e
        if q == "NORMAL": o /= np.maximum(np.linalg.norm(o, axis=2), 1e-9)[..., None]
        new[q].append(o.reshape(-1, x.shape[2]))
    g = nv+np.arange(192).reshape(64, 3); a, b, c, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, 1:].ravel(), g[1:, :-1].ravel(); t = np.r_[np.c_[a, b, c], np.c_[a, c, d]]
    o = {x: n for n, x in enumerate(i.ravel())}; old = T[k[T[:, 0]] == j]; w = np.array([[divmod(o[x], 3) for x in q] for q in old]); turn = lambda w: np.sign((w[:, 1, 0]-w[:, 0, 0])*(w[:, 2, 1]-w[:, 0, 1])-(w[:, 1, 1]-w[:, 0, 1])*(w[:, 2, 0]-w[:, 0, 0]))
    was = turn(w); assert abs(was.sum()) == len(was), "毛束の面の表裏がそろっていない"; now = turn(np.stack([(t-nv)//3, (t-nv) % 3], 2)); tris.append(t if now[0] == was[0] else t[:, ::-1]); kk.append(np.full(192, j)); nv += 192
T = np.concatenate([T[~np.isin(k[T[:, 0]], lock)]]+tris); k = np.concatenate([k]+kk)
for q, j in list(at.items()):
    A = J["accessors"][j]; AT[q] = np.concatenate([AT[q]]+[x.astype(AT[q].dtype) if AT[q].dtype.kind == "f" else np.rint(x).astype(AT[q].dtype) for x in new[q]])
    if q != "POSITION": at[q] = V.add(AT[q], A["type"], A["componentType"]); J["accessors"][-1].update({"normalized": True} if A.get("normalized") else {})
P = AT["POSITION"].astype(float); v = AT["TEXCOORD_0"].astype(float)[:, 1]; on = np.isin(k, lock) & (np.arange(len(P)) >= len(l)); print("毛束の節を細かくした 点", len(l), "→", len(P))
_, row = np.unique(np.c_[k, np.rint(v*1000), np.arange(len(P)) >= len(l)], axis=0, return_inverse=True); row = row.ravel(); mid = np.stack([np.bincount(row, P[:, j])/np.bincount(row) for j in range(3)], 1)[row]; j1, j2, j3 = (np.clip(rng.normal(0, a, len(cnt)), -2*a, 2*a)[k] for a in (.008, .0030, .0045)); R = P.copy()
R[:, 1] += (C["side"][2]+j1-low[k])*np.clip((v-.34)/.66, 0, 1)**1.15*on; y = np.bincount(row, R[:, 1])[row]/np.bincount(row)[row]; g = ss((1.592-y)/.050)*on      # 毛先をあごの下まで伸ばす。目の高さより上で外へ流し、目と頬にかぶせない
A = C["side"][1]*ss((1.555-y)/.055)*on; w = 2*np.pi*(1.555-y)/.088+ph[k]*.7; sg = np.sign(mid[:, 0]); R[:, 0] += sg*((C["side"][3]+j2-np.abs(mid[:, 0]))*g+A*np.sin(w)); R[:, 2] += (C["side"][4]+j3-mid[:, 2])*g*ss((1.585-y)/.150)+A*.2*np.cos(w)
up = np.zeros(len(P))
for i in np.flatnonzero(A > 1e-5):
    z = surf(*R[i, :2])
    if np.isfinite(z) and 0 < z+.004-R[i, 2] < .016: up[i] = z+.004-R[i, 2]      # 頬に埋まらないようにする量
for j in range(len(l), len(P), 192):      # 点ごとに押し出すと段差で折れるので、段ごとにまとめ、毛束に沿ってなだらかにする
    x = up[j:j+192].reshape(64, 3).max(1); x = np.array([x[max(n-5, 0):n+6].max() for n in range(64)]); x = np.pad(x, 8, "edge"); g = np.exp(-(np.arange(-8, 9)/4.)**2); R[j:j+192, 2] += np.repeat(np.convolve(x, g/g.sum(), "valid"), 3)
p["attributes"]["POSITION"] = V.add(R); p["indices"] = V.add(T.ravel(), "SCALAR", 5125, 34963)


def load(i, ext):
    im = J["images"][i]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); f = Path(tempfile.gettempdir())/("cute_street_in"+ext); f.write_bytes(bytes(V.B[o:o+v["byteLength"]])); b = bpy.data.images.load(str(f), check_existing=False); b.colorspace_settings.name = "Non-Color"; b.alpha_mode = "CHANNEL_PACKED"; a = np.empty(len(b.pixels), np.float32); b.pixels.foreach_get(a); f.unlink(); return a.reshape(b.size[1], b.size[0], 4)[::-1].copy()
def store(i, a, fmt, ext):
    h, w = a.shape[:2]; b = bpy.data.images.new("out", w, h, alpha=fmt == "PNG"); b.colorspace_settings.name = "Non-Color"; b.alpha_mode = "CHANNEL_PACKED"; b.pixels.foreach_set(np.clip(a[::-1], 0, 1).astype(np.float32).ravel()); f = Path(tempfile.gettempdir())/("cute_street_out"+ext); b.file_format = fmt; b.filepath_raw = str(f); b.save(quality=94) if fmt == "JPEG" else b.save(); x = f.read_bytes(); f.unlink()
    V.B.extend(b"\0"*(-len(V.B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(V.B), "byteLength": len(x)}); V.B.extend(x); J["images"][i]["bufferView"] = len(J["bufferViews"])-1
src = lambda p: J["textures"][J["materials"][p["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]

# 肌の色：画素ごとに顔の上の位置を求めて塗る
i = src(sp); I = load(i, ".jpg"); h, w = I.shape[:2]; X = np.full((h, w, 3), np.nan); T = tri[(Q[tri][..., 2].min(1) > .07) & (Q[tri][..., 1].min(1) > 1.44) & (Q[tri][..., 1].max(1) < 1.60)]
for t in T:
    a = UV[t]*[w, h]-.5; lo = np.maximum(np.floor(a.min(0)).astype(int)-2, 0); hi = np.minimum(np.ceil(a.max(0)).astype(int)+3, [w, h])
    if (hi-lo).max() > 300: continue
    gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; b = bary(np.repeat(a[None], gx.size, 0), (gx.ravel(), gy.ravel())); ok = np.nan_to_num(b, nan=-9).min(1) > -.04; X[gy.ravel()[ok], gx.ravel()[ok]] = b[ok]@Q[t]
g = np.isfinite(X[..., 0]); q = X[g]; c = I[g][:, :3]; ax, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]; fore = (ax < .02) & (y > 1.545) & (y < 1.57) & (c.min(1) > .5); base = np.median(c[fore], 0); print("塗る画素", int(g.sum()), "額の色", base.round(3), "鼻の色", np.median(c[(ax < .006) & (np.abs(y-1.500) < .006)], 0).round(3))
lum = c.mean(1, keepdims=True); red = np.clip(((c[:, 0]-c[:, 1])-(base[0]-base[1]))/.04, 0, 1); nose = ss((1.6-np.hypot(ax/.017, (y-1.500)/.022))/.6)*ss((c.min(1)-.35)/.15); c = c+(base*(lum/base.mean())**.5*.98-c)*(nose*red*.95)[:, None]      # 鼻の赤みを取る（鼻の穴の陰は残す）
old = ss((1.7-np.hypot((ax-.045)/.026, (y-1.492)/.026))/.7)*ss((c.min(1)-.40)/.15); c = c+(base-c)*(old*red*.6)[:, None]; b = np.exp(-(((ax-.043)/.019)**2+((y-1.498)/.011)**2))*C["blush"]; c = c*(1-b[:, None]*np.array([.0, .17, .15])); I[g] = np.c_[c, I[g][:, 3:]]
u = 1.5188-SL*(ax-.0324); band = ss((ax-.016)/.008)*ss((.062-ax)/.008)*ss((u+.0005-y)/.002)*ss((y-1.499)/.006); c = c+(base*(.93+.07*c.mean(1, keepdims=True)/base.mean())*np.array([1, .975, .975])-c)*(band*.75)[:, None]; I[g] = np.c_[c, I[g][:, 3:]]      # 目の下に描き込まれた線を消す
o = ss((ax-.0085)/.002)*ss((.0215-ax)/.002)*ss((y-1.4735)/.0015)*ss((1.4860-y)/.002)*ss((z-.136)/.002); f = (ax > .010) & (ax < .020) & (y > 1.484) & (y < 1.490) & (z > .14); md = np.median(c[f], 0); print("口角の上の染みを消す 画素", int((o > .1).sum()), "色", md.round(3)); c = c+(md-c)*o[:, None]; I[g] = np.c_[c, I[g][:, 3:]]
store(i, I, "JPEG", ".jpg")
i = J["textures"][J["materials"][sp["material"]]["normalTexture"]["index"]]["source"]; N = load(i, ".jpg"); assert N.shape == I.shape; N[g] = N[g]+(np.array([.5, .5, 1, 1])-N[g])*(band*.95)[:, None]; store(i, N, "JPEG", ".jpg")

# 唇の色
m, p = V.prims("X_Lip")[0]; i = src(p); I = load(i, ".png"); c = I[..., :3]; r = c[..., 0]-c[..., 1]; k = ss((r-.10)/.15); md = np.median(c[k > .9], 0); print("唇の色", md.round(3), "→", C["lip"]); I[..., :3] = c+(np.array(C["lip"])-md)*(k*C["lip_k"])[..., None]; store(i, I, "PNG", ".png")
J["asset"]["extras"]["cute_street"] = [C["up"], C["nose"]]; V.save(OUT)