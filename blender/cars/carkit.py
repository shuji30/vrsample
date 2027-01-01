# 架空の車を組み立てる道具（build_cabriolet.py・build_gt3.py が使う）。
# 座標はゲームと同じ（+X が左・+Y が上・+Z が前、原点は車の真ん中の地面、m）。Blender の向きへは add が直す。
import bpy, sys, math, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
BLEND = argv[1] if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
TAU = math.tau

# ---- 材質（名前はゲームの carmodel.js が見る：CabHead・CabTail・Mirror・Glass*） ----
MATS = {}
def mat(name, rgb, rough=0.5, metal=0.0, alpha=1.0, emit=None, two=False):
    if name in MATS: bpy.data.materials.remove(MATS[name])   # 車ごとに色を決め直せるように
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 0.35
    if alpha < 1:
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = not two
    m.diffuse_color = (*rgb, alpha)
    MATS[name] = m
mat('Paint', (0.50, 0.012, 0.016), 0.2)
mat('Chrome', (0.83, 0.84, 0.86), 0.12, 1.0)
mat('Alloy', (0.62, 0.63, 0.65), 0.3, 1.0)
mat('Dark', (0.012, 0.012, 0.014), 0.75)
mat('Trim', (0.03, 0.03, 0.034), 0.55)
mat('Leather', (0.36, 0.145, 0.055), 0.48)
mat('LeatherDark', (0.055, 0.032, 0.022), 0.55)
mat('Carpet', (0.07, 0.045, 0.033), 0.95)
mat('Wood', (0.17, 0.062, 0.022), 0.22)
mat('Canvas', (0.018, 0.035, 0.085), 0.9)
mat('Tire', (0.014, 0.014, 0.015), 0.82)
mat('Mirror', (0.8, 0.82, 0.85), 0.05, 1.0)
mat('CabHead', (0.95, 0.93, 0.86), 0.15, 0.0, emit=(1, 0.94, 0.75))
mat('CabTail', (0.5, 0.012, 0.01), 0.15, 0.0, emit=(1, 0.03, 0.02))
mat('Amber', (0.85, 0.25, 0.02), 0.2)
mat('GlassClear', (0.72, 0.84, 0.86), 0.04, 0.0, alpha=0.14, two=True)
mat('GaugeFace', (0.72, 0.68, 0.58), 0.4)

PARTS = {'Body': []}
def add(verts, faces, material, group='Body', smooth=True, flip=False, name=None, keep=True):
    me = bpy.data.meshes.new(name or material)
    me.from_pydata([(v[0], -v[2], v[1]) for v in verts], [], [tuple(reversed(f)) if flip else tuple(f) for f in faces])
    me.materials.append(MATS[material])
    me.validate()
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    o = bpy.data.objects.new(name or material, me)
    scene.collection.objects.link(o)
    if keep: PARTS.setdefault(group, []).append(o)
    return o
def weld(o, d=1e-5, sharp=None):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sharp:
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle() > math.radians(sharp): e.smooth = False
    bm.to_mesh(o.data); bm.free()
    return o

# ---- 形の道具 ----
def curve(table):
    """z → 値（なめらかに、行きすぎずにつなぐ）"""
    t = sorted(table.items()); X = np.array([a for a, _ in t], float); Y = np.array([b for _, b in t], float)
    h = np.diff(X); d = np.diff(Y) / h; m = np.zeros(len(X)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(X) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    def f(x):
        x = min(max(x, X[0]), X[-1]); i = min(int(np.searchsorted(X, x, side='right')) - 1, len(h) - 1); s = (x - X[i]) / h[i]
        return float((1 + 2 * s) * (1 - s) ** 2 * Y[i] + s * (1 - s) ** 2 * h[i] * m[i] + s * s * (3 - 2 * s) * Y[i + 1] + s * s * (s - 1) * h[i] * m[i + 1])
    return f
def grid_faces(nu, nv, closed_v=False):
    return [(i * nv + j, i * nv + (j + 1) % nv, (i + 1) * nv + (j + 1) % nv, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv if closed_v else nv - 1)]
def tube(points, r, material, closed=False, seg=8, group='Body', squash=None, caps=True):
    """点の列に沿った管。squash=(向き, 倍率) でその向きに太く（細く）する"""
    P = [Vector(p) for p in points]; n = len(P); verts = []
    T = [((P[(i + 1) % n] - P[i - 1]) if closed else (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])).normalized() for i in range(n)]
    u = T[0].orthogonal().normalized()
    for i in range(n):
        u = (u - T[i] * u.dot(T[i])).normalized(); v = T[i].cross(u)
        rr = r(i / (n - 1)) if callable(r) else r
        for k in range(seg):
            a = TAU * k / seg; d = (u * math.cos(a) + v * math.sin(a)) * rr
            if squash: q = Vector(squash[0]).normalized(); d += q * d.dot(q) * (squash[1] - 1)
            verts.append(P[i] + d)
    faces = grid_faces(n, seg, True)
    if closed:
        # 始めと終わりの輪のねじれを合わせる
        off = min(range(seg), key=lambda o: (verts[(n - 1) * seg] - verts[o]).length)
        faces += [((n - 1) * seg + j, (n - 1) * seg + (j + 1) % seg, (j + 1 + off) % seg, (j + off) % seg) for j in range(seg)]
    elif caps:
        faces += [tuple(reversed(range(seg))), tuple(range((n - 1) * seg, n * seg))]
    return weld(add(verts, faces, material, group), sharp=50)
def lathe(profile, material, origin, axis=(1, 0, 0), seg=48, group='Body', sharp=35):
    """profile（軸に沿った距離, 半径）を axis のまわりに回す"""
    a = Vector(axis).normalized(); u = a.orthogonal().normalized(); v = a.cross(u); o = Vector(origin)
    verts = [o + a * d + (u * math.cos(TAU * k / seg) + v * math.sin(TAU * k / seg)) * max(r, 1e-6) for d, r in profile for k in range(seg)]
    return weld(add(verts, grid_faces(len(profile), seg, True), material, group), 1e-5, sharp)
def rbox(size, r, material, center=(0, 0, 0), rot=None, n=(4, 4, 4), fn=None, group='Body', arc=3, keep=True):
    """角の丸い箱。fn(p, 面の向き) で形を変えられる。rot は X・Y・Z の角（rad）"""
    H = [s / 2 for s in size]; r = min(r, *[h * 0.999 for h in H]); ax = []
    for h, k in zip(H, n):
        e = [h - r + r * math.tan(math.pi / 4 * i / arc) for i in range(1, arc + 1)]
        ax.append([-t for t in reversed(e)] + list(np.linspace(-(h - r), h - r, k + 1)) + e)
    verts, faces = [], []
    for d in range(3):
        a, b = (d + 1) % 3, (d + 2) % 3
        for s in (-1, 1):
            base = len(verts)
            for ta in ax[a]:
                for tb in ax[b]:
                    p = [0, 0, 0]; p[d], p[a], p[b] = s * H[d], ta, tb
                    q = [min(max(c, -(h - r)), h - r) for c, h in zip(p, H)]
                    e = Vector(p) - Vector(q); e = e.normalized()
                    w = Vector(q) + e * r
                    verts.append(fn(w, e) if fn else w)
            f = grid_faces(len(ax[a]), len(ax[b]))
            faces += [tuple(base + i for i in (reversed(t) if s < 0 else t)) for t in f]
    M = Matrix.Translation(center)
    if rot: M = M @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z')
    return weld(add([M @ Vector(v) for v in verts], faces, material, group, keep=keep), 2e-5)
def rrect(hw, hh, r, k=6):
    """角の丸い四角の輪郭（左回り）"""
    return [(sx * (hw - r) + r * math.cos(a), sy * (hh - r) + r * math.sin(a)) for q, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]) for a in [math.pi / 2 * (q + i / k) for i in range(k + 1)]]
def dense(pts, step=0.03, closed=True):
    out = []; n = len(pts)
    for i in range(n if closed else n - 1):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % n]); m = max(1, int((b - a).length / step))
        out += [a.lerp(b, j / m) for j in range(m)]
    return out if closed else out + [Vector(pts[-1])]

cuts = []
def prism(outline, a, b, axis, material):
    """輪郭 outline を axis の向きに a〜b まで押し出した、くり抜き用の形"""
    f = {'x': lambda p, d: (d, p[1], p[0]), 'y': lambda p, d: (p[0], d, p[1]), 'z': lambda p, d: (p[0], p[1], d)}[axis]; n = len(outline)
    o = weld(add([f(p, a) for p in outline] + [f(p, b) for p in outline], [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], material, smooth=False, keep=False))
    cuts.append(o)

# ---- 車体の面に物を沿わせる ----
REF = None
def set_ref(bv, bf):
    """この先、front・rear・top・side は、この面に当てて場所を決める"""
    global REF
    REF = BVHTree.FromPolygons([Vector(v) for v in bv], bf); return REF
def hit(origin, direction):
    p, n, _, _ = REF.ray_cast(Vector(origin), Vector(direction))
    if p is None: raise RuntimeError(f'車体に当たりません {tuple(origin)}')
    return p, (n if n.dot(Vector(direction)) < 0 else -n)
front = lambda x, y, d=0: (lambda p, n: p + n * d)(*hit((x, y, 4), (0, 0, -1)))
rear = lambda x, y, d=0: (lambda p, n: p + n * d)(*hit((x, y, -4), (0, 0, 1)))
top = lambda x, z, d=0: (lambda p, n: p + n * d)(*hit((x, 3, z), (0, -1, 0)))
side = lambda s, z, y, d=0: (lambda p, n: p + n * d)(*hit((s * 3, y, z), (-s, 0, 0)))

# ---- くり抜き ----
def apply_cuts(body, bv, bf):
    """cuts の形で車体をくり抜き、塗装の面の陰影を、くり抜く前の形から写す"""
    for c in cuts:
        m = body.modifiers.new('cut', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.material_mode = 'TRANSFER'
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(c, do_unlink=True)
    # 塗装の面の陰影は、くり抜く前のなめらかな形から写す（切り口のまわりがでこぼこに光らないように）
    me = body.data
    SM = [Vector() for _ in bv]
    for f in bf:
        if len(f) != 4: continue
        nn = (bv[f[1]] - bv[f[0]]).cross(bv[f[2]] - bv[f[0]]) + (bv[f[2]] - bv[f[0]]).cross(bv[f[3]] - bv[f[0]])
        for i in f: SM[i] += nn
    SM = [n.normalized() for n in SM]
    from mathutils.interpolate import poly_3d_calc
    paint = next(i for i, m in enumerate(me.materials) if m.name == 'Paint')
    normals = [None] * len(me.loops)
    for p in me.polygons:
        for li in p.loop_indices:
            if p.material_index != paint: normals[li] = p.normal.copy(); continue
            v = me.vertices[me.loops[li].vertex_index].co; g = Vector((v.x, v.z, -v.y))
            loc, _, fi, _ = REF.find_nearest(g); f = bf[fi]
            if len(f) > 4: normals[li] = p.normal.copy(); continue
            w = poly_3d_calc([bv[i] for i in f], loc); q = sum((SM[i] * a for i, a in zip(f, w)), Vector()).normalized()
            q = Vector((q.x, -q.z, q.y)); normals[li] = q if q.dot(p.normal) > 0 else -q
    me.normals_split_custom_set(normals)
    cuts.clear()

# ---- 線・飾り ----
def even(points, axis=2, deg=8):
    """左右に続く線を、左右対称のなめらかな曲線に直す（面の細かい段を拾って波打たないように）"""
    X = np.array([p.x for p in points]); Y = np.array([p[axis] for p in points]); A = np.stack([X ** k for k in range(0, deg + 1, 2)], 1); c, *_ = np.linalg.lstsq(A, Y, rcond=None)
    for p, y in zip(points, A @ c): p[axis] = y
    h = sum(p.y for p in points) / len(points)
    for p in points: p.y = h
    return points
def soft(pts, closed=False, k=3):
    """角を丸めた線"""
    pts = [Vector(p) for p in pts]
    for _ in range(k):
        n = len(pts); q = [] if closed else [pts[0]]
        for i in range(n if closed else n - 1):
            a, b = pts[i], pts[(i + 1) % n]; q += [a.lerp(b, 0.25), a.lerp(b, 0.75)]
        pts = q if closed else q + [pts[-1]]
    return pts
def text(body_, size, at, yaw, material, extrude=0.002, pitch=0.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body_; c.size = size; c.extrude = extrude; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 2
    o = bpy.data.objects.new('t', c); scene.collection.objects.link(o)
    me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    M = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, 'Y') @ Matrix.Rotation(pitch, 4, 'X')
    add([M @ v.co for v in me2.vertices], [tuple(p.vertices) for p in me2.polygons], material, smooth=False)
def facing(at, target):
    n = (Vector(target) - Vector(at)).normalized(); r = Vector((0, 1, 0)).cross(n).normalized(); return n, r, n.cross(r)
def plate(at, target, hw, hh, r, material, back, backmat, depth=0.03, k=6):
    """target を向いた鏡と、そのうしろのふた"""
    n, rx, up = facing(at, target); o = Vector(at); out = rrect(hw, hh, r, k); m = len(out)
    add([o + rx * x + up * y for x, y in out], [tuple(range(m))], material, smooth=False)
    R = [(1.06, 0.003), (1.11, 0.0), (1.12, -0.008), (1.05, -depth * 0.6), (0.7, -depth), (0.0, -depth * 1.05)]
    V = [o + rx * x * a * 1.0 + up * y * (a if a < 1 else 1 + (a - 1) * hw / hh * 0.5) + n * d for a, d in [(1.0, 0.0)] + R for x, y in out]
    weld(add(V, grid_faces(len(R) + 1, m, True), backmat), sharp=45)
def extrude(profile, hw, material, bow=0.0, n=16, far=None):
    xs = np.linspace(-hw, hw, n); m = len(profile)
    V = [(x, y, min(z - bow * (x / hw) ** 2, far(x) if far else 9)) for x in xs for z, y in profile]
    return weld(add(V, grid_faces(n, m, True) + [tuple(range(m)), tuple(reversed(range((n - 1) * m, n * m)))], material), sharp=40)
def smooth(pts, k=2):
    for _ in range(k): pts = [q for i in range(len(pts)) for a, b in [(Vector(pts[i]), Vector(pts[(i + 1) % len(pts)]))] for q in (a.lerp(b, 0.25), a.lerp(b, 0.75))]
    return pts

# ---- まとめて書き出す ----
def finish(body, ORIGIN, axis):
    """部品ごとにまとめ、暗がりを焼き、GLB に書き出す"""
    res = {}; total = 0
    for k, objs in PARTS.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        act = body if k == 'Body' else objs[0]
        bpy.context.view_layer.objects.active = act
        bpy.ops.object.join()
        act.name = act.data.name = k
        if k in ORIGIN:
            o = ORIGIN[k]; o = Vector((o.x, -o.z, o.y)); act.data.transform(Matrix.Translation(-o)); act.location = o
        bpy.ops.object.material_slot_remove_unused()
        act.data.calc_loop_triangles(); n = len(act.data.loop_triangles); total += n; res[k] = act
        print('OBJ', k, n, len(act.data.materials))
    res['Steer']['axis'] = list(axis)
    print('TRIS', total)

    # ---- 奥まった所の暗がりを頂点の色に焼く（画像を使わずに、室内やすき間の立体感を出す） ----
    if '--no-ao' not in argv:
        import random
        random.seed(3)
        pts, polys = [], []
        for o in res.values():
            b0 = len(pts); pts += [o.matrix_world.translation * 0 + o.location + v.co for v in o.data.vertices]
            glass = {i for i, m in enumerate(o.data.materials) if m.name.startswith('Glass') and m.name != 'GaugeFace'}
            polys += [tuple(b0 + i for i in p.vertices) for p in o.data.polygons if p.material_index not in glass]
        tree = BVHTree.FromPolygons(pts, polys)
        dirs = []
        for i in range(40):
            y = 1 - 2 * (i + 0.5) / 40; a = i * 2.399963; r = math.sqrt(1 - y * y); dirs.append(Vector((r * math.cos(a), r * math.sin(a), y)))
        for o in res.values():
            me = o.data; nv = len(me.vertices); nor = [v.normal.copy() for v in me.vertices]; ao = np.ones(nv)
            skip = {i for i, m in enumerate(me.materials) if m.name in ('Paint', 'Chrome', 'GlassClear', 'CabHead', 'CabTail', 'Mirror')}; plain = {i for p in me.polygons if p.material_index in skip for i in p.vertices}   # 塗装・金属は、飾りのそばが黒ずんで汚れに見えるので焼かない
            for i, v in enumerate(me.vertices):
                if i in plain: continue
                p = o.location + v.co + nor[i] * 0.004; hitn = tot = 0
                for d in dirs:
                    c = d.dot(nor[i])
                    if c <= 0.05: continue
                    tot += c
                    if tree.ray_cast(p, d, 0.55)[0] is not None: hitn += c
                ao[i] = 1 - 0.62 * (hitn / tot if tot else 0)
            col = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT'); buf = np.ones(nv * 4); buf[0::4] = buf[1::4] = buf[2::4] = ao
            col.data.foreach_set('color', buf.astype(np.float32)); me.color_attributes.active_color = col
    if BLEND: bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_yup=True, export_apply=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    print('GLB', round(os.path.getsize(OUT) / 1e6, 2), 'MB')
