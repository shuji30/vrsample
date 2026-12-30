# real_vrm.py の部品：肩幅を狭める。腕の骨・体・服をいっしょに内側へ寄せるので、動きや服の重なりは崩れない。
#   real_vrm.py の中から exec して使う。
def narrow_shoulders(d):
    """片側 d（m）ずつ、腕の付け根を内側へ寄せる"""
    hb = {k: x["node"] for k, x in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; ND = J["nodes"]; par = {c: i for i, n in enumerate(ND) for c in n.get("children", [])}
    def local(n):
        if "matrix" in n: return np.array(n["matrix"], float).reshape(4, 4).T
        x, y, z, w = n.get("rotation", (0, 0, 0, 1)); s = n.get("scale", (1, 1, 1)); m = np.eye(4); m[:3, :3] = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])*np.array(s); m[:3, 3] = n.get("translation", (0, 0, 0)); return m
    def world(i): m = local(ND[i]); return world(par[i]) @ m if i in par else m
    def under(i): return {i}.union(*[under(c) for c in ND[i].get("children", [])])
    LA, RA, NK = hb["leftUpperArm"], hb["rightUpperArm"], under(hb["neck"]); WL, WR = world(LA)[:3, 3], world(RA)[:3, 3]; xa = abs(WL[0]-WR[0])/2; ya = WL[1]; sL = np.sign(WL[0]); print("shoulder joints mm", round(xa*2000), "->", round((xa-d)*2000), "hand y", round(float(world(hb["leftHand"])[1, 3]), 3), "arm y", round(float(ya), 3))
    arm = {**{i: sL for i in under(LA)}, **{i: -sL for i in under(RA)}}; done = {}
    for ni, n in enumerate(ND):
        if "mesh" not in n or "skin" not in n: continue
        jo = J["skins"][n["skin"]]["joints"]; aw = np.array([arm.get(q, 0) for q in jo], float); hw = np.array([q in NK for q in jo], float)
        for p in J["meshes"][n["mesh"]]["primitives"]:
            A = p["attributes"]; key = (A["POSITION"], A["JOINTS_0"], A["WEIGHTS_0"])
            if key not in done:
                P = acc(A["POSITION"]).astype(float); jn = acc(A["JOINTS_0"]).astype(int); w = acc(A["WEIGHTS_0"]).astype(float); w = w/np.maximum(w.sum(1, keepdims=True), 1e-9); a = (w*aw[jn]).sum(1); hd_ = (w*hw[jn]).sum(1); f = ss((np.abs(P[:, 0])-.045)/(xa-.045))*ss((P[:, 1]-(ya-.17))/.11)
                P[:, 0] -= d*(a+np.sign(P[:, 0])*np.clip(1-np.abs(a)-hd_, 0, 1)*f); done[key] = add_acc(P.astype(np.float32), A["POSITION"], True)
            A["POSITION"] = done[key]
    for i, sg in ((LA, sL), (RA, -sL)): R3 = world(par[i])[:3, :3]; n = ND[i]; assert "matrix" not in n; n["translation"] = (np.array(n.get("translation", (0, 0, 0)), float)+np.linalg.solve(R3, np.array([-sg*d, 0, 0]))).tolist()
    seen_ = {}
    for sk in J["skins"]:
        key = (sk["inverseBindMatrices"], tuple(sk["joints"]))
        if key not in seen_:
            a_ = J["accessors"][sk["inverseBindMatrices"]]; vw = J["bufferViews"][a_["bufferView"]]; M = np.frombuffer(views[a_["bufferView"]], np.float32, a_["count"]*16, a_.get("byteOffset", 0)).reshape(-1, 4, 4).copy()      # 列優先
            for k, q in enumerate(sk["joints"]):
                if q in arm: M[k, 3, :3] += M[k, 0, :3]*(arm[q]*d)            # IBM' = IBM・T(+d)
            seen_[key] = add_acc(M.astype(np.float32), sk["inverseBindMatrices"])
        sk["inverseBindMatrices"] = seen_[key]


def fix_fingers(ref):
    """指の関節の骨が、指の節からずれている子を直す（ずれていると、指の先が曲がらず棒のように突き出る）。手の点の並びが同じ子 ref の骨の位置を、点の対応から写す"""
    raw_ = open(os.path.join(ROOT, "blender", "girl-"+ref, "export", "girl-%s-before-real.vrm" % ref), "rb").read(); n_ = struct.unpack_from("<I", raw_, 12)[0]; G = json.loads(raw_[20:20+n_]); B = raw_[28+n_:]
    def ga(i):
        a = G["accessors"][i]; v = G["bufferViews"][a["bufferView"]]; t = np.dtype(DT[a["componentType"]]); k = {**NC, "MAT4": 16}[a["type"]]; w = t.itemsize*k; st = v.get("byteStride", 0) or w; return np.lib.stride_tricks.as_strided(np.frombuffer(B, np.uint8, (a["count"]-1)*st+w, v.get("byteOffset", 0)+a.get("byteOffset", 0)), (a["count"], w), (st, 1)).copy().view(t).reshape(a["count"], k)
    def ibm(D_, i):
        if D_ is G: return ga(i).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        a = J["accessors"][i]; return np.frombuffer(views[a["bufferView"]], np.float32, a["count"]*16, a.get("byteOffset", 0)).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float).copy()
    def parts(D_, get): sk = D_["skins"][0]; hb = {k: v["node"] for k, v in D_["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; p = next(p for m in D_["meshes"] for p in m["primitives"] if D_["materials"][p["material"]]["name"] == "X_Skin"); A = p["attributes"]; return sk, hb, get(A["POSITION"]).astype(float), get(A["JOINTS_0"]).astype(int), get(A["WEIGHTS_0"]).astype(float), ibm(D_, sk["inverseBindMatrices"])
    s1, h1, P1, J1, W1, I1 = parts(G, ga); s2, h2, P2, J2, W2, I2 = parts(J, acc); assert len(J["skins"]) == 1
    M1, M2 = np.linalg.inv(I1), np.linalg.inv(I2); ix = lambda s_, h, b: s_["joints"].index(h[b]); w_of = lambda W, Jn, j: (W*(Jn == j)).sum(1); fs = [[sd+f+x for x in (("Metacarpal", "Proximal", "Distal") if f == "Thumb" else ("Proximal", "Intermediate", "Distal"))] for sd in ("left", "right") for f in ("Thumb", "Index", "Middle", "Ring", "Little")]; al = sum(fs, ["leftHand", "rightHand"])
    k1 = np.nonzero(sum(w_of(W1, J1, ix(s1, h1, b)) for b in al) > .5)[0]; k2 = np.nonzero(sum(w_of(W2, J2, ix(s2, h2, b)) for b in al) > .5)[0]; assert len(k1) == len(k2), "手の点の並びが違う"; mv, er = [], []
    for ch in fs:
        for i, b in enumerate(ch):
            j = ix(s2, h2, b)
            if i:
                w = w_of(W1[k1], J1[k1], ix(s1, h1, b))**2; assert np.abs(w-w_of(W2[k2], J2[k2], j)**2).max() < .02; w /= w.sum(); X, Y = P1[k1], P2[k2]; mx, my = w @ X, w @ Y; U_, S_, Vt = np.linalg.svd(((X-mx)*w[:, None]).T @ (Y-my)); D_ = np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U_.T))]); R_ = Vt.T @ D_ @ U_.T; q = (S_*np.diag(D_)).sum()/(w @ ((X-mx)**2).sum(1)); er.append(np.sqrt(w @ ((Y-my-q*(X-mx) @ R_.T)**2).sum(1)))
                new = my+q*R_ @ (M1[ix(s1, h1, b)][:3, 3]-mx); mv.append(np.linalg.norm(new-M2[j][:3, 3])); M2[j][:3, 3] = new
                pj = ix(s2, h2, ch[i-1]); J["nodes"][h2[b]]["translation"] = (np.linalg.inv(M2[pj]) @ np.r_[new, 1])[:3].tolist()
    assert max(er) < 5e-4, "手の形が違う"
    a = J["accessors"][s2["inverseBindMatrices"]]; m = np.linalg.inv(M2).transpose(0, 2, 1).astype(np.float32); a["bufferView"] = add_view(m.tobytes()); a["byteOffset"] = 0; print("fingers: joints moved", len(mv), "mm", round(min(mv)*1000, 1), "-", round(max(mv)*1000, 1), "fit err mm", round(max(er)*1000, 2))
