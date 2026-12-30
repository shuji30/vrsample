# 完成した VRM の口の中に舌を足す（後処理）。歯のメッシュに部品を 1 つ足すので、「あいうえお・笑顔・驚き」では下の歯といっしょに動く
#   使い方：python blender/common/add_tongue.py <元.vrm> <出力.vrm>
#   歯が 1 つの部品（材質 Teeth）になっているモデル用。元は舌のない控えを使う
import sys, json, struct
import numpy as np

C = dict(width=.72, length=.034, thick=.0046, tip=.0020, drop=.0034, follow=(.72, .55), color=(.62, .20, .21))      # 幅（下の歯の並びの半幅に対する割合）、長さ、厚み、歯の裏からのすき間、下の歯の先より下げる量、下の歯に付いて動く割合（上下・前後）、色
SHOW = {None: -.0003, "exp-surprised": .0065, "exp-aa": .0060, "exp-ih": .0044, "exp-ou": .0034, "exp-ee": .0050, "exp-oh": .0055, "exp-happy": .0046}      # 上唇の下から上の歯がのぞく高さ（m。None は口を閉じたとき）。半開きでは、この半分ほど見える
TONGUE = -.0030      # 口を閉じたときの舌の先の高さ（下唇の上のふちから）
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def lining(J, acc, add):
    # 口の内張り：唇の内側の縁から口の奥の袋（材質 MouthInner）の縁までを帯でふさぐ。すき間から頬の裏の肌色が見えるのを防ぐ。唇と同じメッシュに足すので、どの表情でも唇の縁に付いて動く
    mat = lambda p: J["materials"][p["material"]]["name"]
    bag = next(p for m in J["meshes"] for p in m["primitives"] if mat(p) == "MouthInner"); mesh = next(m for m in J["meshes"] if any(mat(p) == "X_Lips" for p in m["primitives"])); names = mesh["extras"]["targetNames"]
    def rim(P, T, ok):   # 位置で溶接して、縁を一続きの輪として返す
        k = np.unique(np.round(P*2e4).astype(int), axis=0, return_index=True)[1]; _, inv = np.unique(np.round(P*2e4).astype(int), axis=0, return_inverse=True); t = inv.ravel()[T]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
        e, c = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0, return_counts=True); ad = {}
        for a, b in e[c == 1]: ad.setdefault(a, []).append(b); ad.setdefault(b, []).append(a)
        seen = set(); out = []
        for a in ad:
            if a in seen: continue
            c = [a]; seen.add(a)
            while True:
                x = next((x for x in ad[c[-1]] if x not in seen), None)
                if x is None: break
                seen.add(x); c.append(x)
            if ok(P[k[c]]) and all(len(ad[x]) == 2 for x in c): out.append(k[c])
        assert len(out) == 1, f"縁の輪が {len(out)} 個"; return out[0]
    B = acc(bag["attributes"]["POSITION"]).astype(float); B = B[rim(B, acc(bag["indices"]).reshape(-1, 3).astype(int), lambda q: True)]
    ps = [(m, p) for m in J["meshes"] for p in m["primitives"] if mat(p) in ("X_Face", "X_Lips", "X_Skin")]; print("skin prims", [(m["name"], mat(p), len(p.get("targets", []))) for m, p in ps]); src = []; PP, TT = [], []; o = 0
    for m, p in ps: a = acc(p["attributes"]["POSITION"]).astype(float); PP.append(a); TT.append(acc(p["indices"]).reshape(-1, 3).astype(int)+o); o += len(a); src += [(m, p, i) for i in range(len(a))]
    P, T = np.concatenate(PP), np.concatenate(TT); lo, hi = B.min(0)-[.004, .01, 0], B.max(0)+[.004, .01, .04]; c = P[T].mean(1); T = T[((c > lo-.03) & (c < hi+.03)).all(1)]
    r = rim(P, T, lambda q: len(q) > 30 and ((q > lo) & (q < hi)).all() and np.ptp(q[:, 0]) > .024); A0 = P[r]; n = len(r); cache = {}
    def get(p, i, *key):
        q = p
        for x in key: q = q[x]
        if q not in cache: cache[q] = acc(q)
        return cache[q][i]
    DA = {nm: np.array([get(p, i, "targets", m["extras"]["targetNames"].index(nm), "POSITION") if nm in m["extras"]["targetNames"] else np.zeros(3) for m, p, i in (src[x] for x in r)]).astype(float) for nm in names}
    Jn, W = np.array([get(p, i, "attributes", "JOINTS_0") for _, p, i in (src[x] for x in r)]), np.array([get(p, i, "attributes", "WEIGHTS_0") for _, p, i in (src[x] for x in r)])
    # 袋の縁を、唇の縁と同じ数・同じ向き・同じ角度で取り直し、袋の外側に少し重ねる
    m0 = (B.min(0)+B.max(0))/2; ang = lambda X, m: np.unwrap(np.arctan2((X[:, 1]-m[1]), X[:, 0]-m[0])); ln = lambda X: np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[X, X[:1]], axis=0), axis=1))]
    ma = (A0.min(0)+A0.max(0))/2; sgn = lambda X, m: np.sign(ang(X, m)[-1]-ang(X, m)[0])
    if sgn(B, m0) != sgn(A0, ma): B = B[::-1]
    A0i = int(np.argmin(A0[:, 0])); B = np.roll(B, -int(np.argmin(B[:, 0]+np.abs(B[:, 1]-m0[1])*.1)), 0); u = ln(np.roll(A0, -A0i, 0)); u = u[:-1]/u[-1]; v = ln(B); v /= v[-1]; E = np.roll(np.c_[[np.interp(u, v, np.r_[B[:, c], B[:1, c]]) for c in range(3)]].T, A0i, 0)
    E = m0+(E-m0)*[1.04, 1.04, 1]-[0, 0, .004]; R = 9; s = np.linspace(0, 1, R); V = []; w = 1-s**2*(3-2*s)
    for t in s: q = A0*(1-t)+E*t; q = q+(q-m0)*[1, 1, 0]*.10*np.sin(np.pi*t); V.append(q)
    V = np.concatenate(V); F = np.array([f for i in range(R-1) for j in range(n) for a, b, c, d in [(i*n+j, i*n+(j+1) % n, (i+1)*n+j, (i+1)*n+(j+1) % n)] for f in ((a, b, c), (b, d, c))])
    def normal(X): f = np.cross(X[F[:, 1]]-X[F[:, 0]], X[F[:, 2]]-X[F[:, 0]]); N = np.zeros_like(X); [np.add.at(N, F[:, c], f) for c in range(3)]; return N/(np.linalg.norm(N, axis=1, keepdims=True)+1e-12)
    N = normal(V)
    if ((N*(V-m0))[:, :2]).sum() > 0: F = F[:, ::-1]; N = normal(V)      # 面は口の中を向ける
    ex = {nm: (d[None]*w[:, None, None]).reshape(-1, 3) for nm, d in DA.items()}; hn = "NORMAL" in mesh["primitives"][0]["targets"][0]; q = next(p for p in mesh["primitives"] if mat(p) == "X_Lips"); at = q["attributes"]
    mesh["primitives"].append({"attributes": {"POSITION": add(V, "VEC3", mm=True), "NORMAL": add(N, "VEC3"), "JOINTS_0": add(np.tile(Jn, (R, 1)), "VEC4", J["accessors"][at["JOINTS_0"]]["componentType"]), "WEIGHTS_0": add(np.tile(W, (R, 1)), "VEC4", J["accessors"][at["WEIGHTS_0"]]["componentType"])},
                               "indices": add(F.ravel(), "SCALAR", 5123, target=34963), "material": bag["material"], "mode": 4, "targets": [{"POSITION": add(ex[nm], "VEC3", mm=True), **({"NORMAL": add(normal(V+ex[nm])-N, "VEC3")} if hn else {})} for nm in names]})
    print("lining", mesh["name"], "rim", n, "tris", len(F), "targets", len(names))


def main(src, dst):
    raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); bl = struct.unpack_from("<I", raw, 20+jl)[0]; BIN = bytearray(raw[28+jl:28+jl+bl])
    assert not any(m["name"] == "X_Tongue" for m in J["materials"]), "すでに舌がある。舌のない控えから作り直す"
    def view(v, off, ct, nc, n): b = J["bufferViews"][v]; assert b.get("byteStride", nc*DT[ct]().itemsize) == nc*DT[ct]().itemsize; return np.frombuffer(BIN, DT[ct], n*nc, b.get("byteOffset", 0)+off).reshape(n, nc).copy()
    def acc(i):
        a = J["accessors"][i]; n = NC[a["type"]]; o = view(a["bufferView"], a.get("byteOffset", 0), a["componentType"], n, a["count"]) if "bufferView" in a else np.zeros((a["count"], n), DT[a["componentType"]])
        if "sparse" in a: s = a["sparse"]; o[view(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), s["indices"]["componentType"], 1, s["count"]).ravel()] = view(s["values"]["bufferView"], s["values"].get("byteOffset", 0), a["componentType"], n, s["count"])
        return o
    def add(a, ty, ct=5126, mm=False, target=34962):
        a = np.ascontiguousarray(a, DT[ct]); b = a.tobytes(); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(b), "target": target}); BIN.extend(b)
        d = {"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": a.size if ty == "SCALAR" else len(a), "type": ty}; d.update({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if mm else {}); J["accessors"].append(d); return len(J["accessors"])-1

    mesh = next(m for m in J["meshes"] if any(J["materials"][p["material"]]["name"] == "Teeth" for p in m["primitives"])); q = mesh["primitives"][0]; names = mesh["extras"]["targetNames"]; assert len(mesh["primitives"]) == 1
    P = acc(q["attributes"]["POSITION"]).astype(float); D = {n: acc(t["POSITION"]).astype(float) for n, t in zip(names, q["targets"])}
    low = P[:, 1]+D["exp-surprised"][:, 1] < (P[:, 1]+D["exp-surprised"][:, 1]).mean(); L = P[low]; assert low.sum() == len(P)//2, "上下の歯を分けられない"
    g = np.abs(L[:, 0]).max()/.0196; g = 1. if abs(g-1) < .02 else g; c_ = {k: v*g if k in ("length", "thick", "tip", "drop") else v for k, v in C.items()}      # 口の大きさの、花柄の子に対する比。寸法はこれに合わせる
    # 上の歯：どの表情でも、上唇の下から SHOW の高さだけのぞくように上下させる。口を半分だけ開けたときに、歯が唇の裏へ隠れて口の中が暗く見えるのを防ぐ
    lm, lp = next((m, p) for m in J["meshes"] for p in m["primitives"] if J["materials"][p["material"]]["name"] == "X_Lips"); X = acc(lp["attributes"]["POSITION"]).astype(float); lt = dict(zip(lm["extras"]["targetNames"], lp["targets"])); XD = {k: acc(lt[k]["POSITION"]).astype(float) if k in lt else np.zeros_like(X) for k in names}
    mc = np.abs(X[:, 0]) < .0035*g; y1 = (X+XD["exp-surprised"])[:, 1]; hi = y1 > (y1[mc].max()+y1[mc].min())/2; edge = lambda n: (X+(XD[n] if n else 0))[mc & hi][:, 1].min(); tc = ~low & (np.abs(P[:, 0]) < .005*g); bite = lambda n: (P+(D[n] if n else 0))[tc][:, 1].min()
    dy = {n: edge(n)-SHOW[n]*g-bite(n) for n in [None, *names] if n in SHOW}; lip_low = X[mc & ~hi][:, 1].max(); print("upper teeth move mm", {n: round(float(v)*1e3, 1) for n, v in dy.items()})
    up = np.where(low, 0, 1)[:, None]*[0, 1, 0]; q["attributes"]["POSITION"] = add(P+up*dy[None], "VEC3", mm=True); u = np.clip((np.abs(P[:, 0])/g-.009)/.006, 0, 1)
    for n, t in zip(names, q["targets"]):
        e = D[n]+up*(dy.get(n, dy[None])-dy[None])
        if n == "exp-surprised": e[:, 1] -= np.where(low, .0045*g*u*u*(3-2*u), 0)      # 驚きでは下の歯の両端が口の横からのぞくので、下げる
        t["POSITION"] = add(e, "VEC3", mm=True)
    half, top = np.abs(L[:, 0]).max(), L[:, 1].max(); mid = np.abs(L[:, 0]) < half*.25; back = L[mid, 2].min(); print("lower teeth half width / y / inner z mm", np.round(np.array([half, L[:, 1].min(), top, back])*1e3, 1))

    # 形：奥から先へ輪を並べる。先は丸く、まん中に浅い溝
    R, S = 14, 20; w, h, z1 = half*c_["width"], c_["thick"], back-c_["tip"]; V = []
    for i in range(R):
        t = i/(R-1); z = z1-c_["length"]*(1-t); r = np.sqrt(max(1-max((t-.45)/.55, 0)**2.4, 0)); k = np.sqrt(max(1-max((t-.55)/.45, 0)**2.6, 0)); cy = top-c_["drop"]-h*.6+.0012*np.sin(np.pi*min(t*1.1, 1))-.0018*max(t-.7, 0)/.3
        for j in range(S): a = 2*np.pi*j/S; x = w*r*np.cos(a); V.append((x, cy+h*k*np.sin(a)-(.0009*np.exp(-(x/.0026)**2)*r if np.sin(a) > 0 else 0), z))
    V = np.array(V); tipv = (np.abs(V[:, 0]) < .004*g) & (V[:, 2] > V[:, 2].max()-.012*g); V[:, 1] += min(lip_low+TONGUE*g-V[tipv][:, 1].max(), 0); F = np.array([f for i in range(R-1) for j in range(S) for a, b, c, d in [(i*S+j, i*S+(j+1) % S, (i+1)*S+j, (i+1)*S+(j+1) % S)] for f in ((a, b, c), (b, d, c))])
    def normal(X): f = np.cross(X[F[:, 1]]-X[F[:, 0]], X[F[:, 2]]-X[F[:, 0]]); N = np.zeros_like(X); [np.add.at(N, F[:, c], f) for c in range(3)]; N[-S:] = [0, 0, 1]; return N/(np.linalg.norm(N, axis=1, keepdims=True)+1e-12)
    N = normal(V); up = V[:, 1] > V.reshape(R, S, 3)[:, :, 1].mean(1).repeat(S); assert N[up, 1].mean() > .3, "面が裏向き"
    fy, fz = C["follow"]; T = []
    for n in names:
        d = D[n][low]; m = d.mean(0); s = np.abs(L[:, 0]+d[:, 0]).max()/half; t_ = ((V[:, 2]-V[:, 2].min())/c_["length"])[:, None]; e = np.c_[V[:, 0]*(min(s, 1)-1), np.full(len(V), m[1]*fy), np.full(len(V), m[2]*fz)]*[1, 1, 1]; e[:, 1:] *= .45+.55*t_; T.append(e); print(n, "lower teeth mm", np.round(m*1e3, 1), "width", round(float(s), 2))
    J["materials"].append({"name": "X_Tongue", "doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": [*C["color"], 1], "metallicFactor": 0, "roughnessFactor": .55}})
    A = q["attributes"]; n = len(V); j, k = acc(A["JOINTS_0"]), acc(A["WEIGHTS_0"]); assert (j == j[0]).all() and np.allclose(k, k[0]), "歯が 1 本の骨に付いていない"
    mesh["primitives"].append({"attributes": {"POSITION": add(V, "VEC3", mm=True), "NORMAL": add(N, "VEC3"), "JOINTS_0": add(np.tile(j[0], (n, 1)), "VEC4", J["accessors"][A["JOINTS_0"]]["componentType"]), "WEIGHTS_0": add(np.tile(k[0], (n, 1)), "VEC4")},
                               "indices": add(F.ravel(), "SCALAR", 5123, target=34963), "material": len(J["materials"])-1, "mode": 4, "targets": [{"POSITION": add(e, "VEC3", mm=True), "NORMAL": add(normal(V+e)-N, "VEC3")} if "NORMAL" in q["targets"][0] else {"POSITION": add(e, "VEC3", mm=True)} for e in T]})
    lining(J, acc, add)
    BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode("utf-8"); js += b" "*(-len(js) % 4)
    with open(dst, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN)
    print("tongue tris", len(F), "wrote", dst)


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
