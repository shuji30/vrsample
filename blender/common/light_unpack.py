# 素材をまとめられない子（ニット）の、軽量化の 1 段目。素材はそのままで、light_simplify.mjs が読める形に直し、大きすぎる画像を縮める
#   blender -b --factory-startup -P blender/common/light_unpack.py -- <元.vrm> <出力.vrm> [画像の名前=横x縦 ...]
#   このあと light_simplify.mjs → slim_vrm.py
#   ニットの子は、髪の材質ごとに切りぬき・つやが違い、前髪は風でめくれる動き（src/hairwind.js）が材質の名前 FringeHair で探すので、light_merge.py は使わない
#   ・部品ごとに、使う頂点だけを持たせる（元は、唇と肌が同じ頂点の並びを共有している）
#   ・どこからも使われない材質と画像を捨てる
import sys, os, json, struct, tempfile
import numpy as np, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slim_vrm import load, read

src, dst, *rest = sys.argv[sys.argv.index("--")+1:]
SIZE = {k: tuple(map(int, v.split("x"))) for k, v in (a.split("=") for a in rest)}
J, B, _ = load(src); acc, views, blob = [], [], []; tmp = tempfile.mkdtemp()


def view(d, target=None):
    views.append({"buffer": 0, "byteOffset": sum(map(len, blob)), "byteLength": len(d), **({"target": target} if target else {})}); blob.append(d+bytes(-len(d) % 4)); return len(views)-1


def add(x, ty, target=34962, box=False):
    x = np.ascontiguousarray(x); ct = {"float32": 5126, "uint16": 5123, "uint32": 5125}[x.dtype.name]; a = {"bufferView": view(x.tobytes(), target), "componentType": ct, "count": x.size if ty == "SCALAR" else len(x), "type": ty}
    if box: a["min"], a["max"] = x.min(0).tolist(), x.max(0).tolist()
    acc.append(a); return len(acc)-1


for m in J["meshes"]:
    for p in m["primitives"]:
        I = read(J, B, p["indices"]).ravel().astype(np.int64); use, inv = np.unique(I, return_inverse=True); at = {}
        for k, i in p["attributes"].items():
            x = read(J, B, i)[use]; x = x.astype(np.uint16) if k.startswith("JOINTS") else x.astype(np.float32); at[k] = add(x, f"VEC{x.shape[1]}", box=k == "POSITION")
        p["targets"] = [{k: add(read(J, B, i)[use].astype(np.float32), "VEC3", box=k == "POSITION") for k, i in t.items()} for t in p.get("targets", [])]
        if not p["targets"]: del p["targets"]
        p["attributes"] = at; p["indices"] = add(inv.astype(np.uint32).ravel(), "SCALAR", 34963); p["extras"] = {"one": True, "parts": [[J["materials"][p["material"]]["name"], len(I)//3]]}
for s in J["skins"]: s["inverseBindMatrices"] = add(read(J, B, s["inverseBindMatrices"]).astype(np.float32), "MAT4", None)

# 使わない材質・画像を捨てる
um = sorted({p["material"] for m in J["meshes"] for p in m["primitives"]})
for m in J["meshes"]:
    for p in m["primitives"]: p["material"] = um.index(p["material"])
J["materials"] = [J["materials"][i] for i in um]
def refs(d):
    for k, v in (d.items() if isinstance(d, dict) else enumerate(d) if isinstance(d, list) else ()):
        if isinstance(k, str) and k.endswith("Texture"): yield v
        else: yield from refs(v)
rs = list(refs(J["materials"])); ut = sorted({r["index"] for r in rs})
for r in rs: r["index"] = ut.index(r["index"])
J["textures"] = [J["textures"][i] for i in ut]; ui = sorted({t["source"] for t in J["textures"]}); images = []
for i in ui:
    im = J["images"][i]; v = J["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); d = B[o:o+v["byteLength"]]
    if im.get("name") in SIZE:
        w, h = SIZE[im["name"]]; p = os.path.join(tmp, "a.png"); open(p, "wb").write(d); g = bpy.data.images.load(p); g.colorspace_settings.name = "Non-Color"; W, H = g.size; a = np.empty(W*H*4, np.float32); g.pixels.foreach_get(a)
        fx, fy = W//w, H//h; a = a.reshape(H, W, 4); al = a[..., 3:]; col = (a[..., :3]*np.maximum(al, 1e-3)).reshape(h, fy, w, fx, 3).mean((1, 3)); al = al.reshape(h, fy, w, fx, 1).mean((1, 3)); cw = np.maximum(a[..., 3:], 1e-3).reshape(h, fy, w, fx, 1).mean((1, 3)); a = np.concatenate([col/cw, al], 2)      # 透けた所の色が、縮めたときに毛の色へ混ざらないようにする
        n = bpy.data.images.new("o", w, h, alpha=True); n.colorspace_settings.name = "Non-Color"; n.alpha_mode = "CHANNEL_PACKED"; n.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel()); q = os.path.join(tmp, "o.png"); n.filepath_raw = q; n.file_format = "PNG"; n.save(); d = open(q, "rb").read(); bpy.data.images.remove(g); bpy.data.images.remove(n); print("画像", im["name"], (W, H), "->", (w, h), len(d))
    images.append({**im, "bufferView": view(bytes(d))})
for t in J["textures"]: t["source"] = ui.index(t["source"])
J.update(images=images, accessors=acc, bufferViews=views); th = J["extensions"]["VRMC_vrm"]["meta"].pop("thumbnailImage", None)
d = b"".join(blob); J["buffers"] = [{"byteLength": len(d)}]; j = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); j += b" "*(-len(j) % 4)
open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(j)+len(d))+struct.pack("<II", len(j), 0x4E4F534A)+j+struct.pack("<II", len(d), 0x004E4942)+d); print("wrote", dst, len(d))