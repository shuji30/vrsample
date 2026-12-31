# できあがった VRM の素材をまとめて、描く回数を減らす（軽量化の 1 段目。計画書 G7）。形は変えない
#   blender -b --factory-startup -P blender/common/light_merge.py -- <元.vrm> <出力.vrm>
#   このあと light_simplify.mjs（三角形を減らす）→ slim_vrm.py（使わないデータを捨てる）の順に掛ける
#   ・画像を縮めずに 1 枚に並べ直す。色だけの素材は、小さな色見本にする
#   ・表情のある物は X_Body に、動かない服と小物は X_Outfit に、髪は X_Hair にまとめる
#   ・素材は 5 つ：X_Skin（肌・顔・唇）、X_Eye、X_Outfit（服・靴・口の中・まつ毛）、X_Hair_M、X_Blend（眉・二重の線・生え際）
import sys, os, json, struct, tempfile
import numpy as np, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slim_vrm import load, read

SKIN = ["X_Skin", "X_Face", "X_Lips"]        # 前の 2 つは画像を持つ。唇は顔の画像を使い、つやだけ違う
EYE, HAIR = "X_Eye", "X_Hair_M"
BLEND = ["HairRoot", "X_Brows_M", "LidCrease"]
PAD = 32                                     # 並べた画像のあいだの余白（縮小表示でにじまないように、縁の色で埋める）
SW = 64                                      # 色見本の大きさ

src, dst = sys.argv[sys.argv.index("--")+1:][:2]
J, B, size = load(src); M = J["materials"]; mid = {m["name"]: i for i, m in enumerate(M)}; tmp = tempfile.mkdtemp()
pbr = lambda m: M[mid[m]].get("pbrMetallicRoughness", {})
rough = lambda m: pbr(m).get("roughnessFactor", 1)
srgb = lambda c: np.where(np.asarray(c) <= .0031308, np.asarray(c)*12.92, 1.055*np.maximum(np.asarray(c), 1e-9)**(1/2.4)-.055)


def image(t):
    """textures[t] の画像を、上の行から並べた RGBA（0〜1、書いてある値のまま）で返す"""
    im = J["images"][J["textures"][t]["source"]]; v = J["bufferViews"][im["bufferView"]]; f = v.get("byteOffset", 0)
    p = os.path.join(tmp, f"t{t}."+im["mimeType"].split("/")[1]); open(p, "wb").write(B[f:f+v["byteLength"]])
    g = bpy.data.images.load(p); g.colorspace_settings.name = "Non-Color"; w, h = g.size; a = np.empty(w*h*4, np.float32); g.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1]


def save(a, name, kind):
    h, w = a.shape[:2]; g = bpy.data.images.new(name, w, h, alpha=True); g.colorspace_settings.name = "Non-Color"; g.alpha_mode = "CHANNEL_PACKED"
    g.pixels.foreach_set(np.ascontiguousarray(a[::-1], np.float32).ravel()); p = os.path.join(tmp, name+"."+kind); s = bpy.context.scene.render.image_settings
    s.file_format = "JPEG" if kind == "jpg" else "PNG"; s.color_mode = "RGB" if kind == "jpg" else "RGBA"; s.quality = 93; s.compression = 90
    bpy.context.scene.view_settings.view_transform = "Raw" if "Raw" in [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items] else "Standard"
    g.filepath_raw = p; g.file_format = s.file_format; g.save(quality=93); return p, "image/jpeg" if kind == "jpg" else "image/png"


def put(atlas, a, x, y):
    """余白ごと、縁の色で延ばして置く"""
    e = np.pad(a, ((PAD, PAD), (PAD, PAD), (0, 0)), "edge"); atlas[y-PAD:y+a.shape[0]+PAD, x-PAD:x+a.shape[1]+PAD] = e


def tex_of(m, key):
    d = pbr(m) if key != "normalTexture" else M[mid[m]]; return d[key]["index"] if key in d else None


used = {M[p["material"]]["name"] for m in J["meshes"] for p in m["primitives"]}
SOLID = [m for m in mid if m in used and m not in SKIN+BLEND+[EYE, HAIR]]
place = {}                                   # 素材 → UV の (x0, y0, 幅, 高さ)。並べた画像の 0〜1
rect = lambda x, y, w, h, W, H: (x/W, y/H, w/W, h/H)

# --- 肌：体と顔を横に並べる（色・凹凸・つや） ---
out = {}
for key, name in (("baseColorTexture", "skin"), ("normalTexture", "skin_n"), ("metallicRoughnessTexture", "skin_r")):
    a, b = (image(tex_of(m, key)) for m in SKIN[:2]); s = a.shape[0]; assert a.shape == b.shape == (s, s, 4); q = PAD*s//2048 or 1; P0, PAD = PAD, q
    W, H = 2*s+4*PAD, s+2*PAD; at = np.ones((H, W, 4), np.float32); put(at, a, PAD, PAD); put(at, b, s+3*PAD, PAD)
    if key == "metallicRoughnessTexture":    # 唇のつやを、顔の画像の唇の所へ書く
        for m in J["meshes"]:
            for p in m["primitives"]:
                if M[p["material"]]["name"] != "X_Lips": continue
                uv = read(J, B, p["attributes"]["TEXCOORD_0"]).astype(float)*s
                for t in read(J, B, p["indices"]).reshape(-1, 3):
                    q3 = uv[t]; lo, hi = np.floor(q3.min(0)-1).astype(int), np.ceil(q3.max(0)+1).astype(int); X, Y = np.meshgrid(np.arange(lo[0], hi[0]+1)+.5, np.arange(lo[1], hi[1]+1)+.5)
                    e1, e2 = q3[1]-q3[0], q3[2]-q3[0]; D = e1[0]*e2[1]-e1[1]*e2[0]
                    if abs(D) < 1e-9: continue
                    u = ((X-q3[0, 0])*e2[1]-(Y-q3[0, 1])*e2[0])/D; v = (e1[0]*(Y-q3[0, 1])-e1[1]*(X-q3[0, 0]))/D; g = .5/max(np.sqrt(abs(D)), .5); ok = (u > -g) & (v > -g) & (u+v < 1+g)
                    at[np.clip(Y[ok].astype(int), 0, s-1)+PAD, np.clip(X[ok].astype(int), 0, s-1)+s+3*PAD, 1] = rough("X_Lips")
    out[name] = save(at, name, "jpg"); r0, r1 = rect(PAD, PAD, s, s, W, H), rect(s+3*PAD, PAD, s, s, W, H)
    if name == "skin": place["X_Skin"], place["X_Face"], place["X_Lips"] = r0, r1, r1
    else: assert np.allclose(r0, place["X_Skin"]) and np.allclose(r1, place["X_Face"])
    PAD = P0

# --- 服と小物：画像のある物を並べ、残りは色見本 ---
pics = sorted(((m, image(tex_of(m, "baseColorTexture"))) for m in SOLID if tex_of(m, "baseColorTexture") is not None), key=lambda x: -x[1].shape[0]); plain = [m for m in SOLID if tex_of(m, "baseColorTexture") is None]
big = pics[0][1].shape[0]; side = max([p[1].shape[1] for p in pics[1:]]+[4*(SW+2*PAD)-2*PAD]); W, H = big+side+4*PAD, big+2*PAD; W += -W % 8; H += -H % 8
at = np.ones((H, W, 4), np.float32); mr = np.ones((H//8, W//8, 4), np.float32); mr[..., 2] = 0; x, y = PAD, PAD; spots = []
for i, (m, a) in enumerate(pics):
    spots.append((m, a, *((PAD, PAD) if i == 0 else (big+3*PAD, y)))); y += a.shape[0]+2*PAD if i else 0
for i, m in enumerate(plain):
    c = np.ones((SW, SW, 4), np.float32); f = pbr(m).get("baseColorFactor", [1, 1, 1, 1]); c[..., :3] = srgb(f[:3]); spots.append((m, c, big+3*PAD+(i % 4)*(SW+2*PAD), y+(i//4)*(SW+2*PAD)))
for m, a, x, y in spots:
    h, w = a.shape[:2]; assert y+h+PAD <= H and x+w+PAD <= W, "並べきれない"; put(at, a, x, y); mr[(y-PAD)//8:(y+h+PAD)//8, (x-PAD)//8:(x+w+PAD)//8, 1] = rough(m); place[m] = rect(x, y, w, h, W, H)
out["outfit"] = save(at, "outfit", "jpg"); out["outfit_r"] = save(mr, "outfit_r", "png")

# --- 半透明の物：縦に並べる。横にくり返す画像は、くり返しぶん並べて 1 枚にする ---
rep = {}; rows = []
for m in BLEND:
    us = np.concatenate([read(J, B, p["attributes"]["TEXCOORD_0"]) for q in J["meshes"] for p in q["primitives"] if M[p["material"]]["name"] == m]); assert us.min() > -.01 and us[:, 1].max() < 1.01
    rep[m] = int(np.ceil(us[:, 0].max()-.01)); rows.append((m, np.tile(image(tex_of(m, "baseColorTexture")), (1, rep[m], 1))))
W, H = max(a.shape[1] for _, a in rows)+2*PAD, sum(a.shape[0]+2*PAD for _, a in rows); at = np.zeros((H, W, 4), np.float32); y = PAD
for m, a in rows: put(at, a, PAD, y); h, w = a.shape[:2]; r = rect(PAD, y, w, h, W, H); place[m] = (r[0], r[1], r[2]/rep[m], r[3]); y += h+2*PAD
out["blend"] = save(at, "blend", "png")

# --- 骨の一覧を 1 つに ---
joints, ibm = [], []; remap = []
for k in J["skins"]:
    I = read(J, B, k["inverseBindMatrices"]); r = []
    for n, m in zip(k["joints"], I):
        if n not in joints: joints.append(n); ibm.append(m)
        else: assert np.abs(ibm[joints.index(n)]-m).max() < 1e-4, "骨の元の位置が違う"
        r.append(joints.index(n))
    remap.append(np.array(r, np.uint16))

# --- 形を集める ---
names = next(m["extras"]["targetNames"] for m in J["meshes"] if len(m.get("extras", {}).get("targetNames", [])) == 13)
group = {}; node_of = {}
for ni, n in enumerate(J["nodes"]):
    if "mesh" not in n: continue
    m = J["meshes"][n["mesh"]]; tn = m.get("extras", {}).get("targetNames", [])
    for p in m["primitives"]:
        a = p["attributes"]; name = M[p["material"]]["name"]; I = read(J, B, p["indices"]).reshape(-1, 3).astype(np.int64); P = read(J, B, a["POSITION"])
        T = P[I]; I = I[np.linalg.norm(np.cross(T[:, 1]-T[:, 0], T[:, 2]-T[:, 0]), axis=1) > 1e-13]      # つぶれた三角形は捨てる
        if not len(I): print("描かれていない物を捨てる", name); continue
        mat = "X_Skin" if name in SKIN else name if name in (EYE, HAIR) else "X_Blend" if name in BLEND else "X_Outfit"; tn_ = p.get("targets") and tn
        mesh = "X_Hair" if name in (HAIR, "HairRoot") else "X_Body" if tn_ else "X_Outfit"
        uv = read(J, B, a["TEXCOORD_0"]).astype(np.float64) if "TEXCOORD_0" in a else np.full((len(P), 2), .5)
        if name in SOLID and tex_of(name, "baseColorTexture") is None: uv[:] = .5
        if name in place: r = place[name]; uv = np.stack([r[0]+uv[:, 0]*r[2], r[1]+uv[:, 1]*r[3]], 1)
        w = read(J, B, a["WEIGHTS_0"]).astype(np.float64); w = w/w.sum(1, keepdims=True)
        g = {"P": P, "N": read(J, B, a["NORMAL"]), "U": uv.astype(np.float32), "J": remap[n["skin"]][read(J, B, a["JOINTS_0"]).astype(int)], "W": w.astype(np.float32), "I": I, "T": {}, "name": name}
        for t, k in zip(p.get("targets", []), tn or []): g["T"][k] = (read(J, B, t["POSITION"]), read(J, B, t["NORMAL"]) if "NORMAL" in t else np.zeros_like(P))
        group.setdefault((mesh, mat), []).append(g); node_of.setdefault(mesh, []).append(ni)

# --- 書き出し ---
acc, views, blob, pos = [], [], [], 0
def view(d, target=None):
    global pos
    views.append({"buffer": 0, "byteOffset": pos, "byteLength": len(d), **({"target": target} if target else {})}); d += bytes(-len(d) % 4); blob.append(d); pos += len(d); return len(views)-1
def add(x, ty, ct, target=34962, box=False):
    x = np.ascontiguousarray(x); a = {"bufferView": view(x.tobytes(), target), "componentType": ct, "count": x.size if ty == "SCALAR" else len(x), "type": ty}
    if box: a["min"], a["max"] = x.min(0).tolist(), x.max(0).tolist()
    acc.append(a); return len(acc)-1
images, textures, tid = [], [], {}
def tex(path, mime, name): images.append({"name": name, "mimeType": mime, "bufferView": view(open(path, "rb").read())}); textures.append({"source": len(images)-1, "sampler": 0}); return len(textures)-1
def keep(t):
    if t not in tid: im = J["images"][J["textures"][t]["source"]]; v = J["bufferViews"][im["bufferView"]]; f = v.get("byteOffset", 0); images.append({**im, "bufferView": view(B[f:f+v["byteLength"]])}); textures.append({**J["textures"][t], "source": len(images)-1}); tid[t] = len(textures)-1
    return tid[t]
T = {k: tex(*v, k) for k, v in out.items()}
def old(name):
    m = json.loads(json.dumps(M[mid[name]]))
    for d in (m, m.get("pbrMetallicRoughness", {}), *m.get("extensions", {}).values()):
        for k, v in d.items():
            if k.endswith("Texture"): v["index"] = keep(v["index"])
    return m
scale = [M[mid[m]]["normalTexture"].get("scale", 1) for m in SKIN[:2]]; assert scale[0] == scale[1], scale
mats = {"X_Skin": {"name": "X_Skin", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": T["skin"]}, "metallicRoughnessTexture": {"index": T["skin_r"]}, "metallicFactor": 0, "roughnessFactor": 1}, "normalTexture": {"index": T["skin_n"], "scale": scale[0]}},
        EYE: old(EYE),
        "X_Outfit": {"name": "X_Outfit", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": T["outfit"]}, "metallicRoughnessTexture": {"index": T["outfit_r"]}, "metallicFactor": 0, "roughnessFactor": 1}},
        HAIR: old(HAIR),
        "X_Blend": {"name": "X_Blend", "doubleSided": True, "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": T["blend"]}, "metallicFactor": 0, "roughnessFactor": .8}}}
order = list(mats); meshes = {}
for (mesh, mat), gs in sorted(group.items(), key=lambda x: order.index(x[0][1])):
    off = np.cumsum([0]+[len(g["P"]) for g in gs]); cat = lambda k: np.concatenate([g[k] for g in gs]); n = off[-1]
    p = {"attributes": {"POSITION": add(cat("P").astype(np.float32), "VEC3", 5126, box=True), "NORMAL": add(cat("N").astype(np.float32), "VEC3", 5126), "TEXCOORD_0": add(cat("U"), "VEC2", 5126), "JOINTS_0": add(cat("J"), "VEC4", 5123), "WEIGHTS_0": add(cat("W"), "VEC4", 5126)},
         "indices": add(np.concatenate([g["I"]+o for g, o in zip(gs, off)]).astype(np.uint32).ravel(), "SCALAR", 5125, 34963), "material": order.index(mat), "extras": {"parts": [[g["name"], len(g["I"])] for g in gs]}}      # 2 段目（light_simplify.mjs）が唇を見分ける
    if mesh == "X_Body":
        p["targets"] = []
        for k in names:
            d = [np.concatenate([g["T"][k][i] if k in g["T"] else np.zeros_like(g["P"]) for g in gs]).astype(np.float32) for i in (0, 1)]; p["targets"].append({"POSITION": add(d[0], "VEC3", 5126, box=True), "NORMAL": add(d[1], "VEC3", 5126)})
    meshes.setdefault(mesh, {"name": mesh, "primitives": [], **({"extras": {"targetNames": names}, "weights": [0]*len(names)} if mesh == "X_Body" else {})})["primitives"].append(p)

# 使わなくなったメッシュの節点は、番号がずれないよう、空のまま残す
keepnode = {k: next((i for i in v if J["nodes"][i]["name"] == k), v[0]) for k, v in node_of.items()}; ml = list(meshes); was = {}
for i, n in enumerate(J["nodes"]):
    if "mesh" in n: was[i] = J["meshes"][n["mesh"]].get("extras", {}).get("targetNames", []); del n["mesh"], n["skin"]; n.pop("weights", None)
for k, i in keepnode.items(): J["nodes"][i].update({"name": k, "mesh": ml.index(k), "skin": 0})
E = J["extensions"]["VRMC_vrm"]; body = keepnode["X_Body"]
for ex in (E["expressions"].get(k, {}) for k in ("preset", "custom")):
    for name, e in ex.items():
        by = {}
        for b in e.get("morphTargetBinds", []): by.setdefault(was[b["node"]][b["index"]], set()).add(round(b["weight"], 4))
        assert all(len(v) == 1 for v in by.values()), ("部品ごとに強さが違う表情", name, by)
        if by: e["morphTargetBinds"] = [{"node": body, "index": names.index(k), "weight": v.copy().pop()} for k, v in by.items()]
if "firstPerson" in E and E["firstPerson"].get("meshAnnotations"): E["firstPerson"]["meshAnnotations"] = [{"node": i, "type": "auto"} for i in keepnode.values()]
if "thumbnailImage" in E["meta"]: del E["meta"]["thumbnailImage"]
assert not any(e.get("materialColorBinds") or e.get("textureTransformBinds") for ex in E["expressions"].values() for e in ex.values())
sk = J["skins"][0]; J["skins"] = [{**{k: v for k, v in sk.items() if k == "skeleton"}, "joints": joints, "inverseBindMatrices": add(np.array(ibm, np.float32), "MAT4", 5126, None)}]
J.update(meshes=[meshes[k] for k in ml], materials=[mats[k] for k in order], images=images, textures=textures, accessors=acc, bufferViews=views); J.pop("animations", None)
used_ext = {k for m in J["materials"] for k in m.get("extensions", {})}; J["extensionsUsed"] = [e for e in J["extensionsUsed"] if not e.startswith("KHR_materials") or e in used_ext]
d = b"".join(blob); J["buffers"] = [{"byteLength": len(d)}]; j = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); j += b" "*(-len(j) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(j)+len(d))+struct.pack("<II", len(j), 0x4E4F534A)+j+struct.pack("<II", len(d), 0x004E4942)+d)
print("素材", len(M), "->", len(mats), "描く回数", len([1 for m in J["meshes"] for _ in m["primitives"]]), {k: sum(len(g["I"]) for g in v) for k, v in group.items()})