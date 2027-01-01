# 水着の子の口を直す（まとめたあとの VRM に掛ける後処理。2 回かけない）
#   python -I blender/girl-swim/scripts/mouth_swim.py <元.vrm> <出力.vrm> <舌の色を足した outfit の絵.jpg>
#   元は控え blender/girl-swim/export/girl-swim-before-mouth.vrm
#   1) 上の歯：笑っても唇の裏に隠れ、奥の暗い所だけが見えていた。どの表情でも、上唇の下のふちから SHOW の長さだけのぞかせる
#   2) 舌：無かったので足す。下の歯についてゆるく動く
#   4) 笑顔を 2 つに分ける：歯を見せる笑顔は exp-grin（もとの exp-happy）、exp-happy（うれしい）は口を閉じたまま口角だけ上げる
#   3) 唇のまわり：上唇のすぐ上に細い溝と段があり、段が光を拾って白い線に見えた。形と法線をならす
import copy, json, struct, sys
import numpy as np

SHOW = {None: -.0010, 'exp-relaxed': .0008, 'exp-happy': .0006, 'exp-grin': .0046, 'exp-aa': .0062, 'exp-ih': .0042, 'exp-ou': .0026, 'exp-ee': .0052, 'exp-oh': .0045, 'exp-surprised': .0070}      # m
BEND = .75                          # 歯の並びが、唇の弓なりについて曲がる割合
TONGUE = dict(width=.74, length=.034, thick=.0046, follow=(.72, .55), rest=-.0062)      # rest：口を閉じたときの舌先の高さ（唇の合わせ目から）
TONGUE_UV, TOOTH_UV = (.7635, .176), (.686, .176)
ROUNDS, NEAR, FAR = 14, .0030, .0095
DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
src, dst, jpg = sys.argv[1:4]
raw = open(src, 'rb').read(); jl = struct.unpack_from('<I', raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = raw[28+jl:]
VIEWS = [BIN[v.get('byteOffset', 0):v.get('byteOffset', 0)+v['byteLength']] for v in J['bufferViews']]
assert not any('byteStride' in v for v in J['bufferViews']) and not J['asset'].get('extras', {}).get('mouth'), 'すでに直してある'


def acc(i):
    a = J['accessors'][i]; k = NC[a['type']]; t = DT[a['componentType']]
    o = np.frombuffer(VIEWS[a['bufferView']], t, a['count']*k, a.get('byteOffset', 0)).reshape(-1, k).copy() if 'bufferView' in a else np.zeros((a['count'], k), t)
    if 'sparse' in a:
        s = a['sparse']; q = s['indices']; at = np.frombuffer(VIEWS[q['bufferView']], DT[q['componentType']], s['count'], q.get('byteOffset', 0))
        o[at] = np.frombuffer(VIEWS[s['values']['bufferView']], t, s['count']*k, s['values'].get('byteOffset', 0)).reshape(-1, k)
    return o


def view(b, **kw): VIEWS.append(bytes(b)); J['bufferViews'].append({'buffer': 0, 'byteLength': len(b), **kw}); return len(VIEWS)-1
def put(i, x, sparse=False, target=34962):      # 同じ番号のまま中身を差し替える（ほかの所からの参照が変わらない）
    a = J['accessors'][i]; x = np.ascontiguousarray(x, DT[a['componentType']]); keep = {k: a[k] for k in ('componentType', 'type', 'normalized', 'name') if k in a}; a.clear(); a.update(keep, count=len(x) if x.ndim > 1 else x.size)
    if 'VEC3' == a['type']: a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
    if sparse:
        at = np.where((np.abs(x) > 1e-7).any(1))[0]
        if len(at) == 0: return
        ct = 5123 if len(x) < 65536 else 5125; a['sparse'] = {'count': len(at), 'indices': {'bufferView': view(at.astype(DT[ct]).tobytes()), 'componentType': ct}, 'values': {'bufferView': view(x[at].tobytes())}}
    else: a['bufferView'] = view(x.tobytes(), target=target)


def unit(x): return x/(np.linalg.norm(x, axis=-1, keepdims=True)+1e-12)
def ss(x): x = np.clip(x, 0, 1); return x*x*(3-2*x)
def face_normals(X, T, key=None):
    f = np.cross(X[T[:, 1]]-X[T[:, 0]], X[T[:, 2]]-X[T[:, 0]]); k = key if key is not None else np.arange(len(X)); N = np.zeros((k.max()+1, 3))
    for c in range(3): np.add.at(N, k[T[:, c]], f)
    return unit(N)[k]


mesh = J['meshes'][0]; names = mesh['extras']['targetNames']; prim = {J['materials'][p['material']]['name']: p for p in mesh['primitives']}
S, O = prim['X_Skin'], prim['X_Outfit']
P, N, U, T = acc(S['attributes']['POSITION']).astype(float), acc(S['attributes']['NORMAL']).astype(float), acc(S['attributes']['TEXCOORD_0']), acc(S['indices']).reshape(-1, 3).astype(int)
D = {n: acc(t['POSITION']).astype(float) for n, t in zip(names, S['targets'])}; DN = {n: acc(t['NORMAL']).astype(float) for n, t in zip(names, S['targets'])}

# ---- 笑顔を分ける。grin はもとの happy の写し。happy は目もとだけ残し、口もとは relaxed（閉じたまま口角が上がる）の CLOSED 倍にする ----
CLOSED, LOW, HIGH = 1.7, 1.482, 1.502
ih = names.index('exp-happy'); ir = names.index('exp-relaxed')
def add_acc(i): J['accessors'].append(copy.deepcopy(J['accessors'][i])); return len(J['accessors'])-1
for p in mesh['primitives']: p['targets'].append({k: add_acc(i) for k, i in p['targets'][ih].items()})
names.append('exp-grin'); mesh.get('weights', []).append(0) if 'weights' in mesh else None
for nd in J['nodes']:
    if nd.get('mesh') == 0 and 'weights' in nd: nd['weights'].append(0)
D['exp-grin'], DN['exp-grin'] = D['exp-happy'].copy(), DN['exp-happy'].copy(); up = ss((P[:, 1]-LOW)/(HIGH-LOW))[:, None]
D['exp-happy'] = D['exp-happy']*up+CLOSED*D['exp-relaxed']*(1-up); DN['exp-happy'] = DN['exp-happy']*up+CLOSED*DN['exp-relaxed']*(1-up)
ex = J['extensions']['VRMC_vrm']['expressions']; grin = copy.deepcopy(ex['preset']['happy']); print('happy の登録', json.dumps(grin, ensure_ascii=False))
for b in grin['morphTargetBinds']: assert b['index'] == ih; b['index'] = len(names)-1
ex.setdefault('custom', {})['grin'] = grin

# ---- 唇（肌の絵の左下の島）と、そのふち ----
lip = (U[:, 0] < .30) & (U[:, 1] > .84) & (U[:, 1] < .95) & (P[:, 2] > .11) & (P[:, 1] > 1.44) & (P[:, 1] < 1.48)
key = np.unique(np.round(P*5e4).astype(int), axis=0, return_inverse=True)[1].ravel(); M = key.max()+1
in_lip, in_skin = np.zeros(M, bool), np.zeros(M, bool); in_lip[key[lip]] = True; in_skin[key[~lip]] = True
W = np.zeros((M, 3)); W[key] = P
TK = key[T]; near = (np.abs(W[:, 0]) < .05) & (W[:, 1] > 1.42) & (W[:, 1] < 1.50) & (W[:, 2] > .09); TK = TK[near[TK].all(1)]
E = np.unique(np.sort(np.concatenate([TK[:, [0, 1]], TK[:, [1, 2]], TK[:, [2, 0]]]), 1), axis=0); E = E[E[:, 0] != E[:, 1]]
half = np.abs(P[lip][:, 0]).max(); print('唇の点', lip.sum(), '半幅 mm', round(half*1e3, 1))
rim = in_lip & in_skin & (W[:, 2] > .1390-.35*(np.abs(W[:, 0])/half)**2*.05); R_ = W[rim]; print('ふちの点', rim.sum())

# ---- 1) 上の歯 ----
L = P[lip]; LD = {n: d[lip] for n, d in D.items()}; y1 = L[:, 1]+LD['exp-surprised'][:, 1]; c = np.abs(L[:, 0]) < .0035; mid0 = (y1[c].max()+y1[c].min())/2; yc = y1[np.abs(L[:, 0]) > half*.97].mean()
hi = y1 > yc+(mid0-yc)*(1-(L[:, 0]/half)**2)
def edge(n, up=True):      # 上唇の下のふち（下唇なら上のふち）を a + b x² で表す
    X = L+(LD[n] if n else 0); xs, ys = [], []
    for x in np.linspace(0, .6*half, 7):
        q = (np.abs(np.abs(X[:, 0])-x) < .0022) & (hi == up)
        if q.any(): xs.append(x); ys.append(X[q][:, 1].min() if up else X[q][:, 1].max())
    b, a = np.polyfit(np.array(xs)**2, ys, 1); return a, b
A = {k: acc(i) for k, i in O['attributes'].items()}; Q = A['POSITION'].astype(float); OD = {n: acc(t['POSITION']).astype(float) for n, t in zip(names, O['targets'])}; OT = acc(O['indices']).reshape(-1, 3).astype(int)
tooth = (np.abs(A['TEXCOORD_0']-TOOTH_UV) < .004).all(1); assert tooth.sum() == 240; upper = tooth & (OD['exp-aa'][:, 1] > -.004); lower = tooth & ~upper; assert upper.sum() == lower.sum() == 120, (upper.sum(), lower.sum())
OD['exp-happy'] = np.where(tooth[:, None], CLOSED*OD['exp-relaxed'], OD['exp-happy']); ux = np.abs(Q[upper][:, 0]); bite = np.array([Q[upper][np.abs(ux-x) < .0009][:, 1].min() for x in ux]); new = {}      # いまの歯の先（両端ほど上がっている）
for n in [None, *names]:
    a, b = edge(n) if n else edge(None); low = edge(n, False); show = SHOW.get(n, SHOW[None]); x2 = np.minimum(ux, .0155)**2
    new[n] = a-show+.0022*ss((ux-.0095)/.008)+np.clip(b, -18, 18)*BEND*x2-bite; print(f'{n}: 上唇 {a*1e3:.1f} 曲がり {b:.1f} 下唇 {low[0]*1e3:.1f} すき間 {(a-low[0])*1e3:.1f} 歯の先 {(a-show)*1e3:.1f}')
Q[upper, 1] += new[None]
for n in names: OD[n][upper] = np.c_[OD[n][upper][:, 0], new[n]-new[None], OD[n][upper][:, 2]]

# ---- 2) 舌：奥から先へ輪を並べる。先は丸く、まん中に浅い溝 ----
B = Q[lower]; w, h, ln = np.abs(B[:, 0]).max()*TONGUE['width'], TONGUE['thick'], TONGUE['length']; z1 = B[np.abs(B[:, 0]) < .004][:, 2].min()-.0015; top = edge(None, False)[0]+TONGUE['rest']; R, K = 12, 16; V = []
for i in range(R):
    t = i/(R-1); r = np.sqrt(max(1-max((t-.45)/.55, 0)**2.4, 0)); k = np.sqrt(max(1-max((t-.55)/.45, 0)**2.6, 0)); cy = top-h*.6+.0012*np.sin(np.pi*min(t*1.1, 1))-.0018*max(t-.7, 0)/.3
    for j in range(K): a = 2*np.pi*j/K; x = w*r*np.cos(a); V.append((x, cy+h*k*np.sin(a)-(.0009*np.exp(-(x/.0026)**2)*r if np.sin(a) > 0 else 0), z1-ln*(1-t)))
V = np.array(V); F = np.array([f for i in range(R-1) for j in range(K) for a, b, c, d in [(i*K+j, i*K+(j+1) % K, (i+1)*K+j, (i+1)*K+(j+1) % K)] for f in ((a, b, c), (b, d, c))])
def tn(X): n = face_normals(X, F); n[-K:] = [0, 0, 1]; return n
if tn(V)[V[:, 1] > V.reshape(R, K, 3)[:, :, 1].mean(1).repeat(K)][:, 1].mean() < 0: F = F[:, ::-1]
VN = tn(V); m = len(V); i0 = np.where(tooth)[0][0]; t_ = ((V[:, 2]-V[:, 2].min())/ln)[:, None]
for p_n, t in zip(names, O['targets']):
    d = OD[p_n][lower].mean(0); e = np.c_[np.zeros(m), np.full(m, d[1]*TONGUE['follow'][0]), np.full(m, d[2]*TONGUE['follow'][1])]*(.45+.55*t_)
    old = acc(t['NORMAL']); put(t['POSITION'], np.r_[OD[p_n], e]); put(t['NORMAL'], np.r_[old, tn(V+e)-VN])
put(O['attributes']['POSITION'], np.r_[Q, V]); put(O['attributes']['NORMAL'], np.r_[A['NORMAL'], VN]); put(O['attributes']['TEXCOORD_0'], np.r_[A['TEXCOORD_0'], np.tile(TONGUE_UV, (m, 1))])
for k in ('JOINTS_0', 'WEIGHTS_0'): put(O['attributes'][k], np.r_[A[k], np.tile(A[k][i0], (m, 1))])
put(O['indices'], np.r_[OT, F+len(Q)].ravel(), target=34963); print('舌の面', len(F), '高さ mm', round(top*1e3, 1))

# ---- 3) 唇のまわりをならす ----
d = np.full(M, 1.); ok = near; d[ok] = np.sqrt(((W[ok][:, None]-R_[None])**2).sum(2).min(1))
g = (1-ss((d-NEAR)/(FAR-NEAR)))*near; g[W[:, 1] > 1.4855] = 0; g *= 1-ss((W[:, 1]-1.4815)/.004); g[in_lip] = np.where(rim[in_lip], .5, 0); up_rim = R_[:, 1] > 1.4655; near_up = np.zeros(M, bool); near_up[ok] = up_rim[((W[ok][:, None]-R_[None])**2).sum(2).argmin(1)]; g[~near_up] = 0      # 上唇の側だけ
g *= 1-ss((np.abs(W[:, 0])-.0135)/.004); g[~in_lip & (W[:, 2] < .118)] = 0
deg = np.zeros(M); [np.add.at(deg, E[:, k], 1) for k in (0, 1)]
def smooth(X, g, rounds):
    X = X.copy()
    for _ in range(rounds):
        s = np.zeros_like(X); np.add.at(s, E[:, 0], X[E[:, 1]]); np.add.at(s, E[:, 1], X[E[:, 0]]); X += (g*(deg > 0))[:, None]*.5*(s/np.maximum(deg, 1)[:, None]-X)
    return X
W2 = smooth(W, g, ROUNDS); W2[:, 0] = W[:, 0]; mv = np.linalg.norm(W2-W, axis=1, keepdims=True); W2 = W+(W2-W)*np.minimum(1, .0016/np.maximum(mv, 1e-9)); print('動かした最大 mm', round(np.linalg.norm(W2-W, axis=1).max()*1e3, 2))
P2 = P+(W2-W)[key]; gv = g[key][:, None]; gn = np.maximum(gv, (in_lip[key] & rim[key])[:, None]*.9); gn = np.where(gv > 0, np.sqrt(gv), 0)
near_t = near[key[T]].all(1); calc = lambda X: face_normals(X, T[near_t], key); N2 = unit(N*(1-gn)+calc(P2)*gn)
for n, t in zip(names, S['targets']):
    dk = np.zeros((M, 3)); dk[key] = D[n]; D2 = D[n]+(smooth(dk, np.where(rim, 0, g*.8), 6)-dk)[key]
    full = unit(unit(N+DN[n])*(1-gn)+calc(P2+D2)*gn); put(t['POSITION'], D2, sparse=True); put(t['NORMAL'], np.where(gn > 0, full-N2, DN[n]), sparse=True)
put(S['attributes']['POSITION'], P2); put(S['attributes']['NORMAL'], N2)

# ---- 絵の差し替えと書き出し（使わなくなった所は捨てる） ----
im = next(x for x in J['images'] if x.get('name') == 'outfit'); im['bufferView'] = view(open(jpg, 'rb').read()); J['asset'].setdefault('extras', {})['mouth'] = 1
used = []
def walk(x):
    if isinstance(x, dict):
        for k, v in x.items(): used.append((x, k)) if k == 'bufferView' else walk(v)
    elif isinstance(x, list): [walk(v) for v in x]
walk({k: v for k, v in J.items() if k != 'bufferViews'}); keep = sorted({x[k] for x, k in used}); new_at = {v: i for i, v in enumerate(keep)}; out = bytearray(); bv = []
for v in keep: out.extend(b'\0'*(-len(out) % 4)); q = {**J['bufferViews'][v], 'byteOffset': len(out), 'byteLength': len(VIEWS[v])}; bv.append(q); out.extend(VIEWS[v])
for x, k in used: x[k] = new_at[x[k]]
out.extend(b'\0'*(-len(out) % 4)); J['bufferViews'] = bv; J['buffers'] = [{'byteLength': len(out)}]; js = json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4)
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28+len(js)+len(out))+struct.pack('<II', len(js), 0x4E4F534A)+js+struct.pack('<II', len(out), 0x004E4942)+out); print('書き出し', dst, len(js)+len(out)+28)
