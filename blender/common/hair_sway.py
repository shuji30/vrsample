# できあがった VRM の長い髪を、胸の骨から外して、頭につながる揺れる毛束の骨（hairLock_*）に付け直す。
# 胸の骨に付いたままだと、顔を左右に回しても、胸元の髪が服に貼りついたように動かない。
#   python -I hair_sway.py <元.vrm> <出力.vrm> <髪のメッシュ名の始まり> <体のメッシュ名の始まり（コンマ区切り）> [揺れ始める高さ] [毛先の高さ] [bob]
#   例： python -I hair_sway.py girl-onepiece-before-hairsway.vrm girl-onepiece.vrm X_Hair X_Body,X_Dress 1.44 1.285
#         python -I hair_sway.py girl-dress-before-hairsway.vrm girl-dress.vrm X_Hair X_Body,X_Dress,X_Bodice,X_Wrap 1.44 1.13
#         python -I hair_sway.py adult.vrm sway.vrm X_Hair X_Body,X_Dress 1.475 1.375 bob      # 首までの短い髪：横・後ろ寄りの横・後ろの 6 本。頬とあごの当たりを、頭の骨に足す
#   ・毛束 6 本（前 4・後ろ 2。長い髪は前 2・後ろ 2）が、頭の子の揺れ物。立って正面を向いているときの髪の形は、元のまま
#   ・当たり（コライダー）は、胸・鎖骨・肩・背中・首。大きさは体の形から測り、立ち姿の髪を押さない大きさにする
#   ・動きは腰から見た位置で計算する（center）。歩きや乗り物の速さでは、髪が後ろへ流れない
#   ・座っているあいだも髪だけは揺らし続ける（src/character.js が hairLock_ の名前で見分ける）
#   ・形・UV・表情・材質は変えない
import sys, json, struct, numpy as np
src, dst, MESH = sys.argv[1:4]; BODY = tuple(sys.argv[4].split(","))
TOP, END = (float(sys.argv[i]) if len(sys.argv) > i else d for i, d in ((5, 1.44), (6, 1.285)))
STIFF, DRAG, GRAV, HIT = .9, .35, .35, .015  # 揺れ物の硬さ・抵抗・重さ・毛束の太さの半分（m）
STEPS = max(3, round((TOP-END)/.045))         # 1 本の毛束を何節に分けるか（1 節が 5cm 弱）
LOCKS = (("F1_L", 20), ("F1_R", -20), ("F2_L", 50), ("F2_R", -50), ("B_L", 152), ("B_R", -152))   # 名前、頭のまわりの角度（前が 0・左が +）
LONG = END < 1.2                             # 胸の下まで届く長い髪。前を 2 本に分けると、胸の横で別々の側へ滑って毛先が扇のように開くので、左右 1 本ずつにする
BOB = "bob" in sys.argv[7:]
if BOB: LOCKS = (("S_L", 58), ("S_R", -58), ("M_L", 105), ("M_R", -105), ("B_L", 155), ("B_R", -155)); STIFF, DRAG, HIT = 1.3, .45, .012
if LONG: LOCKS = (("F_L", 32), ("F_R", -32), ("B_L", 152), ("B_R", -152))

raw = open(src, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = bytearray(raw[28+jl:]); N, A, S = J["nodes"], J["accessors"], J["skins"]
DT = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}; NC = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
assert not any(n.get("name", "").startswith("hairLock_") for n in N), "すでに毛束の骨がある"


def get(i):
    a = A[i]; v = J["bufferViews"][a["bufferView"]]; c = NC[a["type"]]; dt = DT[a["componentType"]]
    assert "sparse" not in a and v.get("byteStride", c*dt().itemsize) == c*dt().itemsize and not a.get("normalized")
    return np.frombuffer(BIN, dt, a["count"]*c, v.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, c).copy()


def add(x, ty, ct):
    x = np.ascontiguousarray(x, DT[ct]); BIN.extend(b"\0"*(-len(BIN) % 4)); J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": x.nbytes}); BIN.extend(x.tobytes())
    A.append({"bufferView": len(J["bufferViews"])-1, "componentType": ct, "count": len(x), "type": ty}); return len(A)-1


HB = {k: v["node"] for k, v in J["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}; head, hips = HB["head"], HB["hips"]; chest = HB.get("upperChest", HB["chest"])
def find(names): return [n for n in N if "mesh" in n and "skin" in n and J["meshes"][n["mesh"]]["name"].startswith(names)]
def points(ns): return np.concatenate([get(p["attributes"]["POSITION"]) for n in ns for p in J["meshes"][n["mesh"]]["primitives"]]).astype(float)
nodes, bodies = find(MESH), find(BODY); assert nodes and bodies, "髪か体のメッシュが無い"
H, B = points(nodes), points(bodies); W = {}
for n in nodes+bodies:
    I = get(S[n["skin"]]["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
    for k, j in enumerate(S[n["skin"]]["joints"]): W.setdefault(j, np.linalg.inv(I[k]))
CZ = W[head][2, 3]                             # 頭の軸の前後の位置
ang = lambda P: np.degrees(np.arctan2(P[:, 0], P[:, 2]-CZ))

# ── 骨：向きは全部、頭の骨と同じ ──
R = W[head][:3, :3]; new, at_, chain = [], [], {}
Y = [TOP+(END-TOP)*k/STEPS for k in range(STEPS+1)]
for nm, a in LOCKS:
    par, pp, ids = head, W[head][:3, 3], []
    for k, y in enumerate(Y):
        m = (np.abs(H[:, 1]-y) < .014) & (np.abs((ang(H)-a+180) % 360-180) < 18); r = np.median(np.hypot(H[m, 0], H[m, 2]-CZ)) if m.sum() > 5 else r
        p = np.array((r*np.sin(np.radians(a)), y, CZ+r*np.cos(np.radians(a))))
        N.append({"name": "hairLock_%s_%02d" % (nm, k+1), "translation": (R.T@(p-pp)).tolist()}); i = len(N)-1; N[par].setdefault("children", []).append(i); new.append(i); at_.append(p); ids.append(i); par, pp = i, p
    chain[nm] = ids

# ── 重み：揺れ始める高さから下を、角度の近い 2 本と、高さの近い節に分ける。上は元のまま ──
skins = {}; la = np.array([a for _, a in LOCKS]); order = np.argsort(la); sa = la[order]
for n in nodes:
    s = n["skin"]
    if s not in skins:
        q = json.loads(json.dumps(S[s])); I = get(q["inverseBindMatrices"]).reshape(-1, 4, 4).astype(float); ext = []
        for p in at_: M = np.eye(4); M[:3, :3] = R; M[:3, 3] = p; ext.append(np.linalg.inv(M).T)
        q["joints"] = q["joints"]+new; q["inverseBindMatrices"] = add(np.concatenate([I, np.array(ext)]).reshape(-1, 16), "MAT4", 5126); S.append(q); skins[s] = len(S)-1
    n["skin"] = skins[s]; idx = {j: k for k, j in enumerate(S[n["skin"]]["joints"])}; done = {}
    for q in J["meshes"][n["mesh"]]["primitives"]:
        at = q["attributes"]; key = (at["POSITION"], at["JOINTS_0"], at["WEIGHTS_0"])
        if key not in done:
            P = get(at["POSITION"]).astype(float); jn = get(at["JOINTS_0"]).astype(int); w0 = get(at["WEIGHTS_0"]).astype(float); r = np.arange(len(P)); full = np.zeros((len(P), len(idx)))
            for c in range(4): np.add.at(full, (r, jn[:, c]), w0[:, c])
            for nm in ("upperChest", "chest", "neck", "leftShoulder", "rightShoulder"):       # 体の骨の分は、頭へ
                if HB.get(nm) in idx: full[:, idx[head]] += full[:, idx[HB[nm]]]; full[:, idx[HB[nm]]] = 0
            k = ss((TOP+.012-P[:, 1])/.024)[:, None]; full *= 1-k
            an = ang(P); hi = np.searchsorted(sa, an) % len(sa); lo = (hi-1) % len(sa); gap = (sa[hi]-sa[lo]) % 360; t = ss(((an-sa[lo]) % 360)/gap)
            if LONG: t = np.where(np.abs(an) < 32, ss(an/14+.5), t)      # 左右の毛束は、正面の狭い幅だけで混ぜる
            f = np.clip((TOP-P[:, 1])/(TOP-END)*STEPS, 0, STEPS-1e-6); sg = f.astype(int); u = f-sg; nxt = np.where((u > .7) & (sg < STEPS-1), ss((u-.7)/.6), 0.); prv = np.where((u < .3) & (sg > 0), ss((.3-u)/.6), 0.)
            bone = np.array([[idx[v] for v in chain[LOCKS[o][0]]] for o in order])
            for side, b in ((lo, 1-t), (hi, t)):
                for d, m in ((0, 1-nxt-prv), (1, nxt), (-1, prv)): np.add.at(full, (r, bone[side, np.clip(sg+d, 0, STEPS-1)]), k[:, 0]*b*m)
            j = np.argsort(-full, 1)[:, :4]; w = np.take_along_axis(full, j, 1); lost = 1-w.sum(1); w[w < 1e-4] = 0; j[w == 0] = 0
            done[key] = (add(j, "VEC4", A[at["JOINTS_0"]]["componentType"]), add(w/w.sum(1, keepdims=True), "VEC4", 5126)); print(J["meshes"][n["mesh"]]["name"], len(P), "点  毛束の骨へ", int((k > .5).sum()), " 4 本に入らず捨てた重み：最大 %.3f" % lost.max())
        at["JOINTS_0"], at["WEIGHTS_0"] = done[key]

# ── コライダー：中心を決め、体の表面までの近さを半径にする ──
sb = J["extensions"]["VRMC_springBone"]; cols = sb.setdefault("colliders", []); groups = sb.setdefault("colliderGroups", []); c0 = len(cols); C = np.linalg.inv(W[chest]); tips = np.array(at_)
loc = lambda p: (C@np.array([*p, 1.]))[:3].tolist()
def seg(P, a, b):
    d = b-a; t = np.clip(((P-a)@d)/max(d@d, 1e-12), 0, 1); return np.linalg.norm(P-a-t[:, None]*d, axis=1)
neck = W[HB["neck"]][:3, 3]; sh = W[HB["leftUpperArm"]][:3, 3]; mine = B[np.abs(B[:, 0]) < abs(sh[0])+.02]
def solid(name, a, b=None, node=None):
    a = np.array(a, float); b = a if b is None else np.array(b, float); r = np.percentile(np.sort(seg(mine, a, b))[:400], 10); free = (seg(tips, a, b)-HIT).min()
    print("  %-12s 体の表面まで %.3f  髪まで %.3f" % (name, r, free)); r = float(max(.01, min(r, free-.001)))
    loc = lambda p: (np.linalg.inv(W[chest if node is None else node])@np.array([*p, 1.]))[:3].tolist()
    cols.append({"node": chest if node is None else node, "shape": {"sphere": {"offset": loc(a), "radius": r}} if a is b or (a == b).all() else {"capsule": {"offset": loc(a), "tail": loc(b), "radius": r}}})
y0 = sh[1]
for s_ in (1, -1):
    solid("胸", (s_*.055, y0-.085, CZ+.030)); solid("胸の外", (s_*.085, y0-.075, CZ+.012)); solid("胸の上", (s_*.05, y0-.045, CZ+.005)); solid("鎖骨", (s_*.055, y0-.02, CZ-.018)); solid("肩", (s_*.05, y0-.015, sh[2]-.008), (s_*sh[0], y0-.012, sh[2])); solid("背中", (s_*.05, y0-.05, CZ-.035)); solid("肩甲骨", (s_*.09, y0-.05, CZ-.035)); solid("肩の後ろ", (s_*.05, y0-.012, CZ-.038), (s_*.10, y0-.015, CZ-.033))
solid("胸の中央", (0, y0-.06, CZ+.02)); solid("胸の前", (.02, y0-.075, CZ+.038), (-.02, y0-.075, CZ+.038)); solid("首", (0, y0+.0, neck[2]+.025), (0, TOP-.02, neck[2]+.035))
if LONG:                                # 胸の下まで届く長い髪：布の下に隠れた肌を除いて、いちばん外の面だけで測る
    key = np.round(np.degrees(np.arctan2(mine[:, 0], mine[:, 2]-CZ))/6).astype(int)*1000+np.round(mine[:, 1]/.01).astype(int); rad = np.hypot(mine[:, 0], mine[:, 2]-CZ)
    u, iv = np.unique(key, return_inverse=True); far = np.zeros(len(u)); np.maximum.at(far, iv, rad); mine = mine[rad > far[iv]-.004]
    for s_ in (1, -1): solid("胸の上側", (s_*.06, y0-.075, CZ+.045)); solid("胸の頂", (s_*.06, y0-.100, CZ+.060)); solid("胸の横", (s_*.085, y0-.095, CZ+.050)); solid("脇腹", (s_*.05, y0-.170, CZ+.040))
    for s_ in (1, -1): solid("肩の前", (s_*.095, y0-.045, CZ+.008))
    for s_ in (1, -1):                         # 脇の壁：前の毛束が、肩の横や上を回って背中へ落ちないようにする（体より外。腕を下ろすと、腕のある所）
        a, b = np.array((s_*.155, y0+.090, CZ-.030)), np.array((s_*.150, y0-.20, CZ-.005)); r = float(min(.075, (seg(tips, a, b)-HIT).min()-.001)); print("  脇の壁 %.3f" % r)
        cols.append({"node": chest, "shape": {"capsule": {"offset": loc(a), "tail": loc(b), "radius": r}}})
    STIFF, DRAG, GRAV = 1.1, .45, .30          # 長いぶん落ち着かせる。GRAV を増やすと、胸の上で髪が布に沈む
    solid("胸の頂の間", (.02, y0-.095, CZ+.058), (-.02, y0-.095, CZ+.058)); solid("みぞおち", (.02, y0-.17, CZ+.045), (-.02, y0-.17, CZ+.045))
if BOB:                                 # 顔を振ったとき、横の髪が頬とあごへ入らないように
    for s_ in (1, -1): solid("頬", (s_*.022, 1.445, CZ+.045), node=head); solid("あご", (s_*.018, 1.410, CZ+.045), node=head)
    solid("後頭部", (0, 1.450, CZ+.005), node=head)
groups.append({"name": "hairBody", "colliders": list(range(c0, len(cols)))}); g = len(groups)-1
for nm, ids in chain.items():
    sb["springs"].append({"name": "hairLock_"+nm, "center": hips, "colliderGroups": [g], "joints": [{"node": i, "hitRadius": HIT, "stiffness": STIFF, "gravityPower": GRAV, "gravityDir": [0, -1, 0], "dragForce": DRAG} for i in ids]})

BIN.extend(b"\0"*(-len(BIN) % 4)); J["buffers"][0]["byteLength"] = len(BIN); js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(BIN))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(BIN), 0x004E4942)+BIN); print("wrote", dst, 28+len(js)+len(BIN))