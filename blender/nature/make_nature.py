"""庭と丘の自然（広葉樹・針葉樹・生け垣・低木・花・岩・島）を作って models/nature.glb へ書き出す。

  blender --background --factory-startup --python blender/nature/make_nature.py

形も葉の絵も、すべてこの中で計算して作る（外の素材は使わない）。乱数の種は固定なので、毎回同じものができる。
読む側は src/nature.js。名前（BroadA_leaf など）で探すので、変えるときは両方を直す。
"""
import math
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'models', 'nature.glb')
TEX = os.path.join(HERE, 'textures')
os.makedirs(TEX, exist_ok=True)
rng = np.random.default_rng(20261230)
SIZE = 1024         # 1 区画の画素
K = SIZE / 512      # 線の太さなどは 512 のときの画素で書いてある
CELLS = {'broadA': (0, 0), 'broadB': (1, 0), 'conifer': (0, 1), 'flower': (1, 1)}   # 列, 行（下から）


# --- 葉の絵 ----------------------------------------------------------------------------
def leaf(img, x, y, length, width, angle, color, vein=0.12):
    """先のとがった葉を 1 枚描く（座標は画素。y は上向き）"""
    r = int(length * 1.1) + 3
    x0, x1, y0, y1 = max(0, int(x - r)), min(SIZE, int(x + r)), max(0, int(y - r)), min(SIZE, int(y + r))
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    c, s = math.cos(angle), math.sin(angle)
    u = ((xx - x) * c + (yy - y) * s) / length
    v = (-(xx - x) * s + (yy - y) * c) / width
    edge = np.sin(np.clip(u, 0, 1) ** 0.8 * math.pi) * 0.5
    d = (edge - np.abs(v)) * width
    a = np.clip(d + 0.5, 0, 1) * (u > 0) * (u < 1)
    light = 0.86 + 0.28 * u + np.where(v > 0, 0.08, -0.06)
    light = light + vein * np.exp(-(v * width / 1.3) ** 2)
    rgb = np.clip(np.asarray(color)[None, None, :] * light[..., None], 0, 1)
    box = img[y0:y1, x0:x1]
    box[..., :3] = box[..., :3] * (1 - a[..., None]) + rgb * a[..., None]
    box[..., 3] = np.maximum(box[..., 3], a)


def stroke(img, x0, y0, x1, y1, w0, w1, color):
    n = int(math.hypot(x1 - x0, y1 - y0)) + 1
    for i in range(n + 1):
        t = i / n
        x, y, w = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w0 + (w1 - w0) * t
        r = int(w) + 2
        ax, bx, ay, by = max(0, int(x - r)), min(SIZE, int(x + r + 1)), max(0, int(y - r)), min(SIZE, int(y + r + 1))
        if ax >= bx or ay >= by:
            continue
        yy, xx = np.mgrid[ay:by, ax:bx].astype(np.float32)
        a = np.clip(w - np.hypot(xx - x, yy - y) + 0.5, 0, 1)
        box = img[ay:by, ax:bx]
        box[..., :3] = box[..., :3] * (1 - a[..., None]) + np.asarray(color)[None, None, :] * a[..., None]
        box[..., 3] = np.maximum(box[..., 3], a)


# 本物の葉は、思うより暗く、くすんでいる（蛍光の黄緑にしない）。若い葉だけ黄みが強い
GREENS = np.array([[0.19, 0.27, 0.12], [0.23, 0.32, 0.14], [0.27, 0.36, 0.17], [0.34, 0.41, 0.19], [0.20, 0.29, 0.16]])


def dim(img, x, y, r, k):
    """(x, y) のまわりを丸く暗くする：上に重なる葉の落とす影"""
    x0, x1, y0, y1 = max(0, int(x - r)), min(SIZE, int(x + r)), max(0, int(y - r)), min(SIZE, int(y + r))
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d = np.clip(1 - np.hypot(xx - x, yy - y) / r, 0, 1)
    img[y0:y1, x0:x1, :3] *= (1 - k * d)[..., None]


def broad_cell(seed, leaf_len, twigs):
    """葉のついた小枝の集まり：奥に暗い葉、手前に明るい葉。ふちは小枝の先が出て、すきまがあく"""
    r = np.random.default_rng(seed)
    img = np.zeros((SIZE, SIZE, 4), np.float32)
    img[..., :3] = GREENS[0] * 0.7
    c = SIZE / 2
    # 奥：暗い葉をぎっしり
    for _ in range(int(900 * (40 / leaf_len) ** 1.3)):
        a, q = r.uniform(0, math.tau), math.sqrt(r.uniform(0, 1)) * SIZE * (0.33 + 0.05 * math.sin(3 * r.uniform(0, 1) + seed))
        leaf(img, c + math.cos(a) * q, c + math.sin(a) * q, leaf_len * r.uniform(0.7, 1.0), leaf_len * r.uniform(0.36, 0.48), r.uniform(0, math.tau), GREENS[r.integers(5)] * r.uniform(0.40, 0.58))
    # 手前：小枝ごとに、軸と、互いちがいの葉
    for k in range(twigs):
        depth = k / twigs
        a = k * 2.39996 + r.uniform(-0.3, 0.3)
        start = SIZE * r.uniform(0.0, 0.24) * (1 - 0.3 * depth)
        length = SIZE * r.uniform(0.17, 0.30)
        x, y = c + math.cos(a) * start, c + math.sin(a) * start
        turn = a + r.uniform(-0.5, 0.5)
        bend = r.uniform(-0.05, 0.05)
        young = r.random() < 0.18
        tone = GREENS[3 if young else r.integers(5)] * (0.66 + 0.42 * depth) * r.uniform(0.9, 1.1)
        step = leaf_len * 0.34
        n = max(4, int(length / step))
        spots = []
        for i in range(n):
            nx, ny = x + math.cos(turn) * step, y + math.sin(turn) * step
            if max(abs(nx - c), abs(ny - c)) > SIZE * 0.5 - leaf_len * 0.9:
                break
            stroke(img, x, y, nx, ny, 1.5 * K * (1 - 0.6 * i / n), 1.5 * K * (1 - 0.6 * (i + 1) / n), np.array([0.25, 0.21, 0.14]) * (0.7 + 0.4 * depth))
            x, y = nx, ny
            turn += bend
            spots.append((x, y, turn, i))
        for x, y, t, i in spots:
            side = 1 if i % 2 else -1
            size = leaf_len * r.uniform(0.8, 1.12) * (1 - 0.3 * i / n)
            aa = t + side * r.uniform(0.65, 1.1)
            dim(img, x + math.cos(aa) * size * 0.5 + 3, y + math.sin(aa) * size * 0.5 - 5, size * 0.62, 0.34)
            col = tone * r.uniform(0.84, 1.16) * np.array([r.uniform(0.93, 1.1), 1, r.uniform(0.9, 1.1)])
            leaf(img, x, y, size, size * r.uniform(0.36, 0.48), aa, col, vein=0.16)
        if spots:
            x, y, t, _ = spots[-1]
            leaf(img, x, y, leaf_len * 0.8, leaf_len * 0.34, t, tone * 1.12, vein=0.16)
    return img


def conifer_cell():
    """横へ伸びる針葉樹の枝：軸から小枝が出て、針の葉が並ぶ。左の端が付け根"""
    r = np.random.default_rng(5)
    img = np.zeros((SIZE, SIZE, 4), np.float32)
    img[..., :3] = (0.09, 0.15, 0.09)
    c = SIZE / 2
    for layer in range(2):
        for k in range(26):
            t = (k + 0.5) / 26
            x0 = 14 * K + t * (SIZE - 60 * K)
            reach = SIZE * 0.42 * (1 - t) ** 0.75 * (0.72 + 0.28 * min(1, t * 6)) + 20 * K
            for side in (-1, 1):
                a = side * (0.98 - 0.35 * t) + r.uniform(-0.12, 0.12)
                length = reach * r.uniform(0.82, 1.08)
                x1, y1 = x0 + math.cos(a) * length, c + math.sin(a) * length
                stroke(img, x0, c, x1, y1, 1.6 * K, 0.7 * K, (0.20, 0.15, 0.09))
                m = int(length / (3.4 * K))
                for j in range(m):
                    u = (j + r.uniform(0, 1)) / m
                    px, py = x0 + (x1 - x0) * u, c + (y1 - c) * u
                    shade = 0.6 + 0.45 * u + 0.12 * layer
                    col = np.array([0.14, 0.235, 0.135]) * shade * r.uniform(0.85, 1.2) + np.array([0.05, 0.06, 0.0]) * (u > 0.75)
                    for s2 in (-1, 1):
                        leaf(img, px, py, r.uniform(13, 19) * K, 2.9 * K, a + s2 * r.uniform(0.45, 0.8), col, vein=0.05)
    stroke(img, 0, c, SIZE - 40 * K, c, 3.6 * K, 1.2 * K, (0.24, 0.17, 0.10))
    return img


def flower_cell():
    """花壇の草花：下から茎と葉、上に小花"""
    r = np.random.default_rng(12)
    img = np.zeros((SIZE, SIZE, 4), np.float32)
    img[..., :3] = GREENS[2]
    heads = []
    for _ in range(26):
        x0 = SIZE * r.uniform(0.34, 0.66)
        x1 = SIZE * 0.5 + (x0 - SIZE * 0.5) * r.uniform(1.8, 2.7)
        y1 = SIZE * r.uniform(0.50, 0.90) * (1 - 0.35 * abs(x1 / SIZE - 0.5))
        stroke(img, x0, 0, x1, y1, 1.7 * K, 1.0 * K, GREENS[1])
        for _ in range(12):
            u = r.uniform(0.03, 0.85)
            leaf(img, x0 + (x1 - x0) * u, y1 * u, r.uniform(26, 48) * K, r.uniform(7, 12) * K, math.pi / 2 + r.uniform(-1.2, 1.2), GREENS[r.integers(5)] * r.uniform(0.8, 1.15))
        heads.append((x1, y1))
    # 花びらは白で描き、色は個体ごとに掛ける（instanceColor は葉にも掛かるので、弱い色にする）
    for x, y in sorted(heads, key=lambda h: -h[1]):
        size = r.uniform(13, 20) * K
        spin = r.uniform(0, 1)
        for k in range(9):
            leaf(img, x, y, size, size * 0.5, spin + k * math.tau / 9, np.array([0.97, 0.90, 0.93]) * r.uniform(0.9, 1.0), vein=-0.06)
        stroke(img, x, y, x + 0.1, y, size * 0.26, size * 0.26, (0.95, 0.74, 0.20))
    return img


def make_texture():
    atlas = np.zeros((SIZE * 2, SIZE * 2, 4), np.float32)
    for name, cell in (('broadA', broad_cell(3, 74, 64)), ('broadB', broad_cell(8, 56, 90)), ('conifer', conifer_cell()), ('flower', flower_cell())):
        cx, cy = CELLS[name]
        # 隣の区画と、ぼかした縮小版で混ざらないよう、ふちは透明に
        cell[:3, :, 3] = 0 if name != 'flower' else cell[:3, :, 3]
        cell[-3:, :, 3] = 0
        cell[:, -3:, 3] = 0
        # 樹冠の芯に使う、透けない暗い緑の小さな面。葉の板に写らないよう、花の区画の下のすみ（花の板はここを使わない）に置く
        if name == 'flower':
            q = int(36 * K)
            cell[:q, :q, :3], cell[:q, :q, 3] = (0.07, 0.10, 0.05), 1
            cell[:q, -q:, :3], cell[:q, -q:, 3] = (0.045, 0.075, 0.045), 1
        atlas[cy * SIZE:(cy + 1) * SIZE, cx * SIZE:(cx + 1) * SIZE] = cell
    image = bpy.data.images.new('nature_leaves', SIZE * 2, SIZE * 2, alpha=True)
    image.pixels.foreach_set(atlas.ravel())
    image.filepath_raw = os.path.join(TEX, 'nature_leaves.png')
    image.file_format = 'PNG'
    image.save()
    return image


# --- 形 --------------------------------------------------------------------------------
class Mesh:
    """頂点・面・UV・法線・色をためて、最後にまとめて Blender のメッシュにする"""
    def __init__(self):
        self.v, self.f, self.uv, self.n, self.c = [], [], [], [], []

    def add(self, verts, faces, uvs, normals, colors):
        base = len(self.v)
        self.v += [tuple(map(float, p)) for p in verts]
        self.uv += [tuple(map(float, p)) for p in uvs]
        self.n += [tuple(map(float, p)) for p in normals]
        self.c += [(*map(float, p), 1.0) for p in colors]
        self.f += [tuple(base + i for i in f) for f in faces]

    def build(self, name, material):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.materials.append(material)
        uv = me.uv_layers.new(name='UVMap')
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', np.asarray(self.c, np.float32).ravel())
        index = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get('vertex_index', index)
        uv.data.foreach_set('uv', np.asarray(self.uv, np.float32)[index].ravel())
        for p in me.polygons:
            p.use_smooth = True
        n = np.asarray(self.n, np.float32)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        me.normals_split_custom_set_from_vertices([tuple(x) for x in n])
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        print(f'{name}: {len(me.vertices)} 頂点 {sum(len(f) - 2 for f in self.f)} 三角形')
        return ob


def cell_uv(cell, u, v):
    cx, cy = CELLS[cell]
    return ((cx + u) / 2, (cy + v) / 2)


CORE = {'broadA': (0.032, 0.032), 'conifer': (0.968, 0.032)}   # 芯の色の面（花の区画の中の位置）


def core_uv(kind):
    return cell_uv('flower', *CORE[kind])


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def card(m, center, normal, up, w, h, cell, soft, color, bend=0.16):
    """葉の板 1 枚。真ん中で軽く折って、横から見ても線にならないように。soft は陰影に使う丸い法線"""
    n = unit(normal)
    x = unit(np.cross(up, n))
    y = np.cross(n, x)
    pts, uvs = [], []
    for j in (0, 1):
        for i in (0, 1, 2):
            u = i / 2
            pts.append(np.asarray(center) + x * (u - 0.5) * w + y * (j - 0.5) * h - n * (0 if i == 1 else bend * w))
            uvs.append(cell_uv(cell, u, j))
    m.add(pts, [(0, 1, 4, 3), (1, 2, 5, 4)], uvs, [soft] * 6, [color] * 6)


def tube(m, points, radii, sides=7, color=(0.30, 0.24, 0.18)):
    points = [np.asarray(p, float) for p in points]
    verts, uvs, normals, colors, faces = [], [], [], [], []
    for k, p in enumerate(points):
        d = unit(points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)])
        x = unit(np.cross(d, (0.13, 1, 0.07)))
        y = np.cross(d, x)
        for i in range(sides):
            a = i / sides * math.tau
            o = x * math.cos(a) + y * math.sin(a)
            r = radii[k] * (1 + 0.14 * math.sin(a * 3 + k * 0.8))
            verts.append(p + o * r)
            normals.append(o)
            uvs.append((i / sides, k * 0.4))
            colors.append(np.asarray(color) * (0.82 + 0.3 * rng.random()))
    for k in range(len(points) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
    m.add(verts, faces, uvs, normals, colors)


def blob(m, center, radii, color, cell='broadA'):
    """樹冠の芯：すきまの向こうが透けないようにする、暗いかたまり"""
    rows, cols = 4, 7
    verts, normals = [], []
    for j in range(rows + 1):
        t = j / rows * math.pi
        for i in range(cols):
            a = i / cols * math.tau
            o = np.array([math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)])
            verts.append(np.asarray(center) + o * np.asarray(radii) * (1 + 0.12 * math.sin(a * 3 + j)))
            normals.append(o + (0, 0, 0.5))
    faces = [(j * cols + i, (j + 1) * cols + i, (j + 1) * cols + (i + 1) % cols, j * cols + (i + 1) % cols) for j in range(rows) for i in range(cols)]
    m.add(verts, faces, [core_uv(cell)] * len(verts), normals, [color] * len(verts))


def canopy(m, blobs, per, size, cells, low, high, middle, core=0.62):
    """小さなかたまり（blobs：中心と半径）の表面に、葉の板を散らす"""
    for center, r in blobs:
        center = np.asarray(center, float)
        blob(m, center, (r * core, r * core, r * core * 0.8), (0.8, 0.85, 0.8))
        for k in range(per):
            z = 1 - 2 * (k + 0.5) / per
            a = k * 2.39996 + rng.uniform(-0.3, 0.3)
            o = np.array([math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z * 0.85])
            if o[2] < -0.75:
                continue
            p = center + o * r * rng.uniform(0.72, 1.0)
            # 板の面は、外向きから少しばらす
            n = unit(o + rng.normal(0, 0.42, 3) + (0, 0, 0.25))
            t = min(1, max(0, (p[2] - low) / (high - low)))
            outward = np.linalg.norm((p - middle)[:2])
            shade = (0.46 + 0.50 * t + 0.12 * min(1, outward) + 0.10 * o[2]) * rng.uniform(0.9, 1.1)
            soft = unit(o * 0.7 + unit(p - middle) * 0.6 + (0, 0, 0.45))
            s = size * rng.uniform(0.82, 1.2)
            card(m, p, n, unit(rng.normal(0, 1, 3)), s, s, cells[k % len(cells)], soft, (shade * 1.02, shade, shade * 0.94))


def broadleaf(name, height, spread, count, per, size, cells, leaf_mat, bark_mat):
    wood, leaves = Mesh(), Mesh()
    fork = height * 0.34
    lean = rng.uniform(-0.12, 0.12, 2)
    trunk = [(0, 0, -0.1), (0.02, 0.01, 0.25), (lean[0] * 0.5, lean[1] * 0.5, fork * 0.6), (lean[0], lean[1], fork)]
    tube(wood, trunk, [height * 0.045, height * 0.031, height * 0.026, height * 0.022], 8)
    middle = np.array([lean[0], lean[1], height * 0.62])
    blobs = [((lean[0], lean[1], height * 0.80), height * 0.17)]
    for k in range(count):
        a = k * 2.39996 + rng.uniform(-0.25, 0.25)
        level = (k + 0.5) / count
        rr = spread * (0.62 + 0.38 * math.sin(level * math.pi)) * rng.uniform(0.72, 1.14)
        c = np.array([lean[0] + math.cos(a) * rr, lean[1] + math.sin(a) * rr, height * (0.47 + 0.33 * level)])
        blobs.append((c, height * rng.uniform(0.095, 0.165)))
        start = np.array([lean[0], lean[1], fork * rng.uniform(0.8, 1.05)])
        mid = start + (c - start) * 0.5 + (0, 0, height * 0.03)
        tube(wood, [start, mid, c], [height * 0.013, height * 0.008, height * 0.003], 5)
    canopy(leaves, blobs, per, size, cells, height * 0.35, height * 0.95, middle)
    leaves.build(f'{name}_leaf', leaf_mat)
    wood.build(f'{name}_bark', bark_mat)


def conifer(name, height, radius, rows, leaf_mat, bark_mat, droop):
    wood, leaves = Mesh(), Mesh()
    tube(wood, [(0, 0, -0.2), (0, 0, height * 0.5), (0, 0, height * 0.97)], [height * 0.022, height * 0.013, 0.02], 6, (0.27, 0.19, 0.13))
    # 芯：細い円すい
    cols = 8
    verts = [(math.cos(i / cols * math.tau) * radius * 0.42, math.sin(i / cols * math.tau) * radius * 0.42, height * 0.17) for i in range(cols)] + [(0, 0, height * 0.93)]
    leaves.add(verts, [(i, (i + 1) % cols, cols) for i in range(cols)], [core_uv('conifer')] * (cols + 1), [(*v[:2], radius * 0.4) for v in verts[:-1]] + [(0, 0, 1)], [(0.8, 0.85, 0.8)] * (cols + 1))
    for j in range(rows):
        t = j / (rows - 1)
        z = height * (0.14 + 0.80 * t)
        length = radius * (1 - t) ** 0.85 * rng.uniform(0.9, 1.08) + height * 0.035
        n = max(4, round(9 - 4 * t))
        for k in range(n):
            a = (k + 0.5 * (j % 2)) / n * math.tau + rng.uniform(-0.22, 0.22)
            ln = length * rng.uniform(0.82, 1.12)
            out = np.array([math.cos(a), math.sin(a), 0])
            side = np.array([-math.sin(a), math.cos(a), 0])
            d = droop * (1 - 0.7 * t)
            w = ln * 0.86
            pts, uvs, nr, cl = [], [], [], []
            for i, u in enumerate((0, 0.5, 1)):
                p = out * (0.02 + ln * u) + (0, 0, z + ln * (0.10 * u - d * u * u))
                for s in (-1, 0, 1):
                    pts.append(p + side * s * w * 0.5 - np.array([0, 0, abs(s) * w * 0.17]))
                    uvs.append(cell_uv('conifer', u * 0.985, 0.5 + s * 0.47))
                    nr.append(out * 0.55 * u + side * s * 0.3 + (0, 0, 0.85))
                    sh = (0.50 + 0.50 * u) * (0.78 + 0.26 * t) * rng.uniform(0.94, 1.06)
                    cl.append((sh, sh, sh * 0.96))
            leaves.add(pts, [(i * 3 + s, (i + 1) * 3 + s, (i + 1) * 3 + s + 1, i * 3 + s + 1) for i in (0, 1) for s in (0, 1)], uvs, nr, cl)
    leaves.build(f'{name}_leaf', leaf_mat)
    wood.build(f'{name}_bark', bark_mat)


def hedge(name, blobs, per, size, cells, leaf_mat):
    leaves = Mesh()
    top = max(c[2] + r for c, r in blobs)
    canopy(leaves, blobs, per, size, cells, 0.0, top, np.array([0, 0, top * 0.3]), core=0.72)
    leaves.build(f'{name}_leaf', leaf_mat)


def flowers(leaf_mat):
    """花の株：立てた板を 3 枚、交差させる"""
    m = Mesh()
    for k in range(3):
        a = k / 3 * math.pi + 0.2
        n = np.array([math.cos(a), math.sin(a), 0.0])
        s = 0.52
        x = np.cross((0, 0, 1), n)
        pts = [x * i * s * 0.41 + np.array([0, 0, j * s]) - n * 0.05 * abs(i) for j in (0, 1) for i in (-1, 1)]
        m.add(pts, [(0, 1, 3, 2)], [cell_uv('flower', u, v) for v in (0.005, 0.98) for u in (0.09, 0.91)], [(0, 0, 1)] * 4, [(0.72,) * 3] * 2 + [(1.0,) * 3] * 2)
    m.build('Flower_leaf', leaf_mat)


def vnoise(p, seed=0):
    """なめらかな 3 次元の乱数（-1〜1）"""
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    def h(o):
        q = i + o
        x = (q[:, 0] * 374761393 + q[:, 1] * 668265263 + q[:, 2] * 2147483647 + seed * 144269) & 0xffffffff
        x = ((x ^ (x >> 13)) * 1274126177) & 0xffffffff
        return ((x ^ (x >> 16)) & 0xffff) / 65535.0
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * h(np.array([dx, dy, dz]))
    return out * 2 - 1


def finish_colored(ob, material):
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    print(f'{ob.name}: {len(ob.data.vertices)} 頂点')


def rock(name, seed, squash, material):
    """割れ目のある岩：球を何枚もの平らな面で切り落とし、細かいでこぼこを足す"""
    r = np.random.default_rng(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1)
    ob = bpy.context.object
    ob.name = ob.data.name = name
    p = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', p)
    p = p.reshape(-1, 3)
    p *= (1 + 0.16 * vnoise(p * 1.3 + seed, seed))[:, None]
    for _ in range(15):
        n = unit(r.normal(0, 1, 3))
        d = r.uniform(0.60, 0.88)
        over = p @ n - d
        p -= np.where(over > 0, over * 0.93, 0)[:, None] * n
    p *= (1 + 0.035 * vnoise(p * 5, seed + 1) + 0.014 * vnoise(p * 13, seed + 2))[:, None]
    p *= squash
    ob.data.vertices.foreach_set('co', p.ravel())
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = 420 / len(ob.data.polygons)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    me = ob.data
    q = np.array([v.co[:] for v in me.vertices])
    no = np.array([v.normal[:] for v in me.vertices])
    shade = 0.30 + 0.07 * vnoise(q * 2.3, seed + 5) + 0.05 * vnoise(q * 7, seed + 6) + 0.05 * no[:, 2]
    shade *= 0.62 + 0.38 * np.clip((q[:, 2] - q[:, 2].min()) / 0.5, 0, 1)          # 地面ぎわは暗い
    moss = np.clip((no[:, 2] - 0.55) * 2 + vnoise(q * 1.7, seed + 9) * 0.9 - 0.35, 0, 1)[:, None] * 0.6
    col = np.stack([shade * 1.05, shade, shade * 0.90], 1) * (1 - moss) + np.array([0.15, 0.20, 0.08]) * moss
    c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    c.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).astype(np.float32).ravel())
    finish_colored(ob, material)


def island(name, seed, peaks, material):
    """島：なだらかな稜線と谷、海ぎわの岩、木の茂み。半径 1、高さは peaks で決める（z 0 が海面）"""
    rings, cols = 34, 120
    verts, faces = [(0.0, 0.0)], []
    for j in range(1, rings + 1):
        for i in range(cols):
            a = i / cols * math.tau
            rr = (j / rings) ** 0.85 * 1.12
            verts.append((math.cos(a) * rr, math.sin(a) * rr))
    xy = np.array(verts)
    p3 = np.concatenate([xy, np.zeros((len(xy), 1))], 1)
    ang = np.arctan2(xy[:, 1], xy[:, 0])
    rr = np.hypot(xy[:, 0], xy[:, 1])
    coast = 0.86 + 0.09 * np.sin(ang * 2 + seed) + 0.06 * np.sin(ang * 5 + seed * 1.7) + 0.04 * np.sin(ang * 11 + seed * 0.6)
    land = np.clip((coast - rr) / 0.16, -0.6, 1)
    z = np.zeros(len(xy))
    for px, py, ph, pr in peaks:
        z = np.maximum(z, ph * np.exp(-(((xy[:, 0] - px) ** 2 + (xy[:, 1] - py) ** 2) / pr ** 2)))
    fold = 1 - np.abs(vnoise(p3 * 3.1 + seed, seed))          # 谷と尾根
    z = z * (0.70 + 0.42 * fold) + 0.045 + 0.02 * vnoise(p3 * 9, seed + 2) + 0.028 * np.clip(vnoise(p3 * 17, seed + 3), 0, 1)
    z = np.where(land > 0, z * np.minimum(1, land * 1.6) ** 0.55, land * 0.12)
    co = [(x, y, h) for (x, y), h in zip(verts, z)]
    faces += [(0, 1 + i, 1 + (i + 1) % cols) for i in range(cols)]
    for j in range(rings - 1):
        for i in range(cols):
            a, b = 1 + j * cols + i, 1 + j * cols + (i + 1) % cols
            faces.append((a, a + cols, b + cols, b))
    me = bpy.data.meshes.new(name)
    me.from_pydata(co, [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    no = np.array([v.normal[:] for v in me.vertices])
    q = np.array(co)
    wood = 0.5 + 0.5 * vnoise(q * 14, seed + 4)
    green = np.stack([0.060 + 0.055 * wood, 0.125 + 0.085 * wood, 0.045 + 0.03 * wood], 1) * (0.75 + 0.35 * fold)[:, None]
    stone = np.array([0.30, 0.26, 0.21]) * (0.75 + 0.35 * wood)[:, None]
    bare = np.clip(np.maximum((0.062 - q[:, 2]) / 0.03, (0.62 - no[:, 2]) / 0.12), 0, 1)[:, None]
    col = green * (1 - bare) + stone * bare
    c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    c.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).astype(np.float32).ravel())
    finish_colored(ob, material)


# --- 組み立て ----------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
image = make_texture()


def material(name, textured):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = 0.95
    if textured:
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    else:
        attr = nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Color'
        links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


LEAF, BARK, STONE = material('NatureLeaf', True), material('NatureBark', False), material('NatureStone', False)

broadleaf('BroadA', 6.6, 1.5, 10, 32, 1.02, ('broadA', 'broadB'), LEAF, BARK)
broadleaf('BroadB', 7.4, 1.3, 11, 30, 0.98, ('broadB', 'broadA'), LEAF, BARK)
broadleaf('RoundFar', 6.0, 1.4, 6, 17, 1.4, ('broadB',), LEAF, BARK)
conifer('ConiferA', 8.0, 1.75, 10, LEAF, BARK, 0.42)
conifer('ConiferB', 9.0, 1.45, 12, LEAF, BARK, 0.26)
conifer('ConiferC', 6.5, 2.0, 8, LEAF, BARK, 0.52)
hedge('Hedge', [((-0.55, 0.05, 0.55), 0.62), ((0.5, -0.08, 0.6), 0.64), ((0.0, 0.0, 0.85), 0.52)], 27, 0.56, ('broadB',), LEAF)
hedge('Shrub', [((-0.04, 0, 0.30), 0.36), ((0.30, 0.12, 0.22), 0.27), ((-0.16, -0.27, 0.19), 0.24)], 19, 0.37, ('broadB', 'broadA'), LEAF)
flowers(LEAF)
for i, (seed, squash) in enumerate([(11, (1, 0.8, 0.62)), (23, (0.85, 1, 0.8)), (37, (1.15, 0.75, 0.5)), (41, (0.8, 0.8, 1.05)), (59, (1, 0.95, 0.42))]):
    rock(f'Rock{i + 1}', seed, squash, STONE)
island('Island1', 2, [(0.05, 0.0, 0.46, 0.36), (-0.42, 0.12, 0.26, 0.26), (0.42, -0.15, 0.20, 0.22)], STONE)
island('Island2', 7, [(-0.18, 0.05, 0.42, 0.30), (0.28, 0.0, 0.34, 0.28), (0.58, 0.18, 0.16, 0.18), (-0.55, -0.1, 0.18, 0.2)], STONE)
island('Island3', 13, [(0.1, 0.05, 0.36, 0.42), (-0.45, -0.05, 0.2, 0.25)], STONE)

# 確かめ用の絵
if os.environ.get('PREVIEW'):
    x = 0
    for ob in sorted(bpy.context.collection.objects, key=lambda o: o.name):
        if ob.name.endswith('_leaf') or ob.name.startswith(('Rock', 'Island')):
            ob.location.x = x
            bark = bpy.data.objects.get(ob.name.replace('_leaf', '_bark'))
            if bark and bark is not ob:
                bark.location.x = x
            x += 5
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'nature.blend'), compress=True)
for ob in bpy.context.collection.objects:
    ob.location = (0, 0, 0)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_image_format='WEBP', export_image_quality=82,
                          export_animations=False, export_cameras=False, export_lights=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True)
print('書き出し', OUT, os.path.getsize(OUT) // 1024, 'KB')
