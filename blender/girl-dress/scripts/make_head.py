# 6 人目の女の子の頭：髪を本人の左へ流す、紫の花の髪飾り、顔立ち、化粧。girl-dress.blend を開いた Blender の中で流す（make_dress.py のあと）。
#   最初に流したとき、元の形を属性 "org"（顔はキーごと "org_<名前>"）に写しておき、毎回そこから作り直すので、何度流してもよい
#   顔は特定の人に似せない。花柄の子（土台）から、目尻・あご・唇を少しずつ変えて、別の大人の女性にする
import bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
D = bpy.data.objects; ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))
EYE = np.array((.0243, -.130, 1.521)); K = EYE[0]/.030
BALL = np.array((.0248, -.1408, 1.5111))                                        # 眼球の中心（X_Eye の点から測った値）
INNER = 1.8                                                                     # 目頭を上げる量（1 で、傾けたときに下がった分をちょうど戻す）
ANG, FLICK, LOW, LIPS = .06, .0013, .07, 1.                                     # 目元を傾ける角度、目尻のはね、下まぶたの持ち上げ、唇と鼻のふくらみの強さ
LOWER = 0.                                                                      # 下唇を厚くする割合
FACE, JAW, THIN, BROW, SOFT, SMILE = 0., 0., 0., 1., 1., 0.                                         # 頬からあごを細くする量、あごを丸く短くする量（1 で幅 +11%・長さ -3 mm）、唇を薄くする量、眉の太さと濃さ、口角を上げる長さ m
WING = 1.                                                                       # 目尻のはね（化粧）の長さと濃さ
EYES, LIFT, SLIM, CUT = 1., 0., 0., 0.                                          # 目の大きさの倍率、鼻と口を上へ寄せる量（1 で口が 5 mm）、口と小鼻の幅を狭める量、目頭のとがりを削る長さ m


def base(ob, coll, nm):
    """coll（頂点かキーの点）の元の座標。初回は属性に写しておく"""
    me = ob.data; a = me.attributes.get(nm); n = len(me.vertices); co = np.empty(n*3, np.float32)
    if a is None: coll.foreach_get('co', co); a = me.attributes.new(nm, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', co)
    a = me.attributes[nm]; a.data.foreach_get('vector', co); return co.reshape(-1, 3).astype(float)


def hair():
    """ゆるく大きく波打つロング。左右とも肩の前へ下ろし、毛先へ向けて波を大きくする。後ろも少し長くする"""
    o = D['X_Hair']; me = o.data; p = base(o, me.vertices, "org"); z0 = 1.470; d = np.maximum(z0-p[:, 2], 0); q = p.copy()
    ax = np.array((0, -.040)); v = p[:, :2]-ax; an = np.arctan2(v[:, 0], -v[:, 1]); r = np.hypot(v[:, 0], v[:, 1]); sg = np.where(an < 0, -1, 1); f = np.abs(an); w = ss(d/.090); s1 = ss((f-.05)/.35)
    # 束（つながった面）ごとに、前へ下ろすか背中に残すかを決める。点ごとに決めると、わきの下で束が前後に裂ける
    P = np.arange(len(p)); E = np.array([e.vertices[:] for e in me.edges])
    while True:
        m0 = np.minimum(P[E[:, 0]], P[E[:, 1]]); Q = P.copy(); np.minimum.at(Q, E[:, 0], m0); np.minimum.at(Q, E[:, 1], m0); Q = Q[Q]
        if (Q == P).all(): break
        P = Q
    _, isl = np.unique(P, return_inverse=True); cn = np.bincount(isl); lowest = np.full(len(cn), 9.); np.minimum.at(lowest, isl, p[:, 2]); tip = p[:, 2] < lowest[isl]+.05; ft = np.bincount(isl, f*tip)/np.maximum(np.bincount(isl, tip*1.), 1); F = np.where(cn[isl] < 1500, ft[isl], f); front_ = F < 1.95
    fm = np.where(cn[isl] < 1500, 1.*front_, 1-ss((f-1.75)/.55)); tgt = .66; a2 = f+w*s1*np.where(f > tgt, (tgt-f)*.62*ss((2.45-f)/.8), 0)                                    # fm：前へ下ろす束。後ろの髪は背中に残す
    r2 = r+w*(.010*fm+.004); q[:, 2] = p[:, 2]-w*(.85*fm+.40*(1-fm))*d; s = np.maximum(z0-q[:, 2], 0); g = ss(s/.16); ph = np.where(sg > 0, .4, 1.5)+1.1*f                     # 左右と束ごとに波をずらす
    q[:, 0] = ax[0]+sg*np.sin(a2)*r2; q[:, 1] = ax[1]-np.cos(a2)*r2; k = 41
    q[:, 0] += w*s1*sg*(.021*g*np.sin(s*k+ph)*(fm+.45*(1-fm))+.016*fm*g-.022*fm*ss((s-.22)/.14)); q[:, 1] += w*s1*(.010*g*np.cos(s*k+ph)*(fm+.3*(1-fm))-.012*fm*g)
    q[:, 0] *= 1-.30*(1-fm)*ss((s-.06)/.16)                                     # 後ろの髪は、背中のまん中へまとめる
    lim = np.where(front_, .122, .098); xx = np.abs(q[:, 0]); wl = ss((1.43-q[:, 2])/.06); q[:, 0] = np.where(xx > lim-.02, np.sign(q[:, 0])*(xx+(lim-.02+.02*(1-np.exp(-(xx-lim+.02)/.02))-xx)*wl), q[:, 0])       # 腕とわきにかからない幅に収める
    # 肩と胸の面より前に出す。奥の束から順に詰めて、重なりは残す
    tr = [BVHTree.FromPolygons([x.co for x in D[n].data.vertices], [tuple(h.vertices) for h in D[n].data.polygons]) for n in ('X_Body', 'X_Dress', 'X_Sleeve', 'X_Bodice', 'X_Wrap') if n in D]
    for i in np.flatnonzero((q[:, 2] < 1.40) & (w > .3)):
        c = Vector(q[i]); front = bool(front_[i]); dr = Vector((0, 1 if front else -1, 0)); h = [t.ray_cast(Vector((c.x, -.6 if front else .6, c.z)), dr)[0] for t in tr]; h = [y.y for y in h if y]
        if not h: continue
        if front: lim = min(h)-.024; e = c.y-lim; q[i, 1] = lim+.017*(1-np.exp(-e/.017)) if e > 0 else c.y
        else: lim = max(h)+.015; e = lim-c.y; q[i, 1] = lim-.010*(1-np.exp(-e/.012)) if e > 0 else c.y
    me.vertices.foreach_set('co', q.astype(np.float32).ravel()); me.update()
    m = bpy.data.materials['X_Hair_M']                                           # 髪の色：つやのあるダークブラウン（いつも元の絵から作り直す）
    def tint(mt, src, nm, mul, gam):
        im = bpy.data.images[src]; im.use_fake_user = True; c = np.empty(im.size[0]*im.size[1]*4, np.float32); im.pixels.foreach_get(c); c = c.reshape(-1, 4); c[:, :3] = np.clip(c[:, :3], 0, 1)**gam*np.array(mul); k = bpy.data.images.get(nm) or bpy.data.images.new(nm, *im.size, alpha=True); k.pixels.foreach_set(c.ravel()); k.update(); k.pack()
        for x in bpy.data.materials[mt].node_tree.nodes:
            if x.type == 'TEX_IMAGE' and x.image and x.image.name in (src, nm): x.image = k
    tint('X_Hair_M', 'X_Hair_M_real', 'HairDark', (.98, .76, .66), 1.05); tint('HairRoot', 'hair_root', 'RootDark', (.85, .68, .60), 1.0)
    print("hair", q.min(0).round(3), q.max(0).round(3))


def flower():
    """髪を後ろへ流した側（本人の右）の耳の上に、紫の花を 1 輪と小さな花を 2 輪"""
    if 'X_Flower' in D: bpy.data.objects.remove(D['X_Flower'], do_unlink=True)
    h = D['X_Hair']; dg = bpy.context.evaluated_depsgraph_get(); vs, fs, mi = [], [], []; g = np.random.default_rng(3)
    from mathutils.bvhtree import BVHTree
    t = BVHTree.FromPolygons([v.co for v in h.data.vertices], [tuple(f.vertices) for f in h.data.polygons])
    def bloom(dy, z, R, turn, lift):
        hit, _, _, _ = t.ray_cast(Vector((-.4, dy, z)), Vector((1, 0, 0))); c = Vector((hit.x-lift, dy, z)); n = Vector((-1, -.42, .16)).normalized(); u = n.cross(Vector((0, 0, 1))).normalized(); v = n.cross(u)
        for layer, (N, rr, up, tilt) in enumerate(((6, 1., .10, 0), (6, .74, .34, .5), (5, .46, .62, .2))):
            for k in range(N):
                a = turn+2*np.pi*(k+tilt)/N+g.uniform(-.08, .08); b0 = len(vs); L, M = 7, 5
                for i in range(L):
                    s = i/(L-1); wd = .86*np.sin(np.pi*min(1, .10+.80*s))**.55*(1-.25*s**6)
                    for j in range(M):
                        e = (j/(M-1)-.5)*wd; rad = s*(1-.10*(abs(e)*2/max(wd, .01))**2); hgt = up*s-.30*s**3*(layer == 0)+.55*e*e+.02*np.sin(9*e+a)
                        vs.append(c+R*rr*(u*(np.cos(a)*rad-np.sin(a)*e)+v*(np.sin(a)*rad+np.cos(a)*e)+n*(hgt+.05*layer)))
                for i in range(L-1):
                    for j in range(M-1): q = b0+i*M+j; fs.append((q, q+1, q+M+1, q+M)); mi.append(0)
        b0 = len(vs)                                                             # 花の芯
        for i in range(4):
            for j in range(8): f = np.pi/2*i/3; vs.append(c+R*(u*np.cos(j*np.pi/4)*np.cos(f)*.17+v*np.sin(j*np.pi/4)*np.cos(f)*.17+n*(.25+.17*np.sin(f))))
        for i in range(3):
            for j in range(8): fs.append((b0+i*8+j, b0+i*8+(j+1) % 8, b0+(i+1)*8+(j+1) % 8, b0+(i+1)*8+j)); mi.append(1)
    bloom(-.062, 1.548, .030, .2, .003); bloom(-.030, 1.522, .018, .7, .002); bloom(-.040, 1.578, .016, 1.3, .002)
    me = bpy.data.meshes.new('X_Flower'); me.from_pydata(vs, [], fs); o = bpy.data.objects.new('X_Flower', me); bpy.context.scene.collection.objects.link(o)
    def mt(nm, col, ro): m = bpy.data.materials.get(nm) or bpy.data.materials.new(nm); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = ro; m.use_backface_culling = False; return m
    me.materials.append(mt('X_Petal', (.235, .055, .430), .55)); me.materials.append(mt('X_Pistil', (.75, .52, .16), .5))
    for p, k in zip(me.polygons, mi): p.material_index = k; p.use_smooth = True
    me.uv_layers.new(name='UVMap'); vg = o.vertex_groups.new(name='head'); vg.add(range(len(vs)), 1, 'REPLACE'); md = o.modifiers.new('Armature', 'ARMATURE'); md.object = D['Armature']; o.parent = D['Armature']; me.validate(); print("flower", len(fs)*2, "tris")


def field(p):
    """顔の点の動き（位置だけで決まる）。肌・まつ毛・眉・歯に同じ式を掛ける"""
    x, y, z = np.abs(p[:, 0])/K, p[:, 1], (p[:, 2]-EYE[2])/K; sg = np.sign(p[:, 0]); fr = ss((-.045-y)/.035); d = np.zeros_like(p)
    b = np.exp(-(((x-.040)/.020)**2+((z-.025)/.012)**2))*fr; n = np.exp(-(((x-.014)/.010)**2+((z-.022)/.012)**2))*fr*ss(x/.010); d[:, 2] += .0012*K*b+.0010*K*n                                              # 眉尻を上げる
    j = ss((-.045-z)/.045)*(1-ss((-z-.112)/.020))*fr; d[:, 0] -= sg*x*K*.075*j                                                 # あごの横を細く
    c = np.exp(-((x/.020)**2+((z+.098)/.014)**2))*fr; d[:, 2] -= .0022*K*c                                                    # あご先を少し下へ
    l = np.exp(-((x/.022)**4+((z+.0635)/.0095)**2))*fr; d[:, 1] -= .0011*K*l; d[:, 2] += (z+.0635)*K*.13*l                        # 唇を少しふっくら
    m = np.exp(-(((x-.023)/.0085)**2+((z+.0635)/.010)**2))*fr; d[:, 2] += .0014*K*m                     # 口角を少し上げて、穏やかに
    return d


def scalp(p):
    """後ろ頭の上で、頭皮が髪の外へ少し出ている所を内側へ引っこめる（髪に隠れる所だけ）"""
    c = np.array((0, -.050, 1.50)); r = p-c; w = ss((p[:, 2]-1.530)/.02)*ss((p[:, 1]+.075)/.03); return -r*(w*.09)[:, None]


def mouth(p):
    """鼻先を丸く、小鼻をふんわり。唇は上下にふっくらさせ、上唇の山をはっきりさせる"""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; fr = ss((-.120-y)/.015); d = np.zeros_like(p); G = lambda cx, wx, cz, wz: np.exp(-((x-cx)/wx)**2-((z-cz)/wz)**2)*fr
    d[:, 1] -= .0015*G(.0062, .0040, 1.4872, .0065)+.0014*G(.0118, .0030, 1.4840, .0042); d[:, 1] += .0005*G(0, .0035, 1.4872, .0050); d[:, 0] += np.sign(p[:, 0])*.0007*G(.0120, .0035, 1.4838, .0042)
    s = z-1.4640; w = (1-ss((x-.0125)/.0055))*(1-ss((np.abs(s)-.0072)/.0065))*fr; d[:, 2] += s*w*np.where(s < 0, .26, .05); d[:, 1] -= .0013*G(0, .0100, 1.4605, .0036)+.0006*G(.0040, .0040, 1.4680, .0028)
    d[:, 2] += (.0003*np.exp(-((x-.0046)/.0030)**2)-.0002*np.exp(-(x/.0025)**2))*np.exp(-((z-1.4702)/.0022)**2)*fr; d[:, 0] -= np.sign(p[:, 0])*.0010*G(.0150, .0045, 1.4640, .0060); return d


def waist(p):
    """服に隠れる腰まわりの肌を少し引っこめる（腰を曲げたときに、ベルトの下から肌がのぞかないように）"""
    w = ss((p[:, 2]-.86)/.05)*(1-ss((p[:, 2]-1.10)/.05))*(np.abs(p[:, 0]) < .22); r = p-np.array((0, -.035, 0)); r[:, 2] = 0; return -r*(w*.10)[:, None]


def shape(nm, me, q):
    """まぶたを傾ける前の、眉とまつ毛の形。眉：眉頭は太めでふんわり、外へ向けてゆるく上がり、眉尻は細く。まつ毛：短く細く"""
    q = q.copy()
    if nm == 'X_Brows':
        uv = np.zeros((len(q), 2))
        for l in me.loops: uv[l.vertex_index] = me.uv_layers.active.data[l.index].uv
        s, up = uv[:, 0], uv[:, 1] > .5; arch = .0019*np.exp(-((s-.64)/.26)**2)+.0010*np.exp(-(s/.25)**2); q[:, 2] += arch+BROW*np.where(up, .0011, -.0009)*(1-ss((s-.55)/.45))
    if nm == 'X_LashStrands':
        P = list(range(len(q)))
        def find(a):
            while P[a] != a: P[a] = P[P[a]]; a = P[a]
            return a
        for e in me.edges: P[find(e.vertices[0])] = find(e.vertices[1])
        g = {}
        for i in range(len(P)): g.setdefault(find(i), []).append(i)
        o = base(D[nm], me.vertices, "org"); band = np.array([o[i] for v in g.values() if len(v) == 60 for i in v])
        for v in g.values():
            if len(v) != 14: continue
            v = np.array(v); r = v[np.argsort(np.linalg.norm(o[v][:, None]-band[None], axis=2).min(1))[:2]]; c = q[r].mean(0); q[v] = c+(q[v]-c)*.70
    return q


def tilt(p):
    """猫のような、つり上がった目元。まぶた・まつ毛を、眼球の中心（BALL）を通る前後の軸のまわりに回す（まぶたは球の上をすべるので、瞳は丸いまま、眼球とのすき間もできない）。
    ang は回す角度（ラジアン）、flick は目尻だけをさらに上げる長さ m、low は下まぶたの外側を持ち上げる角度（切れ長に見せる）。
    中心を外すと目頭が落ちて、眉間や眉の上にしわが寄る（EYE は顔の動きの基準で、眼球の中心より 1 cm 高い）"""
    ang, flick, low = ANG, FLICK, LOW; sg = np.where(p[:, 0] < 0, -1, 1); x = np.abs(p[:, 0]); u, v = x-BALL[0], p[:, 2]-BALL[2]; R = np.hypot(u, v); fr = ss((-.045-p[:, 1])/.035)*ss((x-.002)/.011)
    w = (1-ss((R-.0145)/.0135))*fr; th = ang*w*(1-INNER*ss((.006-u)/.018)); d = np.zeros_like(p); d[:, 0] = sg*(u*np.cos(th)-v*np.sin(th)-u); d[:, 2] = u*np.sin(th)+v*np.cos(th)-v
    e = np.exp(-(((u-.0150)/.0055)**2+((v-.0005)/.0065)**2))*fr; d[:, 2] += flick*e; d[:, 0] += sg*.0012*e
    lo = low*ss((-v-.0010)/.0035)*(1-ss((-v-.0085)/.0090))*ss((u+.004)/.010)*(1-ss((u-.0125)/.006))*fr; y = p[:, 1]-BALL[1]; d[:, 1] += y*np.cos(lo)+v*np.sin(lo)-y; d[:, 2] += -y*np.sin(lo)+v*np.cos(lo)-v
    return d


def bigger(p, eye):
    """目を大きくする。眼球とまぶたを、眼球の中心のまわりに同じ倍率で広げる（すき間ができない）"""
    c = np.c_[np.where(p[:, 0] < 0, -1, 1)*BALL[0], np.full(len(p), BALL[1]), np.full(len(p), BALL[2])]; v = p-c; R = np.hypot(v[:, 0], v[:, 2]); fr = ss((-.045-p[:, 1])/.035)*ss((np.abs(p[:, 0])-.002)/.011)
    w = np.where(eye, 1, (1-ss((R-.0140)/.0260))*fr); d = v*(EYES-1)*w[:, None]; d[:, 1] = v[:, 1]*(EYES-1)*np.where(eye, 1, (1-ss((R-.0145)/.0110))*fr)          # 前へ出すのは、まぶたの近くだけ（目の下に段を作らない）
    u = np.abs(p[:, 0])-BALL[0]; d[:, 0] += np.where(p[:, 0] < 0, -1, 1)*CUT*ss((-u-.0035)/.0085)*(1-ss((-u-.0145)/.0080))*(1-ss((np.abs(v[:, 2])-.005)/.008))*fr*~eye                 # 目頭を外へ寄せて、丸くする
    return d


def balance(p, inner):
    """鼻と口の位置と幅。口をいちばん多く、鼻先はその 6 割ほど上げ、目とあご先は動かさない。inner は歯と口の中（まるごと動かす）"""
    x, z = np.abs(p[:, 0]), p[:, 2]; g = np.linspace(1.40, 1.54, 281); h = np.interp(g, (1.430, 1.445, 1.456, 1.471, 1.486, 1.497, 1.507), (0, .0024, .0050, .0050, .0032, .0012, 0)); k = np.exp(-(np.arange(-12, 13)/5.)**2); h = np.convolve(h, k/k.sum(), 'same'); d = np.zeros_like(p)
    if inner: d[:, 2] = .0050*LIFT; d[:, 0] = -p[:, 0]*SLIM; return d
    fr = ss((-.075-p[:, 1])/.035)*(1-ss((x-.022)/.032)); d[:, 2] = np.interp(z, g, h)*LIFT*fr*(1-ss((x-.012)/.030)*ss((z-1.470)/.012))              # 鼻の高さでは、頬を動かさない
    lip = np.exp(-(np.abs(z-1.4640)/.0115)**4)*(1-ss((x-.020)/.014))*fr; d[:, 2] += SMILE*np.exp(-((x-.0175)/.0070)**2-((z-1.4640)/.0075)**2)*fr-(z-1.4640)*np.where(z < 1.4640, -LOWER, THIN)*lip; d[:, 1] -= .0036*LOWER*np.exp(-(x/.0125)**4-((z-1.4580)/.0050)**2)*fr; y = p[:, 1]; side = ss((-.045-y)/.035)*ss((1.516-z)/.045)*(1-ss((1.436-z)/.020))
    d[:, 2] += .0030*JAW*np.exp(-(x/.026)**2-((z-1.430)/.013)**2)*fr
    d[:, 0] = p[:, 0]*JAW*.11*side*ss((1.468-z)/.026)-p[:, 0]*FACE*side*ss((x-.008)/.030)-p[:, 0]*SLIM*fr*np.maximum(np.exp(-((z-1.464)/.0105)**2)*(1-ss((x-.018)/.018)), .75*np.exp(-((z-1.485)/.0075)**2)*(1-ss((x-.012)/.012))); return d


def face():
    for nm in ('X_Body', 'X_LashStrands', 'X_LashLowerStrands', 'X_Brows', 'X_Teeth', 'X_MouthBag'):
        o = D[nm]; me = o.data; B = base(o, me.vertices, "org"); d = field(B)+(scalp(B)+waist(B)+LIPS*mouth(B) if nm == 'X_Body' else 0); print(nm, "max mm", round(float(np.linalg.norm(d, axis=1).max())*1e3, 2))
        eye = np.zeros(len(B), bool)                                                 # 眼球の点は動かさない
        for f in me.polygons:
            if me.materials[f.material_index] and me.materials[f.material_index].name == 'X_Eye': eye[list(f.vertices)] = True
        T = lambda q: tilt(q)*(~eye)[:, None]*(.12 if nm == 'X_Brows' else 1)         # 眉まで回すと怒って見えるので、眉はほとんど傾けない
        d = d+(balance(B, nm in ('X_Teeth', 'X_MouthBag')) if nm in ('X_Body', 'X_Teeth', 'X_MouthBag') else 0)*(~eye)[:, None]
        def done(q): q = shape(nm, me, q); q = q+T(q); return q+d+bigger(q, eye)*(.4 if nm == 'X_Brows' else 1)
        if me.shape_keys:
            for k in me.shape_keys.key_blocks: k.data.foreach_set('co', done(base(o, k.data, "org_"+k.name)).astype(np.float32).ravel())
        me.vertices.foreach_set('co', done(B).astype(np.float32).ravel()); me.update()
    b, h = D['X_Body'].data, D['X_Brows'].data; F = [tuple(f.vertices) for f in b.polygons]                                    # 眉を、動いた肌の面に沿わせる（肌に埋もれないように）
    def surf(nm, new):
        c = np.empty(len(b.vertices)*3, np.float32); (b.shape_keys.key_blocks.get(nm) or b.shape_keys.key_blocks[0]).data.foreach_get('co', c) if new else b.attributes['org_'+(nm if 'org_'+nm in b.attributes else 'Basis')].data.foreach_get('vector', c)
        return BVHTree.FromPolygons([Vector(q) for q in c.reshape(-1, 3)], F)
    for k in h.shape_keys.key_blocks:
        o0, o1 = surf(k.name, False), surf(k.name, True); q0 = base(D['X_Brows'], k.data, "org_"+k.name)
        for i, p in enumerate(k.data):
            A = o0.ray_cast(Vector((q0[i, 0], -.4, q0[i, 2])), Vector((0, 1, 0)))[0]; C = o1.ray_cast(Vector((p.co.x, -.4, p.co.z)), Vector((0, 1, 0)))[0]
            if A and C: p.co.y = C.y+min(q0[i, 1]-A.y, -.0004)
    h.vertices.foreach_set('co', np.array([p.co[:] for p in h.shape_keys.key_blocks[0].data], np.float32).ravel()); h.update()


def iris(size=1.10, up=0., nm="EyeDark", inn=0.):
    """瞳：濃い茶色。ふちはやわらかく、下のほうが少し明るい。size は大きさ、up は上へ寄せる量（元の瞳の半径が 1）。小さくして上へ寄せると、下に白目が見える（三白眼）。inn は鼻のほうへ寄せる量。
    眼球の絵は約 45 度傾いて貼られている。絵の上で上へずらすと、黒目が外へも動いて左右が離れるので、正面から見た横と縦に直してから動かす"""
    src = bpy.data.images['eye_real']; src.use_fake_user = True; W, H = src.size; a = np.empty(W*H*4, np.float32); src.pixels.foreach_get(a); a = a.reshape(H, W, 4); yy, xx = np.mgrid[0:H, 0:W]; U, V = (xx+.5)/W, (yy+.5)/H; g = np.random.default_rng(5); ph = g.uniform(0, 6.28, 5)
    for cu in (.1353, .8647):
        x, y = (U-cu)/.0325, (V-.7425)/.0625; m = (1-ss((np.hypot(x, y)-1.12)/.30))[..., None]; a[..., :3] = a[..., :3]*(1-m)+np.array((.875, .855, .855))*m; sd = 1 if cu < .5 else -1; x, y = x*.735+sd*y*.766, -sd*x*.678+y*.643; x, y = (x+sd*inn)/size, (y-up)/size; r = np.hypot(x, y); x, y = x*1.1, y*1.1; n = np.arctan2(y, x); f = sum(np.sin(k*n+p) for k, p in zip((17, 29, 41, 53, 71), ph))/5
        c = np.array((.235, .135, .090))*(1+.30*f*ss((r-.35)/.2)+.55*ss((-y+.1)/1.0)*np.exp(-((r-.62)/.22)**2))[..., None]; c = c*(1-.62*ss((r-.76)/.22))[..., None]; c = c*(1-ss((.46-r)/.08))[..., None]+np.array((.018, .013, .012))*ss((.46-r)/.08)[..., None]
        h = 1-ss((np.hypot((x+.26)/.17, (y-.42)/.20)-.75)/.4); c = c*(1-h[..., None])+np.array((.97, .97, 1.))*h[..., None]; m = (1-ss((r-.93)/.12))[..., None]; a[..., :3] = a[..., :3]*(1-m)+c*m
    k = bpy.data.images.get(nm) or bpy.data.images.new(nm, W, H, alpha=True); k.pixels.foreach_set(a.ravel()); k.update(); k.pack()
    for n in bpy.data.materials['X_Eye'].node_tree.nodes:
        if n.type == 'TEX_IMAGE': n.image = k


def eyeline():
    """目元の化粧を顔の肌の絵（FaceMole）に描く：上まぶたのきわから目尻へ、グレーをぼかしてのばす"""
    from mathutils.kdtree import KDTree
    me = D['X_Body'].data; uv = me.uv_layers.active.data; im = bpy.data.images['FaceMole']; W, H = im.size; a = np.empty(W*H*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(H, W, 4)
    L = D['X_LashStrands'].data; pr = [f for f in L.polygons if L.materials[f.material_index].name == 'LashStrand']; big = {}
    P = {v: v for f in pr for v in f.vertices}
    def find(q):
        while P[q] != q: P[q] = P[P[q]]; q = P[q]
        return q
    for f in pr:
        for v in f.vertices[1:]: P[find(f.vertices[0])] = find(v)
    for v in P: big.setdefault(find(v), []).append(v)
    band = np.array([L.vertices[i].co[:] for v in big.values() if len(v) == 60 for i in v]); band[:, 0] = np.abs(band[:, 0]); kd = KDTree(len(band)); [kd.insert(Vector(q), i) for i, q in enumerate(band)]; kd.balance(); C = band[band[:, 0].argmax()]
    def seg(p, A, B): t = np.clip(((p-A)@(B-A))/((B-A)@(B-A)), 0, 1); return np.linalg.norm(p-A-t[:, None]*(B-A), axis=1), t
    n = 0; M1 = np.zeros((H, W)); wing = np.array((C[0]+.0075*WING, C[2]+.0042*WING)); low = np.array((BALL[0]+.0035, BALL[2]-.0062)); mid = np.array((BALL[0]+.0110, BALL[2]-.0032)); c2 = C[[0, 2]]
    for f in me.polygons:
        if me.materials[f.material_index].name != 'X_Face': continue
        X = np.array([me.vertices[v].co[:] for v in f.vertices]); x = np.abs(X[:, 0])
        if X[:, 1].max() > -.095 or X[:, 2].min() > 1.540 or X[:, 2].max() < 1.494: continue
        T = np.array([uv[l].uv[:] for l in f.loop_indices])*(W, H); i0, j0 = np.floor(T.min(0)-1.5).astype(int); i1, j1 = np.ceil(T.max(0)+1.5).astype(int); i0, j0 = max(i0, 0), max(j0, 0); gx, gy = np.meshgrid(np.arange(i0, min(i1, W)), np.arange(j0, min(j1, H))); q = np.c_[gx.ravel()+.5, gy.ravel()+.5]
        M = np.array([T[1]-T[0], T[2]-T[0]]).T
        if abs(np.linalg.det(M)) < 1e-9 or not len(q): continue
        b = np.linalg.solve(M, (q-T[0]).T).T; b = np.c_[1-b.sum(1), b]; pad = 1.2/np.sqrt(abs(np.linalg.det(M))); k = b.min(1) > -min(pad, .5)
        if not k.any(): continue
        b = b[k]; p = b@X; p[:, 0] = np.abs(p[:, 0]); ix, iy = gx.ravel()[k], gy.ravel()[k]; e = p[:, [0, 2]]; u = p[:, 0]-BALL[0]
        ds = np.array([kd.find(Vector(z))[2] for z in p]); out = ss((u+.006)/.018); m = (.34+.40*out)*np.exp(-(ds/(.0017+.0016*out))**2)                                                  # 上まぶたのきわ
        dw, tw = seg(e, c2-np.array((.0025, .0002)), wing); m = np.maximum(m, .80*WING**.5*np.exp(-(dw/(.00165*(1-.72*tw)))**2)*(1-.75*tw))                                                      # 目尻のはね
        d1, t1 = seg(e, c2, mid); d2, t2 = seg(e, mid, low); m = np.maximum(m, np.where(d1 < d2, .50*np.exp(-(d1/.0013)**2)*(1-.35*t1), .32*np.exp(-(d2/.0012)**2)*(1-t2)))                 # 下まぶたの外側に薄く
        M1[iy, ix] = np.maximum(M1[iy, ix], m)                                      # となりの三角形と重なる点は、濃いほうを 1 回だけ
        n += len(ix)
    a[..., :3] *= (1-M1[..., None]*(1-np.array((.30, .285, .30))))
    im.pixels.foreach_set(a.ravel()); im.update(); im.pack(); print("eyeline px", n, "corner", C.round(4))
    src = bpy.data.images['brow_hair']; src.use_fake_user = True; W, H = src.size; a = np.empty(W*H*4, np.float32); src.pixels.foreach_get(a); a = a.reshape(H, W, 4); s = (np.arange(W)+.5)/W; a[..., :3] = a[..., :3]*np.array((.95, .82, .74)); a[..., 3] = np.clip(a[..., 3]*1.15, 0, 1)*(.45+.55*ss(s/.22))[None]*SOFT
    # 眉の下地（ブラウンの粉）は眉の板のほうに描く。肌に描くと、眉が上がる表情で元の位置に残って二重に見える
    h = ((np.arange(H)+.5)/H)[:, None]; w = np.exp(-(np.abs(h-.47)/.36)**3)*(ss((s-.01)/.16)*(1-ss((s-.90)/.10))*(.40+.22*ss((s-.15)/.4)))[None]*SOFT; o = a[..., 3]+w*(1-a[..., 3]); a[..., :3] = (a[..., :3]*a[..., 3:]+np.array((.300, .205, .160))*(w*(1-a[..., 3]))[..., None])/np.maximum(o, 1e-4)[..., None]; a[..., 3] = o
    k = bpy.data.images.get('BrowBrown') or bpy.data.images.new('BrowBrown', W, H, alpha=True); k.pixels.foreach_set(a.ravel()); k.update(); k.pack()
    for x in bpy.data.materials['X_Brows_M'].node_tree.nodes:
        if x.type == 'TEX_IMAGE': x.image = k


def makeup(lips=(.640, .135, .150), rough=.26):
    m = bpy.data.materials['X_Lips']; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); s = b.inputs['Base Color']
    for l in list(s.links): nt.links.remove(l)
    s.default_value = (*lips, 1); b.inputs['Roughness'].default_value = rough                       # つやのある、コーラルピンクの口紅
    b = next(x for x in bpy.data.materials['X_Brows_M'].node_tree.nodes if x.type == 'BSDF_PRINCIPLED')


def mole(x=-.0385, z=-.0265, dia=.0019):
    """泣きぼくろ（本人の右目の下）。顔の肌の絵に描くので、表情と一緒に動く。x は目の間の半分を基準にした位置（正が本人の左）、dia は直径 m"""
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    me = D['X_Body'].data; t = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(f.vertices) for f in me.polygons]); uv = me.uv_layers.active.data
    h, _, fi, _ = t.ray_cast(Vector((x*K, -.4, EYE[2]+z*K)), Vector((0, 1, 0))); f = me.polygons[fi]; assert me.materials[f.material_index].name == 'X_Face'
    P = [me.vertices[v].co for v in f.vertices][:3]; U = [uv[l].uv.to_3d() for l in f.loop_indices][:3]; c = barycentric_transform(h, *P, *U)
    sc = ((U[1]-U[0]).cross(U[2]-U[0]).length/(P[1]-P[0]).cross(P[2]-P[0]).length)**.5                                # 1 m が UV でいくつか
    src = bpy.data.images['X_Face_real']; src.use_fake_user = True; W, H = src.size; a = np.empty(W*H*4, np.float32); src.pixels.foreach_get(a); a = a.reshape(H, W, 4)
    yy, xx = np.mgrid[0:H, 0:W]; dx, dy = xx+.5-c.x*W, yy+.5-c.y*H; E = np.array([U[1]-U[0], U[2]-U[0]])[:, :2]*(W, H); J = np.linalg.solve(E, np.array([P[1]-P[0], P[2]-P[0]])); dm = np.linalg.norm(np.stack((dx, dy), -1)@J, axis=-1)     # 絵の引き伸ばしを戻した、肌の上での距離（m）
    m = (1-ss((dm/(dia/2)-.62)/.62))*.90
    a[..., :3] = a[..., :3]*(1-m[..., None])+np.array((.200, .105, .080))*m[..., None]                             # 真っ黒にせず、濃いこげ茶
    k = bpy.data.images.get('FaceMole') or bpy.data.images.new('FaceMole', W, H, alpha=True); k.pixels.foreach_set(a.ravel()); k.update(); k.pack()
    for n in bpy.data.materials['X_Face'].node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image == src: n.image = k
    print("mole px", round(dia*sc*W, 1), "uv", c[:2])


hair(); flower(); face(); makeup(); mole(); iris(); eyeline()
