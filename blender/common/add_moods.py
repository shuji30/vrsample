# 完成した VRM に、怒り（exp-angry）と悲しみ（exp-sad）の動きを足す。形・画像・ほかの表情は変えない。
#   使い方：blender -b --factory-startup -P blender/common/add_moods.py -- <名前> <元.vrm> <出力.vrm>
#   名前：knit / onepiece / swim / street（ワンピース 2 は、元の .blend に入っている）
#   すでに入っている VRM に流すと、古い動きを外して作り直す（何度流してもよい）
import sys, json, struct
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# 長さは m（顔の大きさ K を掛ける）。lid：まばたきの動きを混ぜる割合（目頭側, 目尻側） / brow：眉頭・眉尻の上下と、眉頭をまん中へ寄せる量
# mouth：口角を下げる量、唇のまん中を上げる量、横へ縮める割合、前へ出す量
MOODS = {
    "angry": dict(lid=(.36, .10), brow=(-.0060, .0025, .0030), mouth=(.0036, .0004, .05, 0.)),
    "sad": dict(lid=(.10, .40), brow=(.0065, -.0028, .0010), mouth=(.0038, .0012, .03, .0006)),
}
PER = {                                                                         # 子ごとの直し。MOUTH は口角の位置（横, 目の高さから）。唇の材質が分かれていない子だけに要る
    "knit": dict(MOUTH=(.0185, -.0610)),
    "swim": dict(angry=dict(mouth=(.0042, .0004, .05, 0.)), sad=dict(mouth=(.0045, .0014, .03, .0006))),                 # 唇が厚く、眉が前髪に隠れるので、口元を強めに
}
SKIN = ("X_Skin", "X_Face", "X_Lip", "X_Lips"); LASH = ("LashStrand", "LashLowerStrand", "X_EyeLash_M", "LidCrease"); BROW = ("X_Brows_M", "Brow", "X_HairBrows_M")
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def add_moods(name, src, dst):
    raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); bl = struct.unpack_from("<I", raw, 20+jl)[0]; BIN = bytearray(raw[28+jl:28+jl+bl]); per = PER.get(name, {})
    def rd(view, off, ct, nc, count):
        v = J["bufferViews"][view]; t = DT[ct]; o = v.get("byteOffset", 0)+off; w = nc*np.dtype(t).itemsize; st = v.get("byteStride", 0) or w
        b = np.frombuffer(BIN, np.uint8, count=(count-1)*st+w, offset=o); return np.lib.stride_tricks.as_strided(b, (count, w), (st, 1)).copy().view(t).reshape(count, nc)
    def acc(i):
        a = J["accessors"][i]; n = NC[a["type"]]; out = rd(a["bufferView"], a.get("byteOffset", 0), a["componentType"], n, a["count"]) if "bufferView" in a else np.zeros((a["count"], n), DT[a["componentType"]])
        if "sparse" in a: s = a["sparse"]; k = rd(s["indices"]["bufferView"], s["indices"].get("byteOffset", 0), s["indices"]["componentType"], 1, s["count"]).ravel(); out[k] = rd(s["values"]["bufferView"], s["values"].get("byteOffset", 0), a["componentType"], n, s["count"])
        return out
    def view(b):
        while len(BIN) % 4: BIN.append(0)
        J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(b)}); BIN.extend(b); return len(J["bufferViews"])-1
    def sparse(d, mm):                                                          # 動く頂点だけを書く
        d = d.astype(np.float32); k = np.nonzero(np.abs(d).max(1) > 1e-7)[0]; k = k if len(k) else np.array([0]); a = {"componentType": 5126, "type": "VEC3", "count": len(d)}
        if mm: a["min"] = d.min(0).tolist(); a["max"] = d.max(0).tolist()
        a["sparse"] = {"count": len(k), "indices": {"bufferView": view(k.astype(np.uint32).tobytes()), "componentType": 5125}, "values": {"bufferView": view(d[k].tobytes())}}; J["accessors"].append(a); return len(J["accessors"])-1
    EX = J["extensions"]["VRMC_vrm"]; preset = EX["expressions"]["preset"]; HB = EX["humanoid"]["humanBones"]
    names = lambda m: (m.get("extras") or {}).get("targetNames") or []
    for m in J["meshes"]:                                                       # 前に足した分を外す
        k = [i for i, n in enumerate(names(m)) if n not in ("exp-angry", "exp-sad")]
        if names(m) and len(k) < len(names(m)):
            assert k == list(range(len(k))), "exp-angry / exp-sad が最後に並んでいない"; m["extras"]["targetNames"] = names(m)[:len(k)]
            for p in m["primitives"]: p["targets"] = p["targets"][:len(k)]
            if "weights" in m: m["weights"] = m["weights"][:len(k)]

    # ── 目の位置（目の骨）、顔の部品 ──
    par = {c: i for i, n in enumerate(J["nodes"]) for c in n.get("children", [])}
    def world(i):
        n = J["nodes"][i]; M = np.eye(4)
        if "matrix" in n: M = np.array(n["matrix"]).reshape(4, 4).T
        else:
            x, y, z, w = n.get("rotation", (0, 0, 0, 1)); R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]); M[:3, :3] = R*np.array(n.get("scale", (1, 1, 1))); M[:3, 3] = n.get("translation", (0, 0, 0))
        return world(par[i]) @ M if i in par else M
    parts = []
    for mi, m in enumerate(J["meshes"]):
        if not names(m): continue
        nd = next(i for i, n in enumerate(J["nodes"]) if n.get("mesh") == mi)
        for pi, p in enumerate(m["primitives"]):
            A = p["attributes"]; D = {n: (acc(t["POSITION"]).astype(float) if "POSITION" in t else 0.) for n, t in zip(names(m), p["targets"])}
            parts.append(dict(mi=mi, pi=pi, node=nd, mat=J["materials"][p["material"]]["name"], P=acc(A["POSITION"]).astype(float), T=acc(p["indices"]).reshape(-1, 3).astype(int), D=D))
    E = (world(HB["leftEye"]["node"])[:3, 3]*[1, 1, 1]); K = abs(E[0])/.030; cat = lambda f, g=lambda q: True: np.concatenate([f(q) for q in parts if g(q)])
    sk = [q for q in parts if q["mat"] in SKIN]; bd = [q["D"]["exp-blink"] for q in sk]; mg = np.concatenate([np.linalg.norm(d, axis=1) for d in bd]); xs = np.abs(np.concatenate([q["P"] for q in sk])[mg > .35*mg.max(), 0]); lo, hi = np.percentile(xs, [2, 98])
    lp = [q["P"] for q in parts if q["mat"] in ("X_Lip", "X_Lips")]
    if lp: L = np.concatenate(lp); cx = np.abs(L[:, 0]).max(); c = np.abs(L[:, 0]) > cx-.0025*K; my = float(L[c, 1].mean())
    else: cx, my = per["MOUTH"][0]*K, E[1]+per["MOUTH"][1]*K
    fz = max(q["P"][np.abs(q["P"][:, 1]-E[1]) < .02*K, 2].max(initial=-9.) for q in sk)                    # 顔のいちばん前（鼻すじ）
    print(name, "eye", np.round(E, 4), "K", round(K, 3), "lid x", round(lo, 4), round(hi, 4), "mouth", round(cx, 4), round(my-E[1], 4), "face front", round(float(fz), 3))

    def brow_field(P, bi, bo, pi_):
        x, y = np.abs(P[:, 0])/K, (P[:, 1]-E[1])/K; m_ = 1-ss((x-.004)/.014); b = ss((y-.006+.018*m_)/(.009+.016*m_))*ss((.052-y)/.016)*ss((.070-x)/.014)*(P[:, 2] > fz-.075*K); i = 1-ss((x-.012)/.030); d = np.zeros_like(P)
        d[:, 1] = b*(bi*i+bo*(1-i))*K; d[:, 0] = -np.sign(P[:, 0])*b*pi_*i*ss(x/.008)*K; return d
    def mouth_field(P, down, mid, narrow, out):
        x, v = np.abs(P[:, 0]), (P[:, 1]-my)/K; u_ = x/cx; w = np.where(v > 0, 1-ss((v-.007)/.013), 1-ss((-v-.010)/.020))*(1-ss((x-cx-.002*K)/(.020*K)))*(P[:, 2] > fz-.085*K); d = np.zeros_like(P)
        d[:, 1] = w*(mid-(mid+down)*np.where(u_ < 1, .72*u_**2+.28*ss(u_), 1))*K; d[:, 0] = -P[:, 0]*narrow*w; d[:, 2] = w*out*K*(1-ss(u_)); return d
    lidw = lambda P, a, b: (a+(b-a)*ss((np.abs(P[:, 0])-lo)/(hi-lo)))[:, None]

    # ── 肌（法線は、つながった 1 枚の面として測る） ──
    o = np.r_[0, np.cumsum([len(q["P"]) for q in sk])]; S0 = np.concatenate([q["P"] for q in sk]); ST = np.concatenate([q["T"]+o[i] for i, q in enumerate(sk)]); ky = np.unique(np.round(S0*2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    def nrm(S): n = np.cross(S[ST[:, 1]]-S[ST[:, 0]], S[ST[:, 2]]-S[ST[:, 0]]); a = np.zeros((ky.max()+1, 3)); [np.add.at(a, ky[ST[:, c]], n) for c in range(3)]; return (a/(np.linalg.norm(a, axis=1, keepdims=True)+1e-12))[ky]
    ft = ST[(np.abs(S0[ST][:, :, 1]-E[1]-.025*K).max(1) < .06*K) & (S0[ST][:, :, 2].min(1) > fz-.09*K)]
    def front(S): t = BVHTree.FromPolygons(S.tolist(), ft.tolist()); return lambda q: np.array([(lambda h: h.z if h is not None else np.nan)(t.ray_cast(Vector((a, b, fz+.1)), Vector((0, 0, -1)))[0]) for a, b, _ in q])
    N0 = nrm(S0); F0 = front(S0); bc = np.array([(a, b, 4-a-b) for a in range(5) for b in range(5-a)])/4
    for mood, base in MOODS.items():
        c = {**base, **per.get(mood, {})}; out = {}
        for q in parts:
            P = q["P"]; d = np.zeros_like(P)
            if q["mat"] in SKIN+LASH: d = d+q["D"].get("exp-blink", 0.)*lidw(P, *c["lid"])
            if q["mat"] in SKIN: d = d+(brow_field(P, *c["brow"])+mouth_field(P, *c["mouth"]))
            out[id(q)] = d
        S1 = S0+np.concatenate([out[id(q)] for q in sk]); dN = nrm(S1)-N0; F1 = front(S1)
        for q in parts:
            if q["mat"] not in BROW: continue
            P = q["P"]; mv = np.linalg.norm(q["D"].get("exp-surprised", np.zeros_like(P)), axis=1) > 1e-6; i = np.nonzero(mv)[0]; d = np.zeros_like(P); B = P[i]; X = B+brow_field(B, *c["brow"])
            g0, g1 = F0(B), F1(X); X[:, 2] += np.nan_to_num(g1-g0)                    # 眉：額の面に沿わせ、板のどの所も肌の外へ出す
            inv = np.full(len(P), -1); inv[i] = np.arange(len(i)); bt = inv[q["T"][mv[q["T"]].all(1)]]
            for _ in range(6):
                sp = np.einsum("kc,tcx->tkx", bc, X[bt]); up = np.zeros(len(X)); dp = np.nan_to_num(F1(sp.reshape(-1, 3)).reshape(sp.shape[:2])+.0004-sp[:, :, 2], nan=-1.).max(1); [np.maximum.at(up, bt[:, k], np.clip(dp, 0, .003)) for k in range(3)]
                if up.max() < 5e-5: break
                X[:, 2] += up
            d[i] = X-B; out[id(q)] = d; print("  brow", mood, len(i), "verts", "dz mm", np.round([d[:, 2].min()*1e3, d[:, 2].max()*1e3], 1))
        binds = []
        for mi in sorted({q["mi"] for q in parts}):
            qs = [q for q in parts if q["mi"] == mi]
            if max(np.abs(out[id(q)]).max() for q in qs) < 1e-6: continue
            m = J["meshes"][mi]; m["extras"]["targetNames"] = names(m)+["exp-"+mood]
            if "weights" in m: m["weights"].append(0.0)
            for q in qs:
                d = out[id(q)]; n = np.zeros_like(d)
                if q["mat"] in SKIN: k = next(i for i, x in enumerate(sk) if x is q); n = dN[o[k]:o[k+1]]
                m["primitives"][q["pi"]]["targets"].append({"POSITION": sparse(d, True), "NORMAL": sparse(n, False)})
            binds.append({"index": len(names(m))-1, "node": qs[0]["node"], "weight": 1})
        preset[mood]["morphTargetBinds"] = binds; preset[mood]["overrideBlink"] = "blend";      # まぶたはすでに少し下りているので、まばたきを重ねると閉じすぎる
        print("  ", mood, "meshes", len(binds), "max mm", round(max(np.linalg.norm(d, axis=1).max() for d in out.values())*1e3, 1))
    while len(BIN) % 4: BIN.append(0)
    J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode("utf-8"); js += b" "*(-len(js) % 4)
    with open(dst, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN)
    print("wrote", dst, round(len(BIN)/1e6, 1), "MB")


if __name__ == "__main__" and "--" in sys.argv: add_moods(*sys.argv[sys.argv.index("--")+1:][:3])