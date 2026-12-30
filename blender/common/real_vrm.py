# 女の子の VRM を実写寄りにする（肌の色むら・凹凸・つや、虹彩の筋、髪の毛の筋と細い毛束）。
#   いまの VRM をそのまま読み、画像と材質を差し替えて別の名前で書き出す。体・表情・骨・服の形は変えない。
#   形を変えるのは：後頭部（slim）・前髪をすく（wisp）・顔（face。ワンピースの 2 人だけ。real_face.py）・ワンピース 2 の髪（bob）
#   使い方：blender -b -P blender/common/real_vrm.py -- onepiece
#   元：blender/girl-<名前>/export/girl-<名前>-before-real.vrm（無ければ models/ から写して作る）
#   出力：blender/girl-<名前>/export/real/girl-<名前>-real.vrm（よければ models/girl-<名前>.vrm に写す）
#   ニットの子は、形も直しているので別の手順（blender/girl-knit/README.md）
import bpy, sys, os, json, struct, shutil
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = sys.argv[sys.argv.index("--")+1]
# skin：肌の材質 / hair：髪の材質と、横 1 枚ぶんの毛の筋の本数の倍率 / strands：殻の髪に毛束を重ねる範囲（画像の横・縦。縦は上が根もと）
# cheek：ほおの赤みの足し方（もとの化粧が濃い子は弱く） / lip：唇の粗さ
CFG = {
    "onepiece": dict(bend=(.040, .022), head=(.04, .07, .06, -.228), iron=(.60, .12, .01, .15), strip=True, ear=(.0050, 1.10), earc=(-.009, -.073), streak=.13, skin=("X_Skin", "X_Face"), hair={"X_Hair_M": 1.0}, lips={"X_Lips": 0.38}, cheek=0.35, blush=0.6, slim=0.24,
                     bob=dict(style="long", part=.023, line=74, vol=(.0085, .0015), brow_hair=(.255, .165, .120), over=["X_Dress_M"], mat="X_Hair_M", color=(.335, .245, .195)),
                     face=dict(jaw=.20, temple=.24, all=0.88, back=.095, brow=(.0080, .20), brow_out=.0100), iris=(1.10, None)),
    "onepiece2": dict(fingers="onepiece", shoulder=.022, tuck=0, ear=(.0070, 1.15), skin=("X_Skin", "X_Face"), hair={"X_Hair_M": 1.0}, lips={"X_Lips": 0.38}, cheek=0.0, blush=0.45, slim=0.13, wisp=(0.212, 1.0),
                      face=dict(jaw=.18, temple=.42, all=0.80, back=.030, brow=(.0060, .10), brow_in=.0110, brow_up=0), iris=(1.10, None), wisp_from=(.74, .92), bob=dict(style="feather", bang=(.0125, .0200), press=.0015, vol=(.0095, .0045, .0055), bangvol=(.0095, .0045), loft=.45, mat="X_Hair_M", color=(.345, .240, .178), drop="X_HairLayer_M"),
                      strands=dict(mat="X_Hair_M", long=(0.235, 0.995, 0.955), bang=(0.01, 0.205, 0.955), n=(70, 0))),
    "swim": dict(lidpaint=1.0, corner=True, canthus=-.0022, bend=(.040, .016), sides=(.20, .42), skin=("X_Skin",), hair={"X_HairWavy_M": 1.0}, lips={"X_Lip": 0.42}, cheek=0.3, streak=0.16, slim=0.12, wisp=(0.212, 1.0),
                 bob=dict(style="short", mat="X_HairWavy_M", color=(.52, .41, .315)), strands=dict(mat="X_HairWavy_M", long=(0.235, 0.995, 0.955), bang=(0.01, 0.205, 0.955), n=(60, 0))),
    "street": dict(lidpaint=1.0, iron=(None, .12, None, .15), strip=True, sides=(.12, .30),
                   brow=dict(x=(.0135, .0560), y=(.0170, .0203, .0160), h=.0056, color=(.20, .135, .11)),      # 眉：眉頭と眉尻の横の位置、眉頭・山・眉尻の高さ（目の中心から）、板の幅、毛の色
                   skin=("X_Skin",), hair={"X_HairPony_M": 1.4}, lips={"X_Lip": 0.42}, cheek=0.0, specks=True),
}[NAME]
D = os.path.join(ROOT, "blender", "girl-"+NAME, "export"); OUT = os.path.join(D, "real"); os.makedirs(OUT, exist_ok=True)
SRC = os.path.join(D, "girl-%s-before-real.vrm" % NAME)
if not os.path.exists(SRC): shutil.copy2(os.path.join(ROOT, "models", "girl-%s.vrm" % NAME), SRC)

# ── VRM（GLB）を読む ──
raw = open(SRC, "rb").read(); jl = struct.unpack_from("<I", raw, 12)[0]; J = json.loads(raw[20:20+jl]); BIN = raw[28+jl:]
views = [BIN[v.get("byteOffset", 0):v.get("byteOffset", 0)+v["byteLength"]] for v in J["bufferViews"]]
DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
def acc(i):
    a = J["accessors"][i]; v = J["bufferViews"][a["bufferView"]]; t = DT[a["componentType"]]; n = NC[a["type"]]; assert "sparse" not in a
    st = v.get("byteStride", 0); o = a.get("byteOffset", 0); w = n*np.dtype(t).itemsize
    if st and st != w:
        b = np.frombuffer(views[a["bufferView"]], np.uint8, offset=o); return np.stack([np.frombuffer(b[k*st:k*st+w].tobytes(), t) for k in range(a["count"])])
    return np.frombuffer(views[a["bufferView"]], t, a["count"]*n, o).reshape(a["count"], n)
def mat_i(nm): return next(i for i, m in enumerate(J["materials"]) if m["name"] == nm)
def prims(nm):
    k = mat_i(nm); return [(m, p) for m in J["meshes"] for p in m["primitives"] if p.get("material") == k]

# ── 画像の読み書き（値は 0〜1、上の行が画像の上） ──
TMP = os.path.join(OUT, "tmp"); os.makedirs(TMP, exist_ok=True)
def load_tex(nm, size=None):
    im = J["images"][J["textures"][J["materials"][mat_i(nm)]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    p = os.path.join(TMP, "in.png"); open(p, "wb").write(views[im["bufferView"]])
    i = bpy.data.images.load(p, check_existing=False); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'CHANNEL_PACKED'
    if size and tuple(i.size) != size: i.scale(*size)
    w, h = i.size; a = np.empty(w*h*4, np.float32); i.pixels.foreach_get(a); bpy.data.images.remove(i); return a.reshape(h, w, 4)[::-1].copy()
def encode(a, jpg=True):
    h, w = a.shape[:2]; q = np.ones((h, w, 4), np.float32); q[..., :a.shape[2]] = a
    i = bpy.data.images.new("enc", w, h, alpha=not jpg); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'CHANNEL_PACKED'; i.pixels.foreach_set(np.clip(q[::-1], 0, 1).ravel())
    p = os.path.join(TMP, "out."+("jpg" if jpg else "png")); i.file_format = 'JPEG' if jpg else 'PNG'
    if jpg: i.save(filepath=p, quality=93)
    else: i.save(filepath=p)
    bpy.data.images.remove(i); return open(p, "rb").read()
def add_view(b):
    J["bufferViews"].append({"buffer": 0, "byteLength": len(b)}); views.append(b); return len(views)-1
def add_tex(name, a, jpg=True):
    J["images"].append({"name": name, "mimeType": "image/jpeg" if jpg else "image/png", "bufferView": add_view(encode(a, jpg))})
    t = {"source": len(J["images"])-1}; s = J["textures"][0].get("sampler")
    if s is not None: t["sampler"] = s
    J["textures"].append(t); return len(J["textures"])-1
def set_mat(nm, color=None, normal=None, rough=None, scale=1.0, factor=None):
    """color などは画像の番号。同じ画像を使う材質がほかにあっても、この材質だけを差し替える"""
    m = J["materials"][mat_i(nm)]; p = m["pbrMetallicRoughness"]; p["metallicFactor"] = 0.0
    if color is not None: p["baseColorTexture"] = {"index": color}
    if normal is not None: m["normalTexture"] = {"index": normal, "scale": scale}
    if rough is not None: p["metallicRoughnessTexture"] = {"index": rough}; p["roughnessFactor"] = 1.0
    if factor is not None: p["roughnessFactor"] = factor
lin = lambda s: np.where(s <= 0.04045, s/12.92, ((s+0.055)/1.055)**2.4)
srgb = lambda l: np.where(l <= 0.0031308, l*12.92, 1.055*np.maximum(l, 1e-9)**(1/2.4)-0.055)
ss = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))

# ── 画像の各点が、体のどこ（m）かを描く ──
def raster(nms, W, H, extra=False):
    P = np.zeros((H, W, 3), np.float32); M = np.zeros((H, W), bool); Nn = np.zeros((H, W, 3), np.float32) if extra else None; V = np.full((H, W), -1, np.int64) if extra else None
    for nm in nms:
        for _, p in prims(nm):
            A = p["attributes"]; pos = acc(A["POSITION"]); uv = acc(A["TEXCOORD_0"])*(W, H)-0.5; tri = acc(p["indices"]).reshape(-1, 3); nor = acc(A["NORMAL"]) if extra else None
            for t in tri:
                q = uv[t]; x0, y0 = np.maximum(np.floor(q.min(0)).astype(int)-1, 0); x1, y1 = np.ceil(q.max(0)).astype(int)+2; x1 = min(x1, W); y1 = min(y1, H)
                if x1 <= x0 or y1 <= y0: continue
                (ax, ay), (bx, by), (cx, cy) = q; d = (by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
                if abs(d) < 1e-9: continue
                X = np.arange(x0, x1)[None, :]; Y = np.arange(y0, y1)[:, None]
                a = ((by-cy)*(X-cx)+(cx-bx)*(Y-cy))/d; b = ((cy-ay)*(X-cx)+(ax-cx)*(Y-cy))/d; c = 1-a-b
                k = (a > -0.02) & (b > -0.02) & (c > -0.02)
                if not k.any(): continue
                P[y0:y1, x0:x1][k] = a[k][:, None]*pos[t[0]]+b[k][:, None]*pos[t[1]]+c[k][:, None]*pos[t[2]]; M[y0:y1, x0:x1][k] = True
                if extra: Nn[y0:y1, x0:x1][k] = a[k][:, None]*nor[t[0]]+b[k][:, None]*nor[t[1]]+c[k][:, None]*nor[t[2]]; V[y0:y1, x0:x1][k] = t[0]
    return (P, M, Nn, V) if extra else (P, M)
R = np.random.default_rng(7); TBL = R.random((64, 64, 64)).astype(np.float32)
def noise(p, scale, octaves=2):
    s = np.zeros(len(p), np.float32); tot = 0; amp = 1.0
    for o in range(octaves):
        q = p*scale*2**o+17.3*o; i = np.floor(q).astype(int); f = (q-i).astype(np.float32); f = f*f*(3-2*f); i &= 63; j = (i+1) & 63; v = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    v = v+TBL[(j if a else i)[:, 0], (j if b else i)[:, 1], (j if c else i)[:, 2]]*(f[:, 0] if a else 1-f[:, 0])*(f[:, 1] if b else 1-f[:, 1])*(f[:, 2] if c else 1-f[:, 2])
        s += amp*v; tot += amp; amp *= 0.5
    return s/tot
rng = lambda v, a, b, c, d: c+(d-c)*np.clip((v-a)/(b-a), 0, 1)

def add_acc(a, like, mm=False):
    a = np.ascontiguousarray(a); o = dict(J["accessors"][like]); o.update(bufferView=add_view(a.tobytes()), count=len(a)); o.pop("byteOffset", None); o.pop("min", None); o.pop("max", None)
    if mm: o["min"] = a.min(0).tolist(); o["max"] = a.max(0).tolist()
    J["accessors"].append(o); return len(J["accessors"])-1
for f_ in ("real_face.py", "real_hair.py", "real_body.py"): exec(open(os.path.join(ROOT, "blender", "common", f_), encoding="utf-8").read())

def eye_center():
    q = np.concatenate([acc(p["attributes"]["POSITION"]) for _, p in prims("X_Eye")]); l = q[q[:, 0] > 0]; return (l.min(0)+l.max(0))/2, float(l[:, 2].max())
EC, EF = eye_center()
if CFG.get("face"): reshape_face(CFG["face"]); EC, EF = eye_center()
if CFG.get("sides"): slim_sides(*CFG["sides"]); CFG.get("corner") and flat_corner(EC[0]/.030); new_lashes(EC[0]/.030)
if CFG.get("lids"): flat_corner(EC[0]/.030)
if CFG.get("face"): set_mat("LashStrand", factor=.95)
if LID and not CFG.get("corner"): smooth_corner(EC[0]/.030, *(() if CFG.get("face") else (.0024, 18)))
if CFG.get("brow"): shape_brow(**CFG["brow"])
if CFG.get("iron"): iron_plate(EC[0]/.030)
if CFG.get("strip"): add_crease(EC[0]/.030)
if NAME == "swim":                                                           # 口の中の部品が、「い」などの口の形のとき下あごを突き抜けるので、下半分を縮めて奥へ
    ly = np.concatenate([acc(p["attributes"]["POSITION"]) for _, p in prims("X_Lip")]); ly = (ly[:, 1].min()+ly[:, 1].max())/2
    for _, p in prims("MouthInner"): q = acc(p["attributes"]["POSITION"]).astype(float); lo_ = np.maximum(ly-q[:, 1], 0); q[:, 1] += lo_*.55; q[:, 2] -= .004+.25*lo_; p["attributes"]["POSITION"] = add_acc(q.astype(np.float32), p["attributes"]["POSITION"], True)
if CFG.get("ear"): shape_ear(EC[0]/.030, *CFG["ear"])
if CFG.get("slim"): slim_back(CFG["slim"])

# ── 1) 肌 ──
eye = np.concatenate([acc(p["attributes"]["POSITION"]) for _, p in prims("X_Eye")]); el = eye[eye[:, 0] > 0]; EC = (el.min(0)+el.max(0))/2; EF = float(el[:, 2].max())   # 目の中心と、いちばん前
print("eye", np.round(EC, 4), "front", round(EF, 4))
K = EC[0]/0.030                                                             # 顔の大きさの目安（ニットの子の目の位置が 3cm）
def blob(p, cx, dy, r):                                                       # 目の高さから dy の所の、左右対称のぼけた丸（顔の前だけ）
    q = np.sqrt(((np.abs(p[:, 0])-cx*K)/(r[0]*K))**2+((p[:, 1]-EC[1]-dy*K)/(r[1]*K))**2); return (1-ss(q))*ss((p[:, 2]-EF+0.055)/0.03)
def boxf(a, r_):                                                              # 四角いぼかし（合計のまま返す）
    for ax_ in (0, 1): pad = [(r_+1, r_) if k_ == ax_ else (0, 0) for k_ in range(a.ndim)]; s_ = np.cumsum(np.pad(a, pad).astype(np.float64), ax_); n_ = a.shape[ax_]; a = np.take(s_, np.arange(n_)+2*r_+1, ax_)-np.take(s_, np.arange(n_), ax_)
    return a
for nm in CFG["skin"]:
    C = load_tex(nm); H, W = C.shape[:2]; P, M = raster([nm]+[l for l in CFG["lips"] if nm == "X_Face"], W, H); p = P[M]
    if CFG.get("blush"):                                                    # 濃すぎるほおの赤みを弱める（目もとの線・唇は暗い／赤いので残る）
        md = np.median(C[M, :3], 0); q = C[..., :3]; red = np.clip(((q[..., 0]-q[..., 1])-(md[0]-md[1]))/.10, 0, 1)*(q.min(2) > .50)*np.clip(2.5*blob(P.reshape(-1, 3), .036, -.022, (.050, .040)).reshape(H, W), 0, 1); C[..., :3] = q+(md-q)*(red*CFG["blush"])[..., None]
    if CFG.get("face"):                                                     # 目元のしわ：画像に描かれた細い線をぼかす（目の縁の線は残す）
        q = P.reshape(-1, 3); er = np.sqrt(((np.abs(q[:, 0])/K-.030)/.0170)**2+((q[:, 1]-EC[1])/K/.0088)**2); w_ = (ss((er-1.05)/.35)*(1-ss((er-2.6)/.9))*(q[:, 2] > EC[2]-.04*K)).reshape(H, W)*M
        rb = max(4, W//130); num = C[..., :3]*M[..., None]; den = M.astype(np.float64)
        for _ in range(2): num, den = boxf(num, rb), boxf(den, rb); num /= (2*rb+1)**2; den /= (2*rb+1)**2
        C[..., :3] = C[..., :3]*(1-w_[..., None])+(num/np.maximum(den, 1e-6)[..., None])*w_[..., None]; print("eye texture smoothed px", int((w_ > .5).sum()))
        md = np.median(C[M, :3], 0); lw = np.zeros(len(q))                  # 上まぶたは、元の画像の線や黒いにじみを消し、肌の色で塗り直す（二重の線はこのあと 1 本だけ描く）
        for sd, (lo, hi, cy, cz) in LID.items(): u_ = (q[:, 0]*sd-lo)/(hi-lo); dy_ = q[:, 1]-np.polyval(cy, np.clip(u_, 0, 1)); lw = np.maximum(lw, ss((dy_/K-.0004)/.0008)*(1-ss((dy_/K-.012)/.006))*ss((u_+.12)/.14)*(1-ss((u_-1.02)/.18))*(q[:, 2] > EC[2]-.02*K))
        xk, yk = np.abs(q[:, 0])/K, (q[:, 1]-EC[1])/K; lw = np.maximum(lw, ss((xk-.043)/.005)*(1-ss((xk-.068)/.014))*(1-ss((yk-.014)/.014))*(1-ss((-yk+.002)/.012))*(q[:, 2] > EC[2]-.05*K))      # 目尻の外：画像の継ぎ目の線を消す
        lw = (lw.reshape(H, W)*M)[..., None]; C[..., :3] = C[..., :3]*(1-lw)+md*lw
    if CFG.get("iron"):                                                     # 下まぶたのすぐ下に描かれた細い線を、まわりの肌の色でぼかして消す
        q = P.reshape(-1, 3); xk, yk = np.abs(q[:, 0])/K, (q[:, 1]-EC[1])/K; md = np.median(C[M, :3], 0); lo, hi, cy, _ = LID[1]; lr = lower_rim_f(xk); lw = ss((lr-yk-.0006)/.0009)*(1-ss((lr-yk-.010)/.006))*ss((xk-lo/K+.006)/.004)*(1-ss((xk-hi/K-.010)/.006))*(q[:, 2] > EC[2]-.03*K); lw = (lw.reshape(H, W)*M)[..., None]
        rb = max(6, W//90); wt = M*np.clip(1-(lin(C[..., :3]).mean(2) < .30), 0, 1); num = C[..., :3]*wt[..., None]; den = wt.astype(np.float64)
        for _ in range(2): num, den = boxf(num, rb), boxf(den, rb)
        bl = np.where(den[..., None] > 1e-3, num/np.maximum(den, 1e-6)[..., None], md); C[..., :3] = C[..., :3]*(1-lw)+bl*lw; print("under lid painted px", int((lw > .5).sum()))
    if CFG.get("lidpaint") and LID:                                         # 水着・ストリート：上まぶたに描かれた古い二重の線を消す（二重は形のくぼみの 1 本だけにする）
        q = P.reshape(-1, 3); lw = np.zeros(len(q)); rb = max(6, W//70); num = C[..., :3]*M[..., None]; den = M.astype(np.float64)
        for _ in range(2): num, den = boxf(num, rb), boxf(den, rb)
        bl = num/np.maximum(den, 1e-6)[..., None]; bl = bl*(1-CFG["lidpaint"])+np.median(C[M, :3], 0)*CFG["lidpaint"]
        for sd, (lo, hi, cy, cz) in LID.items(): u_ = (q[:, 0]*sd-lo)/(hi-lo); dy_ = q[:, 1]-np.polyval(cy, np.clip(u_, 0, 1)); lw = np.maximum(lw, ss((dy_/K+.0010)/.0010)*(1-ss((dy_/K-.012)/.006))*ss((u_+.12)/.14)*(1-ss((u_-1.02)/.18))*(q[:, 2] > EC[2]-.02*K))
        xk, yk = np.abs(q[:, 0])/K, (q[:, 1]-EC[1])/K; lw = np.maximum(lw, ss((xk-.045)/.004)*(1-ss((xk-.066)/.014))*(1-ss((yk-.014)/.014))*(1-ss((-yk+.002)/.012))*(q[:, 2] > EC[2]-.05*K))      # 目尻の線も消す
        if CFG.get("corner"): lw = np.maximum(lw, ss((xk-.034)/.006)*(1-ss((xk-.060)/.014))*(1-ss((yk-.010)/.010))*(1-ss((-yk-.007)/.009))*(q[:, 2] > EC[2]-.03*K))      # 下まぶたの外側に描かれたしわも消す
        lw = (lw.reshape(H, W)*M)[..., None]; C[..., :3] = C[..., :3]*(1-lw)+bl*lw
    if CFG.get("specks"):                                                   # 口のまわりとあごの下に焼き付いた、小さな暗い点を消す（鼻の穴は残す）
        q = P.reshape(-1, 3); xk, yk = np.abs(q[:, 0])/K, (q[:, 1]-EC[1])/K; rb = max(6, W//60); wt = M.astype(np.float64); num = C[..., :3]*wt[..., None]; den = wt
        for _ in range(2): num, den = boxf(num, rb), boxf(den, rb)
        bl = num/np.maximum(den, 1e-6)[..., None]; dk = ss((bl.mean(2)-C[..., :3].mean(2)-.012)/.02); a = (yk < -.030)*(yk > -.145)*(xk < .075)*~((xk < .017) & (yk > -.056)); lw = (dk*a.reshape(H, W)*M)[..., None]; C[..., :3] = C[..., :3]*(1-lw)+bl*lw; print("specks px", int((lw > .5).sum()))
    c = lin(C[M][:, :3]); lum = c.mean(1)
    def mult(f, tint):
        global c
        c = c*(1+(np.array(tint, np.float32)-1)*np.asarray(f, np.float32).reshape(-1, 1))
    mult(np.ones(len(p)), (0.96, 0.91, 0.87))
    fc = ss((p[:, 1]-EC[1]+.14)/.03); sf = 1-.65*fc                          # 顔は、むらと毛穴を弱めてなめらかに
    mult(rng(noise(p, 38, 3), .38, .66, 0, .45)*sf, (.95, .84, .81)); mult(rng(noise(p, 190, 3), .45, .68, 0, .30)*sf, (.94, .86, .83)); mult(rng(noise(p, 900, 1), .50, .70, 0, .30)*sf, (.90, .83, .79))
    mult(blob(p, 0.040, -0.030, (.030, .024))*CFG["cheek"], (.99, .87, .85)); mult(blob(p, 0, -0.028, (.013, .012)), (.98, .90, .88)); mult(blob(p, 0, -0.082, (.018, .013)), (.99, .94, .92)); mult(blob(p, .029, -0.015, (.020, .007)), (.95, .88, .88))
    if LID and not CFG.get("corner") and not CFG.get("strip"): mult(crease(p, K)*.70, (.60, .42, .37))                             # 二重の線
    if CFG.get("bob", {}).get("style") == "long": mult(scalp(p)*.93, (.09, .07, .065))
    O = C.copy(); O[M, :3] = srgb(c)
    g = lambda a: np.where(M, a, 0)
    # 塗り残し（黒い余白）が縮小表示で縁ににじまないよう、余白を肌の色で埋める
    O[~M, :3] = np.median(O[M, :3], 0)
    nb_, dn_ = O[..., :3]*M[..., None], M.astype(np.float64); rb = 4                 # 継ぎ目に線が出ないよう、余白は、すぐ隣の肌の色を延ばして埋める
    for _ in range(3): nb_, dn_ = boxf(nb_, rb), boxf(dn_, rb)
    k_ = ~M & (dn_ > 1e-3); O[k_, :3] = nb_[k_]/dn_[k_][:, None]
    h = np.zeros((H, W), np.float32); h[M] = (0.6*noise(p, 1100, 2)+0.9*noise(p, 320, 2))*(1-.93*fc)          # 頭と顔は凹凸をほぼなくす（斜めの光で、しわのように光るため）
    cr = crease(p, K) if LID and not CFG.get("corner") and not CFG.get("strip") else np.zeros(len(p)); h[M] -= .5*cr; hx = np.zeros_like(h); hy = np.zeros_like(h)
    mx = M[:, 2:] & M[:, :-2]; my = M[2:] & M[:-2]; hx[:, 1:-1][mx] = (h[:, 2:]-h[:, :-2])[mx]; hy[1:-1][my] = (h[2:]-h[:-2])[my]
    tx = np.full((H, W), 1.0, np.float32); tx[:, 1:-1][mx] = np.linalg.norm(P[:, 2:]-P[:, :-2], axis=2)[mx]; ty = np.full((H, W), 1.0, np.float32); ty[1:-1][my] = np.linalg.norm(P[2:]-P[:-2], axis=2)[my]
    D_ = 0.00013*1.0; sx = np.clip(hx*D_/np.maximum(tx, 1.5e-4), -.35, .35); sy = np.clip(hy*D_/np.maximum(ty, 1.5e-4), -.35, .35)
    n = np.dstack((-sx, sy, np.ones_like(sx))); n /= np.linalg.norm(n, axis=2, keepdims=True)
    r = np.full((H, W), 0.55, np.float32); tz = np.maximum(blob(p, 0, -0.022, (.014, .026)), blob(p, 0, .042, (.045, .030))); rn = rng(noise(p, 260, 3), .35, .65, .46, .60); r[M] = rn+(.57-rn)*fc*.95-0.08*tz
    print(nm, W, "mask", round(float(M.mean()), 3), "slope rms", round(float(np.sqrt((sx[M]**2+sy[M]**2).mean())), 4), "color", np.round(np.median(C[M, :3], 0), 3), "->", np.round(np.median(O[M, :3], 0), 3))
    col = add_tex(nm+"_real", O[..., :3]); nrm = add_tex(nm+"_n", n*.5+.5); ro = add_tex(nm+"_r", np.repeat(r[::2, ::2, None], 3, 2))
    set_mat(nm, col, nrm, ro)
    if nm == "X_Face":
        for l in CFG["lips"]: set_mat(l, col, nrm)
for l, v in CFG["lips"].items(): set_mat(l, factor=v)

# ── 2) 目：虹彩の筋とつや ──
if CFG.get("iris"):                                                          # 黒目がほぼ瞳だけの子は、手本の子の茶色い虹彩に替え、少し大きくする（目玉の貼り方は同じ）
    G_ = Glb(os.path.join(ROOT, "blender", "girl-swim", "export", "girl-swim-before-real.vrm")); im = G_.J["images"][G_.J["textures"][G_.J["materials"][next(i for i, m in enumerate(G_.J["materials"]) if m["name"] == "X_Eye")]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    v_ = G_.J["bufferViews"][im["bufferView"]]; views.append(G_.B[v_.get("byteOffset", 0):v_.get("byteOffset", 0)+v_["byteLength"]]); J["bufferViews"].append({"buffer": 0, "byteLength": v_["byteLength"]}); J["images"].append({"name": "eye_ref", "mimeType": "image/png", "bufferView": len(views)-1}); J["textures"].append(dict(J["textures"][0], source=len(J["images"])-1))
    J["materials"][mat_i("X_Eye")]["pbrMetallicRoughness"]["baseColorTexture"] = {"index": len(J["textures"])-1}
E = load_tex("X_Eye")
if E.shape[0] < 1024: E = load_tex("X_Eye", (1024, 1024))
H, W = E.shape[:2]; e = E[..., :3]; mxc, mnc = e.max(2), e.min(2); sat = np.where(E[..., 3] > .5, (mxc-mnc)/np.maximum(mxc, 1e-3), 0); dark = (mxc < 0.62) & (E[..., 3] > .5) & (mxc > 0.02)
for side in (0, 1):
    s0 = slice(0, W//2) if side == 0 else slice(W//2, W); d = dark[:H//2, s0] & (sat[:H//2, s0] > 0.12); y, x = np.nonzero(d)
    cx, cy = np.median(x), np.median(y); k = (np.abs(x-cx) < W*.06) & (np.abs(y-cy) < H*.09); x, y = x[k], y[k]; cx, cy = (x.min()+x.max())/2, (y.min()+y.max())/2; rx, ry = (x.max()-x.min())/2, (y.max()-y.min())/2
    if CFG.get("iris"):
        g_ = CFG["iris"][0]; Y, X = np.mgrid[0:H//2, 0:W//2]; rr = np.hypot((X-cx)/rx, (Y-cy)/ry); m_ = g_-(g_-1)*ss((rr-1.0)/.6); src_ = E[:H//2, s0].copy(); E[:H//2, s0] = src_[np.clip(np.round(cy+(Y-cy)/m_).astype(int), 0, H//2-1), np.clip(np.round(cx+(X-cx)/m_).astype(int), 0, W//2-1)]; rx *= g_; ry *= g_
        mxc[:H//2, s0] = E[:H//2, s0, :3].max(2); sat[:H//2, s0] = (mxc[:H//2, s0]-E[:H//2, s0, :3].min(2))/np.maximum(mxc[:H//2, s0], 1e-3)
    print("iris", side, round(cx), round(cy), round(rx), round(ry))
    Y, X = np.mgrid[0:H//2, 0:W//2]; dx, dy = (X-cx)/rx, (Y-cy)/ry; rr = np.hypot(dx, dy); an = np.arctan2(dy, dx); t = np.zeros_like(rr)
    for f_, a_ in ((23, .5), (47, .35), (91, .25)):
        tb = R.random(f_); q = (an/(2*np.pi)+.5)*f_; i = q.astype(int) % f_; f = q % 1; t = t+a_*(tb[i]*(1-f)+tb[(i+1) % f_]*f-.5)
    w = ss((sat[:H//2, s0]-.15)/.25)*ss((rr-.38)/.15)*(1-ss((rr-.95)/.1)); L = lin(E[:H//2, s0, :3]); L = L*(1+(1.1*t+.25*(1-np.abs(rr-.62)/.4).clip(0, 1))*w)[..., None]
    E[:H//2, s0, :3] = srgb(np.clip(L, 0, 1))
set_mat("X_Eye", add_tex("eye_real", E[..., :3]), factor=0.09)

# ── 髪の骨の重み：揺れ骨に強く付いていると、歩いたとき髪の下半分が 1 枚の板のように持ち上がる。揺れの割合を減らし、残りは頭へ ──
SWING = CFG.get("swing", 0.4)
def joints(nm):
    mi = J["meshes"].index(prims(nm)[0][0]); sk = J["skins"][next(n for n in J["nodes"] if n.get("mesh") == mi)["skin"]]["joints"]; ns = [J["nodes"][k].get("name") for k in sk]; return ns.index("head"), ns.index("hairSwing")
for nm in CFG["hair"]:
    if CFG.get("bob"): break
    hd, sw = joints(nm)
    for _, p in prims(nm):
        A = p["attributes"]; j = acc(A["JOINTS_0"]).copy(); w = acc(A["WEIGHTS_0"]).copy(); assert w.dtype == np.float32
        k = (j == sw) & (w > 0); mv = (w*k).sum(1)*(1-SWING); w[k] *= SWING; ih = np.where((j == hd).any(1) & ((w*(j == hd)).sum(1) > 0), np.argmax((j == hd)*(w+1e-6), 1), np.argmin(w, 1)); row = np.arange(len(j)); j[row, ih] = hd; w[row, ih] += mv
        w /= w.sum(1, keepdims=True); A["JOINTS_0"], A["WEIGHTS_0"] = add_acc(j, A["JOINTS_0"]), add_acc(w, A["WEIGHTS_0"])

# ── 髪の作り直し（ワンピース 2）：頭の形から測って、丸い内巻きのボブと、眉の下で切りそろえた前髪を 1 枚の面で作る ──
if CFG.get("bob"):
    nm = CFG["bob"]["mat"]; hd, sw = joints(nm); mesh, pr = prims(nm)[0]; A0 = pr["attributes"]
    SKN = np.concatenate([acc(p["attributes"]["POSITION"]) for q in CFG["skin"] for _, p in prims(q)]); Hd = SKN[SKN[:, 1] > EC[1]-.03]
    band = Hd[(Hd[:, 1] > EC[1]+.03) & (Hd[:, 1] < EC[1]+.08)]; HC = np.array([0, EC[1]+.030, (band[:, 2].min()+band[:, 2].max())/2]); CH = EC[1]-.105*K
    print("head center", np.round(HC, 3), "top", round(float(Hd[:, 1].max()), 3), "width", round(float(np.ptp(band[:, 0])), 3), "depth", round(float(np.ptp(band[:, 2])), 3))
    rel = Hd-HC; rl = np.linalg.norm(rel, axis=1); un = rel/rl[:, None]
    def skull(th, ph):                                                    # その向きの頭の半径（th：前が 0、左が +。ph：真上から）
        d = np.array([np.sin(th)*np.sin(ph), np.cos(ph), np.cos(th)*np.sin(ph)]); k = un @ d > np.cos(np.radians(9)); return float(np.percentile(rl[k], 85)) if k.sum() > 2 else np.nan
    TH = np.radians(np.arange(-180, 180, 7.5)); PH = np.radians(np.arange(0, 96, 7.5)); RR = np.array([[skull(a, b) for b in PH] for a in TH]); RR = np.where(np.isnan(RR), np.nanmedian(RR), RR); RR[:, 0] = RR[:, 0].mean()
    for _ in range(3): RR = .5*RR+.25*(np.roll(RR, 1, 0)+np.roll(RR, -1, 0)); RR[:, 1:-1] = .5*RR[:, 1:-1]+.25*(RR[:, :-2]+RR[:, 2:])
    def Rf(th, ph):
        a = ((th+np.pi)/np.radians(7.5)) % len(TH); i = int(a) % len(TH); f = a-int(a); b = min(ph/np.radians(7.5), len(PH)-1.001); j = int(b); g_ = b-j; i2 = (i+1) % len(TH)
        return (RR[i, j]*(1-g_)+RR[i, j+1]*g_)*(1-f)+(RR[i2, j]*(1-g_)+RR[i2, j+1]*g_)*f
    pt = lambda th, ph, r: HC+r*np.array([np.sin(th)*np.sin(ph), np.cos(ph), np.cos(th)*np.sin(ph)])
    s1 = lambda x: float(ss(x))
    def side(th, NT=16, NB=20):                                         # 横と後ろ：頭頂から丸くふくらみ、ほおの横でいちばん広く、肩の上で内へ巻く（聖子ちゃんカット）
        bk = (1-np.cos(th))/2; v0_, v1_, v2_ = CFG["bob"].get("vol", (.017, .013, .019)); vol = lambda ph: (v0_+v1_*s1(ph/np.radians(85))*(1-.35*bk))*K; P_ = [pt(th, np.radians(2+88*t), Rf(th, np.radians(2+88*t))+vol(np.radians(2+88*t))) for t in np.linspace(0, 1, NT)]; a = P_[-1]; r0 = np.hypot(a[0]-HC[0], a[2]-HC[2])      # bk：前寄り 0 〜 真後ろ 1
        if CFG["bob"]["style"] == "short":                                  # ショート：目の高さあたりがいちばん広く、襟足へ向けて首に沿って締まる
            P_ = [pt(th, np.radians(2+88*t), Rf(th, np.radians(2+88*t))+(.013+.004*s1(t*1.2))*K) for t in np.linspace(0, 1, NT)]; a = P_[-1]; r0 = np.hypot(a[0]-HC[0], a[2]-HC[2]); q_ = s1((bk-.35)/.35); yb = (EC[1]-.056*K)*(1-q_)+(CH+.014*K)*q_
            for t in np.linspace(0, 1, NB+1)[1:]: r = r0+.002*K*np.sin(np.pi*min(1, t*1.6))-(.012+.036*q_)*K*s1((t-.25)/.75); P_.append(np.array([HC[0]+np.sin(th)*r, a[1]+(yb-a[1])*t, HC[2]+np.cos(th)*r]))
            return P_
        yb = CH-.014*K
        for t in np.linspace(0, 1, NB+1)[1:]:
            r = r0+v2_*K*(1-.5*bk)*np.sin(np.pi*min(1, t*1.25))-.044*K*s1((t-.58)/.42); P_.append(np.array([HC[0]+np.sin(th)*r, a[1]+(yb-a[1])*t, HC[2]+np.cos(th)*r]))
        return P_
    def bang(th, N=24):                                                 # 前髪：頭頂から扇に広がって目の上まで。両脇は少し長く、ふくらんで横の髪へつながる
        q_ = s1((abs(th)-np.radians(30))/np.radians(30)); yb = EC[1]+(CFG["bob"]["bang"][0]*(1-q_)+CFG["bob"]["bang"][1]*q_ if CFG["bob"].get("bang") else .0190-.040*q_)*K; out = []
        for t in np.linspace(0, 1, N):
            ph = np.radians(4+(104 if CFG["bob"].get("bang") else 100)*t); r = Rf(th*(.90+.10*s1(t*1.3)), ph)+((CFG["bob"]["bangvol"][0] if CFG["bob"].get("bangvol") else .017*.78)+(CFG["bob"]["bangvol"][1] if CFG["bob"].get("bangvol") else .004)*s1(ph/np.radians(85))*q_+(1-q_)*(.006*np.sin(np.pi*min(1, t*1.1))-CFG["bob"].get("press", .0095)*s1(ph/np.radians(88))))*K; out.append(pt(th*(.90+.10*s1(t*1.3)), ph, r))
        y = np.array([q[1] for q in out]); k = int(np.argmax(y < yb)) if (y < yb).any() else N-1
        a = np.array(out[:k+1]); s_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(a, axis=0), axis=1))]; return [np.array([np.interp(x, s_, a[:, c]) for c in range(3)]) for x in np.linspace(0, s_[-1], N)]
    if CFG["bob"]["style"] == "long": long_hair(nm, HC, K)
    else:
        pv, nv, uvv, idx = [], [], [], []
        for th0, th1, n_, fn, u0, u1 in ((np.radians(56), np.radians(304), 73, side, .22, 1.0), (np.radians(-64), np.radians(64), 37, bang, .0, .21)):
            G = np.array([fn((a+np.pi) % (2*np.pi)-np.pi) for a in np.linspace(th0, th1, n_)]); m_ = G.shape[1]
            for _ in range(3): Q = G.copy(); Q[1:-1] = .5*G[1:-1]+.25*(G[:-2]+G[2:]); Q[:, 1:-1] = .5*Q[:, 1:-1]+.25*(Q[:, :-2]+Q[:, 2:]); G = Q
            du = np.gradient(G, axis=0); dv = np.gradient(G, axis=1); N_ = np.cross(dv, du); N_ /= np.linalg.norm(N_, axis=2, keepdims=True)+1e-9; o_ = G-HC; N_ *= np.where((N_*o_).sum(2, keepdims=True) < 0, -1, 1); N_[:, 0] = (0, 1, 0)
            ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2).mean(0))]; ln /= ln[-1]; b0 = len(pv)
            for i in range(n_):
                for j in range(m_): pv.append(G[i, j]); nv.append(N_[i, j]); uvv.append((u0+(u1-u0)*i/(n_-1), .002+.996*ln[j]))
            for i in range(n_-1):
                for j in range(m_-1): a = b0+i*m_+j; idx.extend((a, a+1, a+m_, a+m_, a+1, a+m_+1))
        pv = np.array(pv, np.float32); w1 = .30*ss((EC[1]-.005-pv[:, 1])/.09); jt = DT[J["accessors"][A0["JOINTS_0"]]["componentType"]]
        jn = np.zeros((len(pv), 4), jt); jn[:, 0] = hd; jn[:, 1] = sw; wn = np.zeros((len(pv), 4), np.float32); wn[:, 0] = 1-w1; wn[:, 1] = w1
        pr["attributes"] = {"POSITION": add_acc(pv, A0["POSITION"], True), "NORMAL": add_acc(np.array(nv, np.float32), A0["NORMAL"]), "TEXCOORD_0": add_acc(np.array(uvv, np.float32), A0["TEXCOORD_0"]), "JOINTS_0": add_acc(jn, A0["JOINTS_0"]), "WEIGHTS_0": add_acc(wn, A0["WEIGHTS_0"])}
        pr["indices"] = add_acc(np.array(idx, DT[J["accessors"][pr["indices"]]["componentType"]]), pr["indices"]); J["materials"][pr["material"]]["doubleSided"] = True
        dm = J["meshes"].index(prims(CFG["bob"]["drop"])[0][0]) if CFG["bob"].get("drop") else None         # 前の毛束は外す
        if dm is not None: J["meshes"].pop(dm)
        for n_ in (J["nodes"] if dm is not None else ()):
            if n_.get("mesh") == dm: n_.pop("mesh"); n_.pop("skin", None)
            elif n_.get("mesh", -1) > dm: n_["mesh"] -= 1
        print("bob", len(pv), "verts", len(idx)//3, "tris")

if CFG.get("fit"): fit_hair(CFG["fit"])
if CFG.get("brow"): set_mat("X_Brows_M", add_tex("brow_hair", brow_tex(CFG["brow"]["color"], 1024, 128), jpg=False), factor=.9); J["materials"][mat_i("X_Brows_M")].update(alphaMode="BLEND"); J["materials"][mat_i("X_Brows_M")].pop("alphaCutoff", None)
if CFG.get("bob", {}).get("brow_hair"): set_mat("X_Brows_M", add_tex("brow_hair", brow_tex(CFG["bob"]["brow_hair"]), jpg=False)); J["materials"][mat_i("X_Brows_M")].update(alphaMode="BLEND"); J["materials"][mat_i("X_Brows_M")].pop("alphaCutoff", None)      # 毛を 1 本ずつ描いた、縁のやわらかい眉
elif CFG.get("bob", {}).get("brow"): C = load_tex("X_Brows_M"); C[..., :3] = CFG["bob"]["brow"]; set_mat("X_Brows_M", add_tex("brow_real", C, jpg=False))      # 眉の色を髪に合わせる

# ── 3) 髪：毛の筋（画像の縦が毛の流れ） ──
def n1(cells, W):
    a = R.random(cells); x = np.arange(W)/W*cells; i = x.astype(int); f = x-i; f = f*f*(3-2*f); return a[i % cells]*(1-f)+a[(i+1) % cells]*f
for nm, k in CFG["hair"].items():
    C = load_tex(nm); s0 = C.shape[0]
    if CFG.get("bob", {}).get("mat") == nm:                                                              # 作り直したボブ：色は元の髪の色、毛先は毛束ごとに不ぞろい
        b_ = np.array(CFG["bob"]["color"]); C = np.ones((2048, 2048, 4), np.float32); C[..., :3] = b_; s0 = 2048
        stp = lambda c_: R.random(c_+1)[np.linspace(0, c_, 2048, endpoint=False).astype(int)]
        cut = np.where(np.arange(2048) < 2048*.215, .992-.030*(.55*stp(260)+.45*stp(900))**1.5, .992-.045*(.55*stp(170)+.45*stp(700))**1.4); C[(np.arange(2048)[:, None]+.5)/2048 > cut[None, :], 3] = 0
    if s0 < 2048: C = load_tex(nm, (2048, 2048))
    H, W = C.shape[:2]; v, u = np.mgrid[0:H, 0:W].astype(np.float32); u /= W; v /= H
    def lines(cells, amp, ph):
        c_ = int(cells*k); t = n1(c_, W*2); return t[(((u+amp*np.sin(v*7+ph)+amp*.5*np.sin(v*17+u*40+ph)) % 1)*W*2).astype(int) % (W*2)]
    h = .45*lines(60, .002, 0)+.35*lines(190, .0015, 1)+.30*lines(480, .001, 2)+.18*lines(900, .0006, 3); h = (h-h.mean())/h.std(); fine = lines(700, .001, 4)
    op = C[..., 3] > .5; base = np.median(C[op, :3], 0); d = np.abs(C[..., :3]-base).max(2)
    odd = (C[..., 2] > C[..., 0]) | (d > .12); C[odd, :3] = base                                  # 焼き残し（紫がかった点）を髪の色で埋める
    C[~op, :3] = base                                                                                  # 透ける所の色が、ふちににじまないように
    if CFG.get("wisp"):                                                     # 前髪をすく：額の上のほうは詰まったまま、毛先側だけを、先細りの毛束に分ける（上まで抜くと地肌が見えて薄毛に見える）
        ub, vb = CFG["wisp"]; tooth = v/vb; al_ = np.ones((H, W), np.float32)
        for n_, s0_, s1_, op_ in ((17, *CFG.get("wisp_from", (.70, .86)), .30), (40, *CFG.get("wisp_from", (.78, .95)), .36)):                             # 毛束の数、分かれ始める高さの幅、毛先でのすき間の割合
            ed = (np.arange(1, n_)+R.uniform(-.32, .32, n_-1))/n_*ub; hw = ub/n_*op_*R.uniform(.40, 1.0, n_-1)*.5; st = R.uniform(s0_, s1_, n_-1); ph_ = R.uniform(0, 6.28, n_-1)
            for a_, b_, c_, h_ in zip(ed, hw, st, ph_):
                x0 = max(0, int((a_-b_-.004)*W)); x1 = int((a_+b_+.004)*W)+2; q_ = slice(x0, x1); T_ = tooth[:, q_]; w_ = b_*np.clip((T_-c_)/(1-c_), 0, 1)**.8*W                      # すき間の半分の幅（画素）
                o_ = np.clip(np.abs((u[:, q_]-a_-.0011*np.sin(T_*5+h_))*W)-w_+.5, 0, 1); al_[:, q_] = np.minimum(al_[:, q_], np.where((T_ > c_) & (w_ > .7) & (T_ <= 1.02), o_, 1))       # 1 画素より細いすき間は、点々に途切れるので作らない。縁はなめらかに
        if CFG.get("trim"): ct_ = CFG["trim"]+.030*R.random(261)[np.linspace(0, 260/ub, W, endpoint=False).astype(int).clip(0, 260)]-.012*R.random(901)[np.linspace(0, 900/ub, W, endpoint=False).astype(int).clip(0, 900)]; al_ = np.minimum(al_, np.clip((ct_[None, :]-tooth)*vb*H+.5, 0, 1))      # 前髪を少し短く（眉が隠れすぎないように）
        C[..., 3] = np.minimum(C[..., 3], np.where(u < ub, al_, 1))
    L = lin(C[..., :3])*np.clip(.92+CFG.get("streak", .20)*h+.25*(fine-.5), .35, 1.8)[..., None]
    g = (np.roll(h, -1, 1)-np.roll(h, 1, 1))*.5; nx = np.clip(-g*.38, -.6, .6); nn = np.dstack((nx*.5+.5, np.full_like(nx, .5), np.sqrt(1-nx*nx)*.5+.5))
    set_mat(nm, add_tex(nm+"_real", np.dstack((srgb(np.clip(L, 0, 1)), C[..., 3])), jpg=False), add_tex(nm+"_n", nn), add_tex(nm+"_r", np.repeat(np.clip((.70 if CFG.get("bob") else .54)-.05*h+.10*(fine-.5), .40, .82)[::2, ::2, None], 3, 2)))
    print(nm, s0, "->", W, "fixed px", int((odd & op).sum()), "base", np.round(base, 3))

# ── 4) 殻の髪（ワンピース・水着）に、細い毛束を重ねる ──
S = CFG.get("strands")
if S:
    W = H = 1024; P, M, Nn, VI = raster([S["mat"]], W, H, True); mesh, pr = prims(S["mat"])[0]; A = pr["attributes"]; rnd = np.random.default_rng(11)
    J_, Wt = acc(A["JOINTS_0"]), acc(A["WEIGHTS_0"]); al = load_tex(S["mat"], (W, H))[..., 3] > .5
    def at(u, v):
        x = int(np.clip(u*W, 0, W-1)); y = int(np.clip(v*H, 0, H-1)); return (P[y, x], Nn[y, x], VI[y, x]) if M[y, x] and al[y, x] else None
    pv, nv, uvv, src, idx = [], [], [], [], []
    def strand(u, v0, v1, seg, width, lift, sway):
        ph = rnd.uniform(0, 6.28); row = []; tu = np.clip(u+rnd.uniform(-.02, .02), .01, .99)
        for s_ in range(seg+1):
            t = s_/seg; v = v0+(v1-v0)*t; q = at(u, v); a = at(u, v-.012) or q; b = at(u, v+.012) or q
            if q is None: break
            row.append((t, v, q, b[0]-a[0]))
        if len(row) < seg*.6: return
        L = row[-1][0]; b0 = len(pv)
        for t, v, (c, n, vi), d in row:
            t = t/L; n = n/(np.linalg.norm(n)+1e-9); d = d/(np.linalg.norm(d)+1e-9); sd = np.cross(n, d); sd /= np.linalg.norm(sd)+1e-9
            w = width*float(ss(t/.18))*(1-.88*float(ss((t-.62)/.38)))*.5; c = c+n*(lift*float(ss(t/.45))*(1-.75*float(ss((t-.6)/.4))))+sd*sway*np.sin(ph+t*3.6)*float(ss(t/.5))*(1-.7*float(ss((t-.7)/.3)))
            for z in (-1, 0, 1): pv.append(c+sd*w*z-n*(.0011 if z else 0)); m_ = n+sd*z*.22; nv.append(m_/np.linalg.norm(m_)); uvv.append((tu+.011*z, min(v, S["long"][2]-.06 if tu > S["long"][0] else S["bang"][2]-.03))); src.append(vi)
        for s_ in range(len(row)-1):
            for z in range(2): a = b0+s_*3+z; idx.extend((a, a+3, a+1, a+1, a+3, a+4))
    for kind, n_ in zip(("long", "bang"), S["n"]):
        u0, u1, ve = S[kind]
        for k in range(n_):
            u = u0+(u1-u0)*(k+.5+rnd.uniform(-.45, .45))/n_
            if kind == "long": strand(u, rnd.uniform(.02, .13), ve-rnd.uniform(0, .06), 14, rnd.uniform(.008, .018), rnd.uniform(.0010, .0026), rnd.uniform(.0005, .003))
            else: strand(u, rnd.uniform(.03, .10), ve-rnd.uniform(.002, .02), 8, rnd.uniform(.006, .011), rnd.uniform(.0008, .0018), rnd.uniform(.0003, .0010))
    src = np.array(src); idt = DT[J["accessors"][pr["indices"]]["componentType"]]; f4 = np.float32
    new = {"attributes": {"POSITION": add_acc(np.array(pv, f4), A["POSITION"], True), "NORMAL": add_acc(np.array(nv, f4), A["NORMAL"]), "TEXCOORD_0": add_acc(np.array(uvv, f4), A["TEXCOORD_0"]),
                          "JOINTS_0": add_acc(J_[src], A["JOINTS_0"]), "WEIGHTS_0": add_acc(Wt[src], A["WEIGHTS_0"])}, "indices": add_acc(np.array(idx, idt), pr["indices"]), "material": pr["material"]}
    mesh["primitives"].append(new); print("strands", len(idx)//3, "tris")

if CFG.get("bob") and CFG["bob"]["style"] != "long": hair_layers(CFG["bob"]["mat"], HC, CH, K, CFG["bob"]["style"])
if CFG.get("fingers"): fix_fingers(CFG["fingers"])
if CFG.get("shoulder"): narrow_shoulders(CFG["shoulder"])
if CFG.get("head"): shrink_head(*CFG["head"])

# ── 使わなくなった材質・形のデータを外す ──
um = sorted({p["material"] for m in J["meshes"] for p in m["primitives"]}); assert not J["extensions"]["VRMC_vrm"].get("expressions", {}).get("preset", {}).get("happy", {}).get("materialColorBinds")
for m in J["meshes"]:
    for p in m["primitives"]: p["material"] = um.index(p["material"])
J["materials"] = [J["materials"][k] for k in um]
ur = [(d, k) for m in J["meshes"] for p in m["primitives"] for d in [p["attributes"]]+p.get("targets", []) for k in d]+[(p, "indices") for m in J["meshes"] for p in m["primitives"]]+[(s_, "inverseBindMatrices") for s_ in J["skins"]]
assert not J.get("animations"); ua = sorted({d[k] for d, k in ur}); am = {a: i for i, a in enumerate(ua)}; seen = set()
for d, k in ur:
    if (id(d), k) not in seen: seen.add((id(d), k)); d[k] = am[d[k]]
J["accessors"] = [J["accessors"][a] for a in ua]; live = {a["bufferView"] for a in J["accessors"] if "bufferView" in a}

# 表情の動きは、動く頂点だけを書いて軽くする（体の頂点の大半は動かない）
for m in J["meshes"]:
    for p in m["primitives"]:
        for q in p.get("targets", []):
            for k, a_i in q.items():
                a = J["accessors"][a_i]
                if "sparse" in a or a_i not in range(len(J["accessors"])): continue
                v = acc(a_i); nz = np.nonzero(np.abs(v).max(1) > 1e-7)[0]
                if len(nz) > .6*len(v): continue
                if not len(nz): nz = np.array([0])
                a.pop("bufferView"); a.pop("byteOffset", None); a["sparse"] = {"count": len(nz), "indices": {"bufferView": add_view(nz.astype(np.uint32).tobytes()), "componentType": 5125}, "values": {"bufferView": add_view(np.ascontiguousarray(v[nz], np.float32).tobytes())}}
live = {a["bufferView"] for a in J["accessors"] if "bufferView" in a} | {a["sparse"][k]["bufferView"] for a in J["accessors"] if "sparse" in a for k in ("indices", "values")}

# ── 書き出す（使わなくなった画像・データは入れない） ──
def tex_refs(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k.endswith("Texture") and isinstance(v, dict) and "index" in v: yield v
            yield from tex_refs(v)
    elif isinstance(o, list):
        for v in o: yield from tex_refs(v)
refs = list(tex_refs(J["materials"])); used = sorted({r["index"] for r in refs}); keep_i = sorted({J["textures"][t]["source"] for t in used})
thumb = J["extensions"]["VRMC_vrm"]["meta"].get("thumbnailImage")
if thumb is not None: keep_i = sorted(set(keep_i) | {thumb})
drop = {J["images"][i]["bufferView"] for i in range(len(J["images"])) if i not in keep_i}
for r_ in refs: r_["index"] = used.index(r_["index"])
J["textures"] = [dict(J["textures"][t], source=keep_i.index(J["textures"][t]["source"])) for t in used]; J["images"] = [J["images"][i] for i in keep_i]
if thumb is not None: J["extensions"]["VRMC_vrm"]["meta"]["thumbnailImage"] = keep_i.index(thumb)
vm = {}; nvw = []; out = bytearray()
for i, (v, b) in enumerate(zip(J["bufferViews"], views)):
    if i in drop or (i not in live and i not in {J["images"][q]["bufferView"] for q in range(len(J["images"]))}): continue
    while len(out) % 4: out.append(0)
    v = dict(v, byteOffset=len(out), byteLength=len(b)); vm[i] = len(nvw); nvw.append(v); out += b
while len(out) % 4: out.append(0)
for a in J["accessors"]:
    if "bufferView" in a: a["bufferView"] = vm[a["bufferView"]]
    for k in ("indices", "values"):
        if "sparse" in a: a["sparse"][k]["bufferView"] = vm[a["sparse"][k]["bufferView"]]
for i in J["images"]: i["bufferView"] = vm[i["bufferView"]]
J["bufferViews"] = nvw; J["buffers"] = [{"byteLength": len(out)}]
js = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode("utf-8"); js += b" "*(-len(js) % 4)
dst = os.path.join(OUT, "girl-%s-real.vrm" % NAME)
with open(dst, "wb") as f: f.write(struct.pack("<4sII", b"glTF", 2, 28+len(js)+len(out))+struct.pack("<II", len(js), 0x4E4F534A)+js+struct.pack("<II", len(out), 0x004E4942)+out)
shutil.rmtree(TMP); print("wrote", dst, round(os.path.getsize(dst)/1e6, 1), "MB")

# 怒り・悲しみの動きを足す（ワンピース 2 は元のモデルに入っている）
if NAME != "onepiece2": sys.path.insert(0, os.path.join(ROOT, "blender", "common")); sys.dont_write_bytecode = True; from add_moods import add_moods; add_moods(NAME, dst, dst)
