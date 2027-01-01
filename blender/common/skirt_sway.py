# できあがった VRM のスカートに、脚に合わせて動く布の骨（hemFront・hemBack）と、その先で揺れる骨 4 本（hemSway_*）を足す。
#   python -I skirt_sway.py <元.vrm> <出力.vrm> <スカートのメッシュ名の始まり> [腰に付けたままにする高さ] [腿の動きに付ける高さ] [すそでも腰に残す割合] [ベルトのメッシュ名の始まり] [布に沿わせる飾りのメッシュ名の始まり] [legs]
#   例： python -I skirt_sway.py girl-onepiece.vrm girl-onepiece-sway.vrm X_Skirt 1.0 .82 .28 X_Belt
#   ・hemFront / hemBack は src/character.js の followHem() が、前に出ている脚・後ろの脚に合わせて回す（girl-dress/scripts/skirt_bones.py と同じ決まり）
#   ・hemSway_* は hemFront / hemBack の子の揺れ物。何もしなければ布の形は元のまま。座っているあいだは、ゲームが揺れを止める
#   ・骨の名前に「skirt」を入れない。入れると relaxSkirtWeights が腿の重みを腰へ移し、drapeSkirt が前の布を下へ回しすぎる
#   ・すでに hemFront・hemBack のある子（ドレス）には、その先に揺れる骨だけを足す。布の付き方の割合（2〜4 番目の値）は、骨の節の高さを決める 1 番目だけが効く
#   ・最後に legs と書くと、hemFront・hemBack を作らず、左右の腿の骨の先に揺れる骨を足す（水着のような短いスカート用）。布の付き方は元のままなので、座り姿は変わらない。
#     短いスカートを hemFront に付けると、座ったとき布がたくし上がって、下の服が見えた
#   ・脚に密着したスカート（ブラウス・ストリート）には使わない。揺れると布が腿へ入る
#   ・形・UV・表情・材質は変えない。light_merge.py より前に掛ける
import sys, json, struct, numpy as np
src, dst, MESH = sys.argv[1:4]
TOP, BOTTOM, KEEP = (float(sys.argv[i]) if len(sys.argv) > i else d for i, d in ((4, 1.04), (5, .82), (6, .28)))
BELT = sys.argv[7] if len(sys.argv) > 7 and sys.argv[7] != "-" else None
FOLLOW = sys.argv[8] if len(sys.argv) > 8 and sys.argv[8] != "-" else None      # 後ろのリボンの垂れなど、スカートの上に乗る物
LEGS = len(sys.argv) > 9 and sys.argv[9] == "legs"
OWN = .35                                   # 横の布が、その側の脚に付く割合
STIFF, DRAG, GRAV, HIT = 4.0, .25, .06, .02  # 揺れ物の硬さ・抵抗・重さ・当たりの太さ（m）
RINGS = (.12, .42, .72, 1.0)                # 骨の節（TOP 0 〜 すそ 1）
CHAINS = (("F_L", 40, 0), ("F_R", -40, 0), ("B_L", 140, 1), ("B_R", -140, 1))   # 名前、体のまわりの角度（前が 0・左が +）、親（0 前・1 後ろ）

raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); N, A, S = J["nodes"], J["accessors"], J["skins"]
DT = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}; NC = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
assert not any(n.get("name", "").startswith("hemSway_") for n in N), "すでに揺れる骨がある"
OLD = [next((i for i, n in enumerate(N) if n.get("name") == nm), None) for nm in ("hemFront", "hemBack")]; HAS = OLD[0] is not None


def get(i):
    a = A[i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; dt = DT[a["componentType"]]
    assert "sparse" not in a and v.get("byteStride", c*dt().itemsize) == c*dt().itemsize and not a.get("normalized")
    return np.frombuffer(BIN, dt, a["count"]*c, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, c).copy()


def add(x, ty, ct):
    x = np.ascontiguousarray(x, DT[ct]); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": x.nbytes}); BIN.extend(x.tobytes())
    A.append({"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": len(x), "type": ty}); return len(A)-1


HB = J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]; hips, LL, RL = (HB[k]["node"] for k in ("hips", "leftUpperLeg", "rightUpperLeg"))
nodes = [n for n in N if "mesh" in n and "skin" in n and J["meshes"][n["mesh"]]["name"].startswith(MESH)]; assert nodes, "スカートのメッシュが無い"
PTS = np.concatenate([get(p["attributes"]["POSITION"]) for n in nodes for p in J["meshes"][n["mesh"]]["primitives"]]).astype(float)
sk0 = S[nodes[0]["skin"]]; I0 = get(sk0["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); W = {j: np.linalg.inv(I0[k]) for k, j in enumerate(sk0["joints"])}
hem = PTS[:, 1].min(); piv = (W[LL][:3, 3]+W[RL][:3, 3])/2; piv[0] = 0
def centre(y):
    q = PTS[np.abs(PTS[:, 1]-y) < .03]; return (q[:, 2].min()+q[:, 2].max())/2
def ring(a, y):
    c = centre(y); an = np.degrees(np.arctan2(PTS[:, 0], PTS[:, 2]-c)); q = PTS[np.abs((an-a+180) % 360-180) < 15]; far = np.abs(q[:, 1]-y); m = far < max(.03, far.min()+.01)      # 裾が斜めで、その高さに布が無い向きは、いちばん近い高さで測る
    r = np.median(np.hypot(q[m, 0], q[m, 2]-c)); return np.array((r*np.sin(np.radians(a)), y, c+r*np.cos(np.radians(a))))

# ── 骨：向きは全部、腰の骨と同じ。だから位置の差を腰の向きに直すだけでよい ──
R = W[hips][:3, :3]; new, at_ = [], []                       # 足した節と、立っているときの位置
def bone(name, parent, pos, ppos):
    N.append({"name": name, "translation": (R.T@(pos-ppos)).tolist()}); i = len(N)-1; N[parent].setdefault("children", []).append(i); new.append(i); at_.append(pos); return i
if LEGS: assert not HAS; hf = hb = None
elif HAS: hf, hb = OLD; piv = W[hf][:3, 3]; assert np.allclose(W[hf][:3, :3], R, atol=1e-4) and np.allclose(W[hb][:3, 3], piv, atol=1e-4)
else: hf, hb = (bone(nm, hips, piv, W[hips][:3, 3]) for nm in ("hemFront", "hemBack"))
Y = [TOP+(hem-TOP)*t for t in RINGS]; chain = {}
for nm, a, side in CHAINS:
    leg = LL if a > 0 else RL; par, pp, ids = (leg, W[leg][:3, 3], []) if LEGS else ((hf, hb)[side], piv, [])
    for k, y in enumerate(Y):
        p = ring(a, y); par = bone("hemSway_%s_%02d" % (nm, k+1), par, p, pp); pp = p; ids.append(par)
    chain[nm] = ids
    if LEGS:                                 # 腿の骨は腰と向きが違う。1 本目で腰の向きに戻す
        Q = W[leg][:3, :3].T@R; a_, b_, c_ = Q; q4 = np.linalg.eigh(np.array([[a_[0]-b_[1]-c_[2], a_[1]+b_[0], a_[2]+c_[0], c_[1]-b_[2]], [a_[1]+b_[0], b_[1]-a_[0]-c_[2], b_[2]+c_[1], a_[2]-c_[0]], [a_[2]+c_[0], b_[2]+c_[1], c_[2]-a_[0]-b_[1], b_[0]-a_[1]], [c_[1]-b_[2], a_[2]-c_[0], b_[0]-a_[1], np.trace(Q)]]))[1][:, -1]; N[ids[0]].update(rotation=q4.tolist(), translation=(W[leg][:3, :3].T@(at_[new.index(ids[0])]-W[leg][:3, 3])).tolist())
skins = {}
for n in nodes: skins.setdefault(n["skin"], None)
for s in skins:                                              # スカート専用の皮（ほかのメッシュの骨は増やさない）
    q = json.loads(json.dumps(S[s])); I = get(q["inverseBindMatrices"]).reshape(-1, 4, 4).astype(float); ext = []
    for p in at_:
        M = np.eye(4); M[:3, :3] = R; M[:3, 3] = p; ext.append(np.linalg.inv(M).T)
    q["joints"] = q["joints"]+new; q["inverseBindMatrices"] = add(np.concatenate([I, np.array(ext)]).reshape(-1, 16), "MAT4", 5126); S.append(q); skins[s] = len(S)-1

# ── 重み ──
belt = None                                  # ベルトの下に隠れる上端は、ベルトと同じ骨に付ける（体を後ろへ倒したとき、布がベルトの上へはみ出さない）
if BELT:
    bn = next(n for n in N if "mesh" in n and "skin" in n and J["meshes"][n["mesh"]]["name"].startswith(BELT)); ba = [p["attributes"] for p in J["meshes"][bn["mesh"]]["primitives"]]
    belt = [np.concatenate([get(a[k]) for a in ba]) for k in ("POSITION", "JOINTS_0", "WEIGHTS_0")]; belt[1] = np.array(S[bn["skin"]]["joints"])[belt[1].astype(int)]
for n in nodes:
    n["skin"] = skins[n["skin"]]; idx = {j: k for k, j in enumerate(S[n["skin"]]["joints"])}
    for q in J["meshes"][n["mesh"]]["primitives"]:
        at = q["attributes"]; P = get(at["POSITION"]).astype(float); n_ = len(P); y = P[:, 1]
        yy = np.linspace(hem, PTS[:, 1].max(), 24); cz = np.interp(y, yy, [centre(v) for v in yy]); an = np.arctan2(P[:, 0], P[:, 2]-cz)
        k = (1-KEEP)*(1-ss((y-BOTTOM)/(TOP-BOTTOM))); own = OWN*np.sin(an)**2*ss(np.abs(P[:, 0])/.08); fr = ss((np.cos(an)+.75)/1.5); le = ss((np.sin(an)+.6)/1.2)
        sw = (y < Y[0]).astype(float)                         # 1 本目の節から下は、揺れる骨に付ける（節が回る中心なので、境目で布は切れない）。KEEP を減らすと、座ったとき布が腿から浮いて前が開く
        full = np.zeros((n_, len(idx))); r = np.arange(n_)
        full[:, idx[hips]] += 1-k; full[r, np.where(P[:, 0] > 0, idx[LL], idx[RL])] += k*own
        if HAS or LEGS:                                      # 布の付き方は元のまま。脚に合わせて動く骨のぶんだけを、揺れる骨へ移す
            full[:] = 0; jo, wo = get(at["JOINTS_0"]).astype(int), get(at["WEIGHTS_0"]).astype(float)
            for c in range(4): np.add.at(full, (r, jo[:, c]), wo[:, c])
        seg = np.clip(np.searchsorted(-np.array(Y), -y, side="right")-1, 0, 2)
        for leg, nm2 in ((LL, ("F_L", "B_L")), (RL, ("F_R", "B_R"))) if LEGS else ():
            b = full[:, idx[leg]].copy(); full[:, idx[leg]] = b*(1-sw)
            for nm, l in zip(nm2, (fr, 1-fr)): full[r, np.array([idx[i] for i in chain[nm]])[seg]] += b*sw*l
        for h, nm2, part in () if LEGS else ((hf, ("F_L", "F_R"), fr), (hb, ("B_L", "B_R"), 1-fr)):
            b = full[:, idx[h]].copy() if HAS else k*(1-own)*part; full[:, idx[h]] = b*(1-sw)
            for nm, l in zip(nm2, (le, 1-le)): full[r, np.array([idx[i] for i in chain[nm]])[seg]] += b*sw*l
        if belt:
            near = np.argmin(((P[:, None]-belt[0][None])**2).sum(2), 1); up = np.zeros_like(full)
            for c in range(4): np.add.at(up, (r, np.array([idx[v] for v in belt[1][near, c]])), belt[2][near, c])
            u = ss((y-(belt[0][:, 1].min()-.03))/.03)[:, None]; full = full*(1-u)+up*u
        j = np.argsort(-full, 1)[:, :4]; w = np.take_along_axis(full, j, 1); lost = 1-w.sum(1); w[w < 1e-4] = 0; j[w == 0] = 0
        ct = A[at["JOINTS_0"]]["componentType"]; at["JOINTS_0"] = add(j, "VEC4", ct); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), "VEC4", 5126)
        print(J["meshes"][n["mesh"]]["name"], n_, "verts  4 本に入らず捨てた重み：最大 %.3f 平均 %.3f" % (lost.max(), lost.mean()))

if FOLLOW:                                    # 飾り：いちばん近い布の点と同じ骨に付ける。TOP より上は元のまま
    CP, CJ, CW = [], [], []
    for n in nodes:
        for q in J["meshes"][n["mesh"]]["primitives"]: at = q["attributes"]; CP.append(get(at["POSITION"])); CJ.append(np.array(S[n["skin"]]["joints"])[get(at["JOINTS_0"]).astype(int)]); CW.append(get(at["WEIGHTS_0"]))
    CP, CJ, CW = (np.concatenate(x).astype(t) for x, t in ((CP, float), (CJ, int), (CW, float)))
    for n in [n for n in N if "mesh" in n and "skin" in n and J["meshes"][n["mesh"]]["name"].startswith(FOLLOW)]:
        assert S[n["skin"]]["joints"] in [S[k]["joints"] for k in skins]; was = S[n["skin"]]["joints"]; n["skin"] = next(iter(skins.values())); idx = {j: k for k, j in enumerate(S[n["skin"]]["joints"])}
        for q in J["meshes"][n["mesh"]]["primitives"]:
            at = q["attributes"]; P = get(at["POSITION"]).astype(float); r = np.arange(len(P)); full = np.zeros((len(P), len(idx))); near = np.array([np.argmin(((CP-p)**2).sum(1)) for p in P]); u = ss((TOP-P[:, 1])/.04); jo, wo = get(at["JOINTS_0"]).astype(int), get(at["WEIGHTS_0"]).astype(float)
            for c in range(4): np.add.at(full, (r, jo[:, c]), wo[:, c]*(1-u)); np.add.at(full, (r, np.array([idx[v] for v in CJ[near, c]])), CW[near, c]*u)
            j = np.argsort(-full, 1)[:, :4]; w = np.take_along_axis(full, j, 1); w[w < 1e-4] = 0; j[w == 0] = 0; ct = A[at["JOINTS_0"]]["componentType"]; at["JOINTS_0"] = add(j, "VEC4", ct); at["WEIGHTS_0"] = add(w/w.sum(1, keepdims=True), "VEC4", 5126); print("飾り", J["meshes"][n["mesh"]]["name"], len(P))

# ── 揺れ物とコライダー（腿と腰） ──
sb = J["extensions"]["VRMC_springBone"]; cols = sb.setdefault("colliders", []); groups = sb.setdefault("colliderGroups", []); c0 = len(cols)
cols.append({"node": hips, "shape": {"sphere": {"offset": [0, 0, 0], "radius": .09}}})
for u, l in (("leftUpperLeg", "leftLowerLeg"), ("rightUpperLeg", "rightLowerLeg")):
    cols.append({"node": HB[u]["node"], "shape": {"capsule": {"offset": [0, 0, 0], "tail": (np.array(N[HB[l]["node"]]["translation"])*.95).tolist(), "radius": .065}}})
groups.append({"name": "legs", "colliders": list(range(c0, len(cols)))}); g = len(groups)-1
for nm, ids in chain.items():
    sb["springs"].append({"name": "hemSway_"+nm, "colliderGroups": [g], "joints": [{"node": i, "hitRadius": HIT, "stiffness": STIFF, "gravityPower": GRAV, "gravityDir": [0, -1, 0], "dragForce": DRAG} for i in ids]})

BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", dst, 28+len(js)+len(BIN))