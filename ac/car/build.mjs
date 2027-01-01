// vrsample の GT3（自作の架空車）をアセットコルサの車 mod にする。依存なし（Node と Chrome だけ）
//   node ac/car/build.mjs [--src vrsample のフォルダー]
// 出力：out/content/cars/vr_gt3/ と、確認用の絵 check/*.jpg。vrsample もゲームのフォルダーも書き換えない
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { buildDriver, DRIVER } from './driver.mjs';

const here = import.meta.dirname;
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('src', path.join(here, '..', '..')));
const ID = 'vr_gt3';
const out = path.join(here, 'out', 'content', 'cars', ID);
const check = path.join(here, 'check');
const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SKINS = { '00_blue_7': { name: 'Blue #7', number: '7', color: 0x2a5ad8 }, '01_pink_23': { name: 'Pink #23', number: '23', color: 0xf06aa8 } };   // プレイヤーの車・女の子の車
for (const d of ['data', 'ui', ...Object.keys(SKINS).map((s) => `skins/${s}`)]) fs.mkdirSync(path.join(out, d), { recursive: true });
fs.mkdirSync(check, { recursive: true });
const { CARS } = await import(pathToFileURL(path.join(src, 'src', 'cardynamics.js')));
const C = CARS.gt3;

// ---------- 書き出しの道具 ----------
class Bin {
  constructor() { this.parts = []; }
  raw(b) { this.parts.push(b); return this; }
  i32(...v) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return this.raw(b); }
  f32(...v) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return this.raw(b); }
  u8(...v) { return this.raw(Buffer.from(v)); }
  str(s) { const b = Buffer.from(s, 'utf8'); return this.i32(b.length).raw(b); }
  done() { return Buffer.concat(this.parts); }
}
/** 1 色の DDS（8x8、縮小画像つき） */
function solid([r, g, b, a = 255]) {
  const H = Buffer.alloc(128); H.write('DDS ', 0, 'latin1');
  [[4, 124], [8, 0x2100f], [12, 8], [16, 8], [20, 32], [28, 4], [76, 32], [80, 0x41], [88, 32], [92, 0xff0000], [96, 0xff00], [100, 0xff], [104, 0xff000000], [108, 0x401008]].forEach(([o, v]) => H.writeUInt32LE(v >>> 0, o));
  const px = Buffer.alloc((64 + 16 + 4 + 1) * 4); for (let i = 0; i < px.length; i += 4) px.set([b, g, r, a], i); return Buffer.concat([H, px]);
}
const hex = (c) => [c >> 16, (c >> 8) & 255, c & 255];
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));

// ---------- GLB を読む ----------
const glb = fs.readFileSync(path.join(src, 'models', 'gt3.glb'));
const jl = glb.readUInt32LE(12); const G = JSON.parse(glb.toString('utf8', 20, 20 + jl)); const bin = glb.subarray(28 + jl);
function accessor(i) {
  const a = G.accessors[i], v = G.bufferViews[a.bufferView]; const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]; const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  const read = { 5121: 'readUInt8', 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' }[a.componentType]; const stride = v.byteStride ?? n * size; const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); const r = new Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) r[k * n + c] = bin[read](base + k * stride + c * size); return r;
}
const parts = {};   // 部品名 → { t, prims: { 材質: { pos, nor, idx } } }
for (const n of G.nodes) { const p = { t: n.translation ?? [0, 0, 0], axis: n.extras?.axis, prims: {} }; for (const q of G.meshes[n.mesh].primitives) p.prims[G.materials[q.material].name] = { pos: accessor(q.attributes.POSITION), nor: accessor(q.attributes.NORMAL), idx: accessor(q.indices) }; parts[n.name] = p; }

// ---------- 車の寸法（ゲームの物理の原点は重心、モデルの原点は車の真ん中の地面） ----------
const AXLE_F = parts.Wheel_LF.t[2], AXLE_R = parts.Wheel_LR.t[2]; const WB = AXLE_F - AXLE_R; const TRACK = parts.Wheel_LF.t[0] * 2; const R = parts.Wheel_LF.t[1];
const FRONT = C.b / C.wheelBase;                    // 前輪に乗る重さの割合（vrsample の a・b から）
const OFF = [0, -C.cgHeight, WB * (1 - FRONT) - AXLE_F];   // モデル → 重心からの位置
const phys = (p) => p.map((v, i) => v + OFF[i]);
const STEER = { lock: 225, ratio: 13 };
// ドライバー（ドレスコーデの女の子）。目の位置と座席は、この子の体格に合わせる
const girl = await buildDriver({ src, Bin, solid, steer: { at: parts.Steer.t, axis: parts.Steer.axis }, lock: STEER.lock });
const EYE = [girl.eye[0], girl.eye[1], girl.eye[2] + 0.01];
{ // 座席を、背中に触れるところまで前へ出す（元の座席は体の大きい人の位置）
  const p = parts.Body.prims.Seat.pos, front = {}; for (let i = 0; i < p.length; i += 3) { if (Math.abs(p[i] - 0.38) > 0.1 || p[i + 1] < 0.55 || parts.Body.prims.Seat.nor[i + 2] < 0.3) continue; const k = Math.floor(p[i + 1] / 0.05); front[k] = Math.max(front[k] ?? -9, p[i + 2]); }
  const gap = Object.keys(front).filter((k) => girl.back[k] !== undefined).map((k) => girl.back[k] - front[k]); const slide = Math.max(0, Math.min(0.19, Math.min(...gap) + 0.01)); for (let i = 2; i < p.length; i += 3) p[i] += slide; girl.report.座席を前へ = +slide.toFixed(3); girl.report.背中のすき間 = gap.map((x) => +(x - slide).toFixed(3));
}

// ---------- 材質 ----------
const SH = { matte: 'ksPerPixel', gloss: 'ksPerPixelReflection' };
const MAT = {   // shader, ambient, diffuse, specular, 鋭さ, 映り込み [C, EXP, MAX]
  Paint: [SH.gloss, 0.4, 0.42, 0.6, 90, [0.04, 4, 0.45]], Stripe: [SH.gloss, 0.4, 0.42, 0.5, 80, [0.04, 4, 0.4]], Carbon: [SH.gloss, 0.5, 0.5, 0.4, 50, [0.03, 4, 0.25]], Alloy: [SH.gloss, 0.3, 0.3, 0.8, 50, [0.25, 2, 0.5]], Chrome: [SH.gloss, 0.25, 0.25, 1, 120, [0.5, 2, 0.9]], GlassDark: [SH.gloss, 0.4, 0.4, 0.8, 150, [0.06, 4, 0.5]], Cage: [SH.gloss, 0.35, 0.4, 0.4, 40, [0.05, 4, 0.2]],
  CabHead: [SH.gloss, 0.45, 0.45, 0.6, 90, [0.05, 4, 0.4]], CabTail: [SH.gloss, 0.45, 0.45, 0.6, 90, [0.05, 4, 0.4]], GlassClear: [SH.gloss, 0.3, 0.3, 1, 200, [0.06, 4, 0.6]], GlassClear2: [SH.gloss, 0.3, 0.3, 1, 200, [0.06, 4, 0.6]],
  Dark: [SH.matte, 0.5, 0.45, 0.05, 10], Suede: [SH.matte, 0.5, 0.5, 0, 5], Seat: [SH.matte, 0.5, 0.5, 0.03, 8], Belt: [SH.matte, 0.4, 0.45, 0.05, 10], Trim: [SH.matte, 0.5, 0.5, 0.12, 20], Amber: [SH.matte, 0.45, 0.45, 0.3, 40], Tire: [SH.matte, 0.55, 0.55, 0.06, 8], Mirror: [SH.matte, 0.6, 0.4, 0, 1], Display: [SH.matte, 0.3, 0.3, 0, 1], RimShade: [SH.matte, 0.4, 0.4, 0, 1],
};
const CLEAR = new Set(['GlassClear', 'GlassClear2']);
const colors = { Display: [6, 7, 9, 255], RimShade: [20, 20, 22, 255] };
for (const m of G.materials) { const [r, g, b, a] = m.pbrMetallicRoughness.baseColorFactor; colors[m.name] = [srgb(r), srgb(g), srgb(b), Math.round(a * 255)]; }
colors.Paint = [...hex(SKINS['00_blue_7'].color), 255]; colors.Mirror = [120, 125, 130, 255];

// ---------- 階層 ----------
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const at = (t, m = I) => [...m.slice(0, 12), ...t, 1];
const node = (name, matrix = I, children = []) => ({ name, matrix, children });
const mesh = (name, mat, g, opt = {}) => ({ name, mat, ...g, ...opt });
const faces = (g, keep) => { const idx = []; for (let i = 0; i < g.idx.length; i += 3) { const c = [0, 1, 2].map((k) => (g.pos[g.idx[i] * 3 + k] + g.pos[g.idx[i + 1] * 3 + k] + g.pos[g.idx[i + 2] * 3 + k]) / 3); const n = [0, 1, 2].map((k) => g.nor[g.idx[i] * 3 + k]); if (keep(c, n)) idx.push(g.idx[i], g.idx[i + 1], g.idx[i + 2]); } return compact({ ...g, idx }); };
function compact(g) { const map = new Map(); const pos = [], nor = [], uv = []; const idx = g.idx.map((i) => { if (!map.has(i)) { map.set(i, map.size); pos.push(...g.pos.slice(i * 3, i * 3 + 3)); nor.push(...g.nor.slice(i * 3, i * 3 + 3)); if (g.uv) uv.push(...g.uv.slice(i * 2, i * 2 + 2)); } return map.get(i); }); return { pos, nor, idx, ...(g.uv ? { uv } : {}) }; }
const both = (g) => { const n = g.pos.length / 3; const back = []; for (let i = 0; i < g.idx.length; i += 3) back.push(g.idx[i] + n, g.idx[i + 2] + n, g.idx[i + 1] + n); return { pos: [...g.pos, ...g.pos], nor: [...g.nor, ...g.nor.map((x) => -x)], idx: [...g.idx, ...back] }; };

const body = parts.Body.prims; const root = node(ID);
const INSIDE = ['Suede', 'Seat', 'Cage', 'Amber'];
for (const [m, g] of Object.entries(body)) { if (INSIDE.includes(m) || CLEAR.has(m) || m === 'Mirror' || m === 'CabTail') continue; root.children.push(mesh(`BODY_${m}`, m, g)); }
// テール：上の帯（尾灯とブレーキ）と、下の真ん中のランプ（ブレーキだけ）
root.children.push(mesh('TAIL_LIGHT', 'CabTail', faces(body.CabTail, (c) => c[1] > 0.5)), mesh('BRAKE_LIGHT', 'CabTail', faces(body.CabTail, (c) => c[1] <= 0.5)));
// 鏡：運転席を向いた面だけを映す。映像は 1 枚を、左・真ん中・右で分け合う
const MIRRORS = [['L', (x) => x > 0.5, [0, 0.3]], ['C', (x) => Math.abs(x) < 0.5, [0.25, 0.75]], ['R', (x) => x < -0.5, [0.7, 1]]];
const mirrorNodes = MIRRORS.map(([k, on, [u0, u1]]) => {
  const g = faces(body.Mirror, (c, n) => on(c[0]) && n[2] < -0.5); const xs = g.pos.filter((_, i) => i % 3 === 0), ys = g.pos.filter((_, i) => i % 3 === 1); const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  g.uv = xs.flatMap((x, i) => [u0 + ((x1 - x) / (x1 - x0)) * (u1 - u0), 1 - (ys[i] - y0) / (y1 - y0)]); return mesh(`MIRROR_${k}`, 'Mirror', g);   // 運転席から見て左（+X）が u の小さいほう
});
root.children.push(...mirrorNodes);

// ハンドル：ローカル Z（前向き）のまわりに回る
const ax = parts.Steer.axis; if (!Array.isArray(ax)) throw new Error('Steer に axis がありません');
const zA = ax.map((v) => v * (ax[2] > 0 ? 1 : -1)); const xA = [1, 0, 0]; const yA = [zA[1] * 0 - zA[2] * 0, zA[2], -zA[1]];
const steerM = at(parts.Steer.t, [...xA, 0, ...yA, 0, ...zA, 0]);
const toLocal = (a) => { const r = []; for (let i = 0; i < a.length; i += 3) { const p = a.slice(i, i + 3); for (const q of [xA, yA, zA]) r.push(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]); } return r; };
const steer = (lod) => node(`STEER_${lod}`, steerM, Object.entries(parts.Steer.prims).map(([m, g]) => mesh(`STEER_${lod}_${m}`, m, { pos: toLocal(g.pos), nor: toLocal(g.nor), idx: g.idx })));
const inside = (lod) => INSIDE.filter((m) => body[m]).map((m) => mesh(`COCKPIT_${lod}_${m}`, m, body[m]));
// メーター：vrsample と同じ場所に、目のほうを向けた黒い画面
const DASH = [0.38, 0.906, 0.345]; const sub = (a, b) => a.map((v, i) => v - b[i]); const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }; const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dz = unit(sub(DASH, EYE)), dx = unit(cross([0, 1, 0], dz)), dy = cross(dz, dx);
const dash = node('DASH_DISPLAY', at(DASH, [...dx, 0, ...dy, 0, ...dz, 0]), [mesh('DISPLAY_SCREEN', 'Display', { pos: [0.08, -0.04, 0, -0.08, -0.04, 0, -0.08, 0.04, 0, 0.08, 0.04, 0], nor: [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], idx: [0, 1, 2, 0, 2, 3] })]);
root.children.push(node('COCKPIT_HR', I, [...inside('HR'), steer('HR'), dash]), node('COCKPIT_LR', I, [...inside('LR'), steer('LR')]));

// 車輪：WHEEL_ は回る、SUSP_ は上下と切れ角だけ（キャリパー）
for (const k of ['LF', 'RF', 'LR', 'RR']) {
  const w = parts[`Wheel_${k}`]; const c = parts[`Caliper_${k}`]; const of = (m, pre) => w.prims[m] && mesh(`${pre}_${k}_${m}`, m, w.prims[m]);
  root.children.push(node(`WHEEL_${k}`, at(w.t), [node(`TYRE_${k}`, I, [of('Tire', 'TYRE'), of('Stripe', 'TYRE')].filter(Boolean)), node(`RIM_${k}`, I, [of('Alloy', 'RIM'), of('Belt', 'RIM'), of('Dark', 'RIM')].filter(Boolean)), node(`DISC_${k}`, I, [of('Cage', 'DISC')].filter(Boolean))]));
  root.children.push(node(`SUSP_${k}`, at(c.t), Object.entries(c.prims).map(([m, g]) => mesh(`CALIPER_${k}`, m, g))));
}
// 透ける物は最後に描く
// ガラスは外向きの面だけ。内向きの面を残すと、車内から見た景色に白い膜がかかる
const outward = (g) => faces({ ...g, nor: triNormals(g) }, (c, n) => c[0] * n[0] + (c[1] - 0.8) * n[1] + (c[2] + 0.4) * n[2] > 0);
function triNormals(g) { const r = g.nor.slice(); for (let i = 0; i < g.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => g.pos.slice(g.idx[i + k] * 3, g.idx[i + k] * 3 + 3)); const u = sub(b, a), v = sub(c, a); const n = cross(u, v); if (Math.hypot(...n) > 1e-12 && r[g.idx[i] * 3] * n[0] + r[g.idx[i] * 3 + 1] * n[1] + r[g.idx[i] * 3 + 2] * n[2] < 0) throw new Error('ガラスの面と法線の向きが合いません'); } return r; }
for (const m of CLEAR) if (body[m]) { const g = outward(body[m]); console.log(`ガラス ${m}：面 ${body[m].idx.length / 3} → 外向き ${g.idx.length / 3}`); root.children.push(mesh(`GLASS_${m}`, m, g, { clear: true })); }

function writeKn5(file, top, withMaterials) {
  const b = new Bin(); const used = []; const walk = (d) => { if (d.mat && !used.includes(d.mat)) used.push(d.mat); d.children?.forEach(walk); }; walk(top);
  b.raw(Buffer.from('sc6969', 'latin1')).i32(5);
  if (withMaterials) {
    b.i32(used.length); for (const m of used) { const t = solid(colors[m]); b.i32(1).str(`${m}.dds`).i32(t.length).raw(t); }
    b.i32(used.length);
    for (const m of used) {
      const [shader, a, d, s, e, f] = MAT[m]; b.str(m).str(shader).u8(CLEAR.has(m) ? 1 : 0, 0).i32(0);
      const props = { ksAmbient: a, ksDiffuse: d, ksSpecular: s, ksSpecularEXP: e, ksEmissive: 0, ksAlphaRef: 0, ...(f ? { fresnelC: f[0], fresnelEXP: f[1], isAdditive: 0, fresnelMaxLevel: f[2] } : {}) };
      b.i32(Object.keys(props).length); for (const [k, v] of Object.entries(props)) b.str(k).f32(v, 0, 0, 0, 0, 0, 0, 0, 0, 0); b.i32(1).str('txDiffuse').i32(0).str(`${m}.dds`);
    }
  } else b.i32(0).i32(1).str('GL').str('GL').u8(0, 0).i32(0).i32(0).i32(0);
  const put = (d) => {
    if (!d.mat) { b.i32(1).str(d.name).i32(d.children.length).u8(1).f32(...d.matrix); d.children.forEach(put); return; }
    const n = d.pos.length / 3; if (n > 65535 || !n) throw new Error(`${d.name}: 頂点数 ${n}`);
    b.i32(2).str(d.name).i32(0).u8(1).u8(d.clear ? 0 : 1, 1, d.clear ? 1 : 0).i32(n); const v = Buffer.alloc(n * 44); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) { const p = d.pos.slice(i * 3, i * 3 + 3), q = d.nor.slice(i * 3, i * 3 + 3); const u = d.uv ? d.uv.slice(i * 2, i * 2 + 2) : [p[0] + 0.5, p[2] + 0.5]; [...p, ...q, ...u, ...(Math.abs(q[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])].forEach((x, k) => v.writeFloatLE(x, i * 44 + k * 4)); p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }); }
    b.raw(v).i32(d.idx.length); const ix = Buffer.alloc(d.idx.length * 2); d.idx.forEach((x, i) => ix.writeUInt16LE(x, i * 2)); b.raw(ix); const c = lo.map((x, k) => (x + hi[k]) / 2);
    b.i32(withMaterials ? used.indexOf(d.mat) : 0, 0).f32(0, 0, ...c, Math.hypot(...hi.map((x, k) => x - c[k]))).u8(1);
  };
  put(top); const f = b.done(); fs.writeFileSync(path.join(out, file), f); return f.length;
}
// 衝突の形：前から後ろへ輪切りをつないだ、閉じた 1 つのかたまり。面は必ず外向き（裏返しだと、ほかの車とすり抜ける）
const hull = (() => {
  // [前後, 下, 窓の下, 上, 幅（窓の下）, 幅（上）]
  const rings = [[2.28, 0.16, 0.36, 0.5, 0.76, 0.7], [2, 0.12, 0.48, 0.66, 0.95, 0.85], [1.42, 0.12, 0.6, 0.84, 0.99, 0.86], [0.85, 0.12, 0.7, 0.93, 0.99, 0.82], [0.1, 0.12, 0.76, 1.24, 0.99, 0.62], [-0.7, 0.12, 0.76, 1.28, 0.99, 0.62], [-1.4, 0.12, 0.76, 1.08, 0.99, 0.7], [-1.9, 0.12, 0.7, 0.94, 0.97, 0.8], [-2.25, 0.24, 0.6, 0.84, 0.88, 0.76]];
  const pos = [], idx = []; const N = 8; for (const [z, lo, belt, top, w, t] of rings) for (const [x, y] of [[w * 0.94, lo], [w, (lo + belt) / 2], [w, belt], [t, top], [-t, top], [-w, belt], [-w, (lo + belt) / 2], [-w * 0.94, lo]]) pos.push(x, y, z);
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + ((k + 1) % N), c = a + N, d = b + N; idx.push(a, c, b, b, c, d); } const e = (rings.length - 1) * N; for (let k = 1; k + 1 < N; k++) idx.push(0, k, k + 1, e, e + k + 1, e + k);
  const P = (i) => pos.slice(i * 3, i * 3 + 3); const nor = new Array(pos.length).fill(0); let volume = 0; const edges = new Map();
  for (let i = 0; i < idx.length; i += 3) { const t = idx.slice(i, i + 3); const [a, b, c] = t.map(P); const n = cross(sub(b, a), sub(c, a)); volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6; for (const v of t) n.forEach((x, k) => { nor[v * 3 + k] += x; }); for (let k = 0; k < 3; k++) { const key = `${t[k]}>${t[(k + 1) % 3]}`; edges.set(key, (edges.get(key) ?? 0) + 1); } }
  const open = [...edges].filter(([k, n]) => n !== 1 || !edges.has(k.split('>').reverse().join('>'))).length; if (open || volume <= 0) throw new Error(`衝突の形がおかしい: すき間 ${open} 体積 ${volume.toFixed(2)}`);
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]); for (let k = 0; k < 3; k++) nor[i + k] /= l; } console.log(`衝突の形：頂点 ${pos.length / 3} 面 ${idx.length / 3} 体積 ${volume.toFixed(2)}m3 すき間 ${open}`); return { pos, nor, idx };
})();
const colliderRoot = node('FBX: collider.fbx', I, [node('COLLIDER', I, [mesh('COLLIDER', 'Dark', hull)])]);
// ---------- 物理 ----------
const write = (f, t) => fs.writeFileSync(path.join(out, 'data', f), t.replace(/\r?\n/g, '\r\n'));
const ini = (o) => Object.entries(o).map(([s, kv]) => `[${s}]\n${Object.entries(kv).map(([k, v]) => `${k}=${v}`).join('\n')}\n`).join('\n');
const lut = (rows) => rows.map((r) => r.join('|')).join('\n') + '\n'; const f3 = (v) => v.map((x) => +x.toFixed(5)).join(',');
const torque = (rpm) => C.torque.peak * Math.max(C.torque.floor, 1 - ((rpm - C.torque.at) / C.torque.width) ** 2) * C.efficiency;
const ARM = 0.14;
const T = C.tire; const HUB = [38, 42]; const rate = [125000, 150000]; const G0 = 9.81;
const corner = [C.mass * FRONT / 2, C.mass * (1 - FRONT) / 2]; const rod = corner.map((m, i) => ((m - HUB[i]) * G0) / rate[i]); const damp = corner.map((m, i) => 2 * Math.sqrt(rate[i] * (m - HUB[i])));
function physics() {
  // 目・ミラー・車載カメラ・dash_cam はモデルの座標（地面から）。重心からではない（ほかの車 80 台のハンドルの位置で確認）
  write('car.ini', ini({
    HEADER: { VERSION: 1 }, INFO: { SCREEN_NAME: 'Futari no Kyujitsu GT3' },
    BASIC: { GRAPHICS_OFFSET: f3(OFF), GRAPHICS_PITCH_ROTATION: 0, TOTALMASS: C.mass, INERTIA: `1.70,1.10,${Math.sqrt((12 * C.inertia) / C.mass - 1.7 ** 2).toFixed(3)}` },
    GRAPHICS: { DRIVEREYES: f3(EYE), ONBOARD_EXPOSURE: 20, OUTBOARD_EXPOSURE: 30, ON_BOARD_PITCH_ANGLE: -3, BUMPER_CAMERA_POS: f3(phys([0, 0.62, 2.45])), BONNET_CAMERA_POS: f3(phys([0, 1.12, 0.75])), MIRROR_POSITION: f3([0, 1.3, 0.5]), VIRTUAL_MIRROR_ENABLED: 1, SHAKE_MUL: 1, USE_ANIMATED_SUSPENSIONS: 0, FUEL_LIGHT_MIN_LITERS: 8, BUMPER_CAMERA_PITCH: 0, BONNET_CAMERA_PITCH: -2, CHASE_CAMERA_PITCH: 0 },
    CONTROLS: { FFMULT: 1.8, STEER_ASSIST: 1, STEER_LOCK: STEER.lock, STEER_RATIO: STEER.ratio, LINEAR_STEER_ROD_RATIO: ((ARM * Math.PI) / 180).toFixed(5) },
    FUEL: { CONSUMPTION: 0.0045, FUEL: 30, MAX_FUEL: 110 }, FUELTANK: { POSITION: '0,-0.10,-0.40' }, RIDE: { PICKUP_FRONT_HEIGHT: (0.10 - C.cgHeight).toFixed(3), PICKUP_REAR_HEIGHT: (0.115 - C.cgHeight).toFixed(3) }, RULES: { MIN_HEIGHT: 0.05 },
    PIT_STOP: { TYRE_CHANGE_TIME_SEC: 10, FUEL_LITER_TIME_SEC: 0.2, BODY_REPAIR_TIME_SEC: 5, ENGINE_REPAIR_TIME_SEC: 5, SUSP_REPAIR_TIME_SEC: 5 },
  }));
  const susp = (i) => ({ TYPE: 'DWB', BASEY: (R - C.cgHeight).toFixed(4), TRACK: TRACK.toFixed(3), ROD_LENGTH: rod[i].toFixed(4), HUB_MASS: HUB[i], RIM_OFFSET: 0, WBCAR_TOP_FRONT: '0.42,0.13,0.15', WBCAR_TOP_REAR: '0.42,0.13,-0.15', WBCAR_BOTTOM_FRONT: '0.46,-0.11,0.16', WBCAR_BOTTOM_REAR: '0.46,-0.11,-0.16', WBTYRE_TOP: i ? '0.12,0.16,0' : '0.12,0.16,-0.014', WBTYRE_BOTTOM: i ? '0.08,-0.13,0' : '0.08,-0.13,0.014', WBCAR_STEER: `0.45,-0.06,${i ? -ARM : ARM}`, WBTYRE_STEER: `0.10,-0.07,${i ? -ARM : ARM}`, TOE_OUT: i ? -0.0004 : 0.0001, STATIC_CAMBER: i ? -2.2 : -3, SPRING_RATE: rate[i], PROGRESSIVE_SPRING_RATE: 0, BUMP_STOP_RATE: 120000, BUMPSTOP_UP: 0.05, BUMPSTOP_DN: 0.06, PACKER_RANGE: 0.1, DAMP_BUMP: Math.round(damp[i] * 0.5), DAMP_FAST_BUMP: Math.round(damp[i] * 0.28), DAMP_FAST_BUMPTHRESHOLD: 0.06, DAMP_REBOUND: Math.round(damp[i] * 0.75), DAMP_FAST_REBOUND: Math.round(damp[i] * 0.4), DAMP_FAST_REBOUNDTHRESHOLD: 0.06 });
  write('suspensions.ini', ini({ HEADER: { VERSION: 2 }, BASIC: { WHEELBASE: WB.toFixed(3), CG_LOCATION: FRONT.toFixed(4) }, ARB: { FRONT: 42000, REAR: 15000 }, FRONT: susp(0), REAR: susp(1), GRAPHICS_OFFSETS: Object.fromEntries(['LF', 'RF', 'LR', 'RR'].flatMap((k) => [[`WHEEL_${k}`, 0], [`SUSP_${k}`, 0]])), DAMAGE: { MIN_VELOCITY: 40, GAIN: 0.0002, MAX_DAMAGE: 0.05, DEBUG_LOG: 0 } }));
  const expo = (1 + Math.log2(1 - T.loadLoss)).toFixed(4);   // 荷重が 2 倍で踏ん張りの割合が loadLoss 落ちる
  const tyre = (i, name, s, k) => { const mu = T.mu * (i ? T.rear : T.front) * k; return { NAME: name, SHORT_NAME: s, WIDTH: 0.305, RADIUS: R, RIM_RADIUS: 0.2413, ANGULAR_INERTIA: C.wheelInertia, DAMP: 500, RATE: 320000, DY0: mu.toFixed(4), DY1: -0.04, DX0: (mu * T.long).toFixed(4), DX1: -0.04, WEAR_CURVE: 'wear.lut', SPEED_SENSITIVITY: 0.002, RELAXATION_LENGTH: Math.min(0.1, T.relax), CX_MULT: 1.02, RADIUS_ANGULAR_K: 0.01, BRAKE_DX_MOD: 0.05, ROLLING_RESISTANCE_0: 12, ROLLING_RESISTANCE_1: 0.0006, ROLLING_RESISTANCE_SLIP: 4500, FLEX: 0.0004, CAMBER_GAIN: 0.13, DCAMBER_0: 1.2, DCAMBER_1: -13, FRICTION_LIMIT_ANGLE: (((i ? T.peakRear : T.peakFront) * 180) / Math.PI).toFixed(2), XMU: 0.25, PRESSURE_STATIC: 20, PRESSURE_SPRING_GAIN: 9000, PRESSURE_FLEX_GAIN: 0.5, PRESSURE_RR_GAIN: 0.5, PRESSURE_D_GAIN: 0.005, PRESSURE_IDEAL: 27, FZ0: T.loadRef, LS_EXPY: expo, LS_EXPX: expo, DX_REF: (mu * T.long).toFixed(4), DY_REF: mu.toFixed(4), FLEX_GAIN: 0.16, FALLOFF_LEVEL: 0.86, FALLOFF_SPEED: 3 }; };
  const heat = (i) => ({ SURFACE_TRANSFER: 0.016, PATCH_TRANSFER: 0.00027, CORE_TRANSFER: 0.0011, INTERNAL_CORE_TRANSFER: 0.005, FRICTION_K: i ? 0.054 : 0.058, ROLLING_K: 0.2, PERFORMANCE_CURVE: 'temperature.lut', GRAIN_GAMMA: 1, GRAIN_GAIN: 0.2, BLISTER_GAMMA: 1, BLISTER_GAIN: 0.2, COOL_FACTOR: 1.8, SURFACE_ROLLING_K: 1 });
  write('tyres.ini', ini({ HEADER: { VERSION: 7 }, COMPOUND_DEFAULT: { INDEX: 0 }, FRONT: tyre(0, 'Slick', 'S', 1), REAR: tyre(1, 'Slick', 'S', 1), THERMAL_FRONT: heat(0), THERMAL_REAR: heat(1), FRONT_1: tyre(0, 'Slick Hard', 'H', 0.96), REAR_1: tyre(1, 'Slick Hard', 'H', 0.96), THERMAL_FRONT_1: heat(0), THERMAL_REAR_1: heat(1) }));
  write('wear.lut', lut([[0, 99], [1, 100], [15, 99], [40, 96], [80, 90]])); write('temperature.lut', lut([[0, 0.82], [30, 0.9], [50, 0.96], [70, 0.99], [80, 1], [105, 1], [120, 0.98], [150, 0.92], [200, 0.8]]));
  write('engine.ini', ini({ HEADER: { VERSION: 1, POWER_CURVE: 'power.lut', COAST_CURVE: 'FROM_COAST_REF' }, ENGINE_DATA: { ALTITUDE_SENSITIVITY: 0.1, INERTIA: 0.12, LIMITER: C.redline, LIMITER_HZ: 30, MINIMUM: C.idle }, COAST_REF: { RPM: C.redline, TORQUE: C.engineBrake, NON_LINEARITY: 0 }, COAST_DATA: { COAST0: 0, COAST1: 0, COAST: 0.0000015 }, COAST_CURVE: { FILENAME: 'coast.lut' }, DAMAGE: { TURBO_BOOST_THRESHOLD: 2, TURBO_DAMAGE_K: 1, RPM_THRESHOLD: C.redline + 400, RPM_DAMAGE_K: 1 } }));
  write('power.lut', lut(Array.from({ length: 20 }, (_, i) => [i * 500, torque(i * 500).toFixed(1)]))); write('throttle.lut', lut([[0, 0], [25, 25], [50, 50], [75, 75], [100, 100]]));
  write('drivetrain.ini', ini({ HEADER: { VERSION: 2 }, TRACTION: { TYPE: 'RWD' }, GEARS: { COUNT: C.ratios.length, GEAR_R: -3.4, ...Object.fromEntries(C.ratios.map((g, i) => [`GEAR_${i + 1}`, g])), FINAL: C.finalDrive }, DIFFERENTIAL: { POWER: C.diffLock, COAST: 0.3, PRELOAD: C.diffPreload }, GEARBOX: { CHANGE_UP_TIME: C.shiftCut * 1000, CHANGE_DN_TIME: 100, AUTO_CUTOFF_TIME: C.shiftCut * 1000, SUPPORTS_SHIFTER: 0, VALID_SHIFT_RPM_WINDOW: 900, CONTROLS_WINDOW_GAIN: 0.4, INERTIA: 0.02 }, CLUTCH: { MAX_TORQUE: 900 }, AUTOCLUTCH: { UPSHIFT_PROFILE: 'NONE', DOWNSHIFT_PROFILE: 'DOWNSHIFT_PROFILE', USE_ON_CHANGES: 1, MIN_RPM: 2500, MAX_RPM: 4200 }, DOWNSHIFT_PROFILE: { POINT_0: 10, POINT_1: 110, POINT_2: 170 }, AUTOBLIP: { ELECTRONIC: 1, POINT_0: 10, POINT_1: 110, POINT_2: 150, LEVEL: 0.7 }, DAMAGE: { RPM_WINDOW_K: 100 }, AUTO_SHIFTER: { UP: 8500, DOWN: 5600, SLIP_THRESHOLD: 1.1, GAS_CUTOFF_TIME: 0.2 } }));
  write('brakes.ini', ini({ HEADER: { VERSION: 1 }, DATA: { MAX_TORQUE: Math.round((C.brakeForce * R) / 2), FRONT_SHARE: C.brakeFront, HANDBRAKE_TORQUE: 2200, COCKPIT_ADJUSTABLE: 1, ADJUST_STEP: 0.5 } }));
  // 空力：vrsample の CL・A と Cd・A を、前後の車軸の真上で受ける（前後の配分 aeroFront がそのまま出る）
  const wing = (NAME, z, file, angle) => ({ NAME, CHORD: 1, SPAN: 1, POSITION: f3([0, 0, z]), LUT_AOA_CL: `${file}_cl.lut`, LUT_GH_CL: '', CL_GAIN: 1, LUT_AOA_CD: `${file}_cd.lut`, LUT_GH_CD: '', CD_GAIN: 1, ANGLE: angle, ...Object.fromEntries(['FRONT', 'REAR', 'LEFT', 'RIGHT'].flatMap((s) => [[`ZONE_${s}_CL`, 0], [`ZONE_${s}_CD`, 0]])), YAW_CL_GAIN: 0 });
  const zF = WB * (1 - FRONT), zR = -WB * FRONT; const clF = C.downforce * C.aeroFront, clR = C.downforce * (1 - C.aeroFront);
  write('aero.ini', ini({ HEADER: { VERSION: 3 }, WING_0: wing('BODY', 0, 'body', 0), WING_1: wing('FRONT', zF, 'front', 0), WING_2: wing('REAR', zR, 'rear', 6) }));
  write('body_cl.lut', lut([[-90, 0], [0, 0], [90, 0]])); write('body_cd.lut', lut([[-90, 1], [0, (C.drag - 0.27).toFixed(3)], [90, 1]])); write('front_cl.lut', lut([[-20, 0], [0, clF.toFixed(3)], [20, clF.toFixed(3)]])); write('front_cd.lut', lut([[-20, 0.03], [0, 0.03], [20, 0.03]])); write('rear_cl.lut', lut([[-10, 0], [0, (clR - 0.6).toFixed(3)], [6, clR.toFixed(3)], [12, (clR + 0.45).toFixed(3)], [20, (clR + 0.3).toFixed(3)]])); write('rear_cd.lut', lut([[-10, 0.1], [0, 0.14], [6, 0.24], [12, 0.37], [20, 0.6]]));
  write('electronics.ini', ini({ ABS: { SLIP_RATIO_LIMIT: T.peakLong, CURVE: '', PRESENT: 1, ACTIVE: 1, RATE_HZ: 200 }, TRACTION_CONTROL: { SLIP_RATIO_LIMIT: T.peakLong, CURVE: '', PRESENT: 1, ACTIVE: 1, RATE_HZ: 200, MIN_SPEED_KMH: 20 } }));   // EDL の欄は書かない（0 で書くと、使わない設定でもゲームが 0÷0 で落ちる）
  write('ai.ini', ini({ HEADER: { VERSION: 3 }, GEARS: { UP: 8500, DOWN: 5800, SLIP_THRESHOLD: 1, GAS_CUTOFF_TIME: 0.15 }, PEDALS: { GASGAIN: 3, BRAKE_HINT: 0.95, TRAIL_HINT: 0.7 }, STEER: { STEER_GAIN: 2.5 }, LOOKAHEAD: { BASE: 17, GAS_BRAKE_LOOKAHEAD: 10 }, ULTRA_GRIP: { VALUE: 1.1 }, PHYSICS_HINTS: { AERO_HINT: 1 } }));
  write('colliders.ini', ini({ COLLIDER_0: { CENTRE: f3(phys([0, 0.15, 0])), SIZE: '1.60,0.08,2.30' } }));
  write('lods.ini', ini({ COCKPIT_HR: { DISTANCE_SWITCH: 6 }, LOD_0: { FILE: `${ID}.kn5`, IN: 0, OUT: 2000 } })); write('mirrors.ini', ini(Object.fromEntries(mirrorNodes.map((m, i) => [`MIRROR_${i}`, { NAME: m.name }]))));
  write('lights.ini', ini({ HEADER: { VERSION: 3 }, BRAKE_0: { NAME: 'TAIL_LIGHT', COLOR: '120,4,2', OFF_COLOR: '18,0.5,0.3' }, BRAKE_1: { NAME: 'BRAKE_LIGHT', COLOR: '140,5,3', OFF_COLOR: '0,0,0' }, LIGHT_0: { NAME: 'BODY_CabHead', COLOR: '180,172,150' } }));
  const item = (TYPE, x, y, SIZE, ALIGN, o = {}) => ({ PARENT: 'DASH_DISPLAY', POSITION: `${x},${y},-0.002`, TYPE, SIZE, COLOR: '255,255,255,255', INTENSITY: 1, FONT: 'arial_hd', VERSION: 2, ALIGN, ...o });
  write('digital_instruments.ini', ini({ ITEM_0: item('GEAR', 0, 0.02, 0.05, 'CENTER'), ITEM_1: item('SPEED', 0.035, -0.008, 0.022, 'CENTER', { UNITS: 'SYSTEM' }), ITEM_2: item('RPM', -0.04, -0.008, 0.016, 'CENTER') }));
  const cam = (p, q, FOV) => { const a = p; const f = unit(sub(q, p)); const l = unit(cross([0, 1, 0], f)); return { POSITION: f3(a), FORWARD: f3(f), UP: f3(cross(f, l)), FOV, EXPOSURE: 30, EXTERNAL_SOUND: 0 }; };
  write('cameras.ini', ini({ CAMERA_0: cam([-0.35, 1.15, -0.55], [0.25, 0.85, 1.6], 62), CAMERA_1: cam([1.35, 0.75, -1.9], [0.85, 0.45, 2], 55), CAMERA_2: cam([-1.35, 0.75, 1.9], [-0.9, 0.5, -2], 55), CAMERA_3: cam([0, 1.75, -2.9], [0, 0.9, 3], 60), CAMERA_4: cam([0, 0.62, 2.45], [0, 0.55, 8], 60) }));
  write('dash_cam.ini', ini({ DASH_CAM: { POS: f3([0.38, 1.1, 0.1]), EXP: 23 } })); write('escmode.ini', ini({ SETTINGS: { POSITION: '0,1.3,4.6', FOV: 45 } })); write('ambient_shadows.ini', ini({ SETTINGS: { WIDTH: 1.05, LENGTH: 2.4 } }));
  write('damage.ini', ini({ SCRATCHES: { MAX_SPEED: 60, MIN_SPEED: 0 }, OSCILLATIONS: { ENABLED: 0 }, DAMAGE: { INITIAL_LEVEL: 20 } })); write('blurred_objects.ini', ''); write('drs.ini', ''); write('analog_instruments.ini', ''); write('wing_animations.ini', ''); write('flames.ini', ini({ HEADER: { INTENSITY: 0, EDIT_MODE: 0, EDIT_BIG: 0, EDIT_STATE: 0, BURN_FUEL_MULT: 10, FLASH_THRESHOLD: 7 } }));
  write('sounds.ini', ini({ ENGINE: { POSITION: 'rear' }, SKIDS: { ENTRY_POINT: 0.5, MIX_VOLUME: 0.7, PITCH_BASE: 0.5, PITCH_GAIN: 0.12 }, WIND: { SPEED_GAIN_0: 0.0005, SPEED_GAIN_1: 0.0002, VOLUME_GAIN: 0.8, PITCH_REFERENCE: 50, PITCH_GAIN: 0.3 }, TYRE_ROLLING: { SPEED_GAIN_0: 0, SPEED_GAIN_1: 0.0002, VOLUME_GAIN: 0.5, PITCH_REFERENCE: 45, PITCH_GAIN: 0.2 }, BACKFIRE: { MAXGAS: 0.4, MINRPM: 4500, MAXRPM: 15000, TRIGGERGAS: 0.8, VOLUME_IN: 1, VOLUME_OUT: 0.5, VOLUME_SCALE_OUT: 6 }, BODY_WORK: { MIN: 0.2, GAIN: 1 }, GEAR_EXT: { DISTANCE_SCALE: 7 } }));
  const s = (TAB, NAME, MIN, MAX, STEP, POS_X, POS_Y, HELP) => ({ SHOW_CLICKS: 0, TAB, NAME, MIN, MAX, STEP, POS_X, POS_Y, HELP });
  write('setup.ini', ini({ DISPLAY_METHOD: { SHOW_CLICKS: 0 }, GEARS: { USE_GEARSET: 0 }, FUEL: s('GENERIC', 'Fuel', 1, 110, 1, 0.5, 0, 'HELP_FUEL'), WING_2: s('AERO', 'Rear wing', 0, 12, 1, 0.5, 1, 'HELP_REAR_WING'), ...Object.fromEntries([['LF', 0, 2], ['RF', 1, 2], ['LR', 0, 5], ['RR', 1, 5]].map(([k, x, y]) => [`PRESSURE_${k}`, s('TYRES', `Pressure ${k}`, 16, 30, 1, x, y, `HELP_${k}_PRESSURE`)])) }));
}

// ---------- 検算：vrsample の性能と、書いた数値の釣り合い ----------
async function verify() {
  const { carPerformance } = await import(pathToFileURL(path.join(src, 'src', 'cardynamics.js'))); const p = carPerformance(C); let t0 = 0; for (let v = 0; v < 27.78; v++) t0 += 1 / p.accel(v + 0.5);
  const power = Math.max(...Array.from({ length: 89 }, (_, i) => (torque(i * 100) * i * 100 * Math.PI) / 30)); const gear = (rpm, g) => ((rpm * Math.PI) / 30 / (g * C.finalDrive)) * R * 3.6;
  let top = 0; for (let v = 20; v < 100; v += 0.1) { const rpm = (v / R) * C.ratios.at(-1) * C.finalDrive * 30 / Math.PI; if (rpm > C.redline) break; if ((torque(rpm) * C.ratios.at(-1) * C.finalDrive) / R > 0.5 * 1.2 * C.drag * v * v + 250) top = v * 3.6; }
  const load = 0.5 * 1.2 * C.downforce * (230 / 3.6) ** 2; const sink = [load * C.aeroFront / 2 / rate[0], load * (1 - C.aeroFront) / 2 / rate[1]];
  const bad = []; const names = new Set(); const walk = (d) => { names.add(d.name); d.children?.forEach(walk); }; walk(root);
  for (const f of fs.readdirSync(path.join(out, 'data'))) { const t = fs.readFileSync(path.join(out, 'data', f), 'utf8'); if (/NaN|undefined|Infinity/.test(t)) bad.push(`${f}: 数値の異常`); for (const [, l] of t.matchAll(/=([\w]+\.lut)/g)) if (l !== 'coast.lut' && !fs.existsSync(path.join(out, 'data', l))) bad.push(`${f}: ${l} がない`); if (/mirrors|lights|digital/.test(f)) for (const [, n] of t.matchAll(/^(?:NAME|PARENT)=(\S+)/gm)) if (!names.has(n)) bad.push(`${f}: 部品 ${n} がない`); }
  { const t = fs.readFileSync(path.join(out, 'data', 'car.ini'), 'utf8').match(/DRIVEREYES=(.+)/)[1].split(',').map(Number); const s = parts.Steer.t; const dy = t[1] - s[1], dz = t[2] - s[2]; if (dy < 0.15 || dy > 0.4 || dz > -0.3 || dz < -0.8) bad.push(`目の位置がおかしい: ハンドルから高さ ${dy.toFixed(2)} 前後 ${dz.toFixed(2)}`); }
  return { 馬力: Math.round(power / 735.5), 'vrsample の 0-100km/h': +t0.toFixed(2), 'vrsample の最高速': +(p.top * 3.6).toFixed(0), 'mod の最高速（計算）': +top.toFixed(0), 'ギアごとの最高速': C.ratios.map((g) => Math.round(gear(C.redline, g))), 前の重さの割合: +FRONT.toFixed(3), 重心のずれ: OFF.map((x) => +x.toFixed(3)), '230km/h での沈み込み(mm)': sink.map((x) => +(x * 1000).toFixed(1)), 止まっているときのばね: rod.map((x) => +x.toFixed(4)), 最大の前輪の切れ角: +(STEER.lock / STEER.ratio).toFixed(1), 不備: bad };
}

physics();
const size = writeKn5(`${ID}.kn5`, root, true); writeKn5('collider.kn5', colliderRoot, false);
for (const [k, s] of Object.entries(SKINS)) { fs.writeFileSync(path.join(out, 'skins', k, 'Paint.dds'), solid([...hex(s.color), 255])); fs.writeFileSync(path.join(out, 'skins', k, 'ui_skin.json'), JSON.stringify({ skinname: s.name, drivername: '', country: 'Japan', team: '', number: s.number, priority: 1 }, null, 2)); }
const curve = Array.from({ length: 18 }, (_, i) => (i + 1) * 500).filter((r) => r <= C.redline); const ps = (r) => (torque(r) * r * Math.PI) / 30 / 735.5;
fs.mkdirSync(path.join(here, 'out', 'content', 'driver'), { recursive: true }); fs.mkdirSync(path.join(out, 'animations'), { recursive: true });
fs.writeFileSync(path.join(here, 'out', 'content', 'driver', `${DRIVER}.kn5`), girl.kn5); fs.writeFileSync(path.join(out, 'driver_base_pos.knh'), girl.knh); fs.writeFileSync(path.join(out, 'animations', 'steer.ksanim'), girl.steer);
write('driver3d.ini', ini({ MODEL: { NAME: DRIVER, POSITION: '0,0,0' }, STEER_ANIMATION: { NAME: 'steer.ksanim', LOCK: STEER.lock }, SHIFT_ANIMATION: { BLEND_TIME: 100, POSITIVE_TIME: 250, STATIC_TIME: 100, NEGATIVE_TIME: 250, PRELOAD_RPM: 9100, INVERT_SHIFTING_HANDS: 0 }, HIDE_OBJECT_0: { NAME: 'DRIVER:HELMET' }, HIDE_OBJECT_1: { NAME: 'DRIVER:GIRL_NECK' } }));
console.log('ドライバー', JSON.stringify(girl.report), `${(girl.kn5.length / 1e6).toFixed(1)}MB`);
const v = await verify();
fs.writeFileSync(path.join(out, 'ui', 'ui_car.json'), JSON.stringify({ name: '二人の休日 GT3', brand: '二人の休日', description: '「二人の休日」のために一から作った、架空の GT3 風レースカー。', tags: ['gt', 'race', 'rwd', 'sequential', 'fictional', 'japan'], class: 'race', specs: { bhp: `${Math.round(Math.max(...curve.map(ps)) * 0.9863)} bhp`, torque: `${Math.round(Math.max(...curve.map(torque)))} Nm`, weight: `${C.mass} kg`, topspeed: `${v['mod の最高速（計算）']} km/h`, acceleration: `${v['vrsample の 0-100km/h']} s 0-100`, pwratio: `${(C.mass / Math.max(...curve.map(ps))).toFixed(2)} kg/cv` }, torqueCurve: curve.map((r) => [String(r), String(Math.round(torque(r)))]), powerCurve: curve.map((r) => [String(r), String(Math.round(ps(r)))]), country: 'Japan', year: 2027, author: '', version: '0.1' }, null, 2));
console.log(`kn5 ${(size / 1e6).toFixed(1)}MB`); console.log(JSON.stringify(v, null, 1));

// ---------- 画面なしの Chrome で、書き出した kn5 を読み直して絵にする ----------
const MIME = { '.js': 'text/javascript; charset=utf-8' };
const html = '<!doctype html><meta charset=utf-8><link rel=icon href="data:,"><script type=importmap>{"imports":{"three":"/vendor/three/three.module.js"}}</script><script type=module src=/car/driverview.js></script>';
const server = createServer((req, res) => { const u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (u === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return; } const base = u.startsWith('/car/') ? here : src; const f = path.join(base, path.normalize(u.replace(/^\/car\//, '/'))); if (!f.startsWith(base + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gt3-car-ac-')); const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' }); const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
try {
  let ws; for (let i = 0; i < 80 && !ws; i++) { await sleep(200); try { const dp = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; ws = (await (await fetch(`http://127.0.0.1:${dp}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* まだ */ } }
  const sock = new WebSocket(ws); await new Promise((r) => { sock.onopen = r; }); let id = 0; const wait = new Map(); const errors = [];
  sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }); for (let i = 0; i < 80 && !errors.length; i++) { await sleep(150); if (await ev('Boolean(window.driverReady)')) break; } if (errors.length) throw new Error(errors.join('\n'));
  const r = await ev(`viewCar(${JSON.stringify({ id: ID, skins: Object.fromEntries(Object.entries(SKINS).map(([k, s]) => [k, [s.color, s.number]])), eye: EYE, dash: DASH })})`);
  for (const [n, u] of Object.entries(r.images)) fs.writeFileSync(n.startsWith('@') ? path.join(out, n.slice(1)) : path.join(check, n), Buffer.from(u.split(',')[1], 'base64'));
  console.log('検査', JSON.stringify(r.tests, null, 1)); const g = await ev(`viewDriver(${JSON.stringify({ id: ID, driver: DRIVER, eye: EYE, steer: { at: parts.Steer.t, axis: ax }, lock: STEER.lock })})`);
  for (const [n, u] of Object.entries(g.images)) fs.writeFileSync(path.join(check, n), Buffer.from(u.split(',')[1], 'base64')); console.log('ドライバーの検査', JSON.stringify(g.tests, null, 1)); await send('Browser.close');
} catch (e) { console.error(e); process.exitCode = 1; } finally { await sleep(300); chrome.kill(); server.close(); await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 使用中なら残す */ } process.exit(); }
