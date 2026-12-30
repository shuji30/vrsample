# ブラウスコーデ：ドレスコーデ（girl-dress.blend）の服と髪を着せ替える。girl-dress.blend か girl-blouse.blend を開いた Blender の中で流す。何度流してもよい
#   白いレース柄のハイネックのノースリーブ（裏地付きで透けない）、グレーのサテンのラップ風ミニ、低い位置のまとめ髪
import bpy, bmesh, os, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
DS = r"C:\Users\shuji\vrsample\blender\girl-dress\scripts\make_dress.py"
exec(open(DS, encoding='utf-8').read().rsplit("\nskirt();", 1)[0])                 # 道具（mat・new・near_weights・cut など）だけ借りる
HEAD = {'__name__': 'head'}; exec(open(DS.replace('make_dress', 'make_head'), encoding='utf-8').read().rsplit("\nhair();", 1)[0], HEAD)
bvh = lambda n: BVHTree.FromPolygons([v.co for v in D[n].data.vertices], [tuple(f.vertices) for f in D[n].data.polygons])
arm_x = lambda z: .1385-.60*(np.asarray(z)-1.29)      # 袖ぐり：わきの下から首の付け根へ斜めに


def lace(n=1024):
    """白いレース：裏地の上に、大きな花びらの模様。全体が不透明"""
    y, x = np.mgrid[0:n, 0:n]/n; h = .25*np.maximum(np.abs(np.sin(np.pi*48*(x+y))), np.abs(np.sin(np.pi*48*(x-y))))**6
    for cx, cy, r, ph in ((.02, .52, .17, .3), (.50, .47, .17, 1.1), (.50, .98, .19, .6), (.98, .02, .16, .1), (.25, .28, .23, 0), (.74, .70, .25, .5), (.76, .22, .20, .2), (.22, .76, .21, .8)):
        dx, dy = (x-cx+.5) % 1-.5, (y-cy+.5) % 1-.5; q = np.hypot(dx, dy)/r; t = np.arctan2(dy, dx)+ph
        for k, s in enumerate((1., .68, .38)): e = s*(.80+.20*np.abs(np.cos(2.5*t+k*.8))); m = 1-ss((q-e)/.04); rim = np.exp(-((q-e+.05)/.035)**2); vein = .10*np.cos(26*t+k)*ss(q/.2); h = h*(1-m)+m*(.50+.40*rim+vein+.08*k)
    h = np.clip(h, 0, 1)[..., None]; c = np.ones((n, n, 4), np.float32); c[..., :3] = np.array((.84, .79, .765))*(1-h)+np.array((.975, .955, .93))*h
    im = bpy.data.images.get("BlouseLace") or bpy.data.images.new("BlouseLace", n, n, alpha=False); im.pixels.foreach_set(c.ravel()); im.update(); im.pack(); return im


def plan_uv(o, S=.150):
    uv = o.data.uv_layers.active.data; L = o.data.loops; V = o.data.vertices; per = 5.                      # 体のまわりを 5 周期で巻く
    for f in o.data.polygons:
        a0 = np.arctan2(f.center.x, -(f.center.y+.045))
        for k in f.loop_indices: c = V[L[k].vertex_index].co; a = np.arctan2(c.x, -(c.y+.045)); a += 2*np.pi*round((a0-a)/(2*np.pi)); uv[k].uv = (a/(2*np.pi)*per, (c.z+.9*float(ss((c.z-1.29)/.04))*(.13-np.hypot(c.x*.7, c.y+.045)))/S)      # 肩から首は面が寝ているので、奥行きも柄の長さに入れる


def blouse():
    for n in ('X_Sleeve', 'X_Bodice', 'X_Wrap', 'X_Necklace', 'X_Flower', 'X_Front', 'X_Collar'):
        if n in D: bpy.data.objects.remove(D[n], do_unlink=True)
    m = mat('X_BlouseLace', (.95, .93, .90), .72, lace())
    for l in list(m.node_tree.links):
        if l.to_socket.name == 'Alpha': m.node_tree.links.remove(l)
    m.surface_render_method = 'DITHERED'; next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value = 1
    D['X_Dress'].data.materials.clear(); D['X_Dress'].data.materials.append(m); plan_uv(D['X_Dress'])
    # 胸元から上：肌を写して、袖ぐりで切る
    def shell(nm, z0, z1, off, wide, mt):
        src = D['X_Body']; o = src.copy(); o.data = src.data.copy(); o.name = o.data.name = nm; bpy.context.scene.collection.objects.link(o); o.shape_key_clear(); me = o.data; bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not z0-.03 < f.calc_center_median().z < z1+.03 or abs(f.calc_center_median().x) > .20], context='FACES'); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        cuts = [((0, 0, z0), (0, 0, 1)), ((0, 0, z1), (0, 0, 1))]
        for p, n in cuts: bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=p, plane_no=n)
        if wide:
            for s in (1, -1): bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(s*.1385, 0, 1.29), plane_no=(s, 0, .60))
        else: bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, -.045, 1.424), plane_no=(0, -.22, 1), clear_outer=True)     # 襟の上の縁：あごに当たらないよう、前を低く
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not z0 < f.calc_center_median().z < z1 or (wide and abs(f.calc_center_median().x) > arm_x(f.calc_center_median().z))], context='FACES')
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2.5e-4); bm.normal_update()      # 切り口のつぶれた面をまとめる（残すと陰影が裏返る）
        for v in bm.verts: v.co += v.normal*off
        bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(mt)
        for p in me.polygons: p.material_index = 0; p.use_smooth = True
        for a in list(me.attributes):
            if a.name.startswith('org'): me.attributes.remove(a)
        return o
    o = shell('X_Bodice', 1.262, 1.405, .0055, True, m); plan_uv(o)
    shell('X_Collar', 1.392, 1.432, .0072, False, mat('X_CollarWhite', (.88, .85, .82), .55))
    # 前：ドレスの上の縁の段を隠す、なめらかな 1 枚
    tr = [bvh(n) for n in ('X_Dress', 'X_Body')]; R, W = 90, 57; zs = np.linspace(1.074, 1.352, R); X, Y = np.zeros((R, W)), np.zeros((R, W))
    for i, z in enumerate(zs):
        xl = min(float(arm_x(z)) if z > 1.26 else 9, .124+.012*float(ss((z-1.2)/.06)) if z > 1.2 else .124-.022*float(ss((1.2-z)/.09))); X[i] = np.linspace(-xl, xl, W)
        for j, x in enumerate(X[i]): q = [t.ray_cast(Vector((x, -.6, z)), Vector((0, 1, 0)))[0] for t in tr]; q = [p.y for p in q if p and p.y < .0]; Y[i, j] = min(q) if q else np.nan
        k = np.isfinite(Y[i]); Y[i] = np.interp(X[i], X[i][k], Y[i][k])
    for _ in range(14): Z = np.pad(Y, 1, mode='edge'); Y = np.minimum(Y, .5*Y+.125*(Z[:-2, 1:-1]+Z[2:, 1:-1]+Z[1:-1, :-2]+Z[1:-1, 2:]))
    zz = zs[:, None]*np.ones_like(X); ed = np.minimum(np.abs(np.abs(X)-np.abs(X[:, -1:])), .02)/.02; off = -.004+.0105*ss(ed*1.6); off = off*ss((zz-1.078)/.03)-.003*(1-ss((zz-1.078)/.03)); off -= (off+.007)*ss((zz-1.322)/.026)
    fs = [(i*W+j, i*W+j+1, (i+1)*W+j+1, (i+1)*W+j) for i in range(R-1) for j in range(W-1)]; o = new('X_Front', np.stack([X, Y-off, zz], -1).reshape(-1, 3), fs, m); near_weights(o, [D['X_Dress'], D['X_Body']]); plan_uv(o)


def wrap_skirt():
    """グレーのサテンのミニ。腰と腿を囲む形から布を作り直し、前で交差する折り重なりを段として付ける"""
    for n in ('X_FoldA', 'X_FoldB'):
        if n in D: bpy.data.objects.remove(D[n], do_unlink=True)
    g = mat('X_GreySatin', (.120, .117, .128), .34); P = np.array([(D[n].data.vertices[e.vertices[0]].co*(1-k)+D[n].data.vertices[e.vertices[1]].co*k)[:] for n in ('X_Shorts', 'X_Body', 'X_Inner', 'X_Dress') for e in D[n].data.edges for k in (0, .33, .67)]); P = P[(P[:, 2] > .60) & (P[:, 2] < 1.075) & (np.abs(P[:, 0]) < .22)]; R, W = 92, 112; zs = np.linspace(MINI, 1.062, R); th = np.linspace(-np.pi, np.pi, 181)[:-1]; ph = np.linspace(-np.pi, np.pi, W+1)[:-1]; C = np.array((0, -.045)); rad = np.zeros((R, W))
    for i, z in enumerate(zs):                                                     # その高さの脚と腰を囲む、へこみの無い輪
        q = P[np.abs(P[:, 2]-z) < .010][:, :2]-C; h = np.array([(q@np.array((np.sin(a), -np.cos(a)))).max() for a in th]); c = np.cos(ph[:, None]-th[None]); rad[i] = np.where(c > .05, h[None]/np.maximum(c, .05), 9).min(1)
    for _ in range(24): Z = np.pad(rad, ((1, 1), (0, 0)), mode='edge'); rad = np.maximum(rad, (Z[:-2]+Z[2:])/2*.5+rad*.5)
    zz = zs[:, None]*np.ones_like(rad); f = ph[None]*np.ones_like(rad); rad = rad+.0045+.0055*ss((1.03-zz)/.08); x = np.sin(f)*rad; fr = ss((1.75-np.abs(f))/.5)      # ゆとり
    for z0, a, dep in ((.930, .30, .0042), (.815, -.42, .0048), (.735, .26, .0036)): e = zz-(z0-a*x); rad = rad+fr*dep*(1-ss((e+.0015)/.0045))+fr*.0016*np.exp(-(e/.0045)**2)
    rad = rad+fr*.0010*np.sin((zz+.35*x)*150)*ss((.98-zz)/.05); vs = np.stack([np.sin(f)*rad, C[1]-np.cos(f)*rad, zz], -1).reshape(-1, 3); fs = [(i*W+j, i*W+(j+1) % W, (i+1)*W+(j+1) % W, (i+1)*W+j) for i in range(R-1) for j in range(W)]
    o = new('X_Skirt', vs, fs, g); near_weights(o, [D['X_Body']]); vg = o.vertex_groups                     # 上の端は胴と同じ重み（座ったときに、ベルトとのあいだが空かない）、下は左右の腿へなめらかに
    for v in o.data.vertices:
        t = float(ss((v.co.z-.815)/.075)); w = {vg[q.group].name: q.weight*t for q in v.groups}; l = float(ss((v.co.x+.055)/.11)); h = .28*float(ss((v.co.z-.70)/.20))
        for n, x in (("leftUpperLeg", l*(1-h)), ("rightUpperLeg", (1-l)*(1-h)), ("hips", h)): w[n] = w.get(n, 0)+x*(1-t)
        top = sorted(w.items(), key=lambda q: -q[1])[:4]; s = sum(x for _, x in top)
        for k in [q.group for q in v.groups]: vg[k].remove([v.index])
        for n, x in top: (vg.get(n) or vg.new(name=n)).add([v.index], x/s, 'REPLACE')
    D['X_Belt'].data.materials.clear(); D['X_Belt'].data.materials.append(g)
    D['X_Shorts'].data.materials[0] = mat('X_ShortsGrey', (.100, .098, .107), .50); D['X_Inner'].data.materials.clear(); D['X_Inner'].data.materials.append(bpy.data.materials['X_ShortsGrey'])


HC = np.array((0, -.055, 1.515)); unit = lambda v: v/np.linalg.norm(v, axis=-1, keepdims=True)      # 頭のまん中


def skull():
    """頭の面を、HC からの距離の表（まわり × 上下）にする。耳は取り除く。返すのは、向き → (耳なし, 耳あり) の距離"""
    me = D['X_Body'].data; b = np.empty(len(me.vertices)*3, np.float32); me.attributes['org'].data.foreach_get('vector', b); t = BVHTree.FromPolygons([Vector(v) for v in b.reshape(-1, 3)], [tuple(f.vertices) for f in me.polygons]); t2 = bvh('X_Body')          # 頭は元の形、首は細くした今の形
    lon, lat = np.linspace(-np.pi, np.pi, 145), np.linspace(-1.25, np.pi/2, 91); S = np.full((91, 145), np.nan); ear = np.zeros_like(S, bool)
    for i, e in enumerate(lat):
        for j, a in enumerate(lon):
            u = np.array((np.sin(a)*np.cos(e), -np.cos(a)*np.cos(e), np.sin(e))); h = (t if e > -.28 else t2).ray_cast(Vector(HC+u*.125), Vector(-u), .125)[0]
            if h: h2 = t2.ray_cast(Vector(HC+u*.125), Vector(-u), .125)[0] or h; k = float(ss((h[2]-1.530)/.035)); S[i, j] = np.linalg.norm(tuck(h)*k+np.array(h2)*(1-k)-HC); q = HC+u*.075; ear[i, j] = 1.10 < abs(np.arctan2(q[0], -(q[1]+.05))) < 2.35 and 1.448 < q[2] < 1.556
    S = np.where(np.isfinite(S), S, np.nanmedian(S)); N = S.copy(); N[ear] = np.mean(S[~ear & (np.abs(lat)[:, None] < .8)])
    def blur(Z): P = np.pad(Z, 1, mode='edge'); P[1:-1, 0], P[1:-1, -1] = Z[:, -2], Z[:, 1]; return .25*(P[:-2, 1:-1]+P[2:, 1:-1]+P[1:-1, :-2]+P[1:-1, 2:])
    for _ in range(500): N[ear] = blur(N)[ear]                                    # 耳の所は、まわりからなめらかに埋める
    for _ in range(4): N = .5*N+.5*blur(N)
    def look(T, u):
        x = (np.arctan2(u[..., 0], -u[..., 1])+np.pi)/(2*np.pi)*144; y = np.clip((np.arcsin(np.clip(u[..., 2], -1, 1))-lat[0])/(lat[1]-lat[0]), 0, 89.999); j, i = np.minimum(x.astype(int), 143), y.astype(int); a, b = x-j, y-i
        return (T[i, j]*(1-a)+T[i, j+1]*a)*(1-b)+(T[i+1, j]*(1-a)+T[i+1, j+1]*a)*b
    cur = bvh('X_Body')
    def near(u):
        """額とこめかみは、今の肌の面へ正確に合わせる（表だけだと、髪が肌に埋もれる所ができる）"""
        r = np.array(look(N, u), float); f = r.reshape(-1); v = np.asarray(u, float).reshape(-1, 3)
        for i in np.flatnonzero(((v[:, 1] < -.25) & (np.abs(v[:, 0]) < .72) & (v[:, 2] > .1)) | (v[:, 1] > .22)):
            h = cur.ray_cast(Vector(HC+v[i]*.125), Vector(-v[i]), .125)[0]
            if h: e = np.linalg.norm(np.array(h)-HC); f[i] = max(f[i], min(e, f[i]+(.004 if v[i, 1] < 0 else .012)))
        return f.reshape(r.shape) if r.ndim else float(f[0])
    return near, lambda u: look(S, u)


def spline(P, t):
    """制御点 P（段, ..., 3）を通るなめらかな線（Catmull-Rom）"""
    n = len(P)-1; x = np.clip(t, 0, 1)*n; i = np.minimum(x.astype(int), n-1); f = x-i; g = lambda k: P[np.clip(k, 0, n)]; f = f.reshape(f.shape+(1,)*(P.ndim-1)); a, b, c, d = g(i-1), g(i), g(i+1), g(i+2)
    return .5*(2*b+(c-a)*f+(2*a-5*b+4*c-d)*f**2+(3*b-a-3*c+d)*f**3)


def strands(nm, W, H, alpha, seed):
    """毛の絵：横が束の幅、縦が根もとから毛先。alpha なら根もとを毛 1 本ずつの長さで消す"""
    g = np.random.default_rng(seed); s = np.zeros(W)
    for k, a in ((1, .10), (3, .16), (9, .16), (31, .12)): n = np.convolve(np.tile(g.normal(0, 1, W), 3), np.ones(k)/k, 'same')[W:2*W]; s += a*n/max(n.std(), 1e-6)
    v = (np.arange(H)+.5)/H; c = np.ones((H, W, 4), np.float32); c[..., :3] = np.clip(np.array(HAIR)*np.exp(s)[None, :, None]*(1+.10*np.sin(v*9+1))[:, None, None], .01, 1)
    if alpha: q = np.convolve(np.tile(g.uniform(0, 1, W), 3), np.ones(3)/3, 'same')[W:2*W]; c[..., 3] = ss((v[:, None]-.002-.040*np.clip((q[None]-q.min())/(q.max()-q.min()), 0, 1)**1.5)/.012)*(v[:, None] < .96)        # 上の端も消す（絵がくり返すので、根もとの縁に細い線が出る）
    im = bpy.data.images.get(nm) or bpy.data.images.new(nm, W, H, alpha=alpha); im.pixels.foreach_set(c.ravel()); im.update(); im.pack(); return im


HAIR = (.215, .155, .130)                                                       # 髪の色：黒に近いこげ茶
# 生えぎわ（本人の左半分。x, y, z。向きだけを使う）：額 → こめかみ → もみあげ → 耳の上 → 耳の後ろ → うなじ
LINE = ((0, -.157, 1.567), (.022, -.155, 1.5595), (.043, -.143, 1.548), (.055, -.124, 1.534), (.0575, -.106, 1.526), (.0575, -.096, 1.520), (.0575, -.089, 1.519), (.0575, -.082, 1.524), (.0575, -.074, 1.526), (.0565, -.071, 1.521), (.0550, -.073, 1.510), (.052, -.073, 1.498), (.046, -.068, 1.486), (.036, -.049, 1.479), (.018, -.031, 1.483), (0, -.029, 1.485))      # 耳の上と後ろは、耳の輪郭の少し内側（耳の縁に隠れて、肌の帯が見えない）
EAR = (-.075, 1.506, .0130, .0265)                                              # 耳：中心の y・z、半径の y・z。髪はここに掛けない


def around_ear(p):
    """耳を横切る毛の流れを、耳の上へ回す"""
    q = np.array(p, float); dy = q[..., 1]-EAR[0]-.001; dy = np.abs(dy)/np.where(dy > 0, .012, .020); lo = 1.496+.0280*ss(1.15-dy); d = lo-q[..., 2]; w = ss((np.abs(q[..., 0])-.030)/.01)*ss(1.6-dy); q[..., 2] += .5*(d+np.sqrt(d*d+.004**2))*w; return q


def forehead(bd):
    """顔の肌の絵には、元の髪の下の頭皮が茶色く描いてある。新しい生えぎわより顔の側に出る分を、額の肌色に戻す"""
    me = D['X_Body'].data; uv = me.uv_layers.active.data; e1 = unit(np.cross(bd, (1, 0, 0))); e2 = np.cross(bd, e1); L = np.array(LINE); L = np.concatenate([L, (L[1:-1]*(-1, 1, 1))[::-1], L[:1]]); h = unit(spline(L, np.linspace(0, 1, 721))-HC); hp = np.arctan2(h@e2, h@e1); ht = np.arccos(np.clip(h@bd, -1, 1)); o = np.argsort(hp); ref = None
    for mt, src, dst in (('X_Face', 'FaceMole', 'FaceMole'), ('X_Skin', 'X_Skin_real', 'SkinClean')):
        im = bpy.data.images[src]; im.use_fake_user = True; W, H = im.size; a = np.empty(W*H*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(H, W, 4); M1 = np.zeros((H, W)); M2 = np.zeros((H, W)); R = []
        for f in me.polygons:
            if me.materials[f.material_index].name != mt: continue
            X = np.array([me.vertices[v].co[:] for v in f.vertices])
            if X[:, 2].max() < 1.420 or np.abs(X[:, 0]).max() > .10: continue
            T = np.array([uv[l].uv[:] for l in f.loop_indices])*(W, H); i0, j0 = np.maximum(np.floor(T.min(0)-5).astype(int), 0); i1, j1 = np.ceil(T.max(0)+5).astype(int); gx, gy = np.meshgrid(np.arange(i0, min(i1, W)), np.arange(j0, min(j1, H))); q = np.c_[gx.ravel()+.5, gy.ravel()+.5]; M = np.array([T[1]-T[0], T[2]-T[0]]).T
            if abs(np.linalg.det(M)) < 1e-9 or not len(q): continue
            b = np.linalg.solve(M, (q-T[0]).T).T; b = np.c_[1-b.sum(1), b]; k = b.min(1) > -min(5/np.sqrt(abs(np.linalg.det(M))), 4)
            if not k.any(): continue
            P = b[k]@X; ix, iy = gx.ravel()[k], gy.ravel()[k]; u = unit(P-HC); th = np.arccos(np.clip(u@bd, -1, 1)); lim = np.interp(np.arctan2(u@e2, u@e1), hp[o], ht[o], period=2*np.pi)
            ear = np.hypot((P[:, 1]-EAR[0])/EAR[2], (P[:, 2]-EAR[1])/EAR[3]) < 1.08; ear &= np.abs(P[:, 0]) > .045; m = ss((th-lim+.020+.150*ss((np.abs(P[:, 0])-.045)/.010))/.025)*np.maximum(ss((P[:, 2]-1.532)/.008), ss((np.abs(P[:, 0])-.050)/.006)*ss((P[:, 2]-1.494)/.010))*(P[:, 1] < -.048); bk = ss((P[:, 1]+.066)/.006)*(1-ss((P[:, 1]+.034)/.014))*ss((P[:, 2]-1.452)/.02)*(np.abs(P[:, 0]) > .02); m = np.where(ear, 1, np.maximum(m, bk)); lo = np.where(P[:, 1] < -.10, .028, .030); g2 = .62*(1-ss((th-lim+.012)/lo))*(b[k].min(1) > -.6)*~ear; M2[iy, ix] = np.maximum(M2[iy, ix], g2); M1[iy, ix] = np.maximum(M1[iy, ix], m); r = (np.abs(P[:, 0]) < .025) & (np.abs(P[:, 2]-1.543) < .004); R.append(a[iy[r], ix[r], :3])
        if ref is None: ref = np.median(np.concatenate(R), 0)
        d = ss((ref.mean()-a[..., :3].mean(-1)-.004)/.018)*M1; a[..., :3] = a[..., :3]*(1-d[..., None])+ref*d[..., None]; a[..., :3] = a[..., :3]*(1-M2[..., None])+(np.array(HAIR)*1.5+.10)*M2[..., None]; out = bpy.data.images.get(dst) or bpy.data.images.new(dst, W, H, alpha=True); out.pixels.foreach_set(a.ravel()); out.update(); out.pack(); print(mt, '塗り直し', int((d > .5).sum()), 'px')
        for n in bpy.data.materials[mt].node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image == im: n.image = out


def updo():
    """まとめ髪。生えぎわから頭ぜんぶを覆う下地、中央の分け目から耳の上を通っておだんごへ流れる面と束、顔の横の後れ毛"""
    o = D['X_Hair']; old = bpy.data.meshes.get('HairLong')
    if old is None: old = o.data.copy(); old.name = 'HairLong'; old.use_fake_user = True; old['groups'] = [g.name for g in o.vertex_groups]
    for n in ('X_HairCap', 'X_HairNape', 'X_HairSheet', 'X_HairSheetR', 'X_HairSheetC', 'X_HairSheetD', 'X_HairStrands', 'X_HairPart'):
        if n in D: bpy.data.objects.remove(D[n], do_unlink=True)
    near, full = skull(); rg = np.random.default_rng(7); bd = unit(np.array((0, .92, -.40))); C = HC+bd*(float(near(bd))+.017); bc = unit(np.array((0, .97, -.10))); forehead(bc)      # bc：下地の毛が集まる向き。反対側（折り返し点）が、必ず顔の中（生えぎわより下）に来るようにする
    def head(obj): obj.vertex_groups.new(name='head').add(range(len(obj.data.vertices)), 1, 'REPLACE'); md = obj.modifiers.new('Armature', 'ARMATURE'); md.object = arm; obj.parent = arm
    def solid(nm, img, rough=.52):
        m = mat(nm, (.05, .035, .03), rough, img)
        for l in list(m.node_tree.links):
            if l.to_socket.name == 'Alpha': m.node_tree.links.remove(l)
        m.surface_render_method = 'DITHERED'; next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value = 1; return m
    def grid(nm, V, U, m, loop=False):
        R, W = V.shape[:2]; b = new(nm, V.reshape(-1, 3), [(i*W+j, i*W+j+1, (i+1)*W+j+1, (i+1)*W+j) for i in range(R-1) for j in range(W-1)], m); l = b.data.uv_layers.active.data; U = U.reshape(-1, 2)
        for q in b.data.loops: l[q.index].uv = U[q.vertex_index]
        return b
    # 1) 下地：生えぎわ（v=0）からおだんご（v=1）へ、頭の面に沿ってまっすぐ
    L = np.array(LINE); L = np.concatenate([L, (L[1:-1]*(-1, 1, 1))[::-1], L[:1]]); a = spline(L, np.linspace(0, 1, 241)); h0 = unit(a-HC); jn = np.convolve(np.tile(rg.normal(0, 1, 240), 3), np.ones(3)/3, 'same')[240:480]; jn = np.append(jn, jn[0])*.011*(a[:, 1] < -.10); h0 = unit(h0+bc*jn[:, None]); v = np.linspace(0, 1, 34)[:, None, None]; w = np.arccos(np.clip(h0@bc, -1, 1))[None, :, None]
    u = (np.sin((1-v)*w)*h0[None]+np.sin(v*w)*bc)/np.sin(w); r = near(u); u = unit(around_ear(HC+u*r[..., None])-HC); r = near(u); q0 = HC+u*r[..., None]; ew = (1-ss((np.hypot((q0[..., 1]-EAR[0])/EAR[2], (q0[..., 2]-EAR[1])/EAR[3])-1.0)/.8))*(np.abs(q0[..., 0]) > .04); skin = bvh('X_Body')
    for i in zip(*np.nonzero(ew > .01)):                                          # 耳のそば：耳たぶの内側にある頭の面を、中から外へ測る
        h = skin.ray_cast(Vector(HC+u[i]*.030), Vector(u[i]), .08)[0]
        if h: r[i] += (np.linalg.norm(np.array(h)-HC)+.0016-r[i])*ew[i]
    r = r+.0005+.0007*ss(v[..., 0]*w[..., 0]/.35); arc = v*w/2.9*(1-.62*ss((a[None, :, 1:2]+.075)/.05))                       # 長さは角度に比例（生えぎわのぼかしの幅をそろえる）
    base = mat('X_HairBase', (.05, .035, .03), .55, strands('HairBase', 1024, 512, True, 3)); head(grid('X_HairCap', HC+u*r[..., None], np.concatenate([np.broadcast_to(np.linspace(.37, 6.37, 241)[None, :, None], arc.shape), arc], -1), base))
    # 1b) うなじ：耳の後ろから首の後ろの生えぎわまで。首は細く、頭の中心から見ると面が寝てしまうので、首の軸（0, -.055）のまわりの角度と高さで作り、おだんごへ引き上げる
    body = bvh('X_Body'); f0 = np.linspace(-110, 110, 137); fa = np.abs(f0); z0 = np.interp(fa, (0, 14, 30, 48, 62, 74, 86, 97, 110), (1.4400, 1.4370, 1.4365, 1.4385, 1.4420, 1.4480, 1.4590, 1.4730, 1.4930)); z1 = 1.512+.020*(fa/110)**2; q = np.linspace(0, 1, 30)[:, None]; f = np.radians(f0*(1-.52*q**2)); z = z0+(z1-z0)*q; rr = np.zeros_like(f)
    for i in np.ndindex(f.shape): a2 = Vector((np.sin(f[i]), np.cos(f[i]), 0)); c0 = Vector((0, -.055, z[i])); h = body.ray_cast(c0, a2, .13)[0]; rr[i] = (h-c0).length if h else np.nan
    rr = np.where(np.isfinite(rr), rr, np.nanmedian(rr)); rr = np.minimum(rr, np.median(np.stack([np.take(rr, np.clip(np.arange(137)+k, 0, 136), 1) for k in range(-9, 10)]), 0)+.0040); fl = .0006+.0016*ss((np.abs(np.degrees(f))-70)/10)*ss((z-1.478)/.012); lay = rr+.0007+(.0062-.0030*ss((np.abs(np.degrees(f))-45)/30))*ss((z-z0-.004)/.046)*(1-.8*ss((np.abs(np.degrees(f))-78)/16))
    for _ in range(12): Z = np.pad(lay, 1, mode='edge'); lay = np.maximum(rr+fl, .5*lay+.125*(Z[:-2, 1:-1]+Z[2:, 1:-1]+Z[1:-1, :-2]+Z[1:-1, 2:])); lay[:3] = rr[:3]+np.array((.0004, .0006, .0009))[:, None]
    V = np.stack([np.sin(f)*lay, np.cos(f)*lay-.055, z], -1); ln = np.concatenate([np.zeros((1, 137)), np.cumsum(np.linalg.norm(np.diff(V, axis=0), axis=-1), 0)]); head(grid('X_HairNape', V[:, ::-1], np.stack([np.broadcast_to(np.linspace(.1, 3.5, 137), ln.shape), np.maximum(ln*3.4-.030*ss((fa-102)/8)*(1-ss((q-.35)/.5)), 0)], -1), base))      # 耳の側の縁も、毛先のようにぼかす
    # 2) 分け目からおだんごへ流れる面。k=0 が顔まわりの束、k=1 が頭のてっぺんから後ろへ落ちる束
    H = spline(np.array(LINE[:6]), np.linspace(0, 1, 400)); H[0, 0] = 1e-5; H = unit(H-HC); nr = np.cross(H, bc); fi = np.arctan2(nr[:, 2], -nr[:, 0]); fm = fi[-1]
    def flow(k, t, s, up=0.):
        """生えぎわからおだんごへ、後ろへとかし上げる流れ。k=0 がまん中、k=1 がこめかみ（頭頂を通る角度で等分）。t は根もとから先。s は左右、up は面からの浮き"""
        k, t = np.broadcast_arrays(np.asarray(k, float), np.asarray(t, float)); f = np.clip(k, 0, 1)*fm; h = unit(np.stack([np.interp(f, fi, H[:, i]) for i in range(3)], -1)); w = np.arccos(np.clip(h@bc, -1, 1))[..., None]; v = (.035+.965*t)[..., None]
        u = unit((np.sin((1-v)*w)*h+np.sin(v*w)*bc)/np.sin(w)); n = near(u); u = unit(around_ear(HC+u*n[..., None])-HC); n = near(u); top = .0075*np.exp(-(np.arccos(np.clip(u@unit(np.array((0, .52, .85))), -1, 1))/.55)**2)
        rise = ss(t/.16)*(1-.4*ss((t-.8)/.2)); th = -.0006+rise*(.0060*(1-ss((k-.72)/.28))+.0016+top)-.0016*np.exp(-(f/.045)**2)*rise*(1-ss((t-.35)/.25)); wob = (.0009*np.sin(k*61+1.6*np.sin(t*4+s))+.0005*np.sin(k*137+3*t))*rise*(1-ss((k-.85)/.15))
        p = HC+u*(n+th+wob+up*rise)[..., None]; p[..., 0] *= s; return p
    sheet = solid('X_HairSheet', strands('HairSheet', 1024, 256, False, 5), .55); V, Q = [], []; K, T = np.meshgrid(np.linspace(0, 1, 96), np.linspace(0, 1, 60)); O = []
    for s in (1, -1): b = grid('X_HairSheet' if s > 0 else 'X_HairSheetR', flow(K, T, s), np.stack([K*3*s, T*1.2], -1), sheet); O.append(b)
    # 3) 束：細い帯。根もとと先を細くして、面の上に重ねる
    vs, fs, uv, wisp = [], [], [], []
    def ribbon(P, N, wd, tag):
        """P：中心線、N：外向き、wd：幅（段ごと）。断面は 4 点の浅い山"""
        n = len(P); tan = unit(np.gradient(P, axis=0)); side = unit(np.cross(tan, N)); u0 = rg.uniform(0, 1); b0 = len(vs)
        for i in range(n):
            for j, (x, y) in enumerate(((-.5, 0), (-.18, .22), (.18, .22), (.5, 0))): vs.append(P[i]+side[i]*x*wd[i]+N[i]*y*wd[i]); uv.append((u0+j*.025, .004+.94*i/(n-1))); wisp.append(tag)
        for i in range(n-1):
            for j in range(3): fs.append((b0+i*4+j, b0+i*4+j+1, b0+i*4+j+5, b0+i*4+j+4))
    for s in (1, -1):
        for _ in range(26):                                                     # 耳の上を後ろへ流れる束（頭頂は、下の「つなぎ」が受け持つ）
            k0 = rg.uniform(.74, .98); t0, t1 = rg.uniform(.0, .10), rg.uniform(.85, 1.); n = 22; t = np.linspace(t0, t1, n); k = np.clip(k0+rg.uniform(-.025, .025)*np.sin(np.linspace(0, np.pi, n)), 0, 1); q = np.linspace(0, 1, n); P = flow(k, t, s, rg.uniform(.0002, .0014)*np.sin(np.pi*q)**.5-.0010*(1-np.sin(np.pi*q)**.3)); ribbon(P, unit(P-HC), rg.uniform(.004, .009)*np.maximum(np.sin(np.pi*np.clip(q, .02, .98))**.45, .12), 0)
        # 前髪：まん中の分け目から左右へ流して、額の両脇を薄く覆い、こめかみへ落とす。g=0 が顔の側（短い）、g=1 が後ろの側（長い）
        A0 = np.array(((.0012, -.152, 1.576), (.013, -.158, 1.569), (.032, -.155, 1.553), (.049, -.141, 1.532), (.059, -.128, 1.508))); A1 = np.array(((.0015, -.108, 1.604), (.030, -.120, 1.594), (.057, -.113, 1.563), (.067, -.108, 1.527), (.0695, -.109, 1.484))); lay2 = [bvh('X_Body'), bvh('X_HairSheet')]
        def drape(P, off):
            """肌と髪の面より内側へ入った点を、外へ出す"""
            P[:, 0] = np.maximum(P[:, 0], .0004); U = unit(P-HC); r = np.linalg.norm(P-HC, axis=1); fl = np.zeros(len(P))
            for i, a in enumerate(U): hs = [b.ray_cast(Vector(HC+a*.14), Vector(-a), .14)[0] for b in lay2]; fl[i] = max([np.linalg.norm(np.array(h)-HC) for h in hs if h] or [0])
            for _ in range(3): fl[1:-1] = np.maximum(fl[1:-1], (fl[:-2]+fl[2:])/2)
            return HC+U*np.maximum(r, fl+off)[:, None], U
        for m in range(92):
            g = ((m+rg.uniform(0, 1))/92)**.85; n = 20; q = np.linspace(0, 1, n); e = rg.uniform(.72, 1)*(1 if m % 7 else .62); c = A0*(1-g)+A1*g; c = c+rg.normal(0, 1, 3)*np.array((.0010, .0010, .0016))*np.linspace(.2, 1.6, 5)[:, None]; P = spline(c, q*e)
            P, U = drape(P, .0006+rg.uniform(0, .0022)*np.sin(np.pi*np.clip(q*.9+.05, 0, 1))+(.0030*np.sin(np.pi*q)+.0030*np.sin(np.pi*np.clip(q/.6, 0, 1)))*(.4+.6*g)-.0012*(1-ss(q/.06))); P[:, 0] *= s; U[:, 0] *= s
            ribbon(P, U, rg.uniform(.0012, .0030)*(.55+.45*g)*np.maximum(ss((q+.03)/.12)*(1-.88*ss((q-.45)/.55)), .10), 1)
        # つなぎ：前髪の後ろの端から、分け目を離れて横へふくらみ、後ろのおだんごへ流れる束
        B0 = np.array(((.0015, -.122, 1.600), (.034, -.126, 1.586), (.060, -.104, 1.551), (.064, -.066, 1.541), (.058, -.034, 1.524), (.030, -.008, 1.506))); B1 = np.array(((.0006, -.070, 1.612), (.0045, -.046, 1.610), (.0075, -.022, 1.588), (.0080, -.008, 1.560), (.0060, -.002, 1.535), (.0030, .000, 1.512)))
        kg, tg = np.linspace(0, 1, 44), np.linspace(0, 1, 40); V2 = np.stack([drape(spline(B0*(1-g)+B1*g, tg), .0010-.0030*(1-ss(tg/.05))-.0030*ss((tg-.88)/.12)-.0022*(1-ss(g/.08))+.0005*np.sin(g*70+2*tg)+.0034*np.sin(np.pi*np.clip(tg/.62, 0, 1))*ss((g-.02)/.2))[0] for g in kg], 1); V2[..., 0] *= s; O.append(grid('X_HairSheetC' if s > 0 else 'X_HairSheetD', V2, np.stack(np.broadcast_arrays(kg[None]*1.6*s, tg[:, None]*1.2), -1), sheet))
        for m in range(46):
            g = (m+rg.uniform(0, 1))/46; n = 24; q = np.linspace(0, 1, n); c = B0*(1-g)+B1*g+rg.normal(0, .0011, (6, 3))*np.array((0, 1, 1, 1, .6, .3))[:, None]; P, U = drape(spline(c, q*rg.uniform(.88, 1)), .0014+rg.uniform(.0002, .0014)*np.sin(np.pi*q)-.0024*(1-ss(q/.08))-.0016*ss((q-.85)/.15)); P[:, 0] *= s; U[:, 0] *= s
            ribbon(P, U, rg.uniform(.0028, .0060)*np.maximum(np.sin(np.pi*np.clip(q, .03, .97))**.5, .12), 0)
        # 頭頂：分け目は頭頂の手前で終わり、その先は、後ろへかぶさる束の中に溶ける
        for m in range(54):
            g = rg.uniform(0, 1); n = 26; q = np.linspace(0, 1, n); x0 = .0003+.004*rg.uniform(0, 1); y0 = -.112+.052*(m+rg.uniform(0, 1))/54; c = np.array(((x0, y0, 1.606), (x0+.003+.007*g, y0+.012, 1.614), (.004+.020*g, max(y0+.034, -.050), 1.608), (.004+.026*g, -.022, 1.584), (.003+.018*g, -.006, 1.552), (.001+.010*g, .000, 1.514))); P, U = drape(HC+(spline(c, q*rg.uniform(.80, 1))-HC)*.85, .0016+.0022*ss(q/.25)*(1-.6*ss((q-.5)/.3))+rg.uniform(0, .0012)*np.sin(np.pi*q)-.0036*(1-ss(q/.10))-.0036*ss((q-.80)/.2)); P[:, 0] *= s; U[:, 0] *= s
            ribbon(P, U, rg.uniform(.0014, .0036)*np.maximum(np.sin(np.pi*np.clip(q, .02, .97))**.7, .06), 0)
        for m in range(58):                                                     # 分け目の根もと：細い毛が地肌の筋から立ち上がり、左右へ流れる。ところどころ筋をまたぐ
            y0 = -.158+.084*(m+rg.uniform(0, 1))/58; n = 12; q = np.linspace(0, 1, n); z0 = np.interp(y0, (-.160, -.150, -.133, -.115, -.098, -.070), (1.572, 1.584, 1.5955, 1.602, 1.605, 1.609)); x0 = rg.uniform(-.0007, .0008); w2 = rg.uniform(.012, .024); P = np.stack([x0+w2*q**1.15, y0+rg.uniform(-.001, .006)*q, z0-.004*q**2], -1); U = unit(P-HC); P = HC+U*(near(U)+.0014+.0030*np.sin(np.pi*np.clip(q*.85, 0, 1))**.8-.0030*ss((q-.75)/.25))[:, None]; P[:, 0] *= s; U[:, 0] *= s
            ribbon(P, U, rg.uniform(.00030, .0008)*np.maximum(np.sin(np.pi*np.clip(q, .05, .97))**.6, .15), 0)
        # もみあげと後れ毛：分け目から流れた前髪の端が細くほどけ、眉尻と目尻の外を通って、頬の横からあごの下へ落ちる。左右で量と長さを変える
        def fall(pts, count, spread, wd, tail):
            c = np.array(pts, float); pr = rg.uniform(0, 6.28)
            for _ in range(count):
                n = 34; q = np.linspace(0, 1, n); e = 1-tail*rg.uniform(0, 1)**1.3; g0 = np.clip(rg.normal(0, 1, 2), -1.8, 1.8); P = spline(c, q*e); sp = spread*(.35+.65*np.sin(np.pi*np.clip(q*.85+.05, 0, 1))); P[:, 0] += g0[0]*sp+.0012*ss((q-.4)/.3)*np.sin(q*6+pr+.4*g0[0]); P[:, 1] += g0[1]*sp; P[:, 2] += rg.normal()*.0015*(1-q); P, U = drape(P, .0016+.0030*ss(q/.15)+.0010*rg.uniform(0, 1)-.0030*(1-ss(q/.08))); P[:, 0] *= s; U[:, 0] *= s
                ribbon(P, U, wd*rg.uniform(.6, 1.3)*np.maximum(ss((q+.05)/.15)*(1-.88*ss((q-.5)/.5)), .10), 1)
        lo = .010*(s < 0)
        fall(((.014, -.158, 1.572), (.034, -.154, 1.553), (.0440, -.146, 1.530), (.0475, -.138, 1.503), (.0470, -.134, 1.475), (.0440, -.132, 1.448+lo), (.0415, -.128, 1.424+lo)), 6 if s > 0 else 5, .0011, .00070, .40)      # 顔の側：透ける細い毛
        fall(((.022, -.146, 1.582), (.044, -.139, 1.560), (.0530, -.133, 1.533), (.0560, -.127, 1.503), (.0560, -.124, 1.472), (.0535, -.123, 1.440+lo), (.0505, -.120, 1.408+lo)), 20 if s > 0 else 12, .0022, .00125, .45)      # まん中：量のある束
        fall(((.040, -.122, 1.584), (.058, -.114, 1.560), (.0650, -.109, 1.532), (.0675, -.108, 1.500), (.0665, -.109, 1.468), (.0640, -.110, 1.436+lo), (.0620, -.109, 1.402+lo)), 12, .0020, .00110, .50)                    # 耳の側
        for _ in range(70):                                                     # 生えぎわの短い産毛：不ぞろいに生えて、後ろへなでつけられる
            i = int(400*rg.uniform(0, .93)); q = np.linspace(0, 1, 10); w = np.arccos(H[i]@bc); v = (rg.uniform(-.010, .012)+q*rg.uniform(.05, .11))[:, None]; U = unit(np.sin((1-v)*w)*H[i]+np.sin(v*w)*bc+np.array((rg.normal()*.010, 0, 0))*q[:, None]); P = HC+U*(near(U)+.0004+.0016*np.sin(np.pi*q*.6))[:, None]; P[:, 0] *= s; U[:, 0] *= s
            ribbon(P, U, rg.uniform(.00025, .0005)*np.maximum(np.sin(np.pi*np.clip(q, .04, .96))**.5, .12), 0)
        for m in range(38):                                                     # もみあげ：耳の前の、細く短い毛。下へいくほど細く消える
            n = 12; q = np.linspace(0, 1, n); y0 = -.105+.015*(m+rg.uniform(0, 1))/38; z = 1.527-.004*(y0+.105)/.015-q*rg.uniform(.55, 1)*(.007+.015*ss((y0+.105)/.012)); yy = y0+.0040*q**1.4+.0004*rg.normal()*q; P = np.zeros((n, 3)); U = np.zeros((n, 3))
            for i in range(n): h, nn, _, _ = body.ray_cast(Vector((.12, yy[i], z[i])), Vector((-1, 0, 0)), .12); U[i] = nn; P[i] = np.array(h)+U[i]*(.0004+.0006*np.sin(np.pi*q[i]))
            P[:, 0] *= s; U[:, 0] *= s; ribbon(P, U, rg.uniform(.00022, .00042)*np.maximum((1-q)**.7, .08), 0)
        for m in range(34):                                                     # うなじの細い毛：生えぎわの少し下から、おだんごへ引き上げられる毛と、下へこぼれる短い毛
            fall = m % 3 == 0; a0 = np.radians(rg.uniform(2, 84)); n = 14; q = np.linspace(0, 1, n); z = (rg.uniform(1.448, 1.462)-q*rg.uniform(.012, .022)) if fall else (rg.uniform(1.429, 1.440)+.012*ss((a0-1.0)/.4)+q*.045); a = a0*(1+(.015*rg.normal()*q if fall else -.22*q**1.5)); P = np.zeros((n, 3)); U = np.stack([np.sin(a), np.cos(a), 0*a], -1)
            for i in range(n): c0 = Vector((0, -.055, z[i])); h = body.ray_cast(c0, Vector(U[i]), .13)[0]; P[i] = np.array(c0)+U[i]*((h-c0).length+.0008+(.0022*np.sin(np.pi*q[i]) if fall else .0045*ss(q[i]/.8)))
            P[:, 0] *= s; U[:, 0] *= s; ribbon(P, U, rg.uniform(.0006, .0013)*np.maximum(np.sin(np.pi*np.clip(q, .03, .97))**.5, .12), 0)
    st = new('X_HairStrands', vs, fs, sheet); l = st.data.uv_layers.active.data
    for q in st.data.loops: l[q.index].uv = uv[q.vertex_index]
    acc = {}
    for i, x in enumerate(vs):
        f = float(ss((1.485-x[2])/.10))*wisp[i]; ww = {'head': 1-f}
        if f > 0: ww = {'head': 1-.35*f, 'hairSwing': .35*f}                       # 揺れる骨には少しだけ（隣どうしで重みが変わると、毛がぎざぎざになる）
        for n, y in ww.items(): acc.setdefault(n, []).append((i, y))
    for n, z in acc.items():
        g = st.vertex_groups.new(name=n)
        for i, y in z: g.add([i], y, 'REPLACE')
    md = st.modifiers.new('Armature', 'ARMATURE'); md.object = arm; st.parent = arm; [head(b) for b in O]
    # 元の X_Hair は、中身をこの束に入れ替える（名前と骨のつながりを残す）
    me = st.data; names = [g.name for g in st.vertex_groups]; o.data = me; o.vertex_groups.clear(); [o.vertex_groups.new(name=n) for n in names]
    for n, z in acc.items():
        for i, y in z: o.vertex_groups[n].add([i], y, 'REPLACE')
    bpy.data.objects.remove(st, do_unlink=True)
    # 3b) 分け目の地肌：生えぎわから頭頂の手前まで、奥ほど細く消える筋。まわりの髪の影になるので、額の肌より暗くする
    q = np.linspace(0, 1, 26); hd = unit(np.stack([0*q, -np.cos(.50+.62*q), np.sin(.50+.62*q)], -1)); P = HC+hd*(near(hd)+.0020)[:, None]; P[:, 0] = .0004*np.sin(q*17)+.0003*np.sin(q*41)
    print('分け目', P[[0, 12, 25]].round(4).tolist())
    wd = .0013*ss((q+.05)/.10)*(1-ss((q-.25)/.75))*(1+.35*np.sin(q*37+1)*np.sin(q*83))+.0001; V = np.stack([P-np.array((1, 0, 0))*wd[:, None]/2, P+np.array((1, 0, 0))*wd[:, None]/2], 1); b = grid('X_HairPart', V, np.zeros((26, 2, 2)), mat('X_HairPart', (.36, .235, .185), .75)); head(b)
    # 4) おだんご：ゆるくねじって丸めた束
    vs, fs, uv = [], [], []; T, S = 40, 144
    for i in range(T):
        e = .02+(np.pi*.86)*i/(T-1)
        for j in range(S+1):
            b = 2*np.pi*j/S; tw = 3*b+3.1*e; gr = np.abs(np.sin(tw/2))**.55; k = (.84+.17*gr*ss(e/.5)+.05*np.sin(b+.8)+.03*np.sin(2*b+2.1*e)); x = np.sin(e)*k
            vs.append(C+np.array((np.sin(b)*x*.0360, np.cos(e)*k*.0250, np.cos(b)*x*.0310))); uv.append(((b*3+3.1*e)/(2*np.pi)*.9, e*.6))
    for i in range(T-1):
        for j in range(S): fs.append((i*(S+1)+j, i*(S+1)+j+1, (i+1)*(S+1)+j+1, (i+1)*(S+1)+j))
    b = new('X_Bun', vs, fs, sheet); l = b.data.uv_layers.active.data
    for q in b.data.loops: l[q.index].uv = uv[q.vertex_index]
    head(b); print('hair tris', sum(len(D[n].data.polygons)*2 for n in ('X_Hair', 'X_HairCap', 'X_HairNape', 'X_HairSheet', 'X_HairSheetR', 'X_HairSheetC', 'X_HairSheetD', 'X_Bun')), 'bun', C.round(3))


def tuck(p):
    """耳の後ろの頭の幅を詰める（横へのふくらみを取る）"""
    q = np.array(p, float); z = q[..., 2]; q[..., 0] *= 1-.075*ss((q[..., 1]+.056)/.022)*(1-ss((q[..., 1]-.010)/.03))*ss((z-1.440)/.025)*(1-ss((z-1.515)/.085)); return q


def slim_neck(back=.21, side=.10):
    """首を細くする：うなじ側をいちばん多く、横は少し、のどはそのまま。耳とあごは動かさない"""
    me = D['X_Body'].data; N = len(me.vertices)
    def f(c, b=None):
        q = np.empty(N*3, np.float32); c.foreach_get('co', q); q = q.reshape(-1, 3).astype(float); r = q if b is None else b; x, y, z = r[:, 0], r[:, 1]+.058, r[:, 2]; w = ss((z-1.350)/.045)*(1-ss((z-1.462)/.040)); R = np.hypot(x, y); w = w*(1-ss((R-.066-.05*(z < 1.425))/.008))*ss((y+.045)/.030)
        k = w*(side+(back-side)*ss((y-.004)/.026)); q[:, 0] -= x*k; q[:, 1] -= y*k*ss((y+.010)/.02); q += tuck(r)-r; c.foreach_set('co', q.astype(np.float32).ravel()); return r
    K = me.shape_keys.key_blocks; b = np.empty(N*3, np.float32); K[0].data.foreach_get('co', b); b = b.reshape(-1, 3).astype(float); [f(k.data, b) for k in K]; f(me.vertices, b); me.update()


def profile():
    """横顔：あご先と鼻先を少し前へ、唇を少し後ろへ（鼻先・唇・あご先がなだらかな線に並ぶ）。割合だけを整え、特定の人の顔には似せない"""
    for nm in ('X_Body', 'X_Teeth', 'X_MouthBag'):
        me = D[nm].data; N = len(me.vertices); K = me.shape_keys.key_blocks if me.shape_keys else []; b = np.empty(N*3, np.float32); (K[0].data if K else me.vertices).foreach_get('co', b); b = b.reshape(-1, 3).astype(float); x, y, z = b.T; fr = ss((-.105-y)/.030); G = lambda wx, cz, wz: np.exp(-(x/wx)**2-((z-cz)/wz)**2)*fr; d = np.zeros_like(b)
        d[:, 1] = -.0028*G(.018, 1.4455, .0105)-.0020*G(.0085, 1.4900, .0080)+.0011*G(.022, 1.4635, .0075); d[:, 2] = .0007*G(.0085, 1.4900, .0080)
        if nm == 'X_Body': d[:, 0] -= x/.055*.0075*ss((y+.0620)/.007)*(1-ss((y+.030)/.025))*np.exp(-((z-1.506)/.021)**2)*(z > 1.44)      # 耳の後ろの、頭の骨の下の縁の張り出しを削る
        for c in [k.data for k in K]+[me.vertices]: q = np.empty(N*3, np.float32); c.foreach_get('co', q); c.foreach_set('co', (q.reshape(-1, 3)+d).astype(np.float32).ravel())
        me.update()


def seam(ax):
    """口の合わせ目の高さ（ax は中心からの横の距離）"""
    return np.interp(ax, (0, .0065, .0108, .0156), (1.4671, 1.4673, 1.4683, 1.4689))


def nose_mouth():
    """鼻：目の間から鼻先まで筋をなだらかに通し、鼻先は小さく丸く、小鼻はふんわり。口：下唇を少し前へ、口角の上がりを抑える。大まかな形の特徴だけで、特定の人の顔には似せない"""
    me = D['X_Body'].data; N = len(me.vertices); K = me.shape_keys.key_blocks; b = np.empty(N*3, np.float32); K[0].data.foreach_get('co', b); b = b.reshape(-1, 3).astype(float); x, y, z = b.T; fr = ss((-.140-y)/.012); g = lambda v, c, w: np.exp(-((v-c)/w)**2); d = np.zeros_like(b)
    ax = np.abs(x); d[:, 1] += (-.0030*g(x, 0, .0085)*g(z, 1.5060, .0090)-.0012*g(x, 0, .0080)*g(z, 1.5190, .0080)+.0020*g(x, 0, .0060)*g(z, 1.4905, .0055))*fr           # 鼻筋を丸みのある山で通し、鼻先を少し引く（幅を細くすると、刃物のような線になる）
    d[:, 1] -= (.0016*g(ax, .0046, .0026)*g(z, 1.4910, .0042)+.0017*g(ax, .0088, .0026)*g(z, 1.4872, .0036))*fr                                                  # 鼻先の横と小鼻に、丸いふくらみ
    d[:, 0] += x*.05*g(z, 1.4880, .0085)*(1-ss((ax-.0095)/.007))*ss((-.156-y)/.004)                                                                           # 口と一緒に狭まった分を戻す
    s = z-seam(ax); m = (1-ss((ax-.0175)/.014))*ss((-.128-y)/.014); up = s > 0; e = np.abs(s); d[:, 2] += np.where(up, -.27*np.minimum(e, .0075)*(1-ss((e-.0072)/.0050)), .24*np.minimum(e, .0085)*(1-ss((e-.0080)/.0130)))*m      # 唇を薄く：合わせ目へ向けて縮め、まわりの肌はなだらかにつなぐ
    d[:, 2] += .0007*g(s, -.0004, .0013)*(~up)*m*(1-ss((ax-.0135)/.002)); d[:, 2] -= .0007*ss((ax-.006)/.009)*(1-ss((ax-.018)/.010))*g(s, 0, .010)*m                                                                 # 合わせ目のすき間を閉じ、口角の上がりを少し抑える
    d[:, 1] += .0009*g(x, 0, .0120)*g(z, 1.4728, .0032)*fr-.0007*g(x, 0, .0110)*g(z, 1.4625, .0036)*fr                                                                                                      # 上唇を少し引き、下唇を少し前へ
    for c in [k.data for k in K]+[me.vertices]: q = np.empty(N*3, np.float32); c.foreach_get('co', q); c.foreach_set('co', (q.reshape(-1, 3)+d).astype(np.float32).ravel())
    me.update()


def lip_tint(inner=(.855, .485, .530), outer=(.875, .555, .570), edge=(.875, .610, .590), line=(.60, .27, .31), rough=.33):
    """唇の色：合わせ目のほうほど濃いピンク、ふちへ向けて淡く、肌との境目はやわらかく（色は sRGB）"""
    from mathutils.kdtree import KDTree
    me = D['X_Body'].data; uv = me.uv_layers.active.data; mi = {n: me.materials.find(n) for n in ('X_Lips', 'X_Face')}; S = {n: {v for f in me.polygons if f.material_index == i for v in f.vertices} for n, i in mi.items()}; key = lambda v: tuple(np.round(np.array(me.vertices[v].co)/1e-5).astype(int)); fk = {key(v) for v in S['X_Face']}; rim = [v for v in S['X_Lips'] if key(v) in fk]; assert len(rim) > 20, len(rim)
    kd = KDTree(len(rim)); [kd.insert(me.vertices[v].co, i) for i, v in enumerate(rim)]; kd.balance(); n = 1024; a = np.ones((n, n, 4), np.float32); a[..., :3] = outer
    for f in me.polygons:
        if f.material_index != mi['X_Lips']: continue
        X = np.array([me.vertices[v].co[:] for v in f.vertices][:3]); T = np.array([uv[l].uv[:] for l in f.loop_indices][:3])*n; i0, j0 = np.floor(T.min(0)-3).astype(int); i1, j1 = np.ceil(T.max(0)+3).astype(int); gx, gy = np.meshgrid(np.arange(i0, i1), np.arange(j0, j1)); M = np.array([T[1]-T[0], T[2]-T[0]]).T; dt = abs(np.linalg.det(M))
        if dt < 1e-9: continue
        w = np.linalg.solve(M, (np.c_[gx.ravel()+.5, gy.ravel()+.5]-T[0]).T).T; w = np.c_[1-w.sum(1), w]; k = w.min(1) > -min(1.6/np.sqrt(dt), .6); P = w[k]@X
        for ix, iy, q in zip(gx.ravel()[k], gy.ravel()[k], P): r = kd.find(Vector(q))[2]; m = float(ss((r-.0010)/.0044)); e = float(ss(r/.0010)); c = np.array(outer)*(1-m)+np.array(inner)*m; j = .42*float(np.exp(-((q[2]-seam(abs(q[0]))+.0005*ss((abs(q[0])-.006)/.009))/.00085)**2)); c = c*(1-j)+np.array(line)*j; a[iy % n, ix % n, :3] = np.array(edge)*(1-e)+c*e
    im = bpy.data.images.get('LipTint') or bpy.data.images.new('LipTint', n, n, alpha=False); im.pixels.foreach_set(a.ravel()); im.update(); im.pack(); nt = bpy.data.materials['X_Lips'].node_tree; bs = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED'); tx = next((q for q in nt.nodes if q.type == 'TEX_IMAGE' and q.image == im), None) or nt.nodes.new('ShaderNodeTexImage'); tx.image = im; nt.links.new(tx.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = rough; print('lip rim', len(rim))


def nostrils(c=(.0047, -.1650, 1.4843), r=(.0017, .0044, .0014)):
    """鼻の穴：ゲームでは穴の中に影が落ちず、ふちだけ白く光る。顔の肌の絵（FaceMole）の穴の中を、やわらかい茶色で暗くする"""
    me = D['X_Body'].data; uv = me.uv_layers.active.data; mi = me.materials.find('X_Face'); im = bpy.data.images['FaceMole']; W, H = im.size; a = np.empty(W*H*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(H, W, 4); M1 = np.zeros((H, W)); c = np.array(c); r = np.array(r)
    for f in me.polygons:
        if f.material_index != mi or abs(f.center.x) > .012 or not 1.478 < f.center.z < 1.492 or f.center.y > -.145: continue
        X = np.array([me.vertices[v].co[:] for v in f.vertices][:3]); T = np.array([uv[l].uv[:] for l in f.loop_indices][:3])*(W, H); i0, j0 = np.floor(T.min(0)-2).astype(int); i1, j1 = np.ceil(T.max(0)+2).astype(int); gx, gy = np.meshgrid(np.arange(i0, i1), np.arange(j0, j1)); M = np.array([T[1]-T[0], T[2]-T[0]]).T; dt = abs(np.linalg.det(M))
        if dt < 1e-9: continue
        w = np.linalg.solve(M, (np.c_[gx.ravel()+.5, gy.ravel()+.5]-T[0]).T).T; w = np.c_[1-w.sum(1), w]; k = w.min(1) > -min(1.4/np.sqrt(dt), .6); P = w[k]@X; P[:, 0] = np.abs(P[:, 0]); m = .66*(1-ss((np.linalg.norm((P-c)/r, axis=1)-.55)/.65)); ix, iy = gx.ravel()[k], gy.ravel()[k]; M1[iy, ix] = np.maximum(M1[iy, ix], m)
    m = M1[..., None]; a[..., :3] = a[..., :3]*(1-m)+np.array((.36, .19, .16))*m; im.pixels.foreach_set(a.ravel()); im.update(); im.pack(); print('nostril px', int((M1 > .3).sum()))


def smooth_skin(n=30):
    """頬と口のまわりの面をならす（目・鼻・唇・耳はそのまま）。表情の動きのしわも浅くし、陰影の向き（法線）を今の形から計算し直す"""
    from mathutils.kdtree import KDTree
    me = D['X_Body'].data; N = len(me.vertices); get = lambda c: (lambda b: (c.foreach_get('co', b), b.reshape(-1, 3).astype(float))[1])(np.empty(N*3, np.float32)); org = np.empty(N*3, np.float32); me.attributes['org'].data.foreach_get('vector', org)
    _, first, inv = np.unique(np.round(org.reshape(-1, 3)/2e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); G = len(first); E = np.empty(len(me.edges)*2, np.int32); me.edges.foreach_get('vertices', E); E = np.sort(inv[E.reshape(-1, 2)], 1); E = np.unique(E[E[:, 0] != E[:, 1]], axis=0); deg = np.maximum(np.bincount(E.ravel(), minlength=G), 1)[:, None]
    def avg(v): o = np.zeros_like(v); np.add.at(o, E[:, 0], v[E[:, 1]]); np.add.at(o, E[:, 1], v[E[:, 0]]); return o/deg
    P0 = get(me.vertices); P = P0[first]; x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; lip = {v for f in me.polygons if me.materials[f.material_index].name in ('X_Lips',) for v in f.vertices}; kd = KDTree(len(lip)); [kd.insert(Vector(P0[v]), v) for v in lip]; kd.balance(); BL = HEAD['BALL']
    w = ss((-.055-y)/.02)*ss((z-1.420)/.012)*(1-ss((z-1.560)/.01))*np.where((z < BL[2]+.001) | (x < BL[0]-.0125), ss((np.hypot(x-BL[0], z-BL[2])-.0142)/.0035), ss((np.hypot(x-BL[0], z-BL[2])-.0185)/.006))*(1-(1-ss((x-.0165)/.005))*ss((z-1.472)/.004)*(1-ss((z-1.496)/.005))); k = np.flatnonzero(w > 0); w *= 1-ss((np.arctan2(x, -(y+.055))-.93)/.16); w[k] *= [float(ss((kd.find(Vector(P[i]))[2]-.0002)/.0022)) for i in k]
    wb = ss((y+.0610)/.004)*(1-ss((y+.030)/.012))*ss((z-1.440)/.015)*(1-ss((z-1.545)/.012))*(x > .015)*(1-ss((x-.0575)/.002)); w = np.maximum(w, wb)      # 耳の後ろのしわ
    lv = np.array([P0[v] for v in lip]); cn = lv[np.abs(lv[:, 0]).argmax()]; near_c = np.exp(-(((x-abs(cn[0])-.0015)/.0065)**2+((z-cn[2]+.001)/.0075)**2))*(y < -.10); near_c *= near_c > .05                                  # 口角：形は変えず、陰影だけ唇の端もふくめてならす
    t = bvh('X_Body'); k = np.flatnonzero(w > 0)
    for i in k:                                                                  # 口の中など、外から見えない面は触らない
        u = unit(P[i]-HC); h = t.ray_cast(Vector(HC+u*.16), Vector(-u), .16)[0]
        if h is None or np.linalg.norm(np.array(h)-P[i]) > .0012: w[i] = 0
    nose = (1-ss((x-.0125)/.005))*ss((z-1.4775)/.003)*(1-ss((z-1.512)/.010))*ss((-.150-y)/.006)*ss((np.sqrt((x-.0046)**2+(z-1.4842)**2+(.6*(y+.1655))**2)-.0026)/.0022)             # 鼻：穴のまわりを除いて、形は軽く、陰影はしっかりならす
    w = np.maximum(w, .30*nose); W = w[:, None]; Q = P.copy()
    for _ in range(n): Q += W*.5*(avg(Q)-Q)
    WB = (w*(wb > .01))[:, None]
    for _ in range(140): Q += WB*.5*(avg(Q)-Q)
    d = Q-P; l = np.linalg.norm(d, axis=1, keepdims=True); d *= np.minimum(1, .0080/np.maximum(l, 1e-9)); Q = P+d; K = me.shape_keys.key_blocks if me.shape_keys else []; B = get(K[0].data) if K else P0
    for kb in K:
        q = get(kb.data); m = (q-B)[first]
        if kb != K[0] and np.abs(m).max() > 1e-6:
            m2 = m.copy()
            for _ in range(16): m2 += W*.5*(avg(m2)-m2)
        else: m2 = m
        kb.data.foreach_set('co', (q+d[inv]+(m2-m)[inv]).astype(np.float32).ravel())
    L = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', L); old = np.empty(len(L)*3, np.float32); me.corner_normals.foreach_get('vector', old); old = old.reshape(-1, 3).astype(float)
    me.vertices.foreach_set('co', (P0+d[inv]).astype(np.float32).ravel()); me.update()
    F = np.empty(len(L), np.int32); s = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', s); T = inv[np.stack([L[s], L[s+1], L[s+2]], 1)]; fn = np.cross(Q[T[:, 1]]-Q[T[:, 0]], Q[T[:, 2]]-Q[T[:, 0]]); nn = np.zeros((G, 3))
    for c in range(3): np.add.at(nn, T[:, c], fn)
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
    for _ in range(60): nn += WB*.5*(avg(nn)-nn)
    for _ in range(26): nn += np.maximum(np.maximum(np.minimum(W*1.6, 1), .8*nose[:, None]), .9*near_c[:, None])*.5*(avg(nn)-nn)
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12); wl = ss((Q[:, 2]-1.398)/.020)[inv][L][:, None]; r = old*(1-wl)+nn[inv][L]*wl; r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-12); me.normals_split_custom_set(r.tolist()); me.update(); print('ならした量 mm', round(float(np.linalg.norm(d, axis=1).max())*1e3, 2), 'points', int((w > .1).sum()))


def stockings(top=.80):
    """黒いストッキング：脚の面の材質を替える（肌と同じ面なので、どの姿勢でも突き抜けない）。すねと腿の前はわずかに明るく、横と後ろとつま先は濃い。指はひと続きの丸い形で包む"""
    n = 256; v, u = (np.mgrid[0:n, 0:n]+.5)/n; z = v*.9; fr = np.exp(-(((u-.5)/.17)**2))*(.75+.35*np.exp(-((z-.46)/.05)**2))*ss((z-.10)/.08); c = np.ones((n, n, 4), np.float32); c[..., :3] = np.array((.200, .166, .160))+np.array((.215, .155, .132))*fr[..., None]
    im = bpy.data.images.get('Stocking') or bpy.data.images.new('Stocking', n, n, alpha=False); im.pixels.foreach_set(c.ravel()); im.update(); im.pack(); m = mat('X_Stocking', (.02, .017, .017), .50, im)
    for l in list(m.node_tree.links):
        if l.to_socket.name == 'Alpha': m.node_tree.links.remove(l)
    m.surface_render_method = 'DITHERED'; next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value = 1
    me = D['X_Body'].data; uv = me.uv_layers.active.data; P = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    if 'legU' not in me.attributes:                                                # 元の肌の UV を控えておく（素足に戻せるように）
        b = np.empty(len(me.loops)*2, np.float32); uv.foreach_get('uv', b); [me.attributes.new(k, 'FLOAT', 'CORNER').data.foreach_set('value', b[i::2].copy()) for i, k in enumerate(('legU', 'legV'))]; uv = me.uv_layers.active.data
    if m.name not in me.materials: me.materials.append(m)
    k = me.materials.find(m.name); leg = P[P[:, 2] < top]; ax = {}
    for s in (1, -1): q = leg[leg[:, 0]*s > 0]; zs = np.linspace(.09, top, 40); ax[s] = (zs, *[np.array([q[np.abs(q[:, 2]-a) < .012][:, i].mean() for a in zs]) for i in (0, 1)])
    for f in me.polygons:
        if f.center.z > top or abs(f.center.x) > .25: continue
        f.material_index = k; s = 1 if f.center.x > 0 else -1; zs, ax0, ay0 = ax[s]; an = []
        for v in f.vertices: x, y, z = P[v]; an.append(np.arctan2(x-np.interp(z, zs, ax0), -(y-np.interp(z, zs, ay0)))/(2*np.pi)+.5)
        for l, v, a in zip(f.loop_indices, f.vertices, an): uv[l].uv = (a+round(an[0]-a), P[v][2]/.9)
    bm = bmesh.new()
    for s in (1, -1):                                                              # つま先
        q = leg[(leg[:, 0]*s > 0) & (leg[:, 1] < -.132) & (leg[:, 2] < .060)]; vs = [bm.verts.new(x) for x in q[np.unique(np.round(q/.0012).astype(int), axis=0, return_index=True)[1]].tolist()]; r = bmesh.ops.convex_hull(bm, input=vs); bmesh.ops.delete(bm, geom=list({g for g in r['geom_interior']+r['geom_unused'] if isinstance(g, bmesh.types.BMVert)}), context='VERTS')
    bm.normal_update(); bm.verts.index_update(); vs = [(v.co+v.normal*.0006)[:] for v in bm.verts]; fs = [[v.index for v in f.verts] for f in bm.faces]; bm.free(); o = new('X_StockingToe', vs, fs, m); near_weights(o, [D['X_Body']])
    for l in o.data.uv_layers.active.data: l.uv = (.02, .02)
    print('stocking faces', sum(f.material_index == k for f in me.polygons), 'toe', len(fs))


# 顔：土台の顔に戻してから、控えめに整える（強い値を足し重ねると、顔全体の調和がくずれる）。目を大きく、目頭を上げて丸く、鼻と口を上へ寄せて幅を狭く、頬からあごを細く
HEAD.update(ANG=.06, FLICK=.0008, LOW=0, INNER=1., EYES=.97, CUT=.0015, LIPS=.15, LIFT=.7, SLIM=.09, THIN=-.04, LOWER=.34, FACE=.02, JAW=1., SMILE=-.0002, BROW=.15, SOFT=.80, WING=.35)
HEAD['face'](); slim_neck(); profile(); nose_mouth(); smooth_skin(); HEAD['makeup']((.66, .235, .215), .38); lip_tint(); HEAD['mole'](x=-.0200, z=-.0770, dia=.0017)
HEAD['iris'](.90, .13, 'EyeSanpaku', .09); HEAD['eyeline'](); nostrils()                   # 軽い三白眼：黒目を少し小さく上へ、わずかに内へ
blouse(); wrap_skirt(); updo(); stockings()
