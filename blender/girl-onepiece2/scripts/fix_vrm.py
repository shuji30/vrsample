# 白いワンピースの子の後処理：歯の骨、袖とフリルのすき間、襟元の肌の突き抜けを直す。このあと blender/common/add_tongue.py で舌と口の内張りを足す
#   python -I fix_vrm.py <export/girl-onepiece2-before-fix.vrm> <出力.vrm>      元は必ず控えを使う
import sys, json, struct, numpy as np
TUCK, LAP, FALL, SINK = .0005, .003, .030, .0035      # 袖口をフリルの内側へ入れる量、重ねる長さ、袖をなじませる長さ、肌を服の下へ沈める深さ（m）
raw = open(sys.argv[1], "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); A, N = J["accessors"], J["nodes"]
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def get(i):
    a = A[i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; assert "sparse" not in a and v.get("byteStride", c*DT[a["componentType"]]().itemsize) == c*DT[a["componentType"]]().itemsize
    return np.frombuffer(BIN, DT[a["componentType"]], a["count"]*c, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, c).copy()


def add(x, ty, ct):
    x = np.ascontiguousarray(x, DT[ct]); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": x.nbytes, "target": 34962}); BIN.extend(x.tobytes())
    A.append({"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": len(x), "type": ty, **({"min": x.min(0).tolist(), "max": x.max(0).tolist()} if ty == "VEC3" else {})}); return len(A)-1


prims = {}
for n in N:
    if "mesh" in n:
        for p in J["meshes"][n["mesh"]]["primitives"]: prims.setdefault(J["materials"][p["material"]]["name"], []).append((n, p))
one = lambda k: prims[k][0][1]; pos = lambda k: get(one(k)["attributes"]["POSITION"]).astype(float); tri = lambda k: get(one(k)["indices"]).reshape(-1, 3).astype(int)

# 1. 歯が左右の目の骨に 2 割ずつ付いていて、目線が動くと歯が回って口から突き出していた。頭の骨だけに付ける
n, p = prims["Teeth"][0]; jn = J["skins"][n["skin"]]["joints"]; head = jn.index(J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"]); at = p["attributes"]; j = get(at["JOINTS_0"]); w = get(at["WEIGHTS_0"]).astype(float)
print("teeth bones before", {N[jn[k]]["name"]: round(float(w[j == k].sum()/len(w)), 3) for k in np.unique(j[w > 0])}); j2 = np.zeros_like(j); j2[:, 0] = head; w2 = np.zeros((len(w), 4)); w2[:, 0] = 1; at["JOINTS_0"] = add(j2, "VEC4", A[at["JOINTS_0"]]["componentType"]); at["WEIGHTS_0"] = add(w2, "VEC4", 5126)


def rims(P, T):
    """縁の輪（位置で溶接して、点の番号の組で返す）"""
    _, first, inv = np.unique(np.round(P*2e4).astype(int), axis=0, return_index=True, return_inverse=True); t = inv.ravel()[T]; e, c = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0, return_counts=True); e = e[(c == 1) & (e[:, 0] != e[:, 1])]; ad = {}
    for a, b in e: ad.setdefault(a, []).append(b); ad.setdefault(b, []).append(a)
    seen, out = set(), []
    for a in ad:
        if a in seen: continue
        st, c = [a], []; seen.add(a)
        while st:
            x = st.pop(); c.append(x)
            for y in ad[x]:
                if y not in seen: seen.add(y); st.append(y)
        out.append(first[c])
    return out


# 2. 袖口の輪を、フリルの上の輪の内側まで広げて重ねる。すき間から腕の肌が見えていた
D, DT_ = pos("X_Dress_M"), tri("X_Dress_M"); F, FT = pos("X_Frill_M"), tri("X_Frill_M"); D0 = D.copy()
for sg in (1, -1):
    c_ = lambda q: (q[:, 0]*sg).min() > .15; rd = next(D[l] for l in rims(D, DT_) if len(l) > 5 and c_(D[l])); rf = max((F[l] for l in rims(F, FT) if len(l) > 5 and c_(F[l])), key=lambda q: q[:, 1].mean())
    c = rd.mean(0); ax = np.linalg.svd(rd-c)[2][2]; ax *= np.sign(ax[0]*sg); e1 = np.cross(ax, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
    def cyl(q): d = q-c; return d@ax, np.hypot(d@e1, d@e2), np.arctan2(d@e2, d@e1)
    def at_(q, a): t, r, g = cyl(q); o = np.argsort(g); return np.interp(a, g[o], t[o], period=2*np.pi), np.interp(a, g[o], r[o], period=2*np.pi)
    t, r, g = cyl(D); td, rr = at_(rd, g); tf, rfr = at_(rf, g); k = ((D[:, 0]*sg) > .12) & (t > td-FALL) & (r < rr+.05); x = np.clip((t-td+FALL)/FALL, 0, 1); f = x*x*(3-2*x)*k
    r2 = r+f*(rfr-TUCK-rr); t2 = t+f*(tf+LAP-td); D = np.where(f[:, None] > 0, c+t2[:, None]*ax+(r2*np.cos(g))[:, None]*e1+(r2*np.sin(g))[:, None]*e2, D); print("sleeve", sg, "verts", int((f > 0).sum()), "gap mm", ((rfr-rr)[f > .99]*1e3).round(1).min(), ((rfr-rr)[f > .99]*1e3).round(1).max())
one("X_Dress_M")["attributes"]["POSITION"] = add(D, "VEC3", 5126)

# 3. 襟元と胸：服の面より外へ出ている肌（と、すぐ下の肌）を、服の下へ沈める
def closest(q, a, b, c):
    """点 q (n,3) から三角形までの、いちばん近い点"""
    ab, ac = b-a, c-a; n = np.cross(ab, ac); nn = (n*n).sum(-1)+1e-20; ap = q[:, None]-a[None]; v = (np.cross(ap, ac[None])*n).sum(-1)/nn; u = (np.cross(ab[None], ap)*n).sum(-1)/nn
    best = np.where(((v >= 0) & (u >= 0) & (u+v <= 1))[..., None], a+v[..., None]*ab+u[..., None]*ac, np.inf); dist = np.where(np.isfinite(best[..., 0]), ((q[:, None]-np.nan_to_num(best, posinf=9))**2).sum(-1), np.inf)
    for s0, s1 in ((a, b), (b, c), (c, a)):
        d = s1-s0; h = np.clip(((q[:, None]-s0)*d).sum(-1)/((d*d).sum(-1)+1e-20), 0, 1); z = s0+h[..., None]*d; dz = ((q[:, None]-z)**2).sum(-1); m = dz < dist; dist = np.where(m, dz, dist); best = np.where(m[..., None], z, best)
    i = dist.argmin(1); r = np.arange(len(q)); return best[r, i], np.sqrt(dist[r, i]), i


sk = one("X_Skin"); S = get(sk["attributes"]["POSITION"]).astype(float); neck = max((l for l in rims(D, DT_) if (np.abs(D[l][:, 0]) < .15).all() and D[l][:, 1].min() > 1.15), key=len); nk = D[neck]
box = (np.abs(S[:, 0]) < .20) & (S[:, 1] > 1.02) & (S[:, 1] < 1.36) & ((S[:, 2] > .045) | (np.abs(S[:, 0]) > .09)); ix = np.nonzero(box)[0]; T = D[DT_]; ok = T[:, :, 1].min(1) > .97; T = T[ok]; move = np.zeros_like(S)
nrm = np.cross(T[:, 1]-T[:, 0], T[:, 2]-T[:, 0]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)+1e-12; vn = get(one("X_Dress_M")["attributes"]["NORMAL"]).astype(float)[DT_][ok].sum(1); nrm *= np.where((nrm*vn).sum(1) < 0, -1, 1)[:, None]
for b in np.array_split(ix, max(1, len(ix)//400)):
    q = S[b]; cp, d, i = closest(q, T[:, 0], T[:, 1], T[:, 2]); nn = nrm[i]; h = ((q-cp)*nn).sum(1); edge = np.sqrt(((cp[:, None]-nk[None])**2).sum(-1)).min(1)
    off = np.linalg.norm((q-cp)-h[:, None]*nn, axis=1)      # 縁からはみ出した所（服に覆われていない肌）は、面からまっすぐでない
    k = np.clip(1-(off-.0005)/.004, 0, 1)*(d < .022); move[b] = -nn*(np.maximum(h+SINK, 0)*k)[:, None]
m = np.linalg.norm(move, axis=1); print("skin sunk", int((m > 1e-5).sum()), "max mm", round(m.max()*1e3, 1)); S += move
old = sk["attributes"]["POSITION"]; new = add(S, "VEC3", 5126)
for me in J["meshes"]:
    for p in me["primitives"]:
        if p["attributes"]["POSITION"] == old: p["attributes"]["POSITION"] = new
# 4. 口のまわりのしわ：口を開けると、唇のふちのすぐ外だけで動きが急に変わり、上唇の上と口角の外に折れ目が出ていた。動きの差を、口のまわり REACH の広さへなだらかに配り直す
REACH, NOSE = .013, .0085      # しわをのばす広さ、上唇から鼻の下までの、触ってよい高さ（m）


def full(i):
    """sparse も読める get"""
    a = A[i]; c = NC[a["type"]]; o = get(i) if "bufferView" in a and "sparse" not in a else np.zeros((a["count"], c), DT[a["componentType"]])
    if "sparse" in a:
        assert "bufferView" not in a; s = a["sparse"]; f = lambda d, t, m: np.frombuffer(BIN, DT[t], s["count"]*m, J["bufferViews"][d["bufferView"]].get("byteOffset", 0)+d.get("byteOffset", 0)).reshape(-1, m); o[f(s["indices"], s["indices"]["componentType"], 1).ravel()] = f(s["values"], a["componentType"], c)
    return o


mesh = next(m for m in J["meshes"] if any(J["materials"][p["material"]]["name"] == "X_Lips" for p in m["primitives"])); names = mesh["extras"]["targetNames"]; ps = [p for p in mesh["primitives"] if J["materials"][p["material"]]["name"] in ("X_Skin", "X_Face", "X_Lips")]
PS = [full(p["attributes"]["POSITION"]).astype(float) for p in ps]; cut = np.cumsum([0]+[len(x) for x in PS]); P = np.concatenate(PS); NR = np.concatenate([full(p["attributes"]["NORMAL"]).astype(float) for p in ps]); T = np.concatenate([full(p["indices"]).reshape(-1, 3).astype(int)+o for p, o in zip(ps, cut)])
islip = np.concatenate([np.full(len(x), J["materials"][p["material"]]["name"] == "X_Lips") for x, p in zip(PS, ps)]); lip = P[islip]; mid = (lip.min(0)+lip.max(0))/2; near = np.nonzero((np.abs(P-mid) < (.050, .050, .050)).all(1))[0]      # 口の近くだけを取り出して計算する
_, first, inv = np.unique(np.round(P[near]*2e4).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); m = len(first); loc = np.full(len(P), -1); loc[near] = inv; t = loc[T]; t = t[(t >= 0).all(1)]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
Q = P[near][first]; QN = NR[near][first]; ql = np.zeros(m, bool); np.logical_or.at(ql, inv, islip[near]); e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); e = np.concatenate([e, e[:, ::-1]]); deg = np.maximum(np.bincount(e[:, 0], minlength=m), 1)[:, None]
avg = lambda X: np.stack([np.bincount(e[:, 0], X[e[:, 1], c], minlength=m) for c in range(3)], 1)/deg
L = Q[ql]; d = np.concatenate([np.sqrt(((q[:, None]-L[None])**2).sum(-1)).min(1) for q in np.array_split(Q, 40)]); top = L[np.abs(L[:, 0]) < .003][:, 1].max()
free = ~ql & (d < REACH) & (Q[:, 1] < top+NOSE) & (Q[:, 2] > L[:, 2].min()-.004) & (QN[:, 2] > -.1)      # 唇・口の中・鼻は動かさない


def geo(X):
    f = np.cross(X[t[:, 1]]-X[t[:, 0]], X[t[:, 2]]-X[t[:, 0]]); n = np.stack([np.bincount(t.ravel(), np.repeat(f[:, c], 3), minlength=m) for c in range(3)], 1); return n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-15)


Q2 = Q.copy(); w = (.5*np.clip(1-d/.008, 0, 1)*free)[:, None]      # ふだんの形も、唇のふちのすぐ外の溝だけ少しならす
for _ in range(8): Q2 += w*(avg(Q2)-Q2)
g0, g2 = geo(Q), geo(Q2); print("mouth area verts", m, "free", int(free.sum()), "rest moved mm", round(np.linalg.norm(Q2-Q, axis=1).max()*1e3, 2))


def write(attr, key, X):
    for p, a, b in zip(ps, cut, cut[1:]): attr(p)[key] = add(X[a:b], "VEC3", 5126)


P2 = P.copy(); P2[near] += (Q2-Q)[inv]; N2 = NR.copy(); N2[near] += (g2-g0)[inv]; N2 /= np.linalg.norm(N2, axis=1, keepdims=True)+1e-12; write(lambda p: p["attributes"], "POSITION", P2); write(lambda p: p["attributes"], "NORMAL", N2)
for k, nm in enumerate(names):
    D = np.concatenate([full(p["targets"][k]["POSITION"]).astype(float) for p in ps]); DN = np.concatenate([full(p["targets"][k]["NORMAL"]).astype(float) for p in ps]); d0 = D[near][first]
    if np.linalg.norm(d0[free], axis=1).max() < 2e-4: continue
    d2 = d0.copy()
    for _ in range(500): d2[free] = avg(d2)[free]
    D[near] += (d2-d0)[inv]; DN[near] += ((geo(Q2+d2)-g2)-(geo(Q+d0)-g0))[inv]; write(lambda p: p["targets"][k], "POSITION", D); write(lambda p: p["targets"][k], "NORMAL", DN); st = lambda x: np.linalg.norm(x[e[:, 0]]-x[e[:, 1]], axis=1)[free[e[:, 0]]]/np.linalg.norm(Q[e[:, 0]]-Q[e[:, 1]], axis=1)[free[e[:, 0]]].clip(2e-4); print(nm, "steepest", round(np.percentile(st(d0), 99), 2), "->", round(np.percentile(st(d2), 99), 2))
BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(sys.argv[2], "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", sys.argv[2])