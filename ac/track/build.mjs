// vrsample の「GT サーキット」をアセットコルサのコース mod にする。依存なし（Node と Chrome だけ）
//   node ac/track/build.mjs [--src vrsample のフォルダー]
// 出力：out/content/tracks/gt_circuit/ と、確認用の絵 check/*.jpg。vrsample もゲームのフォルダーも書き換えない
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('src', path.join(here, '..', '..')));
const ID = 'gt_circuit';
const out = path.join(here, 'out', 'content', 'tracks', ID);
const check = path.join(here, 'check');
const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
for (const d of ['ai', 'data', 'ui']) fs.mkdirSync(path.join(out, d), { recursive: true });
fs.mkdirSync(check, { recursive: true });

// ---------- kn5 の書き出し ----------
class Bin {
  constructor() { this.parts = []; }
  raw(b) { this.parts.push(b); return this; }
  i32(...v) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return this.raw(b); }
  f32(...v) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return this.raw(b); }
  u8(...v) { return this.raw(Buffer.from(v)); }
  str(s) { const b = Buffer.from(s, 'utf8'); return this.i32(b.length).raw(b); }
  done() { return Buffer.concat(this.parts); }
}
/** RGBA → 縮小画像つきの DDS（A8R8G8B8） */
function dds({ w, h, data }, alpha) {
  const levels = []; let cur = Buffer.from(data, 'base64'); let cw = w; let ch = h;
  for (;;) {
    const bgra = Buffer.alloc(cur.length);
    for (let i = 0; i < cur.length; i += 4) { bgra[i] = cur[i + 2]; bgra[i + 1] = cur[i + 1]; bgra[i + 2] = cur[i]; bgra[i + 3] = alpha ? cur[i + 3] : 255; }
    levels.push(bgra); if (cw === 1 && ch === 1) break;
    const nw = Math.max(1, cw >> 1); const nh = Math.max(1, ch >> 1); const next = Buffer.alloc(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, a = 0, ws = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = (Math.min(ch - 1, y * 2 + dy) * cw + Math.min(cw - 1, x * 2 + dx)) * 4; const k = alpha ? cur[p + 3] + 0.01 : 1; r += cur[p] * k; g += cur[p + 1] * k; b += cur[p + 2] * k; a += cur[p + 3]; ws += k; }
      next.set([r / ws, g / ws, b / ws, a / 4].map(Math.round), (y * nw + x) * 4);
    }
    cur = next; cw = nw; ch = nh;
  }
  const H = Buffer.alloc(128); H.write('DDS ', 0, 'latin1');
  [[4, 124], [8, 0x2100f], [12, h], [16, w], [20, w * 4], [28, levels.length], [76, 32], [80, 0x41], [88, 32], [92, 0xff0000], [96, 0xff00], [100, 0xff], [104, 0xff000000], [108, 0x401008]].forEach(([o, v]) => H.writeUInt32LE(v >>> 0, o));
  return Buffer.concat([H, ...levels]);
}
const MAT = {   // 明るさの係数：ambient, diffuse, specular, 鋭さ
  asphalt: [0.36, 0.4, 0.12, 12], pitroad: [0.36, 0.4, 0.1, 12], line: [0.38, 0.4, 0.1, 12], curb: [0.38, 0.4, 0.15, 20], grass: [0.34, 0.34, 0.0, 10], concrete: [0.38, 0.4, 0.03, 10],
  rail: [0.38, 0.4, 0.3, 40], marks: [0.3, 0.3, 0.05, 10], sea: [0.4, 0.35, 0.8, 120], tree: [0.42, 0.3, 0, 10], checker: [0.38, 0.4, 0.1, 12], sign: [0.42, 0.4, 0.05, 10], boards: [0.42, 0.4, 0.05, 10], distance: [0.42, 0.4, 0.05, 10], palette: [0.38, 0.4, 0.06, 15],
};
function writeKn5(d) {
  const b = new Bin(); const names = Object.keys(d.textures);
  b.raw(Buffer.from('sc6969', 'latin1')).i32(5).i32(names.length);
  for (const n of names) { const t = dds(d.textures[n], n === 'tree' || n === 'marks'); b.i32(1).str(`${n}.dds`).i32(t.length).raw(t); }
  const mats = [...new Set(d.meshes.map((m) => m.mat))]; b.i32(mats.length);
  for (const n of mats) {
    const [a0, d0, sp, ex] = MAT[n]; const a = +(a0 * 0.85).toFixed(3), di = +(d0 * 0.65).toFixed(3);   /* ほかのコースの明るさ（中央値 0.3 / 0.2）に近づける。元の値だと白っぽい */ const tree = n === 'tree';
    b.str(n).str(tree ? 'ksTree' : 'ksPerPixel').u8(n === 'marks' ? 1 : 0, tree ? 1 : 0).i32(0);
    const props = { ksAmbient: a, ksDiffuse: di, ksSpecular: sp, ksSpecularEXP: ex, ksEmissive: 0, ksAlphaRef: tree ? 0.35 : 0 };
    b.i32(Object.keys(props).length); for (const [k, v] of Object.entries(props)) b.str(k).f32(v, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    b.i32(1).str('txDiffuse').i32(0).str(`${n}.dds`);
  }
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  b.i32(1).str('gt_circuit').i32(d.meshes.length + d.dummies.length).u8(1).f32(...identity);
  for (const q of d.dummies) { const [tx, tz] = q.t; b.i32(1).str(q.name).i32(0).u8(1).f32(tz, 0, -tx, 0, 0, 1, 0, 0, tx, 0, tz, 0, ...q.pos, 1); }
  for (const m of d.meshes) {
    const nv = m.pos.length / 3; if (nv > 65535) throw new Error(`${m.name}: 頂点が多すぎます ${nv}`);
    b.i32(2).str(m.name).i32(0).u8(1).u8(/^(terrain|sea|1GRASS|1ROAD|1PITLANE|1KERB|skid|start|grid|pitbox)/.test(m.name) ? 0 : 1, 1, m.transparent ? 1 : 0).i32(nv);
    const v = Buffer.alloc(nv * 44); const lo = [1e9, 1e9, 1e9]; const hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nv; i++) {
      const p = m.pos.slice(i * 3, i * 3 + 3); const n = m.nor.slice(i * 3, i * 3 + 3); const tan = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
      [...p, ...n, m.uv[i * 2], m.uv[i * 2 + 1], ...tan].forEach((x, k) => v.writeFloatLE(x, i * 44 + k * 4)); p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); });
    }
    b.raw(v).i32(m.idx.length); const ix = Buffer.alloc(m.idx.length * 2); m.idx.forEach((x, i) => ix.writeUInt16LE(x, i * 2)); b.raw(ix);
    const c = lo.map((x, k) => (x + hi[k]) / 2); b.i32(mats.indexOf(m.mat), 0).f32(0, m.lod ?? 0, ...c, Math.hypot(...hi.map((x, k) => x - c[k]))).u8(1);
  }
  const f = b.done(); fs.writeFileSync(path.join(out, `${ID}.kn5`), f); return f.length;
}

// ---------- AI のライン ----------
function writeAi(file, pts, closed, limit) {
  const n = pts.length; const P = pts.map((q) => q.p); const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(...P[i].map((x, k) => x - P[i - 1][k])));
  const ds = len[n - 1] / (n - 1); const at = (i) => (closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)));
  const radius = P.map((_, i) => { const a = pts[at(i - 5)].fwd, b = pts[at(i + 5)].fwd; return (10 * ds) / (Math.abs(Math.atan2(a[0] * b[2] - a[2] * b[0], a[0] * b[0] + a[2] * b[2])) || 1e-4); });
  const v = radius.map((r) => Math.min(limit, Math.sqrt(1.3 * 9.81 * r)));
  for (let k = 0; k < 2; k++) { for (let i = 2 * n; i--;) { if (!closed && i >= n - 1) continue; v[at(i)] = Math.min(v[at(i)], Math.sqrt(v[at(i + 1)] ** 2 + 2 * 10 * ds)); } for (let i = 1; i < 2 * n; i++) { if (!closed && i >= n) break; const q = v[at(i - 1)]; v[at(i)] = Math.min(v[at(i)], Math.sqrt(q ** 2 + 2 * Math.max(0.5, 8 - q * 0.09) * ds)); } }
  const b = new Bin(); b.i32(7, n, 0, 0); P.forEach((p, i) => b.f32(...p, len[i]).i32(i)); b.i32(n);
  let lap = 0;
  pts.forEach((q, i) => { const acc = (v[at(i + 1)] ** 2 - v[i] ** 2) / (2 * ds); lap += ds / v[i]; b.f32(v[i], acc > -0.5 ? 1 : 0, acc < -2 ? Math.min(1, -acc / 11) : 0, 0, Math.min(10000, radius[i]), q.left, q.right, 0, 1, 0, 1, 0, i ? len[i] - len[i - 1] : 0, ...q.fwd, 0, 0); });
  b.i32(0); fs.writeFileSync(path.join(out, 'ai', file), b.done()); return lap;
}

// ---------- 設定 ----------
const write = (f, t) => fs.writeFileSync(path.join(out, f), t.replace(/\r?\n/g, '\r\n'));
function configs(d) {
  const S = (KEY, o) => ({ KEY, FRICTION: 1, DAMPING: 0, WAV: '', WAV_PITCH: 0, FF_EFFECT: 'NULL', DIRT_ADDITIVE: 0, BLACK_FLAG_TIME: 0, IS_VALID_TRACK: 1, SIN_HEIGHT: 0, SIN_LENGTH: 0, IS_PITLANE: 0, VIBRATION_GAIN: 0, VIBRATION_LENGTH: 0, ...o });
  const list = [S('ROAD', { FRICTION: 0.98 }), S('PITLANE', { FRICTION: 0.97, IS_PITLANE: 1 }), S('KERB', { FRICTION: 0.93, WAV: 'kerb.wav', WAV_PITCH: 1.3, FF_EFFECT: 1, VIBRATION_GAIN: 0.8, VIBRATION_LENGTH: 1.5 }),
    S('GRASS', { FRICTION: 0.6, WAV: 'grass.wav', DIRT_ADDITIVE: 1, IS_VALID_TRACK: 0, SIN_HEIGHT: 0.02, SIN_LENGTH: 0.5, VIBRATION_GAIN: 0.2, VIBRATION_LENGTH: 0.6 })];   // WALL は書かない。ここに書いた面は「走れる路面」になり、壁をすり抜ける（ほかのコース 365 個も書いていない）
  write('data/surfaces.ini', list.map((s, i) => `[SURFACE_${i}]\n${Object.entries(s).map(([k, v]) => `${k}=${v}`).join('\n')}\n`).join('\n'));
  const xs = d.fast.map((q) => q.p[0]); const zs = d.fast.map((q) => q.p[2]); const m = 20; const mn = [Math.min(...xs), Math.min(...zs)]; const mx = [Math.max(...xs), Math.max(...zs)];
  const map = { w: Math.ceil(mx[0] - mn[0] + 2 * m), h: Math.ceil(mx[1] - mn[1] + 2 * m), ox: m - mn[0], oz: m - mn[1] };
  write('data/map.ini', `[PARAMETERS]\nWIDTH=${map.w}\nHEIGHT=${map.h}\nMARGIN=${m}\nSCALE_FACTOR=1\nMAX_SIZE=1600\nX_OFFSET=${map.ox.toFixed(3)}\nZ_OFFSET=${map.oz.toFixed(3)}\nDRAWING_SIZE=10\n`);
  write('data/lighting.ini', '[LIGHTING]\nSUN_PITCH_ANGLE=45\nSUN_HEADING_ANGLE=40\n');
  write('data/crew.ini', '[HEADER]\nSIDE=-1\n');
  write('data/groove.ini', '[HEADER]\nGROOVES_NUMBER=0\n');
  // TV カメラ：16 か所。外側の高い所から追う
  const n = 16; const N = d.fast.length;
  const cams = Array.from({ length: n }, (_, i) => { const a = i / n; const q = d.fast[Math.floor(((i + 0.5) / n) * N)]; const k = q.w > 0 ? -1 : 1; const lat = k * (q.e > 0.3 ? 7.0 : 14.5) - q.w; const p = [q.p[0] + q.fwd[2] * lat, q.p[1] + 5, q.p[2] - q.fwd[0] * lat]; const t = d.fast[Math.floor(a * N)].p; const f = [0, 1, 2].map((j) => t[j] - p[j]); const l = Math.hypot(...f); return { a, b: (i + 1) / n, p, f: f.map((x) => x / l) }; });
  write('data/cameras.ini', `[HEADER]\nVERSION=3\nCAMERA_COUNT=${n}\nSET_NAME=TV 1\n\n` + cams.map((c, i) => `[CAMERA_${i}]\nNAME=cam${i}\nPOSITION=${c.p.map((x) => x.toFixed(3)).join(' ,')}\nFORWARD=${c.f.map((x) => x.toFixed(5)).join(' ,')}\nUP=0 ,1 ,0\nMIN_FOV=8\nMAX_FOV=45\nIN_POINT=${c.a.toFixed(4)}\nOUT_POINT=${c.b.toFixed(4)}\nSHADOW_SPLIT0=50\nSHADOW_SPLIT1=150\nSHADOW_SPLIT2=500\nNEAR_PLANE=0.5\nFAR_PLANE=5000\nMIN_EXPOSURE=0\nMAX_EXPOSURE=10000\nDOF_FACTOR=0\nDOF_RANGE=10000\nDOF_FOCUS=0\nDOF_MANUAL=0\nSPLINE=\nSPLINE_ROTATION=0\nFOV_GAMMA=0.5\nSPLINE_ANIMATION_LENGTH=15\nIS_FIXED=0\n`).join('\n'));
  write('ui/ui_track.json', JSON.stringify({ name: '二人の休日 GTサーキット', description: '海の見える丘のふもとにある、立体交差の 8 の字コース。「二人の休日」のコースを、国際基準（FIA 付則 O）の設計の考え方に合わせて広げた。', tags: ['circuit', 'original', 'fictional', 'japan'], geotags: ['', ''], country: 'Japan', city: '', length: String(Math.round(d.report.length)), width: '12', pitboxes: '12', run: 'clockwise', author: '', version: '0.1' }, null, 2));
  return map;
}

// ---------- 画面なしの Chrome ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.kn5': 'application/octet-stream' };
let uploaded = null;
const html = '<!doctype html><meta charset=utf-8><link rel=icon href="data:,"><script type=importmap>{"imports":{"three":"/vendor/three/three.module.js","three/addons/":"/vendor/three/addons/","@pixiv/three-vrm":"/vendor/three-vrm/three-vrm.module.min.js"}}</script><script type=module src=/ac/page.js></script><script type=module src=/ac/view.js></script>';
// vrsample の中心線は、コーナーの途中できつくなったりゆるんだりする。ファイルは変えず、ブラウザーへ渡す時だけ、なめらかにした線に差し替える
// （飾り・スタンド・壁も同じ線から作られるので、全部そろって動く）。SMOOTH は、これより短い波打ちを消す長さ（m）
const SMOOTH = 144;
// 国際基準（FIA 付則 O 2023）に合わせた大きさ：形はそのままで 1.8 倍。スタート線から最初のコーナーまで 250m 以上、GT の選手権の 3.7km 以上を満たす
const CLIMB = { from: -460, to: 0, ease: 130, r: 40 };
const SCALE = 1.8; const SHIFT = 270;   // SHIFT：西の丘に食い込まないように東へずらす
const RULES = { startAt: 480, grid: 20, bridgeHeight: 6, bridgeRamp: 330 };
function smoothed(code) {
  const a = code.indexOf('const curve = '); const end = 'const tangents = samples.map('; const b = code.indexOf('\n', code.indexOf(end));
  if (a < 0 || code.indexOf(end) < a) throw new Error('circuit.js の中心線の書き方が変わっています');
  for (const [k, v] of Object.entries(RULES)) { const re = new RegExp(`(\\n  ${k}: )[\\d.]+,`); if (!re.test(code)) throw new Error(`circuit.js に ${k} がない`); }
  let head = code.slice(0, a); for (const [k, v] of Object.entries(RULES)) head = head.replace(new RegExp(`(\\n  ${k}: )[\\d.]+,`), `$1${v},`);
  head = head.replace(/(\n  startAt: )/, `\n  shift: ${SHIFT},$1`);
  const zone = /export const CIRCUIT_ZONE = .*;/; if (!zone.test(code)) throw new Error('CIRCUIT_ZONE がない');
  const tail = code.slice(b).replace(zone, "export const CIRCUIT_ZONE = (() => { const X = samples.map((p) => p.x + CIRCUIT.origin.x), Y = samples.map((p) => p.z + CIRCUIT.origin.z); return { minX: Math.min(...X) - 85, maxX: Math.max(...X) + 85, minZ: Math.min(...Y) - 85, maxZ: Math.max(...Y) + 85, y: CIRCUIT.origin.y }; })();");
  return `import { smoothLine, tangent } from '/ac/smooth.js';\n${head}const curve = new THREE.CatmullRomCurve3(POINTS.map(([x, z]) => new THREE.Vector3(x * ${SCALE} + ${SHIFT}, 0, z * ${SCALE})), true, 'centripetal'); curve.arcLengthDivisions = 8000;
const LINE = (() => { const n = Math.round(curve.getLength()); return smoothLine(curve.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.z]), ${SMOOTH}, ${JSON.stringify(CLIMB)}); })();
export const CIRCUIT_LENGTH = LINE.length;
const N = LINE.length;
const samples = LINE.map(([x, z]) => new THREE.Vector3(x, 0, z));
const tangents = LINE.map((_, i) => { const [x, z] = tangent(LINE, i); return new THREE.Vector3(x, 0, z); });${tail}`;
}
const server = createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (req.method === 'POST') { const c = []; req.on('data', (x) => c.push(x)).on('end', () => { uploaded = JSON.parse(Buffer.concat(c)); res.end('ok'); }); return; }
  if (u === '/') { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(html); return; }
  const own = /^\/src\/(circuit|trackside|hill)\.js$/.test(u);   // コースの元の形は base に持つ（vrsample の側は、このコースと同じ形に書き換え済みなので、そこからは作れない）
  const root = u.startsWith('/ac/') ? here : own ? path.join(here, 'base') : src; const f = path.join(root, path.normalize(own ? u.replace('/src/', '/') : u.replace(/^\/ac\//, '/')));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  if (u === '/src/trackside.js') { res.writeHead(200, { 'Content-Type': MIME['.js'] }); res.end(fs.readFileSync(f, 'utf8').replaceAll('1 / 75', '1 / 135').replace('quality >= 1 ? 10 : 6', '6').replace('s += 0.72', 's += 0.9')); return; }   // 1.8 倍になった分、コーナーと見なす半径も広げる
  if (u === '/src/circuit.js') { res.writeHead(200, { 'Content-Type': MIME['.js'] }); res.end(smoothed(fs.readFileSync(f, 'utf8'))); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-circuit-ac-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
try {
  let ws; for (let i = 0; i < 80 && !ws; i++) { await sleep(200); try { const dp = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; ws = (await (await fetch(`http://127.0.0.1:${dp}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* まだ */ } }
  const sock = new WebSocket(ws); await new Promise((r) => { sock.onopen = r; });
  let id = 0; const wait = new Map(); const errors = [];
  sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  for (let i = 0; i < 100 && !errors.length; i++) { await sleep(150); if (await ev('Boolean(window.acReady && window.viewReady)')) break; }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('取り出し', JSON.stringify(await ev('acBuild()'), (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
  const size = writeKn5(uploaded); const map = configs(uploaded);
  const lap = writeAi('fast_lane.ai', uploaded.fast, true, 75); writeAi('pit_lane.ai', uploaded.pit, false, 22);
  console.log(`kn5 ${(size / 1e6).toFixed(1)}MB、AI の目安 1 周 ${lap.toFixed(1)} 秒`);
  const shots = await ev(`viewAll(${JSON.stringify({ map, id: ID, line: uploaded.fast.map((q) => [q.p[0], q.p[2]]) })})`);
  for (const [n, u] of Object.entries(shots.images)) { const b = Buffer.from(u.split(',')[1], 'base64'); const f = { 'map.png': ['map.png'], 'outline.png': ['ui', 'outline.png'], 'preview.png': ['ui', 'preview.png'] }[n]; fs.writeFileSync(f ? path.join(out, ...f) : path.join(check, n), b); }
  console.log('検査', JSON.stringify(shots.tests, null, 1)); if (errors.length) console.log('エラー', errors.slice(0, 5).join('\n'));
  await send('Browser.close');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await sleep(400); chrome.kill(); server.close(); await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 使用中なら残す */ } process.exit(); }
