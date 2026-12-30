# 動物（馬・犬）を作るときの共通の道具。make_horse.py などが exec で読む。
# 座標は three.js と同じ（+X が動物の左・+Y が上・+Z が前）で書き、Blender へ入れるときに向きを変える。
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

CONV = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))      # three.js → Blender
def B(p): return Vector((p[0], -p[2], p[1]))
def T(p): return Vector((p[0], p[2], -p[1]))
def lin(h):
    c = [((h >> s) & 255)/255 for s in (16, 8, 0)]
    return np.array([x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4 for x in c])
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

class Lump:
    """だ円体を重ねて形を作る"""
    def __init__(self): self.v = []; self.f = []; self.n = 0
    @staticmethod
    def ball(seg, cache={}):
        if seg not in cache:
            ring = seg*3//5; q = np.pi*np.arange(1, ring)/ring; a = 2*np.pi*np.arange(seg)/seg
            v = [(0, 0, 1)]+[(math.sin(x)*math.cos(y), math.sin(x)*math.sin(y), math.cos(x)) for x in q for y in a]+[(0, 0, -1)]
            f = [(0, 1+k, 1+(k+1) % seg) for k in range(seg)]; last = len(v)-1; base = last-seg
            for r in range(ring-2):
                for k in range(seg): i, j = 1+r*seg+k, 1+r*seg+(k+1) % seg; f += [(i, i+seg, j+seg), (i, j+seg, j)]
            f += [(last, base+(k+1) % seg, base+k) for k in range(seg)]; cache[seg] = (np.array(v, float), np.array(f))
        return cache[seg]
    def e(self, c, r, rot=(0, 0, 0), seg=20):
        if isinstance(r, (int, float)): r = (r, r, r)
        M = CONV @ Matrix.Translation(Vector(c)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*r, 1))
        v, f = self.ball(seg); M = np.array(M); self.v.append(v@M[:3, :3].T+M[:3, 3]); self.f.append(f+self.n); self.n += len(v)
    def mesh(self, name):
        me = bpy.data.meshes.new(name); me.from_pydata(np.concatenate(self.v), [], np.concatenate(self.f)); me.update(); return me
    def pair(self, c, r, rot=(0, 0, 0)):
        for s in (1, -1): self.e((s*c[0], c[1], c[2]), r, (rot[0], s*rot[1], s*rot[2]))
    def sweep(self, pts, n=6, rot=(0, 0, 0)):
        """pts … [(中心, 半径), …]。あいだをなめらかにつなぐ"""
        full = lambda r: np.array((r, r, r) if isinstance(r, (int, float)) else r, float)
        for (a, ra), (b, rb) in zip(pts, pts[1:]):
            for i in range(n+1):
                t = i/n; self.e(Vector(a).lerp(Vector(b), t), tuple(full(ra)*(1-t)+full(rb)*t), rot, 14)
    def both(self, pts, n=6, rot=(0, 0, 0)):
        for s in (1, -1): self.sweep([((s*c[0], c[1], c[2]), r) for c, r in pts], n, (rot[0], s*rot[1], s*rot[2]))

def coords(me):
    n = len(me.vertices); a = np.zeros(n*3); me.vertices.foreach_get("co", a); a = a.reshape(n, 3)
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def normals(me):
    n = len(me.vertices); a = np.zeros(n*3); me.vertices.foreach_get("normal", a); a = a.reshape(n, 3)
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def set_coords(me, p):
    me.vertices.foreach_set("co", np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).ravel()); me.update()

def smooth(me, iterations, keep=None, lam=0.5, mu=-0.52):
    """細らせずにならす（Taubin）。keep（0〜1）は、ならさない度合い"""
    n = len(me.vertices); ed = np.zeros(len(me.edges)*2, int); me.edges.foreach_get("vertices", ed); ed = ed.reshape(-1, 2)
    deg = np.maximum(np.bincount(ed.ravel(), minlength=n), 1)[:, None]
    p = coords(me); w = 1.0 if keep is None else (1-keep)[:, None]
    for _ in range(iterations):
        for k in (lam, mu):
            s = np.zeros_like(p)
            for a in range(3): s[:, a] = np.bincount(ed[:, 0], p[ed[:, 1], a], n)+np.bincount(ed[:, 1], p[ed[:, 0], a], n)
            p = p+(s/deg-p)*k*w
    set_coords(me, p)

class Animal:
    def __init__(self, name):
        self.name = name; self.parts = []
        for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
        self.col = bpy.context.scene.collection
    def select(self, *obs):
        for o in bpy.data.objects: o.select_set(False)
        for o in obs: o.select_set(True)
        bpy.context.view_layer.objects.active = obs[-1]
    def material(self, name, rough=0.6, color=None, metal=0.0):
        """color がなければ頂点の色（Col）"""
        mt = bpy.data.materials.get(name) or bpy.data.materials.new(name); mt.use_nodes = True; nt = mt.node_tree
        b = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED"); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
        if color is None:
            a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = "Col"; nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
        else: b.inputs["Base Color"].default_value = (*lin(color), 1)
        return mt
    def body(self, lump, voxel, iterations, faces, sculpt=None):
        me = lump.mesh(self.name+"Body")
        o = bpy.data.objects.new(self.name+"Body", me); self.col.objects.link(o); self.select(o)
        md = o.modifiers.new("Remesh", 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = voxel; bpy.ops.object.modifier_apply(modifier=md.name)
        smooth(o.data, iterations)
        if sculpt: sculpt(o.data)
        md = o.modifiers.new("Decimate", 'DECIMATE'); md.ratio = min(1.0, faces/max(1, len(o.data.polygons)*2)); bpy.ops.object.modifier_apply(modifier=md.name)
        # いちばん大きい 1 かたまりだけを残し、つぶれた面を取り除く（残ると、細い線になって見える）
        bm = bmesh.new(); bm.from_mesh(o.data); left = set(bm.verts); best = []
        while left:
            st = [left.pop()]; grp = []
            while st:
                v = st.pop(); grp.append(v)
                for e in v.link_edges:
                    w = e.other_vert(v)
                    if w in left: left.discard(w); st.append(w)
            if len(grp) > len(best): best = grp
        keep = set(best); extra = [v for v in bm.verts if v not in keep]; print('islands removed', len(extra)); bmesh.ops.delete(bm, geom=extra, context='VERTS')
        bmesh.ops.dissolve_degenerate(bm, dist=voxel*0.06, edges=bm.edges[:]); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])     # 表を外へ
        bm.to_mesh(o.data); bm.free(); o.data.validate(); smooth(o.data, 1)
        for p in o.data.polygons: p.use_smooth = True
        self.mesh = o; self.bvh = BVHTree.FromPolygons([v.co for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons])
        print(self.name, "body", len(o.data.vertices), "verts", len(o.data.polygons), "faces")
        return o.data
    def ray(self, o, d):
        """体の表面に当たる点と法線（three.js の座標）"""
        h = self.bvh.ray_cast(B(o), B(d).normalized()); return (T(h[0]), T(h[1])) if h[0] else (None, None)
    def color(self, me, c):
        a = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT'); n = len(me.vertices)
        a.data.foreach_set("color", np.concatenate([np.clip(c, 0, 1), np.ones((n, 1))], 1).ravel()); me.color_attributes.active_color = a; me.color_attributes.render_color_index = 0
    def part(self, name, verts, faces, mat, weights, color=None, uvs=None, normal=None, flat=False):
        """部品。verts は three.js の座標。weights … 骨の名前、または頂点ごとの {骨: 重み}"""
        me = bpy.data.meshes.new(self.name+name); me.from_pydata([B(v) for v in verts], [], faces); me.update()
        for p in me.polygons: p.use_smooth = not flat
        if uvs is not None:
            uv = me.uv_layers.new(name="UV").data
            for l in me.loops: uv[l.index].uv = uvs[l.vertex_index]
        if color is not None: self.color(me, np.array(color))
        if normal is not None: me.normals_split_custom_set_from_vertices([B(n).normalized() for n in normal])
        me.materials.append(mat); o = bpy.data.objects.new(self.name+name, me); self.col.objects.link(o)
        groups = {}
        for i in range(len(verts)):
            for g, w in ({weights: 1.0} if isinstance(weights, str) else weights[i]).items():
                if g not in groups: groups[g] = o.vertex_groups.new(name=g)
                groups[g].add([i], w, 'REPLACE')
        self.parts.append(o); return o
    def eyes(self, x, y, z, r, yaw, pitch, open_, bone, lid, iris, pupil=(0.45, 0.45), tilt=0, seg=28):
        """目玉と、まぶた（アーモンド形に開いた、ひとまわり大きい殻）。yaw … 前から外への向き、open_ … (横, 縦) の開き"""
        ev, ef, ec, lv, lf = [], [], [], [], []
        for s in (1, -1):
            fw = Vector((s*math.sin(yaw)*math.cos(pitch), math.sin(pitch), math.cos(yaw)*math.cos(pitch)))
            right = Vector((0, 1, 0)).cross(fw).normalized(); up = fw.cross(right)
            ct, st = math.cos(s*tilt), math.sin(s*tilt); right, up = right*ct+up*st, up*ct-right*st
            c = Vector((s*x, y, z))
            for verts, faces, R, hole in ((ev, ef, 1.0, False), (lv, lf, 1.10, True)):
                first = len(verts); N = 22; pts = []
                for i in range(N+1):
                    q = math.pi*0.62*(i/N)**0.9
                    for k in range(seg):
                        a = 2*math.pi*k/seg; dx, dy = math.sin(q)*math.cos(a), math.sin(q)*math.sin(a)
                        if hole:
                            # 殻のいちばん内の輪を、開いた形のふちへ合わせる
                            ca, sa = math.cos(a), math.sin(a)
                            edge = 1/math.sqrt((ca/open_[0])**2+(sa/(open_[1]*(1.0 if sa > 0 else 0.8)))**2)*(1-0.18*abs(math.sin(2*a)))
                            q2 = math.asin(min(0.97, edge)); q2 = q2+(math.pi*0.62-q2)*(i/N); dx, dy = math.sin(q2)*ca, math.sin(q2)*sa; dz = math.cos(q2)
                            RR = R+0.05*math.exp(-((i-1.5)/1.8)**2)-(0.07 if i == 0 else 0)
                        else: dz = math.cos(q); RR = R
                        verts.append(c+(right*dx+up*dy+fw*dz)*r*RR)
                        if not hole:
                            d = math.hypot(dx/pupil[0], dy/pupil[1]); w = math.hypot(dx, dy)
                            col = np.array((0.004, 0.004, 0.005)) if d < 1 else iris*(0.55+0.6*min(1, (w-min(pupil))*2.0)) if w < 0.86 else iris*0.25
                            ec.append(col)
                for i in range(N):
                    for k in range(seg):
                        a, b = first+i*seg+k, first+i*seg+(k+1) % seg; faces.append((a, b, b+seg, a+seg))
        self.part("Eyes", ev, ef, self.material(self.name+"Eye", 0.05), bone, color=ec)
        self.part("Lids", lv, lf, self.material(self.name+"Lid", 0.45, lid), bone)
    def rig(self, bones):
        """bones … [(名前, 頭, 尾, 親), …]。体の重みは自動"""
        arm = bpy.data.armatures.new(self.name+"Rig"); rig = bpy.data.objects.new(self.name+"Rig", arm); self.col.objects.link(rig); self.select(rig)
        bpy.ops.object.mode_set(mode='EDIT')
        for n, h, t, p in bones:
            b = arm.edit_bones.new(n); b.head = B(h); b.tail = B(t)
            if p: b.parent = arm.edit_bones[p]
            b.align_roll(Vector((1, 0, 0)).cross((b.tail-b.head).normalized()))
        bpy.ops.object.mode_set(mode='OBJECT'); self.select(self.mesh, rig); bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        print("unweighted", sum(1 for v in self.mesh.data.vertices if sum(g.weight for g in v.groups) < 1e-3))
        for o in self.parts: o.parent = rig; o.modifiers.new("Armature", 'ARMATURE').object = rig
        self.armature = rig
    def export(self, glb, blend):
        import os
        for o in bpy.data.objects: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_animations=False, export_skins=True, export_morph=False, export_extras=False, export_vertex_color='MATERIAL')
        bpy.ops.wm.save_as_mainfile(filepath=blend); print("export", os.path.getsize(glb))

def locks(paths, width, segs, wdir, normal_of, tint, rng, weight_of):
    """毛束（先へ細くなる帯）。paths … 1 本ごとの点の並び"""
    V, F, C, UV, N, W = [], [], [], [], [], []
    for p in paths:
        first = len(V); w = width*rng.uniform(0.7, 1.3); shade = tint*rng.uniform(0.65, 1.25); off = rng.uniform(0, 8)
        for i, q in enumerate(p):
            t = i/(len(p)-1); half = w*0.5*(0.55+0.45*math.sin(math.pi*min(1, t*1.6+0.15)))*(1-0.75*max(0, (t-0.55)/0.45)**1.5)
            d = wdir(q, t)
            for s in (-1, 1): V.append(q+d*half*s); C.append(shade); UV.append((off+(s+1)/2, t)); N.append(normal_of(q, t)); W.append(weight_of(q))
        for i in range(len(p)-1): a = first+i*2; F.append((a, a+1, a+3, a+2))
    return V, F, C, UV, N, W
