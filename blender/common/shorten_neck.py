"""首を短くする（VRM 1.0）。使い方: python -I shorten_neck.py <元.vrm> <先.vrm> <首の付け根を下げる mm> <頭を下げる mm>

首と頭の骨を、親の骨に対して真下へ下げる。肌・髪・襟は骨の重みに応じていっしょに下がるので、
形を描き直さなくても、首だけがなめらかに縮む（逆バインド行列はわざと変えない）。
2 回掛けると 2 回縮むので、掛けた印を asset.extras に残し、2 回目は止める。
"""
import json
import struct
import sys

import numpy as np


def matrix(n):
    if "matrix" in n:
        raise SystemExit("matrix で書かれた骨には対応していない")
    x, y, z, w = n.get("rotation", [0, 0, 0, 1])
    m = np.eye(4)
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) @ np.diag(n.get("scale", [1, 1, 1]))
    m[:3, 3] = n.get("translation", [0, 0, 0])
    return m


src, dst, neck, head = sys.argv[1], sys.argv[2], float(sys.argv[3]) / 1000, float(sys.argv[4]) / 1000
data = open(src, "rb").read()
size = struct.unpack("<I", data[12:16])[0]
gltf, rest = json.loads(data[20:20 + size]), data[20 + size:]
extras = gltf["asset"].setdefault("extras", {})
if "shortenNeck" in extras:
    raise SystemExit("もう首を短くしてある: %s" % extras["shortenNeck"])
nodes = gltf["nodes"]
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}


def world(i):
    return (world(parent[i]) if i in parent else np.eye(4)) @ matrix(nodes[i])


bones = gltf["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
for name, down in (("neck", neck), ("head", head)):
    i = bones[name]["node"]
    local = np.linalg.inv(world(parent[i])[:3, :3]) @ np.array([0, -down, 0])
    nodes[i]["translation"] = [float(a + b) for a, b in zip(nodes[i].get("translation", [0, 0, 0]), local)]
extras["shortenNeck"] = [neck, head]
text = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
out = struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(rest)) + struct.pack("<I4s", len(text), b"JSON") + text + rest
open(dst, "wb").write(out)
print("首 %.0fmm・頭 %.0fmm 下げた（目は合わせて %.0fmm 低くなる）" % (neck * 1000, head * 1000, (neck + head) * 1000))
