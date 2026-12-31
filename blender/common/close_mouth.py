# 口を閉じる：無表情のとき、唇のあいだが少し開いていて（ドレスの子で 0.6mm）、奥の暗い所や歯が見える子に掛ける
#   python -I blender/common/close_mouth.py <元.vrm> <出力.vrm>
#   python -I blender/common/close_mouth.py --check <調べる.vrm> ...      # すき間を測るだけ
#   髪・スカートの骨の付け替えのあと、軽くする（light_merge.py）前に掛ける。上下の唇の合わせ目を半分ずつ寄せる。
#   話す・笑う・驚くの口は、寄せたぶんを足し戻して、開き方を変えない。目を閉じる・怒る・悲しむでは閉じたままになる
import sys, os, json, struct
import numpy as np
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slim_vrm import load, read, main as slim

LIPS, INNER = ("X_Lips", "X_Lip", "X_LipSkin"), ("MouthInner", "Teeth", "X_Tongue")      # 唇、口の中（素材の名前は子によって違う）
OVER = .00030                                     # 閉じたあと、上下それぞれをさらに寄せる量（m）。見上げても見下ろしても、すき間が見えないように
REACH = .0050                                     # 合わせ目からこの距離までを、なだらかに動かす
OPEN = ("exp-aa", "exp-ih", "exp-ou", "exp-ee", "exp-oh", "exp-happy", "exp-surprised")
X0, X1, R = -.03, .03, .0001                      # 口のまわりを正面から見る範囲と、きざみ（m）。高さと奥行きは、唇の位置から決める（at）
Y0 = Y1 = ZF = 0


def at(ps):
    global Y0, Y1, ZF; L = np.concatenate([P[np.unique(I)] for n, p, tn, P, I in ps if n in LIPS]); y = round((L[:, 1].min()+L[:, 1].max())/2, 3); Y0, Y1, ZF = y-.025, y+.025, L[:, 2].max()

ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))


def front(parts, tilt=0):
    """正面（tilt 度だけ上から）見て、いちばん手前にある物の番号。parts は (点, 三角形)"""
    W, H = round((X1-X0)/R), round((Y1-Y0)/R); Z = np.full((H, W), -9.); M = np.full((H, W), -1); c, s = np.cos(np.radians(tilt)), np.sin(np.radians(tilt)); o = np.array([0, (Y0+Y1)/2, ZF-.01])
    for k, (P, I) in enumerate(parts):
        q = P-o; q = np.stack([q[:, 0], q[:, 1]*c-q[:, 2]*s, q[:, 1]*s+q[:, 2]*c], 1)+o; t = q[I]; ok = (t[..., 0].max(1) > X0) & (t[..., 0].min(1) < X1) & (t[..., 1].max(1) > Y0) & (t[..., 1].min(1) < Y1) & (t[..., 2].max(1) > ZF-.08)
        for p in t[ok]:
            u, v = (p[:, 0]-X0)/R, (p[:, 1]-Y0)/R; i0, i1, j0, j1 = max(0, int(u.min())), min(W-1, int(u.max())+1), max(0, int(v.min())), min(H-1, int(v.max())+1); D = (v[1]-v[2])*(u[0]-u[2])+(u[2]-u[1])*(v[0]-v[2])
            if i1 < i0 or j1 < j0 or abs(D) < 1e-9: continue
            X, Y = np.meshgrid(np.arange(i0, i1+1)+.5, np.arange(j0, j1+1)+.5); a = ((v[1]-v[2])*(X-u[2])+(u[2]-u[1])*(Y-v[2]))/D; b = ((v[2]-v[0])*(X-u[2])+(u[0]-u[2])*(Y-v[2]))/D
            z = a*p[0, 2]+b*p[1, 2]+(1-a-b)*p[2, 2]; zz, mm = Z[j0:j1+1, i0:i1+1], M[j0:j1+1, i0:i1+1]; g = (a >= 0) & (b >= 0) & (a+b <= 1) & (z > zz); zz[g] = z[g]; mm[g] = k
    return M


def parts_of(J, B, w=None):
    out = []
    for m in J["meshes"]:
        tn = m.get("extras", {}).get("targetNames", [])
        for p in m["primitives"]:
            name = J["materials"][p["material"]]["name"]
            if name not in ("X_Skin", "X_Face", "X_FaceParts", *LIPS, *INNER): continue
            P = read(J, B, p["attributes"]["POSITION"]).astype(float)
            for k, v in (w or {}).items():
                if k in tn and p.get("targets"): P = P+v*read(J, B, p["targets"][tn.index(k)]["POSITION"])
            out.append((name, p, tn, P, read(J, B, p["indices"]).reshape(-1, 3).astype(int)))
    return out


def gap(J, B, w=None, tilt=0):
    """横の位置ごとの、すき間の (下の端, 上の端)。無ければ nan"""
    at(parts_of(J, B)); ps = parts_of(J, B, w); M = front([x[3:] for x in ps], tilt); hole = np.isin(M, [i for i, x in enumerate(ps) if x[0] in INNER]); y = Y0+(np.arange(M.shape[0])+.5)*R
    return np.array([(y[h].min()-R/2, y[h].max()+R/2) if h.any() else (np.nan, np.nan) for h in hole.T]), hole.sum(0)*R*1e3


if __name__ == "__main__" and sys.argv[1] == "--check":
    for f in sys.argv[2:]:
        J, B, _ = load(f); print(os.path.basename(f), "無表情のすき間 最大 mm", *(f"{t}度 {h.max():.1f}（幅 {(h > 0).sum()*R*1e3:.0f}）" for t in (-20, 0, 20) for h in [gap(J, B, None, t)[1]]), flush=True)
elif __name__ == "__main__":
    src, dst = sys.argv[1:3]; J, B, _ = load(src); B = bytearray(B); e, h0 = gap(J, bytes(B)); X = X0+(np.arange(len(e))+.5)*R; ok = ~np.isnan(e[:, 0]); assert ok.any(), "すき間が無い"
    lo, hi = (np.interp(X, X[ok], e[ok, k]) for k in (0, 1)); half = np.where(ok, (hi-lo)/2+OVER, 0); half = np.array([half[max(0, i-3):i+4].mean() for i in range(len(half))]); ps = parts_of(J, bytes(B))
    key = lambda P: [tuple(x) for x in np.round(P*1e5).astype(int)]; lipkey = {k for n, p, tn, P, I in ps if n in LIPS for k in key(P)}

    def move(P):
        a, b, d = (np.interp(P[:, 0], X, v) for v in (lo, hi, half)); up = P[:, 1] > (a+b)/2; far = np.where(up, P[:, 1]-b, a-P[:, 1]); return np.where(up, -1, 1)*d*(1-ss(np.maximum(far, 0)/REACH))*(P[:, 2] > ZF-.05)

    def put(i, q):
        """accessor i の中身を、うしろに足した新しいデータに替える（古いほうは、最後に slim が捨てる）"""
        B.extend(bytes(-len(B) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(B), "byteLength": q.nbytes}); B.extend(q.tobytes()); a = J["accessors"][i]; a.pop("sparse", None); a.pop("byteOffset", None); a["bufferView"] = len(J["bufferViews"])-1; a["min"], a["max"] = q.min(0).tolist(), q.max(0).tolist()

    done = {}
    for n, p, tn, P, I in ps:
        if n in ("Teeth", "X_Tongue", "X_FaceParts") or not p.get("targets"): continue
        d = move(P)
        if n == "MouthInner": d *= np.array([k in lipkey for k in key(P)])      # 口の内張りは、唇とつながる縁だけ
        if not np.abs(d).max() > 1e-7: continue
        v = np.zeros((len(P), 3)); v[:, 1] = d; i = p["attributes"]["POSITION"]; assert i not in done; done[i] = 1
        T = [(tn.index(k), read(J, bytes(B), p["targets"][tn.index(k)]["POSITION"]).astype(float)) for k in OPEN if k in tn]
        put(i, (P+v).astype(np.float32)); print(n, "動いた点", int((np.abs(d) > 1e-5).sum()), "最大 mm", round(np.abs(d).max()*1e3, 2))
        for k, t in T: put(p["targets"][k]["POSITION"], (t-v).astype(np.float32))
    J["buffers"][0]["byteLength"] = len(B); B.extend(bytes(-len(B) % 4)); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4); tmp = dst+".tmp"
    open(tmp, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(B))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(B), 0x004E4942)+B); slim(tmp, dst); os.remove(tmp)
    J2, B2, _ = load(dst); J, B, _ = load(src)
    for name, w in [("無表情", {})]+[(k, {k: 1}) for k in ("exp-blink", "exp-relaxed", "exp-angry", "exp-sad", "exp-happy", "exp-aa", "exp-surprised")]:
        print(name, "すき間の最大 mm", *(f"{t}度 {gap(J, B, w, t)[1].max():.1f} -> {gap(J2, B2, w, t)[1].max():.1f}" for t in ((0,) if w else (-20, 0, 20))))
