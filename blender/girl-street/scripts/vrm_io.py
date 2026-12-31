# ストリートの子の後処理（mouth_street.py・hair_street.py）が共用する、VRM の読み書き
import json, struct
import numpy as np
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1)); DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Vrm:
    def __init__(s, path):
        raw = open(path, "rb").read(); n = struct.unpack_from("<I", raw, 12)[0]; s.J = json.loads(raw[20:20+n]); s.B = bytearray(raw[28+n:])
    def view(s, v, off, ct, c, n): b = s.J["bufferViews"][v]; d = np.dtype(DT[ct]); return np.ndarray((n, c), d, bytes(s.B[b.get("byteOffset", 0):b.get("byteOffset", 0)+b["byteLength"]]), off, (b.get("byteStride", c*d.itemsize), d.itemsize)).copy()
    def get(s, i):
        a = s.J["accessors"][i]; c = NC[a["type"]]; o = s.view(a["bufferView"], a.get("byteOffset", 0), a["componentType"], c, a["count"]) if "bufferView" in a else np.zeros((a["count"], c), DT[a["componentType"]])
        if "sparse" in a: q = a["sparse"]; o[s.view(q["indices"]["bufferView"], q["indices"].get("byteOffset", 0), q["indices"]["componentType"], 1, q["count"]).ravel()] = s.view(q["values"]["bufferView"], q["values"].get("byteOffset", 0), a["componentType"], c, q["count"])
        return o
    def add(s, x, ty="VEC3", ct=5126, target=34962):
        x = np.ascontiguousarray(x, DT[ct]); s.B.extend(b"\0"*(-len(s.B) % 4)); s.J["bufferViews"].append({"buffer": 0, "byteOffset": len(s.B), "byteLength": x.nbytes, "target": target}); s.B.extend(x.tobytes())
        s.J["accessors"].append({"bufferView": len(s.J["bufferViews"])-1, "componentType": ct, "count": x.size if ty == "SCALAR" else len(x), "type": ty, **({"min": x.min(0).tolist(), "max": x.max(0).tolist()} if ty == "VEC3" else {})}); return len(s.J["accessors"])-1
    def prims(s, nm): return [(m, p) for m in s.J["meshes"] for p in m["primitives"] if s.J["materials"][p["material"]]["name"] == nm]
    def save(s, path):
        s.B.extend(b"\0"*(-len(s.B) % 4)); s.J["buffers"][0]["byteLength"] = len(s.B); js = json.dumps(s.J, ensure_ascii=False, separators=(",", ":")).encode(); js += b" "*(-len(js) % 4)
        open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(s.B))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(s.B), 0x004E4942)+bytes(s.B))


def facet(P, T, P0):      # 形から求めた面の向き（同じ場所の点はまとめる）
    _, u = np.unique(np.rint(P0*1e5), axis=0, return_inverse=True); u = u.ravel(); f = np.cross(P[T[:, 1]]-P[T[:, 0]], P[T[:, 2]]-P[T[:, 0]]); n = np.zeros((u.max()+1, 3))
    for j in range(3): np.add.at(n, u[T[:, j]], f)
    return (n/np.maximum(np.linalg.norm(n, axis=1), 1e-15)[:, None])[u]
