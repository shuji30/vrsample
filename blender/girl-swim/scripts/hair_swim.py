# 水着の子の髪を、毛らしくする（mouth_swim.py のあとに掛ける。2 回かけない）
#   blender -b --factory-startup -P blender/girl-swim/scripts/hair_swim.py -- <元.vrm> <出力.vrm>
#   髪は「1 枚の殻」＋毛束でできていて、太い縦じまの絵と、まっすぐ切れた前髪のせいで、かぶり物のように見えた。髪型と色は変えず、
#   1) 絵：細い毛の筋を足し、根元を濃く・毛先を明るく。前髪の先は、毛束ごとに長さの違う先細りにする
#   2) 形：殻の表面に沿って、先細りの細い毛束を重ねる（つやが途切れ、輪郭が少し毛羽立つ）
import json, struct, sys, zlib, tempfile, os
import numpy as np
import bpy
src, dst = sys.argv[sys.argv.index('--')+1:][:2]; R = np.random.default_rng(11)
BANG, SHELL = (.004, .206), (.225, .995)      # 絵の横の範囲：前髪、そのほかの殻
LOCKS = dict(bang=150, shell=330); STEPS = 11
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
raw = open(src, 'rb').read(); jl = struct.unpack_from('<I', raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = raw[28+jl:]; VIEWS = [BIN[v.get('byteOffset', 0):v.get('byteOffset', 0)+v['byteLength']] for v in J['bufferViews']]
assert not J['asset'].get('extras', {}).get('hair'), 'すでに直してある'
ss = lambda x: np.clip(x, 0, 1)**2*(3-2*np.clip(x, 0, 1)); unit = lambda x: x/(np.linalg.norm(x, axis=-1, keepdims=True)+1e-12)
def acc(i): a = J['accessors'][i]; k = NC[a['type']]; assert 'sparse' not in a; return np.frombuffer(VIEWS[a['bufferView']], DT[a['componentType']], a['count']*k, a.get('byteOffset', 0)).reshape(-1, k).copy()
def view(b, **kw): VIEWS.append(bytes(b)); J['bufferViews'].append({'buffer': 0, 'byteLength': len(b), **kw}); return len(VIEWS)-1
def put(i, x, target=34962):
    a = J['accessors'][i]; x = np.ascontiguousarray(x, DT[a['componentType']]); a.pop('byteOffset', None); a['count'] = len(x) if a['type'] != 'SCALAR' else x.size; a['bufferView'] = view(x.tobytes(), target=target)
    if a['type'] == 'VEC3': a.update(min=x.min(0).tolist(), max=x.max(0).tolist())


# ---- 絵 ----
mat = next(m for m in J['materials'] if m['name'] == 'X_Hair_M'); im = J['images'][J['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
t = os.path.join(tempfile.mkdtemp(), 'h.png'); open(t, 'wb').write(VIEWS[im['bufferView']]); b = bpy.data.images.load(t); b.colorspace_settings.name = 'Non-Color'; W, H = b.size; px = np.empty(W*H*4, np.float32); b.pixels.foreach_get(px); px = px.reshape(H, W, 4)[::-1]
rgb, al = px[..., :3].copy(), px[..., 3].copy(); u = (np.arange(W)+.5)/W; v = ((np.arange(H)+.5)/H)[:, None]
def noise(n, seed):      # 横の並びに沿った、なめらかな乱れ（-1〜1）
    q = np.random.default_rng(seed).uniform(-1, 1, n+2); return np.interp(u*n, np.arange(n+2), q)
def strands(n, seed, sway):      # 1 本ずつ濃さの違う毛の筋。縦にゆっくり濃さが変わる
    g = np.random.default_rng(seed); k = 9; q = g.uniform(-1, 1, (k+1, n+2)); y = np.linspace(0, k, H); i = np.minimum(y.astype(int), k-1); f = (y-i)[:, None]; row = q[i]*(1-f)+q[i+1]*f
    x = np.clip(u[None]+sway*np.sin(v*5+noise(14, seed+1)[None]*3), 0, 1)*n; a = x.astype(int); w = x-a; r = np.arange(H)[:, None]; return row[r, a]*(1-w)+row[r, a+1]*w
base = rgb.mean((0, 1), keepdims=True); soft = base+(rgb-base)*.55      # もとの太いしまは弱める
tone = 1+.15*strands(900, 1, .0012)+.10*strands(380, 2, .0020)+.07*strands(90, 3, .0030); lit = .80+.30*ss(v/.55)+.10*ss((v-.70)/.30)      # 根元は濃く、先は明るく
gap = strands(260, 7, .0015); tone *= 1-.22*ss((gap-.62)/.25)      # 毛束のあいだの暗いすき間
rgb = np.clip(soft*(tone*lit)[..., None]*np.array([1.02, 1.0, .97]), 0, 1)
# 前髪の先：大小の束ごとに、先細りに切る
cut = np.full(W, 1.); x = BANG[0]
while x < BANG[1]:
    w = R.uniform(.0045, .0125); tip = R.choice([R.uniform(.955, .985), R.uniform(.90, .955)], p=[.62, .38]); q = np.abs((u-x-w/2)/(w/2)); i = q < 1; cut[i] = tip-(.055+.04*R.random())*q[i]**1.7; x += w*.93
fine = .012*noise(700, 21); i = (u > BANG[0]) & (u < BANG[1]); al = np.where(i[None] & (v > .5), np.clip((cut+fine-v)*H*.25+.5, 0, 1), al); al = np.where(i[None] & (v > .5), np.minimum(al, 1), al)
# 毛束の形に使う、殻の先も細く割る
c2 = .965-.055*np.abs(noise(190, 31))-.02*np.abs(noise(800, 32)); i = u > SHELL[0]-.01; al = np.where(i[None] & (v > .5), np.minimum(al, np.clip((c2-v)*H*.25+.5, 0, 1)), al)
o = (np.clip(np.concatenate([rgb, al[..., None]], 2), 0, 1)*255+.5).astype(np.uint8); ch = lambda k, d: struct.pack('>I', len(d))+k+d+struct.pack('>I', zlib.crc32(k+d))
d = o.astype(np.int16); up = np.zeros_like(d); up[1:] = d[:-1]; f = ((d-up) & 255).astype(np.uint8); body = np.concatenate([np.full((H, 1), 2, np.uint8), f.reshape(H, -1)], 1).tobytes()
im.update(mimeType='image/png', bufferView=view(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 6, 0, 0, 0))+ch(b'IDAT', zlib.compress(body, 9))+ch(b'IEND', b''))); print('髪の絵 KB', len(VIEWS[-1])//1024)

# ---- 毛束 ----
p = next(p for m in J['meshes'] for p in m['primitives'] if p['material'] == J['materials'].index(mat)); A = {k: acc(i) for k, i in p['attributes'].items()}; T = acc(p['indices']).reshape(-1, 3).astype(int); P = A['POSITION'].astype(float); N = A['NORMAL'].astype(float); U = A['TEXCOORD_0'].astype(float)
key = np.unique(np.round(P*2e4).astype(int), axis=0, return_inverse=True)[1].ravel(); par = list(range(key.max()+1))
def root(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
for a, b_, c in key[T]: a = root(a); par[root(b_)] = a; par[root(c)] = root(a)
lab = np.array([root(k) for k in key]); ids, cnt = np.unique(lab, return_counts=True); big = ids[np.argsort(-cnt)[:2]]; C = np.array([0, 1.545, .03])
def sheet(l):
    t = T[lab[T[:, 0]] == l]; q = U[t]; e1, e2 = q[:, 1]-q[:, 0], q[:, 2]-q[:, 0]; det = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]; ok = np.abs(det) > 1e-10; t, q, e1, e2, det = t[ok], q[ok], e1[ok], e2[ok], det[ok]
    def at(x, y):      # 絵の位置から、いちばん外側の面の上の点・向き・頂点
        r = np.array([x, y])-q[:, 0]; a = (r[:, 0]*e2[:, 1]-r[:, 1]*e2[:, 0])/det; b = (e1[:, 0]*r[:, 1]-e1[:, 1]*r[:, 0])/det; i = np.where((a > -1e-3) & (b > -1e-3) & (a+b < 1.001))[0]
        if not len(i): return None
        w = np.stack([1-a[i]-b[i], a[i], b[i]], 1)[..., None]; X = (P[t[i]]*w).sum(1); j = np.argmax(np.linalg.norm(X-C, axis=1)); n = (N[t[i[j]]]*w[j]).sum(0); n = n if n@(X[j]-C) > 0 else -n; return X[j], unit(n), t[i[j]][np.argmax(w[j][:, 0])]
    return at
V, VN, VU, VS, F = [], [], [], [], []; made = {}
for name, l, (u0, u1) in (('bang', next(k for k in big if U[lab == k][:, 0].max() < .25), BANG), ('shell', next(k for k in big if U[lab == k][:, 0].max() > .5), SHELL)):
    at = sheet(l); made[name] = 0
    for k in range(LOCKS[name]):
        x0 = u0+(u1-u0)*(k+R.random())/LOCKS[name]; y0 = R.uniform(.05, .35) if name == 'bang' else R.uniform(.03, .60); y1 = R.uniform(.82, .955) if name == 'bang' else min(.97, y0+R.uniform(.30, .60)); drift = R.normal(0, .0065 if name == 'bang' else .010); pts = []
        for s in np.linspace(0, 1, STEPS):
            q = at(np.clip(x0+drift*s*s, u0, u1), y0+(y1-y0)*s)
            if q is None: break
            pts.append(q)
        if len(pts) < 6: continue
        X = np.array([q[0] for q in pts]); M = np.array([q[1] for q in pts]); I = [q[2] for q in pts]; s = np.linspace(0, 1, len(X))[:, None]
        if np.linalg.norm(np.diff(X, axis=0), axis=1).max() > .035: continue      # 絵の継ぎ目をまたいだ
        lift = R.uniform(.0006, .0020)+(R.uniform(.001, .0045) if R.random() < .35 else .0006)*s**2; X = X+M*lift*ss(s/.18); X += unit(np.cross(M, np.gradient(X, axis=0)))*(.0016*np.sin(s*R.uniform(2, 5)+R.uniform(0, 6)))*s
        side = unit(np.cross(M, np.gradient(X, axis=0))); w = R.uniform(.0016, .0042)*np.minimum(1, .25+s*4)*(1-s**2.2)**.8+.00012; M = unit(M+side*R.normal(0, .22)); o = len(P)+sum(len(a) for a in V); uw = R.uniform(.004, .008); c = R.uniform(SHELL[0]+.02, SHELL[1]-.02)
        for e in (-1, 0, 1): V.append(X+side*w*e+M*(.0005 if e == 0 else 0)); VN.append(unit(M+side*.45*e)); VU.append(np.c_[np.full(len(X), c+uw*e), (y0+(y1-y0)*s[:, 0])*.88]); VS += I
        m = len(X); F += [f for r in range(m-1) for h in (0, 1) for a in [o+h*m+r] for f in ((a, a+1, a+m), (a+1, a+m+1, a+m))]; made[name] += 1
V, VN, VU, VS, F = np.concatenate(V), np.concatenate(VN), np.concatenate(VU), np.array(VS), np.array(F); AP = np.r_[P, V]; g = np.cross(AP[F[:, 1]]-AP[F[:, 0]], AP[F[:, 2]]-AP[F[:, 0]]); AN = np.r_[N, VN]; flip = (g*AN[F[:, 0]]).sum(1) < 0; F[flip] = F[flip][:, ::-1]
if len(AP) > 65535: J['accessors'][p['indices']]['componentType'] = 5125
put(p['attributes']['POSITION'], AP); put(p['attributes']['NORMAL'], AN); put(p['attributes']['TEXCOORD_0'], np.r_[U, VU]); [put(p['attributes'][k], np.r_[A[k], A[k][VS]]) for k in ('JOINTS_0', 'WEIGHTS_0')]; put(p['indices'], np.r_[T, F].ravel(), 34963); print('毛束', made, '足した面', len(F), '全部', len(T)+len(F))

# ---- 書き出し（使わなくなった所は捨てる） ----
J['asset'].setdefault('extras', {})['hair'] = 1; used = []
def walk(x):
    if isinstance(x, dict):
        for k, v_ in x.items(): used.append((x, k)) if k == 'bufferView' else walk(v_)
    elif isinstance(x, list): [walk(v_) for v_ in x]
walk({k: v_ for k, v_ in J.items() if k != 'bufferViews'}); keep = sorted({x[k] for x, k in used}); new = {a: i for i, a in enumerate(keep)}; out = bytearray(); bv = []
for a in keep: out.extend(b'\0'*(-len(out) % 4)); bv.append({**J['bufferViews'][a], 'byteOffset': len(out), 'byteLength': len(VIEWS[a])}); out.extend(VIEWS[a])
for x, k in used: x[k] = new[x[k]]
out.extend(b'\0'*(-len(out) % 4)); J['bufferViews'] = bv; J['buffers'] = [{'byteLength': len(out)}]; js = json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4)
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28+len(js)+len(out))+struct.pack('<II', len(js), 0x4E4F534A)+js+struct.pack('<II', len(out), 0x004E4942)+out); print('書き出し', dst, 28+len(js)+len(out))
