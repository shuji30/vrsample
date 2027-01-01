"""白ワンピースの子の、腕の骨の位置を直す（VRM を直接書き換える。Blender は要らない）。

肩・ひじ・手首の骨が、腕の肉の中心から 2.2cm 外れて（T ポーズで下へ）いて、皮膚の縁にあった。そのため
  - ひじと手首が、腕の中心でなく縁のまわりに曲がり、角が立った
  - 手首から指の付け根への骨だけが斜めで、基準の姿勢の手が 18 度垂れ、どの姿勢でも手首が余分に折れた
骨を腕の中心へ移し、手を腕とまっすぐにそろえる。皮膚の形・ウェイト・表情・揺れる骨には触らない。

使い方: python -I -X utf8 fix_arm_bones.py 入力.vrm 出力.vrm
2 回かけてはいけない（骨がさらにずれる）。入力は export/girl-onepiece2-before-armbones.vrm
"""
import json
import struct
import sys

import numpy as np

# 骨から見た腕の中心（m）。腕に直角な上向きと、前
SHIFT = {'UpperArm': (0.022, 0.0), 'LowerArm': (0.022, 0.005), 'Hand': (0.0217, 0.009)}


def quat(m):
    m = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
    k = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0],
                  [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0],
                  [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0],
                  [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m.trace()]])
    w, v = np.linalg.eigh(k)
    return v[:, w.argmax()]


def trs(node):
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m = np.eye(4)
    m[:3, :3] = r * np.array(node.get('scale', [1, 1, 1]))
    m[:3, 3] = node.get('translation', [0, 0, 0])
    return m


def align(a, b):
    """a の向きを b へ重ねる、いちばん小さい回転"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + a @ b)


src, dst = sys.argv[1:3]
data = bytearray(open(src, 'rb').read())
size = struct.unpack('<I', data[12:16])[0]
gltf = json.loads(data[20:20 + size])
blob = data[28 + size:]
nodes = gltf['nodes']
parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
human = gltf['extensions']['VRMC_vrm']['humanoid']['humanBones']


def world(i):
    m = trs(nodes[i])
    return world(parent[i]) @ m if i in parent else m


skin = gltf['skins'][0]
assert len(gltf['skins']) == 1
ia = gltf['accessors'][skin['inverseBindMatrices']]
at = gltf['bufferViews'][ia['bufferView']].get('byteOffset', 0) + ia.get('byteOffset', 0)
inverse = np.frombuffer(blob, np.float32, ia['count'] * 16, at).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float).copy()
slot = {j: k for k, j in enumerate(skin['joints'])}

for side in ('left', 'right'):
    ids = {n: human[side + n]['node'] for n in ('UpperArm', 'LowerArm', 'Hand', 'MiddleProximal')}
    chain = ['UpperArm', 'LowerArm', 'Hand', 'MiddleProximal']
    bind = {n: np.linalg.inv(inverse[slot[ids[n]]]) for n in chain}
    rest = {n: world(ids[n]) for n in chain}
    moved = {}
    for n, tip in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'Hand')):
        base = bind['LowerArm'] if n == 'Hand' else bind[n]
        d = bind[tip][:3, 3] - base[:3, 3]
        d /= np.linalg.norm(d)
        front = np.array([0, 0, 1.0]) - d * d[2]
        front /= np.linalg.norm(front)
        up = np.cross(front, d)
        up *= np.sign(up[1])
        m = bind[n].copy()
        m[:3, 3] += up * SHIFT[n][0] + front * SHIFT[n][1]
        moved[n] = m
    # 骨につく皮膚・子の骨が動かないように、動かしたぶんを戻す
    back = {n: np.linalg.inv(moved[n]) @ bind[n] for n in moved}
    for n in moved:
        inverse[slot[ids[n]]] = back[n] @ inverse[slot[ids[n]]]
        for c in nodes[ids[n]].get('children', []):
            nodes[c]['translation'] = (back[n] @ trs(nodes[c]))[:3, 3].tolist()
    # 肩の骨につく上腕の付け根も同じだけ移す
    up_parent = parent[ids['UpperArm']]
    pb = np.linalg.inv(inverse[slot[up_parent]])
    offset = (np.linalg.inv(pb) @ np.append(moved['UpperArm'][:3, 3] - bind['UpperArm'][:3, 3], 0))[:3]
    nodes[ids['UpperArm']]['translation'] = (np.array(nodes[ids['UpperArm']]['translation']) + offset).tolist()
    nodes[ids['LowerArm']]['translation'] = (np.linalg.inv(moved['UpperArm']) @ moved['LowerArm'])[:3, 3].tolist()
    nodes[ids['Hand']]['translation'] = (np.linalg.inv(moved['LowerArm']) @ moved['Hand'])[:3, 3].tolist()
    # 基準の姿勢（T ポーズ）で、上腕・前腕・手が、もとの骨の向きにまっすぐ並ぶように回す
    for n, tip in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand'), ('Hand', 'MiddleProximal')):
        now = world(ids[n])
        if n != 'UpperArm':                      # 親を回したぶんは引きずらず、もとの向きから始める
            now[:3, :3] = rest[n][:3, :3]
        tip_at = now @ np.append(nodes[ids[tip]]['translation'], 1)
        turn = align(tip_at[:3] - now[:3, 3], rest[tip][:3, 3] - rest[n][:3, 3])
        now[:3, :3] = turn @ now[:3, :3]
        nodes[ids[n]]['rotation'] = quat(np.linalg.inv(world(parent[ids[n]])) @ now).tolist()
        print(side, n, '回した角度 %.1f 度' % np.degrees(np.arccos(np.clip((turn.trace() - 1) / 2, -1, 1))))

blob[at:at + ia['count'] * 64] = inverse.transpose(0, 2, 1).astype(np.float32).tobytes()
text = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode()
text += b' ' * (-len(text) % 4)
head = struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob)) + struct.pack('<II', len(text), 0x4E4F534A)
open(dst, 'wb').write(head + text + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))