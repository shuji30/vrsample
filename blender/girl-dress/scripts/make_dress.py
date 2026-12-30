# 6 人目の女の子（深い紫のロングドレス）の服。girl-dress.blend を開いた Blender の中で流す。
#   土台：完成した models/girl-onepiece.vrm を読み込んだもの（X_Skirt・X_Dress・X_Body・X_Belt・X_Shoes）
#   1) スカートを足首まで伸ばし、ひざから下は脛の骨にも付ける  2) 肌を写して、鎖骨の下から手首までのレースの身ごろと袖を作る  3) 色
#   スカートを伸ばすのは 1 回だけ（"dress_done" の印で止める）。袖と色は何度流してもよい
import bpy, bmesh, numpy as np
D = bpy.data.objects; arm = D['Armature']; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
HEM, TOP = .072, 1.0                                                            # すその高さ、伸ばし始める高さ（m）
WRIST, UNDER = .552, 1.235                                                      # 袖口の位置（横）、身ごろの下の端（ドレスに隠れる高さ）
MINI, SHORTS = .665, .735                                                       # ミニ丈のすその高さ（ひざは .498）と、下にはく短いパンツのすその高さ
VZ, VS = 1.290, 1.05                                                            # カシュクールの V の下の端（胸骨の上。これより深くしない）と、肩へ上がる傾き
NECK, SLOPE = 1.342, .36                                                        # 襟ぐり：まん中の高さと、肩へ上がる傾き


def skirt():
    o = D['X_Skirt']; me = o.data
    if o.get("dress_done"): return
    co = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3).astype(float); lo = co[:, 2].min(); k = (TOP-HEM)/(TOP-lo); z = co[:, 2].copy(); d = np.maximum(TOP-z, 0)
    co[:, 2] = z+d-d*k; t = d/(TOP-lo); co[:, 0] *= 1-.14*ss(t); co[:, 1] = -.035+(co[:, 1]+.035)*(1-.14*ss(t)); me.vertices.foreach_set('co', co.astype(np.float32).ravel())
    vg = o.vertex_groups; ix = {g.name: g.index for g in vg}
    for v in me.vertices:                                                       # ひざより下：腿の重みを、少しずつ同じ側の脛へ移す
        f = float(ss((.60-v.co.z)/.22))
        if f <= 0: continue
        w = {g.group: g.weight for g in v.groups}
        for s in ("left", "right"):
            a = w.get(ix[s+"UpperLeg"], 0)
            if a: vg[s+"UpperLeg"].add([v.index], a*(1-f), 'REPLACE'); vg[s+"LowerLeg"].add([v.index], w.get(ix[s+"LowerLeg"], 0)+a*f, 'REPLACE')
    me.update(); o["dress_done"] = 1; print("skirt hem", round(float(co[:, 2].min()), 3))


def skirt_weights():
    """スカートの重み。すそまで腰の骨に付いていると、座ったときに布だけ遅れて脚が突き抜けるので、腰の分は腿の上のほうで 0 にし、あとは脚と同じように腿と脛へ付ける"""
    o = D['X_Skirt']; me = o.data; vg = o.vertex_groups; ix = {g.name: g.index for g in vg}; N = ("leftUpperLeg", "leftLowerLeg", "rightUpperLeg", "rightLowerLeg", "hips")
    for v in me.vertices:
        w = {g.group: g.weight for g in v.groups}; l, r = (w.get(ix[N[k]], 0)+w.get(ix[N[k+1]], 0) for k in (0, 2)); q = l/max(l+r, 1e-6); h = .28*float(ss((v.co.z-.70)/.20)); f = float(ss((.565-v.co.z)/.15))
        for n, x in zip(N, (q*(1-f)*(1-h), q*f*(1-h), (1-q)*(1-f)*(1-h), (1-q)*f*(1-h), h)): vg[n].add([v.index], x, 'REPLACE')
    me.update()


def mini():
    """長いスカートを写して、ひざ上で切る。長い形はメッシュ "SkirtLong" に残しておき、毎回そこから切り直す"""
    o = D['X_Skirt']; src = bpy.data.meshes.get("SkirtLong")
    if src is None: src = o.data.copy(); src.name = "SkirtLong"; src.use_fake_user = True
    old = o.data; me = src.copy(); me.name = 'X_Skirt'; o.data = me
    if old.users == 0: bpy.data.meshes.remove(old)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, MINI), plane_no=(0, 0, 1), clear_inner=True)
    for v in bm.verts: g = float(ss((1.02-v.co.z)/.10)); h = float(ss((.90-v.co.z)/.24)); v.co.x *= 1-.09*g-.03*h; v.co.y = -.045+(v.co.y+.045)*(1-(.14*g+.06*h)*(1 if v.co.y < -.045 else 0))        # 腰まわりのふくらみと、すその広がりを抑える
    for v in bm.verts: q = .11*float(np.exp(-((v.co.z-1.0)/.030)**2)); v.co.x *= 1-q; v.co.y = -.045+(v.co.y+.045)*(1-q*(1 if v.co.y < -.045 else .4))        # ベルトの下の段を、なだらかに
    bm.to_mesh(me); bm.free(); me.update(); print("mini", len(me.vertices), "verts, hem", round(min(v.co.z for v in me.vertices), 3))


def shorts():
    """スカートの下にはく、透けない短いパンツ。肌を写して少し外へふくらませる（座っても寝ても、中が見えないように）"""
    if 'X_Shorts' in D: bpy.data.objects.remove(D['X_Shorts'], do_unlink=True)
    src = D['X_Body']; o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = 'X_Shorts'; bpy.context.scene.collection.objects.link(o); o.shape_key_clear(); me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not SHORTS-.05 < f.calc_center_median().z < 1.06 or abs(f.calc_center_median().x) > .25], context='FACES'); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, SHORTS), plane_no=(0, 0, 1), clear_inner=True); bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, 1.03), plane_no=(0, 0, 1), clear_outer=True); bm.normal_update()
    for v in bm.verts: v.co += v.normal*.0045
    bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(mat('X_ShortsPurple', (.022, .005, .042), .80))
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    for a in list(me.attributes):
        if a.name.startswith('org'): me.attributes.remove(a)
    print("shorts", len(me.vertices), "verts", len(me.polygons), "faces")


def lace_image(n=1024):
    """紫のレース：細かい網の上に、花と葉のもよう。白い所ほど布が濃い（透けない）"""
    y, x = np.mgrid[0:n, 0:n]/n; a = np.zeros((n, n)); g = np.random.default_rng(4)
    net = np.maximum(np.abs(np.sin(np.pi*40*(x+y))), np.abs(np.sin(np.pi*40*(x-y)))); a = .62+.20*ss((net-.90)/.08)
    for cx, cy, r, ph in ((.25, .25, .150, 0), (.75, .75, .150, .5), (.75, .25, .095, .2), (.25, .75, .095, .8)):
        dx, dy = (x-cx+.5) % 1-.5, (y-cy+.5) % 1-.5; q = np.hypot(dx, dy)/r; t = np.arctan2(dy, dx)+ph
        pet = .74+.26*np.cos(6*t); a = np.maximum(a, .97*(1-ss((q-pet)/.05))*(1-.35*np.exp(-((q-.62*pet)/.06)**2))); a = np.where(np.abs(q-.20) < .04, .62, a)
        for k in range(6):
            u = t-k*np.pi/3-np.pi/6; lx, ly = q*np.cos(u)-1.22, q*np.sin(u); a = np.maximum(a, .93*(1-ss((np.hypot(lx/.30, ly/.12)-1)/.18)))
    c = np.empty((n, n, 4), np.float32); s = (.55+.45*a)[..., None]; c[..., :3] = np.array((.200, .050, .300))*s; c[..., 3] = np.clip(a, 0, 1)
    im = bpy.data.images.get("DressLace") or bpy.data.images.new("DressLace", n, n, alpha=True); im.pixels.foreach_set(c.ravel()); im.update(); im.pack(); return im


def mat(nm, color, rough, img=None, metal=0.0, sheen=0.0):
    m = bpy.data.materials.get(nm) or bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs['Surface'])
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if img:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha']); m.surface_render_method = 'BLENDED'
    m.use_backface_culling = False; return m


def sleeves():
    if 'X_Sleeve' in D: bpy.data.objects.remove(D['X_Sleeve'], do_unlink=True)
    src = D['X_Body']; o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = 'X_Sleeve'; bpy.context.scene.collection.objects.link(o); o.shape_key_clear(); me = o.data; skin = [m.name for m in me.materials].index('X_Skin')
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != skin or f.calc_center_median().z < 1.20 or abs(f.calc_center_median().x) > .60 or (f.calc_center_median().z > 1.43)], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    def cut(p, n): bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=p, plane_no=n)
    for s in (1, -1): cut((s*WRIST, 0, 0), (1, 0, 0)); cut((0, 0, NECK), (-s*SLOPE, 0, 1))
    cut((0, 0, UNDER), (0, 0, 1))
    kill = []
    for f in bm.faces:
        c = f.calc_center_median(); x = abs(c.x)
        if c.y < -.040 and x < .15 and c.z > VZ+VS*x-.012: kill.append(f); continue                                 # V の内側にはレースを残さない
        if x > WRIST or (x < .22 and c.z < UNDER) or (x < .16 and c.z > NECK+SLOPE*x): kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.normal_update()
    for v in bm.verts: v.co += v.normal*(.0032+.0035*float(ss((abs(v.co.x)-.40)/.14)))                    # 袖口へ向けて、わずかにゆったり
    bm.to_mesh(me); bm.free()
    me.materials.clear(); me.materials.append(mat('X_Lace', (.25, .07, .34), .62, lace_image()))
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = .42; bpy.context.view_layer.objects.active = o; w = bpy.context.window_manager.windows[0]
    with bpy.context.temp_override(window=w, screen=w.screen, object=o, active_object=o): bpy.ops.object.modifier_move_to_index(modifier='dec', index=0); bpy.ops.object.modifier_apply(modifier='dec')
    uv = me.uv_layers.active.data; ay, az, S = -.044, 1.331, .135
    for p in me.polygons:
        cc = p.center; a0 = np.arctan2(cc.y-ay, cc.z-az)
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; a = np.arctan2(c.y-ay, c.z-az); a += 2*np.pi*round((a0-a)/(2*np.pi)); uv[li].uv = (c.x/S, a*2/(2*np.pi))
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    print("sleeve", len(me.vertices), "verts", len(me.polygons), "tris")


def near_weights(o, src):
    """o の点に、src の面のいちばん近い所の重みを写す"""
    from mathutils.kdtree import KDTree
    P = [(s, v) for s in src for v in s.data.vertices]; kd = KDTree(len(P)); [kd.insert(v.co, i) for i, (s, v) in enumerate(P)]; kd.balance(); nm = {s.name: [g.name for g in s.vertex_groups] for s in src}
    for v in o.data.vertices:
        w = {}; h = kd.find_n(v.co, 4); tot = sum(1/(q[2]+1e-4) for q in h)
        for _, i, dist in h:
            for g in P[i][1].groups: n = nm[P[i][0].name][g.group]; w[n] = w.get(n, 0)+g.weight/(dist+1e-4)/tot
        for n, x in sorted(w.items(), key=lambda t: -t[1])[:4]: (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([v.index], x, 'REPLACE')
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm; o.parent = arm


def new(nm, vs, fs, m):
    if nm in D: bpy.data.objects.remove(D[nm], do_unlink=True)
    me = bpy.data.meshes.new(nm); me.from_pydata([tuple(map(float, v)) for v in vs], [], fs); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o); me.materials.append(m); me.uv_layers.new(name='UVMap')
    for p in me.polygons: p.use_smooth = True
    return o


def bodice():
    """カシュクールの身ごろ。肩と背中は肌を写し、前は胸の面に沿う布を 2 枚重ねて、ななめのひだを付ける"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    if 'X_Bodice' in D: bpy.data.objects.remove(D['X_Bodice'], do_unlink=True)
    src = D['X_Body']; satin = bpy.data.materials['X_Satin']; o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = 'X_Bodice'; bpy.context.scene.collection.objects.link(o); o.shape_key_clear(); me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not 1.24 < f.calc_center_median().z < 1.42 or abs(f.calc_center_median().x) > .19], context='FACES'); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    def cut(p, n, sel=lambda f: True):
        fs = [f for f in bm.faces if sel(f)]; g = set(fs) | {e for f in fs for e in f.edges} | {v for f in fs for v in f.verts}; bmesh.ops.bisect_plane(bm, geom=list(g), plane_co=p, plane_no=n)
    front = lambda f: f.calc_center_median().y < -.040
    for s in (1, -1): cut((0, 0, VZ), (-s*VS, 0, 1), front); cut((0, 0, NECK), (-s*SLOPE, 0, 1), lambda f: not front(f)); cut((s*.150, 0, 0), (1, 0, 0))
    kill = [f for f in bm.faces for c in (f.calc_center_median(),) if abs(c.x) > .150 or c.z > ((VZ+VS*abs(c.x)) if front(f) else (NECK+SLOPE*abs(c.x)))]; bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.normal_update()
    for v in bm.verts: v.co += v.normal*.0058
    bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(satin)
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    for a in list(me.attributes):
        if a.name.startswith('org'): me.attributes.remove(a)
    tr = [BVHTree.FromPolygons([v.co for v in D[n].data.vertices], [tuple(f.vertices) for f in D[n].data.polygons]) for n in ('X_Dress', 'X_Body')]
    R, N = 96, 30; zs = np.linspace(1.070, 1.352, R); X = np.zeros((R, 2*N+1)); Y = np.zeros_like(X)
    for i, z in enumerate(zs):
        xi = max((z-VZ)/VS, 0); xl = .124+.024*float(ss((z-1.27)/.05)) if z > 1.2 else .124-.022*float(ss((1.2-z)/.09)); h = xi+(xl-xi)*np.linspace(0, 1, N+1); X[i] = np.r_[-h[::-1], h[1:]]
        for j, x in enumerate(X[i]):
            q = [t.ray_cast(Vector((x, -.6, z)), Vector((0, 1, 0)))[0] for t in tr]; q = [p.y for p in q if p and p.y < .0]; Y[i, j] = min(q) if q else np.nan
    for i in range(R):
        k = np.isfinite(Y[i]); Y[i] = np.interp(X[i], X[i][k], Y[i][k])
    for _ in range(14): Z = np.pad(Y, 1, mode='edge'); Y = np.minimum(Y, .5*Y+.125*(Z[:-2, 1:-1]+Z[2:, 1:-1]+Z[1:-1, :-2]+Z[1:-1, 2:]))                       # 面をならす（外へだけ）
    zz = zs[:, None]*np.ones_like(X); nrm = np.hypot(1, .80); la = (zz-(VZ+np.where(X > 0, VS*X, .80*X)))/nrm; lb = (zz-(VZ+np.where(X < 0, -VS*X, -.80*X)))/nrm; A = 1-ss((la+.0005)/.003)     # la <= 0：上に重なる布（本人の左肩から右の腰へ）
    pleat = lambda t: .0014*(np.abs(np.sin(np.pi*np.maximum(-t, 0)/.017))**.6); off = .0045+A*(.0034+pleat(la))+(1-A)*pleat(lb); ed = np.minimum(np.abs(np.abs(X)-np.abs(X[:, -1:])), .02)/.02; low = 1-ss((zz-1.27)/.04); off = off*(1-low*(1-ss(ed)))-.004*low*(1-ss(ed*2)); off = np.where(zz > 1.335, off*(1-ss((zz-1.335)/.017))+.0035*ss((zz-1.335)/.017), off)
    off = off*ss((zz-1.078)/.03)-.003*(1-ss((zz-1.078)/.03))                     # 下の端はベルトの下へ入れる
    vs = np.stack([X, Y-off, zz], -1).reshape(-1, 3); W = 2*N+1; fs = []
    for i in range(R-1):
        for j in range(W-1):
            if zs[i] >= VZ and j in (N-1, N) and False: continue
            fs.append((i*W+j, i*W+j+1, (i+1)*W+j+1, (i+1)*W+j))
    # V より上の段は、左右の布のあいだ（胸元）が空く。まん中の点を右の布の端に使い、左の布の端は別に置く
    vs = vs.tolist(); up = [i for i in range(R) if zs[i] > VZ]; dup = {}
    for i in up: a = i*W+N; dup[i] = len(vs); x = (zs[i]-VZ)/VS; vs.append([-x, vs[a][1], vs[a][2]]); vs[a][0] = x
    out = []
    for f in fs:
        i, j = divmod(f[0], W)
        if j == N-1: f = (f[0], dup.get(i, f[1]), dup.get(i+1, f[2]), f[3])
        out.append(f)
    w = new('X_Wrap', vs, out, satin); near_weights(w, [D['X_Dress'], D['X_Body']]); print("wrap", len(vs), "verts", len(out)*2, "tris")


def necklace():
    """細い金のネックレス（鎖骨の上）と、小さな飾り"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    b = D['X_Body'].data; t = BVHTree.FromPolygons([v.co for v in b.vertices], [tuple(f.vertices) for f in b.polygons]); P = []
    for k in range(144):
        f = 2*np.pi*k/144; z = 1.392-.044*((1+np.cos(f))/2)**2; c = Vector((0, -.045, z)); u = Vector((np.sin(f), -np.cos(f), 0)); h = t.ray_cast(c, u)[0]; P.append(np.array((h or c+u*.055)+u*.0016))
    P = np.array(P)
    for _ in range(6): P = .5*P+.25*(np.roll(P, 1, 0)+np.roll(P, -1, 0))
    vs, fs = [], []; n = len(P); S = 6
    for k in range(n):
        T = P[(k+1) % n]-P[k-1]; T /= np.linalg.norm(T); u = np.cross(T, (0, 0, 1)); u /= np.linalg.norm(u); v = np.cross(T, u); r = .00125 if k % 2 else .00075
        for j in range(S): a = 2*np.pi*j/S; vs.append(P[k]+r*(np.cos(a)*u+np.sin(a)*v)); fs.append((k*S+j, k*S+(j+1) % S, ((k+1) % n)*S+(j+1) % S, ((k+1) % n)*S+j))
    c = P[0]+np.array((0, -.0012, -.0065)); b0 = len(vs)                                                        # しずく形の飾り
    for i in range(7):
        g = np.pi*i/6
        for j in range(10): a = 2*np.pi*j/10; r = .0030*np.sin(g)*(1-.45*np.cos(g)*(np.cos(g) > 0)); vs.append(c+np.array((r*np.cos(a), .55*r*np.sin(a), .0055*np.cos(g))))
    for i in range(6):
        for j in range(10): fs.append((b0+i*10+j, b0+i*10+(j+1) % 10, b0+(i+1)*10+(j+1) % 10, b0+(i+1)*10+j))
    o = new('X_Necklace', vs, fs, mat('X_Gold', (.80, .52, .18), .28, metal=.75)); near_weights(o, [D['X_Body']])


def colors():
    satin = mat('X_Satin', (.046, .009, .088), .47)
    for n in ('X_Skirt', 'X_Dress'): D[n].data.materials.clear(); D[n].data.materials.append(satin)
    D['X_Inner'].data.materials.clear(); D['X_Inner'].data.materials.append(mat('X_InnerPurple', (.030, .006, .058), .75))        # 腰を曲げたときに、ベルトの下から白くのぞかないように
    D['X_Belt'].data.materials.clear(); D['X_Belt'].data.materials.append(mat('X_BeltBlack', (.010, .009, .013), .30))
    for i, m in enumerate(D['X_Shoes'].data.materials): D['X_Shoes'].data.materials[i] = mat('X_ShoeBlack', (.010, .009, .012), .28)


skirt(); mini(); skirt_weights(); sleeves(); shorts(); colors(); bodice(); necklace()
