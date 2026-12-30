# 後処理をした VRM を軽くする。どこからも使われなくなった古いデータを捨て、表情の動きは動く点だけを持つ形（glTF の sparse）に替える。見た目は変わらない
#   python -I blender/common/slim_vrm.py <元.vrm> <出力.vrm>
#   後処理のスクリプト（fix_vrm.py・add_tongue.py など）は新しいデータを後ろへ足すだけで、古いほうが残る。いちばん最後に掛ける
import sys, json, struct
import numpy as np

EPS = {"POSITION": 1e-6, "NORMAL": 1e-3}      # これより小さい動きは 0 とみなす（m、向き）
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    raw = open(path, "rb").read(); n = struct.unpack_from("<I", raw, 12)[0]; return json.loads(raw[20:20+n]), raw[28+n:], len(raw)


def read(J, B, i):
    a = J["accessors"][i]; c = NC[a["type"]]; d = DT[a["componentType"]]
    def part(v, off, t, m, n): b = J["bufferViews"][v]; w = m*np.dtype(t).itemsize; assert b.get("byteStride", w) == w, "とびとびの並びは扱わない"; return np.frombuffer(B, t, n*m, b.get("byteOffset", 0)+off).reshape(n, m)
    o = part(a["bufferView"], a.get("byteOffset", 0), d, c, a["count"]).copy() if "bufferView" in a else np.zeros((a["count"], c), d)
    if "sparse" in a: s = a["sparse"]; k = s["indices"]; o[part(k["bufferView"], k.get("byteOffset", 0), DT[k["componentType"]], 1, s["count"]).ravel()] = part(s["values"]["bufferView"], s["values"].get("byteOffset", 0), d, c, s["count"])
    return o


def slots(J):
    """accessor の番号が入っている場所を、(入れ物, 鍵, 種類) で返す"""
    for m in J["meshes"]:
        for p in m["primitives"]:
            for k in p["attributes"]: yield p["attributes"], k, "attr"
            if "indices" in p: yield p, "indices", "index"
            for t in p.get("targets", []):
                for k in t: yield t, k, "morph"
    for s in J.get("skins", []):
        if "inverseBindMatrices" in s: yield s, "inverseBindMatrices", "ibm"
    for a in J.get("animations", []):
        for s in a["samplers"]: yield s, "input", "anim"; yield s, "output", "anim"


def main(src, dst):
    J, B, size = load(src); old = J["accessors"]; acc, views, blob, new = [], [], [], {}
    def view(d, target=None): views.append({"buffer": 0, "byteOffset": sum(map(len, blob)), "byteLength": len(d), **({"target": target} if target else {})}); blob.append(d+bytes(-len(d) % 4)); return len(views)-1
    for o, k, kind in list(slots(J)):
        i = o[k]; key = (i, kind, k if kind == "morph" else "")
        if key not in new:
            a = {x: v for x, v in old[i].items() if x not in ("bufferView", "byteOffset", "sparse")}; q = read(J, B, i); on = np.flatnonzero(np.abs(q).max(1) > EPS[k]) if kind == "morph" and k in EPS else None
            if on is not None and len(on)*16 < len(q)*12*.9:
                full = np.zeros_like(q); full[on] = q[on]
                if len(on): a["sparse"] = {"count": len(on), "indices": {"bufferView": view(on.astype(np.uint32).tobytes()), "componentType": 5125}, "values": {"bufferView": view(q[on].tobytes())}}
                if k == "POSITION": a["min"], a["max"] = full.min(0).tolist(), full.max(0).tolist()
            else: a["bufferView"] = view(q.tobytes(), {"attr": 34962, "index": 34963, "morph": 34962}.get(kind))
            acc.append(a); new[key] = len(acc)-1
        o[k] = new[key]
    for im in J.get("images", []):
        v = J["bufferViews"][im["bufferView"]]; f = v.get("byteOffset", 0); im["bufferView"] = view(B[f:f+v["byteLength"]])
    J["accessors"], J["bufferViews"] = acc, views; d = b"".join(blob); J["buffers"] = [{"byteLength": len(d)}]; j = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); j += b" "*(-len(j) % 4)
    open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(j)+len(d))+struct.pack("<II", len(j), 0x4E4F534A)+j+struct.pack("<II", len(d), 0x004E4942)+d)
    # 書いたものを読み直して、元と比べる
    (A0, B0, _), (A1, B1, n) = load(src), load(dst); worst = {}
    for (o, k, kind), (o1, k1, _) in zip(slots(A0), slots(A1)): e = float(np.abs(read(A0, B0, o[k]).astype(float)-read(A1, B1, o1[k1])).max(initial=0)); key = kind+(":"+k if kind == "morph" else ""); worst[key] = max(worst.get(key, 0), e)
    for a, b in zip(A0.get("images", []), A1.get("images", [])): g = lambda J_, B_, im: B_[J_["bufferViews"][im["bufferView"]].get("byteOffset", 0):][:J_["bufferViews"][im["bufferView"]]["byteLength"]]; assert g(A0, B0, a) == g(A1, B1, b), "画像が変わった"
    assert all(v <= EPS.get(k.split(":")[-1], 0) for k, v in worst.items()), worst; print("bytes", size, "->", n, "差の最大", worst)


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
